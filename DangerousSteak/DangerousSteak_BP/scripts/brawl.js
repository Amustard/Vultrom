/**
 * Dog-fight rules, free of @minecraft/server so tools/test.mjs can run them in Node.
 *
 * Dog states (wolf property dogfight:state):
 *   CALM     0 — a normal dog.
 *   ENRAGED  1 — ate Dangerous Steak: skull bubbles, looking for a fight until the timer runs out.
 *   FIGHTING 2 — in a fight to the death; skull bubbles stop. The wolf's
 *                nearest_attackable_target (entities/wolf.json) does the actual attacking.
 *
 * Teams (wolf property dogfight:team): 0 = no Collar, everybody's enemy; 1..16 = collar color + 1.
 * Dogs with the same Collar color are teammates and never fight each other.
 */

export const CALM = 0;
export const ENRAGED = 1;
export const FIGHTING = 2;

/** Ticks a fed dog stays enraged waiting for an opponent (2 minutes). */
export const RAGE_TICKS = 2 * 60 * 20;
/** An enraged, standing dog picks a fight with an enemy dog this close (blocks). */
export const START_RADIUS = 24;
/** A fight is over for a dog once no fighting enemy is this close (blocks). */
export const KEEP_RADIUS = 48;

export function isEnemy(teamA, teamB) {
	return teamA === 0 || teamB === 0 || teamA !== teamB;
}

/** Team from the dog's Collar state and its current collar color: follows re-dyed collars. */
export function teamFor(team, color) {
	if (!(team > 0)) return 0;
	return Number.isInteger(color) && color >= 0 && color < 16 ? color + 1 : team;
}

function dist2(a, b) {
	const dx = a.x - b.x;
	const dy = a.y - b.y;
	const dz = a.z - b.z;
	return dx * dx + dy * dy + dz * dz;
}

/**
 * Decide one scan of the dogs in one dimension.
 * dogs: [{ id, state, sitting, team, rageUntil, pos: {x,y,z} }]
 * Returns { expire, start, end, skulls } — arrays of dog ids:
 *   expire: enraged dogs whose timer ran out → calm
 *   start:  dogs that start fighting now (were enraged)
 *   end:    fighting dogs with no enemy left → calm
 *   skulls: enraged dogs that keep showing skull bubbles
 */
export function plan(dogs, now) {
	const state = new Map(dogs.map((d) => [d.id, d.state]));
	const expire = [];
	for (const d of dogs) {
		if (d.state === ENRAGED && !(now < d.rageUntil)) {
			expire.push(d.id);
			state.set(d.id, CALM);
		}
	}

	const start = [];
	const startR2 = START_RADIUS * START_RADIUS;
	for (const a of dogs) {
		if (state.get(a.id) !== ENRAGED || a.sitting) continue;
		let best;
		let bestD2 = Infinity;
		for (const b of dogs) {
			if (b === a || b.sitting || !isEnemy(a.team, b.team)) continue;
			const s = state.get(b.id);
			if (s !== ENRAGED && s !== FIGHTING) continue;
			const d2 = dist2(a.pos, b.pos);
			if (d2 <= startR2 && d2 < bestD2) {
				best = b;
				bestD2 = d2;
			}
		}
		if (!best) continue;
		state.set(a.id, FIGHTING);
		start.push(a.id);
		if (state.get(best.id) === ENRAGED) {
			state.set(best.id, FIGHTING);
			start.push(best.id);
		}
	}

	const end = [];
	const keepR2 = KEEP_RADIUS * KEEP_RADIUS;
	for (const a of dogs) {
		if (state.get(a.id) !== FIGHTING) continue;
		const hasFoe = dogs.some(
			(b) => b !== a && state.get(b.id) === FIGHTING && isEnemy(a.team, b.team) && dist2(a.pos, b.pos) <= keepR2
		);
		if (!hasFoe) end.push(a.id);
	}
	for (const id of end) state.set(id, CALM);

	const skulls = dogs.filter((d) => state.get(d.id) === ENRAGED).map((d) => d.id);
	return { expire, start, end, skulls };
}
