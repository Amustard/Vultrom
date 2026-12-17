/**
 * Battle Horn: a synchronized start. Every seated, battle-ready dog (fed Dangerous Steak)
 * within 16 blocks stands up at once, whoever owns it, but only if those dogs include at least
 * two opposing sides (collar teams, or dogs without a Collar). The horn never makes a dog
 * battle-ready, never touches ordinary seated dogs, and its 5-second cooldown stops spam.
 * Fights then start through the normal scan in main.js.
 */
import { world, system } from "@minecraft/server";
import { isEnemy } from "./brawl.js";
import { ENRAGED, TEAM, isSitting, standUp, stateOf } from "./dogstate.js";
import { WOLF, actionBar, particles, safe, sound } from "./util.js";

export const HORN = "dogfight:battle_horn";
export const HORN_RADIUS = 16;
const COOLDOWN_TICKS = 100;
const lastBlow = new Map();

/** The dogs a horn blown here would stand up; empty when no opposing sides are present. */
export function hornTargets(dogs) {
	const ready = dogs.filter((d) => d.state === ENRAGED);
	const opposed = ready.some((a) => ready.some((b) => a !== b && isEnemy(a.team, b.team)));
	return opposed ? ready.filter((d) => d.sitting) : [];
}

export function blowHorn(player) {
	const t = system.currentTick;
	if (t - (lastBlow.get(player.id) ?? -Infinity) < COOLDOWN_TICKS) return false;
	lastBlow.set(player.id, t);
	safe(() => player.startItemCooldown("dogfight_battle_horn", COOLDOWN_TICKS));
	sound(player, "raid.horn", 1.25, 1.2);
	sound(player, "mob.wolf.howl", 0.9, 0.8);

	const wolves = safe(() => player.dimension.getEntities({ type: WOLF, location: player.location, maxDistance: HORN_RADIUS })) ?? [];
	const dogs = wolves.map((w) => ({ wolf: w, state: stateOf(w), team: safe(() => w.getProperty(TEAM)) ?? 0, sitting: isSitting(w) }));
	const targets = hornTargets(dogs);
	if (targets.length === 0) {
		const ready = dogs.filter((d) => d.state === ENRAGED).length;
		actionBar(player, ready ? "§7No rival team answers the horn." : "§7No battle-ready dogs hear the horn.");
		return true;
	}
	for (const { wolf } of targets) {
		safe(() => standUp(wolf));
		particles(wolf, "dogfight:skull", 3, 0.3, 1.0);
		sound(wolf, "mob.wolf.growl", 0.8);
	}
	actionBar(player, `§4${targets.length} dog${targets.length === 1 ? "" : "s"} rise for battle!`);
	return true;
}

world.afterEvents.itemUse.subscribe((ev) => {
	if (ev.itemStack?.typeId === HORN && ev.source?.typeId === "minecraft:player") blowHorn(ev.source);
});
