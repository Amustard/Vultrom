/** Small helpers shared by the Dangerous Steak scripts. */
import { world } from "@minecraft/server";

export const WOLF = "minecraft:wolf";
export const DIMENSIONS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];

export function safe(fn) {
	try {
		return fn();
	} catch {
		return undefined;
	}
}

export function valid(entity) {
	return !!entity && safe(() => entity.isValid) === true;
}

export function nearestPlayer(entity, maxDistance = 8) {
	return safe(() => entity.dimension.getPlayers({ location: entity.location, maxDistance, closest: 1 })[0]);
}

export function actionBar(player, text) {
	if (player) safe(() => player.onScreenDisplay.setActionBar(text));
}

export function tellNear(entity, text) {
	actionBar(nearestPlayer(entity), text);
}

export function particles(entity, id, count, spread = 0.35, height = 1.0) {
	const loc = safe(() => entity.location);
	if (!loc) return;
	for (let i = 0; i < count; i++) {
		safe(() =>
			entity.dimension.spawnParticle(id, {
				x: loc.x + (Math.random() * 2 - 1) * spread,
				y: loc.y + height + Math.random() * 0.3,
				z: loc.z + (Math.random() * 2 - 1) * spread
			})
		);
	}
}

export function sound(entity, id, pitch = 1, volume = 1) {
	safe(() => entity.dimension.playSound(id, entity.location, { pitch, volume }));
}

export function isTamed(wolf) {
	return !!safe(() => wolf.getComponent("minecraft:is_tamed"));
}

export function isBaby(entity) {
	return !!safe(() => entity.getComponent("minecraft:is_baby"));
}

export function now() {
	return world.getAbsoluteTime();
}

export function distance(a, b) {
	return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function forEachDimension(fn) {
	for (const id of DIMENSIONS) {
		const dim = safe(() => world.getDimension(id));
		if (dim) fn(dim);
	}
}

/** Name for reports: the name tag, else "Unnamed Wolf". */
export function displayName(entity, fallback) {
	const tag = safe(() => entity.nameTag);
	return tag && tag.trim() ? tag.trim() : fallback;
}
