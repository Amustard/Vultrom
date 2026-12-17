/**
 * Wolf genetics: pure rules, no @minecraft/server (tools/test.mjs runs them in Node).
 *
 * Five genes, each 1..10 (0 = not assigned yet), stored as wolf int properties
 * dogfight:<gene>. Vitality, agility and resilience become component groups in
 * entities/wolf.json (event dogfight:apply_genes); strength scales the bite damage and
 * endurance sets combat fatigue, both in the script. Effects apply to tamed wolves.
 *
 * Average genes (5) give vanilla tamed-wolf stats; the best possible wolf is about 1.5x as
 * strong and 1.3x as tough, so breeding matters without making champions unbeatable.
 */

export const GENES = ["strength", "vitality", "agility", "endurance", "resilience"];
export const GENE_LABELS = {
	strength: "Strength",
	vitality: "Vitality",
	agility: "Agility",
	endurance: "Endurance",
	resilience: "Resilience"
};

// Keep these three in step with tools/generate.py (tools/test.mjs checks wolf.json).
export const VITALITY_HEALTH = [30, 32, 34, 37, 40, 42, 44, 46, 49, 52];
export const AGILITY_SPEED = [0.27, 0.278, 0.285, 0.293, 0.3, 0.307, 0.315, 0.322, 0.33, 0.34];
export const RESILIENCE_KNOCKBACK = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45];
/** Bite damage multiplier (vanilla tamed bite is 4). */
export const STRENGTH_DAMAGE = [0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5];

/** Continuous combat (ticks) before a wolf tires, and how long the fatigue lasts. */
export const fatigueAfter = (endurance) => (8 + 4 * clampGene(endurance || 5)) * 20;
export const fatigueLength = (endurance) => (14 - clampGene(endurance || 5)) * 20;
/** Bite damage while fatigued. */
export const FATIGUE_DAMAGE = 0.8;

/** Natural wolves: chance weight of each value 1..10 — strong genes are exponentially rare. */
export const NATURAL_WEIGHTS = [5, 10, 17, 21, 20, 14, 8, 3.5, 1.2, 0.3];

/** A pair needs 3 in-game days between breedings to have normal puppies again. */
export const REST_TICKS = 3 * 24000;
/** At no rest at all, this is the chance per gene of a horrible trait. */
export const STRAIN_CHANCE = 0.95;

export function clampGene(v) {
	return Math.max(1, Math.min(10, Math.round(v)));
}

function weighted(weights, rand) {
	const total = weights.reduce((a, b) => a + b, 0);
	let r = rand() * total;
	for (let i = 0; i < weights.length; i++) {
		r -= weights[i];
		if (r < 0) return i + 1;
	}
	return weights.length;
}

/** Genes for a naturally spawned (or pre-existing) wolf. */
export function rollNatural(rand = Math.random) {
	return Object.fromEntries(GENES.map((g) => [g, weighted(NATURAL_WEIGHTS, rand)]));
}

export const CLASSES = ["Weak", "Below Average", "Average", "Above Average", "Strong", "Exceptional"];

/** 1-2 Weak, 3 Below Average, 4-5 Average, 6-7 Above Average, 8-9 Strong, 10 Exceptional. */
export function classify(v) {
	if (v >= 10) return "Exceptional";
	if (v >= 8) return "Strong";
	if (v >= 6) return "Above Average";
	if (v >= 4) return "Average";
	if (v >= 3) return "Below Average";
	return "Weak";
}

/** 0 (just bred) .. 1 (rested 3 days, or never bred). */
export function restFactor(now, lastBred) {
	if (typeof lastBred !== "number") return 1;
	return Math.max(0, Math.min(1, (now - lastBred) / REST_TICKS));
}

/** Days of rest still needed (rounded up to half days). */
export function restDaysLeft(now, lastBred) {
	const left = (1 - restFactor(now, lastBred)) * 3;
	return Math.ceil(left * 2) / 2;
}

/**
 * A puppy's genes from its parents' genes. Each gene comes from one parent at random, then:
 *  - over-bred parents (rest < 1): with chance STRAIN_CHANCE × (1 − rest) the gene is
 *    horrible — 1 to 3 below the weaker parent;
 *  - otherwise a small mutation: −1 (more likely on high genes, so champions regress),
 *    +1 (less likely the higher the gene), +2 (0.15%) or +3 (0.01%).
 * Returns { genes, notes: [{ gene, kind: "mutation" | "strain", delta }] }.
 */
export function inherit(a, b, rest = 1, rand = Math.random) {
	const strain = 1 - Math.max(0, Math.min(1, rest));
	const genes = {};
	const notes = [];
	for (const g of GENES) {
		const base = rand() < 0.5 ? a[g] : b[g];
		const low = Math.min(a[g], b[g]);
		let v;
		if (strain > 0 && rand() < STRAIN_CHANCE * strain) {
			v = Math.max(1, low - 1 - Math.floor(rand() * 3));
			notes.push({ gene: g, kind: "strain", delta: v - base });
		} else {
			const up3 = 0.0001;
			const up2 = 0.0015;
			const up1 = (0.08 * (10 - base)) / 9;
			const down1 = 0.08 + 0.02 * Math.max(0, base - 5);
			const r = rand();
			v = base;
			if (r < up3) v += 3;
			else if (r < up3 + up2) v += 2;
			else if (r < up3 + up2 + up1) v += 1;
			else if (r < up3 + up2 + up1 + down1) v -= 1;
			v = clampGene(v);
			if (v !== base) notes.push({ gene: g, kind: "mutation", delta: v - base });
		}
		genes[g] = v;
	}
	return { genes, notes };
}

/**
 * What two wolves' puppies are likely to get, without promises: per gene, the classes of the
 * usual range (weaker parent − 1 .. stronger parent + 1) and of the parents themselves.
 * With rest < 1 the low end drops: strained puppies are weaker than both parents.
 */
export function forecast(a, b, rest = 1) {
	const strain = 1 - Math.max(0, Math.min(1, rest));
	return GENES.map((g) => {
		const low = Math.min(a[g], b[g]);
		const high = Math.max(a[g], b[g]);
		const likelyLow = strain > 0.3 ? Math.max(1, low - 2) : low;
		const likelyHigh = strain > 0.3 ? low : high;
		return {
			gene: g,
			likely: rangeText(likelyLow, likelyHigh),
			possible: rangeText(Math.max(1, (strain > 0 ? low - 3 : low - 1)), Math.min(10, high + 1))
		};
	});
}

function rangeText(lo, hi) {
	const a = classify(lo);
	const b = classify(hi);
	return a === b ? a : `${a} to ${b}`;
}

export function roman(n) {
	/** @type {[number, string][]} */
	const table = [
		[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"],
		[50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]
	];
	let out = "";
	let v = Math.max(1, Math.floor(n));
	for (const [value, sym] of table) {
		while (v >= value) {
			out += sym;
			v -= value;
		}
	}
	return out;
}

/** Short stable code from a string (FNV-1a), as upper-case hex. */
export function hashCode(text, digits = 8) {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	let h2 = h ^ 0x5bd1e995;
	for (let i = text.length - 1; i >= 0; i--) {
		h2 ^= text.charCodeAt(i);
		h2 = Math.imul(h2, 0x01000193) >>> 0;
	}
	return ((h >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0")).slice(0, digits).toUpperCase();
}
