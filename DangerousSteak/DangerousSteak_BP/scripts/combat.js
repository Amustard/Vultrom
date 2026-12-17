/**
 * Dog fights, driven by script. The wolf's own AI (nearest_attackable_target in wolf.json)
 * chases the enemy, but on its own it lands few bites on another tame wolf. So every 5 ticks,
 * for each fighting, standing dog:
 *   - next to its nearest enemy (≤ BITE_REACH): a bite about once a second, unless the AI
 *     just landed one. The bite is 4 damage (a tame wolf's bite), dealt as an attack by the dog,
 *     so wolves.js scales it by Strength and fatigue and the victim bites back
 *     (hurt_by_target). A little knockback, reduced by Resilience (knockback_resistance).
 *   - a few blocks away (≤ LUNGE_REACH): a leap at the enemy every 1.5 seconds.
 */
import { system } from "@minecraft/server";
import { FIGHTING, isEnemy } from "./brawl.js";
import { ACTIVE_TAG, TEAM, isSitting, stateOf } from "./dogstate.js";
import { STRENGTH_DAMAGE, FATIGUE_DAMAGE } from "./genetics.js";
import { WOLF, distance, forEachDimension, particles, safe, sound, valid } from "./util.js";
import { isFatigued, lastBiteOf } from "./wolves.js";

export const BITE_DAMAGE = 4;
export const BITE_REACH = 2.2;
export const LUNGE_REACH = 7;
export const BITE_TICKS = 20;
const LUNGE_TICKS = 30;
const ENEMY_RANGE = 32;

/** wolf id → { bite, lunge } next allowed ticks. */
const timers = new Map();

function fighters(dimension) {
	return (safe(() => dimension.getEntities({ type: WOLF, tags: [ACTIVE_TAG] })) ?? []).filter(
		(w) => valid(w) && stateOf(w) === FIGHTING && !isSitting(w)
	);
}

function nearestEnemy(wolf, dogs) {
	const team = safe(() => wolf.getProperty(TEAM)) ?? 0;
	let best;
	let bestDist = ENEMY_RANGE;
	for (const other of dogs) {
		if (other === wolf || !valid(other) || !isEnemy(team, safe(() => other.getProperty(TEAM)) ?? 0)) continue;
		const d = distance(wolf.location, other.location);
		if (d < bestDist) {
			best = other;
			bestDist = d;
		}
	}
	return best ? { enemy: best, dist: bestDist } : undefined;
}

function bite(wolf, enemy) {
	const hit = safe(() => enemy.applyDamage(BITE_DAMAGE, { cause: "entityAttack", damagingEntity: wolf }));
	if (!hit) {
		// The game refused an attack between these two (for example pets of one owner): deal it
		// plainly, scaled here since there's no attacker for wolves.js to see.
		const s = safe(() => wolf.getProperty("dogfight:strength")) ?? 0;
		const factor = (s >= 1 ? STRENGTH_DAMAGE[s - 1] : 1) * (isFatigued(wolf) ? FATIGUE_DAMAGE : 1);
		if (!safe(() => enemy.applyDamage(BITE_DAMAGE * factor, { cause: "entityAttack" }))) return false;
	}
	const dx = enemy.location.x - wolf.location.x;
	const dz = enemy.location.z - wolf.location.z;
	const len = Math.max(0.01, Math.hypot(dx, dz));
	safe(() => enemy.applyKnockback({ x: (dx / len) * 0.4, z: (dz / len) * 0.4 }, 0.2));
	sound(wolf, "mob.wolf.growl", 1.1 + Math.random() * 0.2, 0.7);
	particles(enemy, "minecraft:critical_hit_emitter", 1, 0.2, 0.6);
	return true;
}

function lunge(wolf, enemy) {
	const dx = enemy.location.x - wolf.location.x;
	const dz = enemy.location.z - wolf.location.z;
	const len = Math.max(0.01, Math.hypot(dx, dz));
	const push = Math.min(0.8, 0.25 + len * 0.08);
	safe(() => wolf.applyImpulse({ x: (dx / len) * push, y: 0.32, z: (dz / len) * push }));
	sound(wolf, "mob.wolf.bark", 1, 0.8);
}

/** Every 5 ticks. */
export function tickCombat() {
	const t = system.currentTick;
	const seen = new Set();
	forEachDimension((dimension) => {
		const dogs = fighters(dimension);
		for (const wolf of dogs) {
			if (!valid(wolf)) continue; // killed earlier this tick
			seen.add(wolf.id);
			const found = nearestEnemy(wolf, dogs);
			if (!found) continue;
			const timer = timers.get(wolf.id) ?? { bite: t + 5 + Math.floor(Math.random() * 10), lunge: t };
			timers.set(wolf.id, timer);
			const { enemy, dist } = found;
			if (dist <= BITE_REACH) {
				if (t >= timer.bite && t - lastBiteOf(wolf.id) >= BITE_TICKS - 5) {
					if (bite(wolf, enemy)) timer.bite = t + BITE_TICKS + Math.floor(Math.random() * 8);
				}
			} else if (dist <= LUNGE_REACH && t >= timer.lunge && safe(() => wolf.isOnGround) !== false) {
				lunge(wolf, enemy);
				timer.lunge = t + LUNGE_TICKS + Math.floor(Math.random() * 10);
			}
		}
	});
	for (const id of timers.keys()) if (!seen.has(id)) timers.delete(id);
}
