/**
 * Dangerous Steak — dog fights, wolf genetics, the Animal Keeper and the Battle Horn for
 * Minecraft Bedrock (@minecraft/server 2.10.0).
 *
 * Dog fights: feeding and collaring are owner-only wolf interactions (entities/wolf.json) that
 * use up the item and fire dogfight:fed_dangerous_steak / dogfight:collar_<color>. A scan every
 * half second (brawl.js `plan`) shows skull bubbles over battle-ready dogs, starts fights
 * between standing enemy dogs, ends fights when no enemy is left and calms dogs whose 2-minute
 * rage ran out. While FIGHTING, the wolf's own nearest_attackable_target chases every
 * fighting dog of another team, and combat.js makes sure the bites land.
 *
 * Other parts: wolves.js (genes, breeding, strength and fatigue), keeper.js (Kennel Table,
 * Animal Keeper, examinations and report books), horn.js (Battle Horn), dogstate.js (sitting,
 * battle stay, state changes).
 */
import { world, system } from "@minecraft/server";
import { CALM, ENRAGED, FIGHTING, RAGE_TICKS, plan, teamFor } from "./brawl.js";
import {
	ACTIVE_TAG,
	OWNER,
	RAGE_UNTIL,
	STATE,
	TEAM,
	hold,
	isHeld,
	isSitting,
	isVanillaSitting,
	setState,
	stateOf,
	unhold
} from "./dogstate.js";
import { tickCombat } from "./combat.js";
import "./horn.js";
import { scanOrders, scanTables, tickExams } from "./keeper.js";
import { WOLF, actionBar, forEachDimension, particles, safe, sound, tellNear, valid } from "./util.js";
import { scanGenes, tickFatigue } from "./wolves.js";

const STEAK = "dogfight:dangerous_steak";
const SKULL = "dogfight:skull";
const FED_EVENT = "dogfight:fed_dangerous_steak";

const COLORS = [
	"White", "Orange", "Magenta", "Light Blue", "Yellow", "Lime", "Pink", "Gray",
	"Light Gray", "Cyan", "Purple", "Blue", "Brown", "Green", "Red", "Black"
];
const COLOR_IDS = COLORS.map((c) => c.toLowerCase().replace(" ", "_"));
const COLLAR_EVENTS = new Map(COLOR_IDS.map((id, i) => [`dogfight:collar_${id}`, i]));
const CHAT = ["§f", "§6", "§d", "§b", "§e", "§a", "§d", "§8", "§7", "§3", "§5", "§9", "§6", "§2", "§c", "§8"];

const collarColor = (wolf) => safe(() => wolf.getComponent("minecraft:color")?.value);

// ---------- Feeding and collars ----------

/** wolf id → tick of its last owner-only interaction (feed or collar), to learn the owner. */
const ownerEventTick = new Map();

function onFed(wolf) {
	if (stateOf(wolf) === FIGHTING) return;
	wolf.setDynamicProperty(RAGE_UNTIL, world.getAbsoluteTime() + RAGE_TICKS);
	wolf.addTag(ACTIVE_TAG);
	sound(wolf, "mob.wolf.growl", 0.8);
	sound(wolf, "random.eat");
	particles(wolf, SKULL, 6);
	tellNear(
		wolf,
		isSitting(wolf)
			? "§4This dog is out for blood!§r It waits until it stands up or hears a Battle Horn (2 min)."
			: "§4This dog is out for blood!§r It will fight another dog fed Dangerous Steak (2 min)."
	);
}

function onCollar(wolf, colorIndex) {
	const color = safe(() => wolf.getComponent("minecraft:color"));
	if (color) safe(() => (color.value = colorIndex));
	sound(wolf, "armor.equip_leather");
	tellNear(wolf, `${CHAT[colorIndex]}${COLORS[colorIndex]} Collar§r — this dog is on the ${CHAT[colorIndex]}${COLORS[colorIndex]}§r team.`);
}

world.afterEvents.dataDrivenEntityTrigger.subscribe(
	(ev) => {
		const wolf = ev.entity;
		if (!valid(wolf)) return;
		if (ev.eventId === FED_EVENT) {
			ownerEventTick.set(wolf.id, system.currentTick);
			onFed(wolf); // feeding a battle-ready dog again restarts its 2 minutes
		} else if (COLLAR_EVENTS.has(ev.eventId)) {
			ownerEventTick.set(wolf.id, system.currentTick);
			onCollar(wolf, COLLAR_EVENTS.get(ev.eventId));
		}
	},
	{ entityTypes: [WOLF] }
);

// Feeding and collaring only work for the owner, so whoever just did it is the owner.
world.afterEvents.playerInteractWithEntity.subscribe((ev) => {
	const wolf = ev.target;
	const player = ev.player;
	if (wolf?.typeId !== WOLF) return;
	const used = ev.beforeItemStack?.typeId ?? "";
	if (used !== STEAK && !used.endsWith("_collar")) return;
	system.run(() => {
		const tick = ownerEventTick.get(wolf.id);
		if (tick !== undefined && system.currentTick - tick <= 2 && valid(wolf)) safe(() => wolf.setDynamicProperty(OWNER, player.id));
	});
});

world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
	const wolf = ev.target;
	if (wolf.typeId !== WOLF) return;
	const player = ev.player;
	const state = stateOf(wolf);
	// A dog in a fight to the death won't sit or take anything.
	if (state === FIGHTING && !isSitting(wolf)) {
		ev.cancel = true;
		system.run(() => actionBar(player, "§4This dog is in a fight to the death and won't listen!"));
		return;
	}
	// Battle stay: the owner sits a battle-ready dog (empty hand) in a way the horn can undo.
	if (ev.itemStack || safe(() => wolf.getDynamicProperty(OWNER)) !== player.id) return;
	if (isHeld(wolf)) {
		ev.cancel = true;
		system.run(() => valid(wolf) && unhold(wolf));
	} else if (state === ENRAGED && !isVanillaSitting(wolf)) {
		ev.cancel = true;
		system.run(() => {
			if (!valid(wolf)) return;
			hold(wolf);
			actionBar(player, "§7Your dog sits, ready for battle. A Battle Horn will send it in.");
		});
	}
});

// People can eat it too. They shouldn't.
world.afterEvents.itemCompleteUse.subscribe((ev) => {
	if (ev.itemStack?.typeId !== STEAK) return;
	const player = ev.source;
	safe(() => player.addEffect("nausea", 15 * 20));
	safe(() => player.addEffect("poison", 5 * 20));
	safe(() => player.addEffect("hunger", 20 * 20));
});

// ---------- The fight scan ----------

function scanDimension(dimension, now) {
	const wolves = safe(() => dimension.getEntities({ type: WOLF, tags: [ACTIVE_TAG] })) ?? [];
	const byId = new Map();
	const dogs = [];
	for (const wolf of wolves) {
		if (!valid(wolf)) continue;
		const dog = safe(() => {
			const state = wolf.getProperty(STATE) ?? CALM;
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
	forEachDimension((dim) => scanDimension(dim, now));
	safe(scanOrders);
	safe(tickFatigue);
}, 10);

system.runInterval(() => {
	safe(scanGenes);
	safe(scanTables);
}, 40);

system.runInterval(() => safe(tickExams), 2);
system.runInterval(() => safe(tickCombat), 5);
