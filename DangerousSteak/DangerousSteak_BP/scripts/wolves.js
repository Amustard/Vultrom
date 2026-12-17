/**
 * Wolf genetics in the world: gives every wolf genes (natural roll for spawned and
 * pre-existing wolves, inheritance for puppies), applies their effects to tamed wolves,
 * scales bites by strength and tires wolves out in long fights by endurance.
 */
import { world, system } from "@minecraft/server";
import {
	FATIGUE_DAMAGE,
	GENES,
	STRENGTH_DAMAGE,
	VITALITY_HEALTH,
	fatigueAfter,
	fatigueLength,
	inherit,
	restDaysLeft,
	restFactor,
	rollNatural
} from "./genetics.js";
import { WOLF, displayName, distance, forEachDimension, isBaby, isTamed, now, particles, safe, sound, valid } from "./util.js";

const REG = "dogfight:reg";
const GEN = "dogfight:gen";
const LINEAGE = "dogfight:lineage";
const MUTATIONS = "dogfight:mutations";
const LAST_BRED = "dogfight:last_bred";
const APPLIED = "dogfight:applied";
const PARENT_RANGE = 8;

/** Wolf variant (coat) names in minecraft:variant order; events dogfight:coat_<name>. */
export const WOLF_VARIANTS = ["pale", "ashen", "black", "chestnut", "rusty", "snowy", "spotted", "striped", "woods"];

const prop = (gene) => `dogfight:${gene}`;

export function readGenes(wolf) {
	return Object.fromEntries(GENES.map((g) => [g, wolf.getProperty(prop(g)) ?? 0]));
}

const complete = (genes) => GENES.every((g) => genes[g] >= 1);
const genesKey = (genes) => GENES.map((g) => genes[g]).join(",");

function newReg() {
	return "W-" + Math.floor(Math.random() * 0xfffff).toString(16).toUpperCase().padStart(5, "0");
}

function writeGenes(wolf, genes) {
	for (const g of GENES) wolf.setProperty(prop(g), genes[g]);
}

/** Genes of a wolf, rolling natural ones (generation I) the first time it's seen. */
export function ensureGenes(wolf) {
	let genes = readGenes(wolf);
	if (!complete(genes)) {
		genes = rollNatural();
		writeGenes(wolf, genes);
	}
	if (typeof wolf.getDynamicProperty(REG) !== "string") wolf.setDynamicProperty(REG, newReg());
	if (typeof wolf.getDynamicProperty(GEN) !== "number") wolf.setDynamicProperty(GEN, 1);
	return genes;
}

export const regOf = (wolf) => wolf.getDynamicProperty(REG) ?? "W-?????";
export const genOf = (wolf) => wolf.getDynamicProperty(GEN) ?? 1;
const parseJson = (text, fallback) => safe(() => JSON.parse(text)) ?? fallback;
export const lineageOf = (wolf) => parseJson(wolf.getDynamicProperty(LINEAGE), { parents: [], grandparents: [] });
export const mutationsOf = (wolf) => parseJson(wolf.getDynamicProperty(MUTATIONS), []);
export const restOf = (wolf, t = now()) => restFactor(t, wolf.getDynamicProperty(LAST_BRED));
export const restDaysOf = (wolf, t = now()) => restDaysLeft(t, wolf.getDynamicProperty(LAST_BRED));

/** Tamed wolves only, and only after vanilla's own max-health upgrade, which would override ours. */
export function applyGenes(wolf) {
	if (!isTamed(wolf) || wolf.getProperty("minecraft:has_increased_max_health") !== true) return false;
	const genes = ensureGenes(wolf);
	const health = safe(() => wolf.getComponent("minecraft:health"));
	const ratio = health ? health.currentValue / Math.max(1, health.effectiveMax) : 1;
	wolf.triggerEvent("dogfight:apply_genes");
	wolf.setDynamicProperty(APPLIED, genesKey(genes));
	system.run(() => {
		if (!valid(wolf)) return;
		const h = safe(() => wolf.getComponent("minecraft:health"));
		if (h) safe(() => h.setCurrentValue(Math.max(1, Math.min(h.effectiveMax, Math.round(ratio * h.effectiveMax)))));
	});
	return true;
}

function needsApply(wolf, genes) {
	if (wolf.getDynamicProperty(APPLIED) !== genesKey(genes)) return true;
	if (safe(() => wolf.getEffect("health_boost"))) return false;
	const max = safe(() => wolf.getComponent("minecraft:health").effectiveMax);
	return typeof max === "number" && Math.abs(max - VITALITY_HEALTH[genes.vitality - 1]) > 0.5;
}

const pendingBirths = new Set();

/** Every 2 seconds: genes for new wolves, effects for tamed ones (also after a reload). */
export function scanGenes() {
	forEachDimension((dim) => {
		for (const wolf of safe(() => dim.getEntities({ type: WOLF })) ?? []) {
			if (pendingBirths.has(wolf.id)) continue;
			safe(() => {
				const genes = ensureGenes(wolf);
				if (isTamed(wolf) && needsApply(wolf, genes)) applyGenes(wolf);
			});
		}
	});
}

function parentInfo(wolf) {
	return { name: displayName(wolf, "Unnamed Wolf"), reg: regOf(wolf), gen: genOf(wolf) };
}

/** The two nearest grown tamed wolves are the parents: breeding partners touch when the puppy appears. */
export function resolveBirth(puppy) {
	pendingBirths.delete(puppy.id);
	if (!valid(puppy)) return;
	const parents = (safe(() => puppy.dimension.getEntities({ type: WOLF, location: puppy.location, maxDistance: PARENT_RANGE })) ?? [])
		.filter((w) => w.id !== puppy.id && !isBaby(w) && isTamed(w))
		.sort((a, b) => distance(a.location, puppy.location) - distance(b.location, puppy.location));
	if (parents.length < 2) {
		ensureGenes(puppy);
		return;
	}
	const [a, b] = parents;
	const t = now();
	const rest = Math.min(restOf(a, t), restOf(b, t));
	const { genes, notes } = inherit(ensureGenes(a), ensureGenes(b), rest);
	const gen = Math.max(genOf(a), genOf(b)) + 1;
	writeGenes(puppy, genes);
	puppy.setDynamicProperty(REG, newReg());
	puppy.setDynamicProperty(GEN, gen);
	const grandparents = [...lineageOf(a).parents, ...lineageOf(b).parents].slice(0, 4).map((p) => ({ name: p.name, reg: p.reg }));
	puppy.setDynamicProperty(LINEAGE, JSON.stringify({ parents: [parentInfo(a), parentInfo(b)], grandparents }));
	puppy.setDynamicProperty(MUTATIONS, JSON.stringify(notes.map((n) => ({ ...n, gen }))));
	a.setDynamicProperty(LAST_BRED, t);
	b.setDynamicProperty(LAST_BRED, t);

	// Coat: either parent's, at even odds.
	const coat = (Math.random() < 0.5 ? [a, b] : [b, a]).map((w) => safe(() => w.getComponent("minecraft:variant").value)).find((v) => v !== undefined);
	if (WOLF_VARIANTS[coat]) safe(() => puppy.triggerEvent(`dogfight:coat_${WOLF_VARIANTS[coat]}`));
	if (notes.some((n) => n.kind === "strain")) particles(puppy, "minecraft:basic_smoke_particle", 4, 0.3, 0.4);
}

world.afterEvents.entitySpawn.subscribe((ev) => {
	const entity = ev.entity;
	if (ev.cause !== "Born" || safe(() => entity.typeId) !== WOLF) return;
	pendingBirths.add(entity.id);
	system.runTimeout(() => resolveBirth(entity), 2);
});

// ---------- Strength and endurance ----------

/** id → { last, ticks, fatiguedUntil } for wolves in combat; ticks are system ticks. */
const combat = new Map();

function markCombat(id, tick) {
	const c = combat.get(id) ?? { last: tick, ticks: 0, fatiguedUntil: 0 };
	c.last = tick;
	combat.set(id, c);
}

/** wolf id → tick it last bit another wolf (any bite: vanilla AI or combat.js). */
const lastBite = new Map();
export const lastBiteOf = (id) => lastBite.get(id) ?? -Infinity;

export function isFatigued(wolf) {
	return (combat.get(wolf.id)?.fatiguedUntil ?? 0) > system.currentTick;
}

world.beforeEvents.entityHurt.subscribe((ev) => {
	const tick = system.currentTick;
	const attacker = ev.damageSource?.damagingEntity;
	if (attacker?.typeId === WOLF && isTamed(attacker)) {
		const s = safe(() => attacker.getProperty("dogfight:strength")) ?? 0;
		let factor = s >= 1 ? STRENGTH_DAMAGE[s - 1] : 1;
		if ((combat.get(attacker.id)?.fatiguedUntil ?? 0) > tick) factor *= FATIGUE_DAMAGE;
		ev.damage = ev.damage * factor;
		markCombat(attacker.id, tick);
		if (ev.hurtEntity?.typeId === WOLF) lastBite.set(attacker.id, tick);
	}
	if (ev.hurtEntity?.typeId === WOLF) markCombat(ev.hurtEntity.id, tick);
});

/** Every 10 ticks: wolves fighting without a 3-second break tire out (Slowness, weaker bite). */
export function tickFatigue() {
	const tick = system.currentTick;
	for (const [id, c] of combat) {
		if (tick - c.last > 60) {
			if (c.fatiguedUntil <= tick) {
				combat.delete(id);
				lastBite.delete(id);
			}
			else c.ticks = 0;
			continue;
		}
		c.ticks += 10;
		if (c.fatiguedUntil > tick) continue;
		const wolf = safe(() => world.getEntity(id));
		if (!valid(wolf) || !isTamed(wolf)) continue;
		const endurance = safe(() => wolf.getProperty("dogfight:endurance")) ?? 5;
		if (c.ticks < fatigueAfter(endurance)) continue;
		const length = fatigueLength(endurance);
		safe(() => wolf.addEffect("slowness", length, { amplifier: 0, showParticles: true }));
		c.fatiguedUntil = tick + length;
		c.ticks = 0;
		sound(wolf, "mob.wolf.panting");
	}
}
