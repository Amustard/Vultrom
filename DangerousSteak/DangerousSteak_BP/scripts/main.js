/**
 * Dangerous Steak — dog fights for Minecraft Bedrock.
 *
 * Feeding and collaring are wolf interactions (entities/wolf.json): only the owner can do them,
 * they use up the item and fire dogfight:fed_dangerous_steak / dogfight:collar_<color>, which
 * this script picks up. A scan every half second (brawl.js `plan`) shows skull bubbles over
 * enraged dogs, starts fights between enraged enemy dogs that are standing, ends fights when no
 * enemy is left and calms dogs whose 2-minute rage ran out. While a dog's state is FIGHTING
 * the wolf's own nearest_attackable_target attacks every fighting dog of another team.
 */
import { world, system } from "@minecraft/server";
import { CALM, ENRAGED, FIGHTING, RAGE_TICKS, plan, teamFor } from "./brawl.js";

const WOLF = "minecraft:wolf";
const STEAK = "dogfight:dangerous_steak";
const STATE = "dogfight:state";
const TEAM = "dogfight:team";
const SITTING = "dogfight:sitting";
const RAGE_UNTIL = "dogfight:rage_until";
const ACTIVE_TAG = "dogfight_active";
const SKULL = "dogfight:skull";
const FED_EVENT = "dogfight:fed_dangerous_steak";
const SCAN_TICKS = 10;
const DIMENSIONS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];

const COLORS = [
	"White", "Orange", "Magenta", "Light Blue", "Yellow", "Lime", "Pink", "Gray",
	"Light Gray", "Cyan", "Purple", "Blue", "Brown", "Green", "Red", "Black"
];
const COLOR_IDS = COLORS.map((c) => c.toLowerCase().replace(" ", "_"));
const COLLAR_EVENTS = new Map(COLOR_IDS.map((id, i) => [`dogfight:collar_${id}`, i]));
const CHAT = { 0: "§f", 1: "§6", 2: "§d", 3: "§b", 4: "§e", 5: "§a", 6: "§d", 7: "§8", 8: "§7", 9: "§3", 10: "§5", 11: "§9", 12: "§6", 13: "§2", 14: "§c", 15: "§8" };

function safe(fn) {
	try {
		return fn();
	} catch {
		return undefined;
	}
}

function nearestPlayer(entity) {
	return safe(() => entity.dimension.getPlayers({ location: entity.location, maxDistance: 8, closest: 1 })[0]);
}

function tell(entity, text) {
	const player = nearestPlayer(entity);
	if (player) safe(() => player.onScreenDisplay.setActionBar(text));
}

function particles(entity, id, count, spread = 0.35, height = 1.0) {
	const { x, y, z } = entity.location;
	for (let i = 0; i < count; i++) {
		safe(() =>
			entity.dimension.spawnParticle(id, {
				x: x + (Math.random() * 2 - 1) * spread,
				y: y + height + Math.random() * 0.3,
				z: z + (Math.random() * 2 - 1) * spread
			})
		);
	}
}

function sound(entity, id, pitch = 1) {
	safe(() => entity.dimension.playSound(id, entity.location, { pitch, volume: 1 }));
}

function collarColor(wolf) {
	return safe(() => wolf.getComponent("minecraft:color")?.value);
}

function isSitting(wolf) {
	return wolf.getProperty(SITTING) === true;
}

/** FIGHTING or CALM; ENRAGED only comes from the feeding interaction. */
function setState(wolf, state) {
	if (state === FIGHTING) {
		wolf.triggerEvent("dogfight:start_fight");
		wolf.addTag(ACTIVE_TAG);
	} else {
		wolf.triggerEvent("dogfight:calm_down");
		wolf.removeTag(ACTIVE_TAG);
		wolf.setDynamicProperty(RAGE_UNTIL, undefined);
	}
}

// ---------- Feeding and collars ----------

function onFed(wolf) {
	if (wolf.getProperty(STATE) === FIGHTING) return;
	wolf.setDynamicProperty(RAGE_UNTIL, world.getAbsoluteTime() + RAGE_TICKS);
	wolf.addTag(ACTIVE_TAG);
	sound(wolf, "mob.wolf.growl", 0.8);
	sound(wolf, "random.eat");
	particles(wolf, SKULL, 6);
	tell(
		wolf,
		isSitting(wolf)
			? "§4This dog is out for blood!§r It will fight once it stands up (2 min)."
			: "§4This dog is out for blood!§r It will fight another dog fed Dangerous Steak (2 min)."
	);
}

function onCollar(wolf, colorIndex) {
	const color = safe(() => wolf.getComponent("minecraft:color"));
	if (color) safe(() => (color.value = colorIndex));
	sound(wolf, "armor.equip_leather");
	tell(wolf, `${CHAT[colorIndex]}${COLORS[colorIndex]} Collar§r — this dog is on the ${CHAT[colorIndex]}${COLORS[colorIndex]}§r team.`);
}

world.afterEvents.dataDrivenEntityTrigger.subscribe(
	(ev) => {
		const wolf = ev.entity;
		if (!wolf.isValid()) return;
		if (ev.eventId === FED_EVENT) {
			onFed(wolf); // feeding an enraged dog again restarts its 2 minutes
		} else if (COLLAR_EVENTS.has(ev.eventId)) {
			onCollar(wolf, COLLAR_EVENTS.get(ev.eventId));
		}
	},
	{ entityTypes: [WOLF] }
);

// A dog in a fight to the death won't sit or take anything.
world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
	const wolf = ev.target;
	if (wolf.typeId !== WOLF) return;
	if (safe(() => wolf.getProperty(STATE)) !== FIGHTING || safe(() => isSitting(wolf))) return;
	ev.cancel = true;
	const player = ev.player;
	system.run(() => safe(() => player.onScreenDisplay.setActionBar("§4This dog is in a fight to the death and won't listen!")));
});

// People can eat it too. They shouldn't.
world.afterEvents.itemCompleteUse.subscribe((ev) => {
	if (ev.itemStack?.typeId !== STEAK) return;
	const player = ev.source;
	safe(() => player.addEffect("nausea", 15 * 20));
	safe(() => player.addEffect("poison", 5 * 20));
	safe(() => player.addEffect("hunger", 20 * 20));
});

// ---------- The scan ----------

function scanDimension(dimension, now) {
	const wolves = safe(() => dimension.getEntities({ type: WOLF, tags: [ACTIVE_TAG] })) ?? [];
	const byId = new Map();
	const dogs = [];
	for (const wolf of wolves) {
		if (!safe(() => wolf.isValid())) continue;
		const dog = safe(() => {
			let state = wolf.getProperty(STATE) ?? CALM;
			let rageUntil = wolf.getDynamicProperty(RAGE_UNTIL);
			if (state === ENRAGED) {
				// No timer (fed by an older build or by command) or time went backwards: restart it.
				if (typeof rageUntil !== "number" || rageUntil > now + RAGE_TICKS) {
					rageUntil = now + RAGE_TICKS;
					wolf.setDynamicProperty(RAGE_UNTIL, rageUntil);
				}
			}
			const storedTeam = wolf.getProperty(TEAM) ?? 0;
			const team = teamFor(storedTeam, collarColor(wolf));
			if (team !== storedTeam) wolf.setProperty(TEAM, team);
			return { id: wolf.id, state, sitting: isSitting(wolf), team, rageUntil, pos: wolf.location };
		});
		if (!dog) continue;
		if (dog.state === CALM) {
			safe(() => wolf.removeTag(ACTIVE_TAG));
			continue;
		}
		byId.set(dog.id, wolf);
		dogs.push(dog);
	}
	if (dogs.length === 0) return;

	const { expire, start, end, skulls } = plan(dogs, now);
	for (const id of expire) {
		const wolf = byId.get(id);
		safe(() => setState(wolf, CALM));
		particles(wolf, "minecraft:basic_smoke_particle", 4);
		sound(wolf, "mob.wolf.whine");
	}
	for (const id of start) {
		const wolf = byId.get(id);
		safe(() => setState(wolf, FIGHTING));
		particles(wolf, "minecraft:villager_angry", 3);
		sound(wolf, "mob.wolf.growl", 0.7);
	}
	for (const id of end) {
		const wolf = byId.get(id);
		safe(() => setState(wolf, CALM));
		particles(wolf, "minecraft:villager_happy", 4);
	}
	for (const id of skulls) {
		if (Math.random() < 0.6) particles(byId.get(id), SKULL, 1);
	}
}

system.runInterval(() => {
	const now = world.getAbsoluteTime();
	for (const id of DIMENSIONS) {
		const dimension = safe(() => world.getDimension(id));
		if (dimension) scanDimension(dimension, now);
	}
}, SCAN_TICKS);
