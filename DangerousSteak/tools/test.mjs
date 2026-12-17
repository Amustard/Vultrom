// Tests for the Dangerous Steak addon. Run from anywhere: node DangerousSteak/tools/test.mjs
// 1. Pack consistency: items, recipes, textures, trades, the Kennel Table, the Animal Keeper,
//    wolf.json properties, events and gene groups.
// 2. Pure rules: brawl.js, genetics.js, reports.js.
// 3. All scripts together against a mock of @minecraft/server 2.x. Wolf events run from
//    wolf.json itself (set_property, component groups, sequences, property filters).
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = new URL("..", import.meta.url).pathname;
const BP = join(ROOT, "DangerousSteak_BP");
const RP = join(ROOT, "DangerousSteak_RP");
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
let failures = 0;
async function check(name, fn) {
	try {
		await fn();
		console.log(`ok   ${name}`);
	} catch (err) {
		failures++;
		console.log(`FAIL ${name}\n     ${String(err.stack ?? err).split("\n").slice(0, 5).join("\n     ")}`);
	}
}

const COLORS = ["white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray", "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black"];
const REPORTS = ["novice", "apprentice", "journeyman", "expert", "master"].map((k) => `dogfight:${k}_report`);
const PRICES = [2, 5, 10, 16, 24];
const WOLF = json(join(BP, "entities/wolf.json"))["minecraft:entity"];
const LANG = readFileSync(join(RP, "texts/en_US.lang"), "utf8");
const genetics = await import(pathToFileURL(join(BP, "scripts/genetics.js")));
const { GENES, VITALITY_HEALTH, AGILITY_SPEED, RESILIENCE_KNOCKBACK, STRENGTH_DAMAGE } = genetics;

// ---------- 1. pack consistency ----------
await check("every item has an atlas entry and a texture; crafted ones have a recipe", () => {
	const atlas = json(join(RP, "textures/item_texture.json")).texture_data;
	const items = readdirSync(join(BP, "items"));
	assert.equal(items.length, 16 + 1 + 1 + 5);
	for (const file of items) {
		const it = json(join(BP, "items", file))["minecraft:item"];
		const id = it.description.identifier;
		const tex = it.components["minecraft:icon"].textures.default;
		assert.ok(atlas[tex], `${id}: no atlas entry ${tex}`);
		const path = atlas[tex].textures;
		const vanilla = path === "textures/items/book_written";
		assert.ok(vanilla || existsSync(join(RP, path + ".png")), `${id}: missing ${path}.png`);
		if (REPORTS.includes(id)) {
			assert.ok(!existsSync(join(BP, "recipes", file)), `${id} is sold, not crafted`);
			assert.equal(it.components["minecraft:max_stack_size"], 1);
			assert.match(it.components["minecraft:display_name"].value, /^(Novice|Apprentice|Journeyman|Expert|Master) Report$/);
		} else {
			const recipe = json(join(BP, "recipes", file))["minecraft:recipe_shaped"];
			assert.equal(recipe.result.item, id);
		}
	}
});

await check("recipes: collars, steak, Battle Horn, Kennel Table", () => {
	for (const c of COLORS) {
		const r = json(join(BP, `recipes/${c}_collar.json`))["minecraft:recipe_shaped"];
		assert.deepEqual(r.pattern, ["SSS", "SDS", "SSS"]);
		assert.equal(r.key.S.item, "minecraft:string");
		assert.equal(r.key.D.item, `minecraft:${c}_dye`);
	}
	const steak = json(join(BP, "recipes/dangerous_steak.json"))["minecraft:recipe_shaped"];
	assert.deepEqual(steak.pattern, ["RRR", "RSR", "RRR"]);
	assert.equal(steak.key.R.item, "minecraft:rotten_flesh");
	assert.equal(steak.key.S.item, "minecraft:cooked_beef");
	for (const name of ["battle_horn", "kennel_table"]) {
		const r = json(join(BP, `recipes/${name}.json`))["minecraft:recipe_shaped"];
		const used = new Set(r.pattern.join("").replace(/ /g, ""));
		assert.deepEqual([...used].sort(), Object.keys(r.key).sort(), `${name}: key and pattern agree`);
		assert.equal(r.result.item, `dogfight:${name}`);
	}
	const table = json(join(BP, "recipes/kennel_table.json"))["minecraft:recipe_shaped"];
	assert.equal(table.key.K.item, "minecraft:book");
	assert.equal(table.key.B.item, "minecraft:bone");
	assert.equal(table.key.P.tag, "minecraft:planks");
});

await check("Kennel Table: textures, geometry, rotations, name", () => {
	const block = json(join(BP, "blocks/kennel_table.json"))["minecraft:block"];
	const terrain = json(join(RP, "textures/terrain_texture.json")).texture_data;
	for (const inst of Object.values(block.components["minecraft:material_instances"])) {
		assert.ok(terrain[inst.texture], `no terrain entry ${inst.texture}`);
		assert.ok(existsSync(join(RP, terrain[inst.texture].textures + ".png")));
	}
	const geo = json(join(RP, "models/blocks/kennel_table.geo.json"))["minecraft:geometry"][0];
	assert.equal(geo.description.identifier, block.components["minecraft:geometry"]);
	const faces = new Set(geo.bones.flatMap((b) => b.cubes.flatMap((c) => Object.values(c.uv).map((f) => f.material_instance))));
	for (const f of ["front", "back", "up", "down"]) assert.ok(faces.has(f), `geometry face ${f}`);
	assert.equal(block.permutations.length, 4);
	assert.match(LANG, /^tile\.dogfight:kennel_table\.name=Kennel Table$/m);
});

await check("Animal Keeper: trades sell every report at its level and price", () => {
	const keeper = json(join(BP, "entities/animal_keeper.json"))["minecraft:entity"];
	assert.equal(keeper.description.runtime_identifier, "minecraft:villager_v2");
	const text = JSON.stringify(keeper);
	assert.ok(text.includes("trading/animal_keeper_trades.json"));
	const tiers = json(join(BP, "trading/animal_keeper_trades.json")).tiers;
	assert.equal(tiers.length, 5);
	const prices = [];
	const known = new Set(readdirSync(join(BP, "items")).map((f) => `dogfight:${f.replace(".json", "")}`));
	tiers.forEach((tier, i) => {
		const trades = tier.groups.flatMap((g) => g.trades);
		const report = trades.find((t) => t.gives[0].item === REPORTS[i]);
		assert.ok(report, `tier ${i + 1} sells ${REPORTS[i]}`);
		assert.equal(report.wants.length, 1);
		assert.equal(report.wants[0].item, "minecraft:emerald");
		prices.push(report.wants[0].quantity);
		for (const t of trades) for (const it of [...t.wants, ...t.gives]) {
			if (it.item.startsWith("dogfight:")) assert.ok(known.has(it.item), `unknown item ${it.item}`);
		}
		for (const g of tier.groups) assert.ok(g.num_to_select <= g.trades.length);
	});
	assert.ok(prices.every((x, i) => i === 0 || x > prices[i - 1]), `higher reports cost more: ${prices}`);
	if (prices.join() !== PRICES.join()) console.log(`     note: report prices changed to ${prices} (initial ${PRICES})`);
	const all = JSON.stringify(tiers);
	for (const want of ["minecraft:bone", "minecraft:lead", "minecraft:wolf_armor", "_collar"]) assert.ok(all.includes(want), `secondary trade ${want}`);
});

await check("Animal Keeper: client entity, geometry UVs inside the 64×64 texture", () => {
	const client = json(join(RP, "entity/animal_keeper.entity.json"))["minecraft:client_entity"].description;
	assert.ok(existsSync(join(RP, client.textures.default + ".png")));
	const geo = json(join(RP, "models/entity/animal_keeper.geo.json"))["minecraft:geometry"][0];
	assert.equal(geo.description.identifier, client.geometry.default);
	const { texture_width: tw, texture_height: th } = geo.description;
	assert.deepEqual([tw, th], [64, 64]);
	for (const bone of geo.bones) for (const c of bone.cubes ?? []) {
		const [u, v] = c.uv;
		const [x, y, z] = c.size.map(Math.ceil);
		assert.ok(u + 2 * (x + z) <= tw && v + y + z <= th, `${bone.name}: cube UV out of texture`);
	}
	const rc = json(join(RP, "render_controllers/animal_keeper.render_controllers.json"));
	assert.ok(rc.render_controllers[client.render_controllers[0]]);
	assert.match(LANG, /^entity\.dogfight:animal_keeper\.name=Animal Keeper$/m);
});

function* filtersIn(node) {
	if (Array.isArray(node)) for (const n of node) yield* filtersIn(n);
	else if (node && typeof node === "object") {
		if (typeof node.test === "string") yield node;
		for (const v of Object.values(node)) yield* filtersIn(v);
	}
}
function* eventSteps(ev) {
	yield ev;
	for (const s of ev.sequence ?? []) yield* eventSteps(s);
	for (const r of ev.randomize ?? []) yield* eventSteps(r);
}

await check("wolf.json: properties, events and component groups all exist", () => {
	const props = WOLF.description.properties;
	assert.ok(Object.keys(props).length <= 32, "at most 32 entity properties");
	for (const f of filtersIn(WOLF)) {
		if (f.test.endsWith("_property")) assert.ok(props[f.domain], `undeclared ${f.domain}`);
	}
	for (const [name, ev] of Object.entries(WOLF.events)) {
		for (const step of eventSteps(ev)) {
			for (const key of Object.keys(step.set_property ?? {})) assert.ok(props[key], `${name}: undeclared ${key}`);
			for (const g of [...(step.add?.component_groups ?? []), ...(step.remove?.component_groups ?? [])]) {
				assert.ok(WOLF.component_groups[g], `${name}: no group ${g}`);
			}
			if (step.trigger) assert.ok(WOLF.events[typeof step.trigger === "string" ? step.trigger : step.trigger.event], `${name}: no event ${step.trigger}`);
		}
	}
});

await check("wolf.json: feed and collar interactions come first and are owner-only", () => {
	const list = WOLF.component_groups["minecraft:wolf_armorable"]["minecraft:interact"].interactions;
	const ours = list.slice(0, 17);
	assert.equal(ours[0].on_interact.event, "dogfight:fed_dangerous_steak");
	COLORS.forEach((c, i) => assert.equal(ours[i + 1].on_interact.event, `dogfight:collar_${c}`));
	for (const it of ours) {
		const f = it.on_interact.filters.all_of;
		assert.ok(f.some((x) => x.test === "is_owner" && x.value === true));
		assert.equal(it.use_item, true);
		assert.ok(WOLF.events[it.on_interact.event], `no event ${it.on_interact.event}`);
	}
	const exams = list.slice(17, 22);
	assert.deepEqual(exams.map((x) => x.on_interact.filters.all_of[1].value), REPORTS, "an Examine button for each report");
	for (const x of exams) {
		assert.equal(x.use_item, false, "the report isn't used up by the click");
		assert.equal(x.on_interact.event, "dogfight:examine_request");
		assert.ok(WOLF.events["dogfight:examine_request"]);
	}
	assert.match(LANG, /^action\.interact\.dogfight\.examine=Examine$/m);
	assert.equal(list.length, 25, "vanilla armor interactions kept");
});

await check("wolf.json: gene groups match genetics.js", () => {
	const g = WOLF.component_groups;
	for (let n = 1; n <= 10; n++) {
		assert.equal(g[`dogfight:vitality_${n}`]["minecraft:health"].max, VITALITY_HEALTH[n - 1]);
		assert.equal(g[`dogfight:agility_${n}`]["minecraft:movement"].value, AGILITY_SPEED[n - 1]);
		assert.equal(g[`dogfight:resilience_${n}`]["minecraft:knockback_resistance"].value, RESILIENCE_KNOCKBACK[n - 1]);
	}
	assert.equal(g["dogfight:agility_0"]["minecraft:movement"].value, 0.3, "no gene: vanilla speed");
	assert.equal(g["dogfight:hold"]["minecraft:movement"].value, 0);
	for (const gene of GENES) assert.deepEqual(WOLF.description.properties[`dogfight:${gene}`].range, [0, 10]);
	const seq = WOLF.events["dogfight:apply_genes"].sequence;
	assert.equal(seq.at(-1).add.component_groups[0], "dogfight:hold", "battle stay wins over agility");
});

await check("wolf.json: fights skip sitting dogs; dogs in a fight or battle stay don't teleport", () => {
	const text = JSON.stringify(WOLF);
	assert.ok(text.includes('"domain":"dogfight:hold"'));
	assert.ok(text.includes('"domain":"dogfight:released"'));
	const tp = JSON.stringify(WOLF.components["minecraft:behavior.teleport_to_owner"] ?? WOLF.component_groups["minecraft:wolf_tame"]?.["minecraft:behavior.teleport_to_owner"] ?? text);
	assert.ok(tp.includes("dogfight:state") && tp.includes("dogfight:hold"));
});

await check("RP: the sitting pose follows battle stay and release", () => {
	const ac = json(join(RP, "animation_controllers/wolf_sitting.animation_controllers.json"));
	const text = JSON.stringify(ac);
	assert.ok(text.includes("controller.animation.wolf.sitting"));
	assert.ok(text.includes("dogfight:hold") && text.includes("dogfight:released"));
	const sounds = json(join(RP, "sounds.json"));
	assert.ok(JSON.stringify(sounds).includes("dogfight:animal_keeper"));
});

// ---------- 2. pure rules ----------
const brawl = await import(pathToFileURL(join(BP, "scripts/brawl.js")));
const { plan, isEnemy, teamFor, ENRAGED, FIGHTING, CALM, RAGE_TICKS } = brawl;
const dog = (id, state, extra = {}) => ({ id, state, sitting: false, team: 0, rageUntil: 1000, pos: { x: 0, y: 0, z: 0 }, ...extra });

await check("brawl: teams", () => {
	assert.equal(isEnemy(0, 0), true);
	assert.equal(isEnemy(0, 5), true);
	assert.equal(isEnemy(3, 3), false);
	assert.equal(isEnemy(3, 4), true);
	assert.equal(teamFor(0, 11), 0, "no Collar → no team, whatever the collar color");
	assert.equal(teamFor(15, 11), 12, "collared team follows a re-dyed collar");
});

await check("brawl: two enraged dogs start fighting; a lone one shows skulls", () => {
	assert.deepEqual(plan([dog("a", ENRAGED)], 0), { expire: [], start: [], end: [], skulls: ["a"] });
	const r = plan([dog("a", ENRAGED), dog("b", ENRAGED, { pos: { x: 10, y: 0, z: 0 } })], 0);
	assert.deepEqual(r.start.sort(), ["a", "b"]);
	assert.deepEqual(r.skulls, []);
});

await check("brawl: sitting dogs wait, far dogs wait, teammates never fight", () => {
	assert.deepEqual(plan([dog("a", ENRAGED, { sitting: true }), dog("b", ENRAGED)], 0).start, []);
	assert.deepEqual(plan([dog("a", ENRAGED), dog("b", ENRAGED, { pos: { x: 30, y: 0, z: 0 } })], 0).start, []);
	assert.deepEqual(plan([dog("a", ENRAGED, { team: 15 }), dog("b", ENRAGED, { team: 15 })], 0).start, []);
});

await check("brawl: rage times out", () => {
	const r = plan([dog("a", ENRAGED, { rageUntil: 100 }), dog("b", ENRAGED, { rageUntil: 100, sitting: true })], 100);
	assert.deepEqual(r.expire.sort(), ["a", "b"]);
	assert.deepEqual(r.start, []);
});

await check("brawl: an enraged dog joins a fight against the enemy team, not its own", () => {
	const dogs = [dog("red1", FIGHTING, { team: 15 }), dog("blue1", FIGHTING, { team: 12 }), dog("red2", ENRAGED, { team: 15 })];
	assert.deepEqual(plan(dogs, 0).start, ["red2"]);
});

await check("brawl: fight ends when no enemy is left (teammates don't count)", () => {
	const r = plan([dog("red1", FIGHTING, { team: 15 }), dog("red2", FIGHTING, { team: 15 })], 0);
	assert.deepEqual(r.end.sort(), ["red1", "red2"]);
	assert.deepEqual(plan([dog("a", FIGHTING), dog("b", FIGHTING)], 0).end, []);
});

// Seeded random numbers so the statistics below are the same on every run.
function seeded(seed) {
	let s = seed >>> 0;
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		return s / 2 ** 32;
	};
}
const genesOf = (v) => Object.fromEntries(GENES.map((g) => [g, v]));

await check("genetics: natural wolves are balanced; strong genes are exponentially rare", () => {
	const rand = seeded(1);
	const counts = Array(11).fill(0);
	const N = 200000;
	for (let i = 0; i < N; i++) for (const v of Object.values(genetics.rollNatural(rand))) counts[v]++;
	const total = N * GENES.length;
	const p = (v) => counts[v] / total;
	const mean = counts.reduce((s, c, v) => s + c * v, 0) / total;
	assert.ok(mean > 4 && mean < 5, `mean ${mean}`);
	assert.ok(p(4) + p(5) > 0.35, "average is most common");
	for (let v = 7; v < 10; v++) assert.ok(p(v + 1) < p(v) / 2, `${v + 1} is much rarer than ${v}`);
	assert.ok(p(8) + p(9) + p(10) < 0.06, "Strong or better: about 1 gene in 20");
	assert.ok(p(10) < 0.005 && p(10) > 0.001, `p(10) = ${p(10)}`);
	const allTens = p(10) ** 5;
	assert.ok(allTens < 1e-11, "a natural all-Exceptional wolf essentially never happens");
});

await check("genetics: classes", () => {
	const want = { 1: "Weak", 2: "Weak", 3: "Below Average", 4: "Average", 5: "Average", 6: "Above Average", 7: "Above Average", 8: "Strong", 9: "Strong", 10: "Exceptional" };
	for (const [v, c] of Object.entries(want)) assert.equal(genetics.classify(+v), c);
	assert.deepEqual(genetics.CLASSES, ["Weak", "Below Average", "Average", "Above Average", "Strong", "Exceptional"]);
	assert.equal(STRENGTH_DAMAGE[4], 1, "an Average bite is the vanilla bite");
	assert.equal(VITALITY_HEALTH[4], 40, "Average health is vanilla tamed health");
});

await check("genetics: rested breeding takes each gene from a parent with small, rare mutations", () => {
	const rand = seeded(2);
	const a = { strength: 3, vitality: 7, agility: 5, endurance: 4, resilience: 6 };
	const b = { strength: 6, vitality: 4, agility: 5, endurance: 8, resilience: 6 };
	let near = 0;
	let changed = 0;
	let big = 0;
	const N = 50000;
	for (let i = 0; i < N; i++) {
		const { genes, notes } = genetics.inherit(a, b, 1, rand);
		for (const g of GENES) {
			if (genes[g] === a[g] || genes[g] === b[g]) near++;
			assert.ok(genes[g] >= Math.min(a[g], b[g]) - 1 && genes[g] <= Math.max(a[g], b[g]) + 3);
		}
		changed += notes.length;
		big += notes.filter((n) => n.delta >= 2).length;
		assert.ok(notes.every((n) => n.kind === "mutation"));
	}
	assert.ok(near / (N * 5) > 0.8, "mostly a parent's value");
	const rate = changed / (N * 5);
	assert.ok(rate > 0.1 && rate < 0.25, `mutation rate ${rate}`);
	assert.ok(big / (N * 5) < 0.003, `big mutations ${big}`);
});

await check("genetics: champions regress, so bred wolves don't run away", () => {
	const rand = seeded(3);
	let sum = 0;
	const N = 20000;
	for (let i = 0; i < N; i++) sum += genetics.inherit(genesOf(10), genesOf(10), 1, rand).genes.strength;
	assert.ok(sum / N < 9.95, "10×10 puppies average under 10");
	let sum5 = 0;
	for (let i = 0; i < N; i++) sum5 += genetics.inherit(genesOf(5), genesOf(5), 1, rand).genes.strength;
	assert.ok(Math.abs(sum5 / N - 5) < 0.1, `average parents give average puppies (${sum5 / N})`);
});

await check("genetics: breeding again right away almost always gives a worse puppy; 3 days restores the odds", () => {
	const rand = seeded(4);
	const a = genesOf(7);
	const b = genesOf(6);
	let worse = 0;
	const N = 5000;
	for (let i = 0; i < N; i++) {
		const { genes } = genetics.inherit(a, b, genetics.restFactor(1000, 1000 - 6000), rand);
		const total = GENES.reduce((s, g) => s + genes[g], 0);
		if (total < 30) worse++;
	}
	assert.ok(worse / N > 0.97, `worse than both parents: ${worse / N}`);
	assert.equal(genetics.restFactor(100000, 100000 - 3 * 24000), 1);
	assert.equal(genetics.restFactor(5, undefined), 1, "never bred");
	assert.equal(genetics.restDaysLeft(24000, 0), 2);
	assert.equal(genetics.restDaysLeft(72000, 0), 0);
});

await check("genetics: forecast, roman numerals, seal hash", () => {
	const f = genetics.forecast(genesOf(8), genesOf(5), 1);
	assert.equal(f.length, 5);
	assert.equal(f[0].likely, "Average to Strong");
	assert.equal(genetics.forecast(genesOf(8), genesOf(5), 0)[0].likely, "Below Average to Average", "tired parents: lower forecast");
	assert.deepEqual([1, 3, 4, 9, 14, 40].map(genetics.roman), ["I", "III", "IV", "IX", "XIV", "XL"]);
	assert.equal(genetics.hashCode("abc"), genetics.hashCode("abc"));
	assert.notEqual(genetics.hashCode("abc"), genetics.hashCode("abd"));
	assert.match(genetics.hashCode("x", 8), /^[0-9A-F]{8}$/);
});

const reports = await import(pathToFileURL(join(BP, "scripts/reports.js")));
const LONG = "Sir Barksalot the Magnificent!"; // 30 characters, the longest anvil name
const reportWolf = (name, extra = {}) => ({
	name,
	reg: "W-1A2B3",
	gen: 4,
	genes: { strength: 10, vitality: 8, agility: 6, endurance: 3, resilience: 1 },
	health: 31,
	maxHealth: 46,
	baby: false,
	collarColor: 14,
	team: 15,
	state: 1,
	fatigued: false,
	lineage: {
		parents: [{ name: LONG, reg: "W-AAAAA", gen: 3 }, { name: LONG, reg: "W-BBBBB", gen: 2 }],
		grandparents: [1, 2, 3, 4].map((i) => ({ name: LONG, reg: `W-0000${i}` }))
	},
	mutations: GENES.map((g, i) => ({ gene: g, kind: i % 2 ? "strain" : "mutation", delta: i % 2 ? -3 : 2, gen: 4 })),
	restDays: 1.5,
	rest: 0.5,
	...extra
});

await check("reports: every kind fits a Bedrock book (16-char title, 256-char pages) and carries the seal", () => {
	const keeper = { name: "Bartholomew Wolfwhistle Jr.", code: "AK-1F2E" };
	const meta = { seal: "ABCD-1234", day: 1234 };
	for (const id of REPORTS) {
		const n = reports.REPORT_KINDS[id].wolves;
		const wolves = n === 2 ? [reportWolf(LONG), reportWolf(LONG + "2")] : [reportWolf(LONG)];
		const r = reports.buildReport(id, wolves, keeper, meta);
		assert.ok(r.title.length <= 16, `${id}: title ${r.title}`);
		assert.ok(r.pages.length >= 2 && r.pages.length <= 50);
		r.pages.forEach((p, i) => assert.ok(p.length <= 256, `${id} page ${i + 1} is ${p.length} chars:\n${p}`));
		const last = r.pages.at(-1);
		assert.ok(last.includes(keeper.name) && last.includes("ABCD-1234") && last.includes("Day 1234"));
		assert.ok(r.lore.some((l) => l.includes("ABCD-1234")) && r.lore.some((l) => l.includes(keeper.name)));
		assert.ok(r.lore.every((l) => l.length <= 100));
	}
});

await check("reports: content by level", () => {
	const keeper = { name: "Hob", code: "AK-0001" };
	const meta = { seal: "0000-0000", day: 1 };
	const text = (id, wolves) => reports.buildReport(id, wolves, keeper, meta).pages.join("\n");
	const w = reportWolf("Fenrir");
	const novice = text(REPORTS[0], [w]);
	assert.match(novice, /Fenrir/);
	assert.match(novice, /Condition: Wounded/);
	assert.match(novice, /Red \(Red team\)/);
	assert.doesNotMatch(novice, /Strength/, "novice: health only");
	const apprentice = text(REPORTS[1], [w]);
	assert.match(apprentice, /Strength: Exceptional/);
	assert.doesNotMatch(apprentice, /Endurance/, "apprentice: physical traits only");
	const journeyman = text(REPORTS[2], [w]);
	assert.match(journeyman, /Generation: IV/);
	for (const c of ["Strength: Exceptional", "Vitality: Strong", "Agility: Above Average", "Endurance: Below Average", "Resilience: Weak"]) assert.ok(journeyman.includes(c), c);
	assert.doesNotMatch(journeyman, /\b[0-9]+\/10\b/, "classes, not numbers");
	const expert = text(REPORTS[3], [w]);
	assert.match(expert, /Parents/);
	assert.match(expert, /W-AAAAA/);
	assert.match(expert, /Grandparents/);
	assert.match(expert, /Mutations/);
	assert.match(expert, /strained/);
	assert.match(expert, /bred again too soon/);
	const master = text(REPORTS[4], [w, reportWolf("Luna", { rest: 1, restDays: 0 })]);
	assert.match(master, /Fenrir/);
	assert.match(master, /Luna/);
	assert.match(master, /Likely in a puppy/);
	assert.match(master, /Rest them first/);
	assert.match(master, /Nothing here is certain/);
});

// ---------- 3. all scripts against a mock @minecraft/server 2.x ----------
const sandbox = mkdtempSync(join(tmpdir(), "dogfight-"));
cpSync(join(BP, "scripts"), join(sandbox, "scripts"), { recursive: true });
mkdirSync(join(sandbox, "node_modules/@minecraft/server"), { recursive: true });
writeFileSync(
	join(sandbox, "node_modules/@minecraft/server/package.json"),
	JSON.stringify({ name: "@minecraft/server", type: "module", main: "index.js" })
);
writeFileSync(
	join(sandbox, "node_modules/@minecraft/server/index.js"),
	"export const { world, system, ItemStack } = globalThis.__mock;"
);

const subs = {};
const signal = (name) => ({ subscribe: (cb) => (subs[name] ??= []).push(cb) });
const emit = (name, ev) => (subs[name] ?? []).forEach((cb) => cb(ev));
const intervals = [];
const timeouts = [];
const runQueue = [];
const BASE_TIME = 5000;
const sys = { currentTick: 0 };
const log = { particles: [], sounds: [], actionbars: [], drops: [] };
const worldDyn = {};

function propMatches(entity, f) {
	const v = entity.props[f.domain];
	const want = f.value ?? true;
	const op = f.operator ?? "==";
	if (f.test === "int_property" || f.test === "bool_property" || f.test === "enum_property") {
		if (op === "==" || op === "equals") return v === want;
		if (op === "!=" || op === "not") return v !== want;
	}
	throw new Error(`mock can't evaluate filter ${JSON.stringify(f)}`);
}
function filterMatches(entity, f) {
	if (!f) return true;
	if (f.all_of) return f.all_of.every((x) => filterMatches(entity, x));
	if (f.any_of) return f.any_of.some((x) => filterMatches(entity, x));
	if (f.none_of) return !f.none_of.some((x) => filterMatches(entity, x));
	if (Array.isArray(f)) return f.every((x) => filterMatches(entity, x));
	return propMatches(entity, f);
}

class Container {
	constructor(size = 36) {
		this.size = size;
		this.slots = Array(size).fill(undefined);
	}
	getItem(i) {
		return this.slots[i];
	}
	setItem(i, s) {
		this.slots[i] = s;
	}
	addItem(s) {
		const i = this.slots.findIndex((x) => !x);
		if (i < 0) return s;
		this.slots[i] = s;
		return undefined;
	}
}

class ItemStack {
	constructor(typeId, amount = 1) {
		this.typeId = typeId.includes(":") ? typeId : `minecraft:${typeId}`;
		this.amount = amount;
		this.lore = [];
		if (this.typeId === "minecraft:written_book" || this.typeId === "minecraft:writable_book") {
			this.book = {
				pages: [],
				setContents: (pages) => {
					assert.ok(pages.length <= 50, "book has at most 50 pages");
					for (const p of pages) assert.ok(typeof p === "string" && p.length <= 256, `page over 256 chars: ${p.length}`);
					this.book.pages = pages;
				},
				signBook: (title, author) => {
					assert.ok(title.length <= 16, `title over 16 chars: ${title}`);
					this.book.title = title;
					this.book.author = author;
				}
			};
		}
	}
	getComponent(id) {
		return id === "minecraft:book" ? this.book : undefined;
	}
	setLore(lore) {
		this.lore = lore;
	}
}

class Entity {
	static next = 1;
	constructor(dimension, typeId, location) {
		this.id = String(-Entity.next++);
		this.typeId = typeId;
		this.dimension = dimension;
		this.location = { ...location };
		this.props = {};
		this.dyn = {};
		this.tags = new Set();
		this.components = {};
		this.effects = {};
		this.alive = true;
		this.nameTag = "";
		this.rotation = { x: 0, y: 0 };
	}
	get isValid() {
		return this.alive;
	}
	getProperty(k) {
		return this.props[k];
	}
	setProperty(k, v) {
		assert.ok(k in this.props, `setProperty ${k}`);
		this.props[k] = v;
	}
	getDynamicProperty(k) {
		return this.dyn[k];
	}
	setDynamicProperty(k, v) {
		if (v === undefined) delete this.dyn[k];
		else this.dyn[k] = v;
	}
	addTag(t) {
		this.tags.add(t);
	}
	removeTag(t) {
		this.tags.delete(t);
	}
	getComponent(id) {
		return this.components[id];
	}
	addEffect(id, duration, opts) {
		this.effects[id] = { duration, ...opts };
	}
	getEffect(id) {
		return this.effects[id];
	}
	getRotation() {
		return this.rotation;
	}
	setRotation(r) {
		this.rotation = r;
	}
	teleport(loc, opts) {
		this.location = { ...loc };
		this.facing = opts?.facingLocation;
	}
	remove() {
		this.alive = false;
	}
	get isOnGround() {
		return true;
	}
	applyImpulse(v) {
		(this.impulses ??= []).push(v);
	}
	applyKnockback(h, v) {
		(this.knockbacks ??= []).push([h, v]);
	}
	applyDamage(amount, opts = {}) {
		const health = this.components["minecraft:health"];
		if (!health || !this.alive) return false;
		const ev = { damage: amount, cancel: false, damageSource: { cause: opts.cause, damagingEntity: opts.damagingEntity }, hurtEntity: this };
		emit("entityHurt", ev);
		if (ev.cancel || ev.damage <= 0) return false;
		if (this.refuseAttacksFrom === opts.damagingEntity) return false;
		health.currentValue -= ev.damage;
		(this.hurts ??= []).push(ev.damage);
		if (health.currentValue <= 0) this.alive = false;
		return true;
	}
	triggerEvent() {}
}

class Wolf extends Entity {
	constructor(dimension, x, { tamed = false, baby = false, variant = 0 } = {}) {
		super(dimension, "minecraft:wolf", { x, y: 64, z: 0 });
		this.props = Object.fromEntries(Object.entries(WOLF.description.properties).map(([k, v]) => [k, v.default]));
		this.groups = new Set();
		this.components["minecraft:color"] = { value: 14 };
		this.components["minecraft:variant"] = { value: variant };
		this.components["minecraft:leashable"] = { leashHolderEntityId: undefined };
		const wolf = this;
		this.components["minecraft:health"] = {
			currentValue: 40,
			get effectiveMax() {
				const g = [...wolf.groups].find((n) => n.startsWith("dogfight:vitality_"));
				return g ? WOLF.component_groups[g]["minecraft:health"].max : 40;
			},
			setCurrentValue(v) {
				this.currentValue = v;
			}
		};
		if (tamed) this.tame();
		if (baby) this.components["minecraft:is_baby"] = {};
	}
	tame() {
		this.components["minecraft:is_tamed"] = {};
		this.props["minecraft:has_increased_max_health"] = true;
	}
	get speed() {
		const g = ["dogfight:hold", ...[...this.groups].filter((n) => n.startsWith("dogfight:agility_"))].find((n) => this.groups.has(n));
		return g ? WOLF.component_groups[g]["minecraft:movement"].value : 0.3;
	}
	runStep(step) {
		if (step.filters && !filterMatches(this, step.filters)) return;
		for (const g of step.remove?.component_groups ?? []) this.groups.delete(g);
		for (const g of step.add?.component_groups ?? []) this.groups.add(g);
		Object.assign(this.props, step.set_property ?? {});
		for (const s of step.sequence ?? []) this.runStep(s);
		if (step.trigger) this.triggerEvent(typeof step.trigger === "string" ? step.trigger : step.trigger.event, true);
	}
	triggerEvent(id, nested = false) {
		const ev = WOLF.events[id];
		assert.ok(ev, `wolf.json has no event ${id}`);
		this.runStep(ev);
		if (!nested) emit("dataDrivenEntityTrigger", { entity: this, eventId: id });
	}
	// What wolf.json's owner-only interactions and sitting sensor do in game.
	interact(player, item) {
		const ev = { player, target: this, itemStack: item ? new ItemStack(item) : undefined, cancel: false };
		emit("beforeInteract", ev);
		if (ev.cancel) return false;
		const owner = player.owns.has(this);
		if (item === "dogfight:dangerous_steak" && owner && this.props["dogfight:state"] !== 2) this.triggerEvent("dogfight:fed_dangerous_steak");
		else if (item?.endsWith("_collar") && owner && this.props["dogfight:state"] !== 2) this.triggerEvent(`dogfight:${item.split(":")[1].replace("_collar", "")}_collar`.replace(/^dogfight:(.*)_collar$/, "dogfight:collar_$1"));
		else if (!item && owner) this.sit(!this.props["dogfight:sitting"]);
		emit("afterInteract", { player, target: this, beforeItemStack: ev.itemStack, itemStack: undefined });
		return true;
	}
	sit(on) {
		this.triggerEvent(on ? "dogfight:sat_down" : "dogfight:stood_up");
	}
}

class Player extends Entity {
	constructor(dimension, x, name) {
		super(dimension, "minecraft:player", { x, y: 64, z: 3 });
		this.name = name;
		this.owns = new Set();
		this.inventory = new Container();
		this.components["minecraft:inventory"] = { container: this.inventory };
		this.onScreenDisplay = { setActionBar: (t) => log.actionbars.push([this.name, t]) };
		this.cooldowns = {};
		this.selectedSlotIndex = 0;
	}
	startItemCooldown(cat, ticks) {
		this.cooldowns[cat] = ticks;
	}
	adopt(...wolves) {
		for (const w of wolves) {
			w.tame();
			this.owns.add(w);
		}
		return wolves;
	}
	leash(...wolves) {
		for (const w of wolves) Object.assign(w.components["minecraft:leashable"], { isLeashed: true, leashHolder: this, leashHolderEntityId: this.id });
	}
	blow() {
		emit("itemUse", { source: this, itemStack: new ItemStack("dogfight:battle_horn") });
	}
	lastBar() {
		return log.actionbars.filter(([n]) => n === this.name).at(-1)?.[1] ?? "";
	}
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
class Dimension {
	constructor(id) {
		this.id = id;
		this.entities = [];
		this.blocks = new Map();
	}
	add(e) {
		this.entities.push(e);
		return e;
	}
	getEntities({ type, tags = [], location, maxDistance, closest } = {}) {
		let list = this.entities.filter((e) => e.alive && (!type || e.typeId === type) && tags.every((t) => e.tags.has(t)));
		if (location && maxDistance !== undefined) list = list.filter((e) => dist(e.location, location) <= maxDistance);
		if (location) list.sort((a, b) => dist(a.location, location) - dist(b.location, location));
		return closest ? list.slice(0, closest) : list;
	}
	getPlayers(opts = {}) {
		return this.getEntities({ ...opts, type: "minecraft:player" });
	}
	spawnParticle(id) {
		log.particles.push(id);
	}
	playSound(id) {
		log.sounds.push(id);
	}
	spawnEntity(type, loc) {
		const e = new Entity(this, type, loc);
		return this.add(e);
	}
	spawnItem(stack, loc) {
		log.drops.push({ stack, loc });
	}
	getBlock(loc) {
		const t = this.blocks.get(`${loc.x}|${loc.y}|${loc.z}`);
		return t ? { typeId: t, location: loc } : undefined;
	}
	placeBlock(player, loc, typeId) {
		this.blocks.set(`${loc.x}|${loc.y}|${loc.z}`, typeId);
		emit("playerPlaceBlock", { player, dimension: this, block: { typeId, location: loc } });
	}
	breakBlock(player, loc) {
		const key = `${loc.x}|${loc.y}|${loc.z}`;
		const typeId = this.blocks.get(key);
		this.blocks.delete(key);
		emit("playerBreakBlock", { player, dimension: this, block: { typeId: "minecraft:air", location: loc }, brokenBlockPermutation: { type: { id: typeId } } });
	}
}
let overworld = new Dimension("minecraft:overworld");
const empty = new Dimension("minecraft:nether");

globalThis.__mock = {
	ItemStack,
	world: {
		afterEvents: {
			dataDrivenEntityTrigger: signal("dataDrivenEntityTrigger"),
			itemCompleteUse: signal("itemCompleteUse"),
			itemUse: signal("itemUse"),
			playerInteractWithEntity: signal("afterInteract"),
			entitySpawn: signal("entitySpawn"),
			playerPlaceBlock: signal("playerPlaceBlock"),
			playerBreakBlock: signal("playerBreakBlock")
		},
		beforeEvents: {
			playerInteractWithEntity: signal("beforeInteract"),
			entityHurt: signal("entityHurt")
		},
		getAbsoluteTime: () => BASE_TIME + sys.currentTick,
		getDimension: (id) => (id === "minecraft:overworld" ? overworld : empty),
		getAllPlayers: () => overworld.getPlayers(),
		getEntity: (id) => overworld.entities.find((e) => e.id === id && e.alive),
		getDynamicProperty: (k) => worldDyn[k],
		setDynamicProperty: (k, v) => (worldDyn[k] = v)
	},
	system: {
		get currentTick() {
			return sys.currentTick;
		},
		run: (fn) => runQueue.push(fn),
		runTimeout: (fn, ticks) => timeouts.push({ at: sys.currentTick + ticks, fn }),
		runInterval: (fn, ticks) => intervals.push({ fn, ticks })
	}
};
await import(pathToFileURL(join(sandbox, "scripts/main.js")));

const flush = () => {
	while (runQueue.length) runQueue.shift()();
};
function step(n = 1) {
	for (let i = 0; i < n; i++) {
		sys.currentTick++;
		for (const t of timeouts.filter((t) => t.at <= sys.currentTick)) {
			timeouts.splice(timeouts.indexOf(t), 1);
			t.fn();
		}
		for (const { fn, ticks } of intervals) if (sys.currentTick % ticks === 0) fn();
		flush();
	}
}
const state = (w) => w.props["dogfight:state"];
function scene() {
	overworld = new Dimension("minecraft:overworld");
	log.particles.length = log.sounds.length = log.actionbars.length = log.drops.length = 0;
	const p = overworld.add(new Player(overworld, 0, "Mason"));
	const q = overworld.add(new Player(overworld, 2, "Friend"));
	const wolf = (x, opts) => overworld.add(new Wolf(overworld, x, opts));
	return { p, q, wolf };
}
const skullsDuring = (ticks) => {
	log.particles.length = 0;
	step(ticks);
	return log.particles.filter((x) => x === "dogfight:skull").length;
};

await check("main: intervals are 2, 5, 10 and 40 ticks", () => {
	assert.deepEqual(intervals.map((i) => i.ticks).sort((a, b) => a - b), [2, 5, 10, 40]);
});

await check("main: feeding one dog enrages it with skull bubbles and records its owner", () => {
	const { p, q, wolf } = scene();
	const [a] = p.adopt(wolf(0));
	const [b] = q.adopt(wolf(5));
	a.interact(p, "dogfight:dangerous_steak");
	assert.equal(state(a), ENRAGED);
	assert.equal(a.dyn["dogfight:rage_until"], BASE_TIME + sys.currentTick + RAGE_TICKS);
	step(1);
	assert.equal(a.dyn["dogfight:owner"], p.id);
	assert.ok(skullsDuring(100) > 0, "skull bubbles shown");
	assert.equal(state(a), ENRAGED);
	assert.equal(state(b), CALM);
	b.interact(p, "dogfight:dangerous_steak");
	assert.equal(state(b), CALM, "only the owner can feed it");
});

await check("main: two fed dogs of different owners fight; skulls stop; the winner calms down", () => {
	const { p, q, wolf } = scene();
	const [a] = p.adopt(wolf(0));
	const [b] = q.adopt(wolf(5));
	a.interact(p, "dogfight:dangerous_steak");
	b.interact(q, "dogfight:dangerous_steak");
	step(10);
	assert.equal(state(a), FIGHTING);
	assert.equal(state(b), FIGHTING);
	assert.equal(skullsDuring(20), 0);
	b.alive = false;
	step(10);
	assert.equal(state(a), CALM);
	assert.ok(!a.tags.has("dogfight_active"));
});

await check("main: fed while sitting → fights only after standing up", () => {
	const { p, wolf } = scene();
	const [a, b] = p.adopt(wolf(0), wolf(5));
	a.sit(true);
	a.interact(p, "dogfight:dangerous_steak");
	b.interact(p, "dogfight:dangerous_steak");
	step(20);
	assert.equal(state(a), ENRAGED);
	assert.equal(state(b), ENRAGED);
	a.interact(p); // the owner stands it up
	step(10);
	assert.equal(state(a), FIGHTING);
	assert.equal(state(b), FIGHTING);
});

await check("main: rage wears off after 2 minutes", () => {
	const { p, wolf } = scene();
	const [a] = p.adopt(wolf(0));
	a.sit(true);
	a.interact(p, "dogfight:dangerous_steak");
	step(RAGE_TICKS - 20);
	assert.equal(state(a), ENRAGED);
	step(30);
	assert.equal(state(a), CALM);
	assert.equal(a.dyn["dogfight:rage_until"], undefined);
});

await check("main: collars set color and team; teammates don't fight, teams fight each other", () => {
	const { p, wolf } = scene();
	const [r1, r2, b1, b2] = p.adopt(wolf(0), wolf(2), wolf(4), wolf(6));
	r1.interact(p, "dogfight:red_collar");
	r2.interact(p, "dogfight:red_collar");
	assert.equal(r1.components["minecraft:color"].value, 14);
	assert.equal(r1.props["dogfight:team"], 15);
	b1.interact(p, "dogfight:blue_collar");
	b2.interact(p, "dogfight:blue_collar");
	assert.equal(b1.components["minecraft:color"].value, 11);
	r1.interact(p, "dogfight:dangerous_steak");
	r2.interact(p, "dogfight:dangerous_steak");
	step(10);
	assert.equal(state(r1), ENRAGED, "same collar color: no fight");
	b1.interact(p, "dogfight:dangerous_steak");
	b2.interact(p, "dogfight:dangerous_steak");
	step(10);
	for (const w of [r1, r2, b1, b2]) assert.equal(state(w), FIGHTING);
	b1.alive = false;
	b2.alive = false;
	step(10);
	assert.equal(state(r1), CALM, "red team won");
	assert.equal(state(r2), CALM);
});

await check("main: a fighting dog won't sit or take anything; others still can", () => {
	const { p, wolf } = scene();
	const [a, b, c] = p.adopt(wolf(0), wolf(5), wolf(40));
	a.interact(p, "dogfight:dangerous_steak");
	b.interact(p, "dogfight:dangerous_steak");
	step(10);
	assert.equal(a.interact(p), false);
	flush();
	assert.match(p.lastBar(), /fight to the death/);
	assert.equal(c.interact(p), true);
	assert.equal(c.props["dogfight:sitting"], true);
});

await check("main: a player who eats Dangerous Steak gets sick", () => {
	const { p } = scene();
	emit("itemCompleteUse", { itemStack: new ItemStack("dogfight:dangerous_steak"), source: p });
	assert.deepEqual(Object.keys(p.effects).sort(), ["hunger", "nausea", "poison"]);
});

await check("battle stay: the owner sits a fed dog with an empty hand; it can't move; a second click releases it", () => {
	const { p, q, wolf } = scene();
	const [a] = p.adopt(wolf(0));
	a.interact(p, "dogfight:dangerous_steak");
	step(1);
	assert.equal(a.interact(q), true, "not the owner: left to vanilla");
	step(1);
	assert.equal(a.props["dogfight:hold"], false);
	assert.equal(a.interact(p), false, "owner: we handle it");
	flush();
	assert.equal(a.props["dogfight:hold"], true);
	assert.equal(a.props["dogfight:sitting"], false, "not a vanilla sit");
	assert.equal(a.speed, 0);
	assert.match(p.lastBar(), /ready for battle/);
	a.interact(p);
	flush();
	assert.equal(a.props["dogfight:hold"], false);
	assert.notEqual(a.speed, 0);
});

await check("battle stay: held dogs don't start fights; the rage ending lets them go", () => {
	const { p, q, wolf } = scene();
	const [a] = p.adopt(wolf(0));
	const [b] = q.adopt(wolf(5));
	a.interact(p, "dogfight:dangerous_steak");
	step(1);
	a.interact(p);
	b.interact(q, "dogfight:dangerous_steak");
	step(20);
	assert.equal(state(a), ENRAGED);
	assert.equal(state(b), ENRAGED, "b has no enemy standing");
	step(RAGE_TICKS);
	assert.equal(state(a), CALM);
	assert.equal(a.props["dogfight:hold"], false, "battle stay ended with the rage");
});

await check("horn: raises seated battle-ready dogs of two owners at once; they fight", () => {
	const { p, q, wolf } = scene();
	const [a, calm] = p.adopt(wolf(0), wolf(1));
	const [b] = q.adopt(wolf(5));
	a.interact(p, "dogfight:dangerous_steak");
	b.interact(q, "dogfight:dangerous_steak");
	step(1);
	a.interact(p); // battle stay
	b.sit(true); // vanilla sit
	calm.sit(true);
	step(20);
	assert.equal(state(a), ENRAGED);
	assert.equal(state(b), ENRAGED);
	p.blow();
	assert.match(p.lastBar(), /2 dogs rise/);
	assert.equal(a.props["dogfight:hold"], false);
	assert.equal(b.props["dogfight:released"], true);
	assert.equal(calm.props["dogfight:sitting"], true, "an ordinary seated dog stays seated");
	assert.equal(calm.props["dogfight:released"], false);
	step(10);
	assert.equal(state(a), FIGHTING);
	assert.equal(state(b), FIGHTING);
	assert.equal(p.cooldowns.dogfight_battle_horn, 100);
	a.alive = false;
	step(10);
	assert.equal(state(b), CALM);
	assert.equal(b.props["dogfight:released"], false, "the released dog goes back to its sit");
});

await check("horn: no rival team, no battle; it never makes a dog battle-ready; cooldown", () => {
	const { p, wolf } = scene();
	const [a, b, c] = p.adopt(wolf(0), wolf(3), wolf(6));
	a.interact(p, "dogfight:red_collar");
	b.interact(p, "dogfight:red_collar");
	a.interact(p, "dogfight:dangerous_steak");
	b.interact(p, "dogfight:dangerous_steak");
	a.sit(true);
	b.sit(true);
	c.sit(true);
	step(80);
	p.blow();
	assert.match(p.lastBar(), /No rival team/);
	assert.equal(a.props["dogfight:released"], false);
	assert.equal(state(c), CALM);
	step(10);
	assert.equal(state(a), ENRAGED);
	const n = log.actionbars.length;
	p.blow();
	assert.equal(log.actionbars.length, n, "cooldown: nothing happens");
	step(100);
	const { p: p2 } = scene();
	p2.blow();
	assert.match(p2.lastBar(), /No battle-ready dogs/);
});

await check("genes: every wolf gets genes; tamed ones get their effects; reloads keep them", () => {
	const { p, wolf } = scene();
	const wild = wolf(20);
	const [pet] = p.adopt(wolf(0));
	const [old] = p.adopt(wolf(2));
	Object.assign(old.props, { "dogfight:strength": 3, "dogfight:vitality": 8, "dogfight:agility": 2, "dogfight:endurance": 6, "dogfight:resilience": 4 });
	step(40);
	for (const w of [wild, pet]) for (const g of GENES) assert.ok(w.props[`dogfight:${g}`] >= 1 && w.props[`dogfight:${g}`] <= 10);
	assert.match(wild.dyn["dogfight:reg"], /^W-[0-9A-F]{5}$/);
	assert.equal(wild.dyn["dogfight:gen"], 1);
	assert.equal(wild.groups.size, 0, "wild wolves keep vanilla stats");
	const v = pet.props["dogfight:vitality"];
	assert.ok(pet.groups.has(`dogfight:vitality_${v}`));
	assert.equal(pet.components["minecraft:health"].effectiveMax, VITALITY_HEALTH[v - 1]);
	assert.equal(pet.speed, AGILITY_SPEED[pet.props["dogfight:agility"] - 1]);
	const r = pet.props["dogfight:resilience"];
	assert.ok(pet.groups.has(`dogfight:resilience_${r}`));
	// Health back at vanilla 40 (for example vanilla's own taming upgrade ran again): re-applied.
	const before = JSON.stringify(old.props);
	assert.ok(old.groups.has("dogfight:vitality_8"));
	old.groups.clear();
	step(40);
	assert.equal(JSON.stringify(old.props), before, "genes are never re-rolled");
	assert.ok(old.groups.has("dogfight:vitality_8"), "effects re-applied");
	assert.equal(old.speed, AGILITY_SPEED[1]);
});

await check("genes: a strong bite hits harder; a long fight tires a low-endurance wolf", () => {
	const { p, wolf } = scene();
	const [a, b] = p.adopt(wolf(0), wolf(2));
	step(40);
	a.props["dogfight:strength"] = 10;
	a.props["dogfight:endurance"] = 1;
	const hit = () => {
		const ev = { damage: 4, damageSource: { damagingEntity: a }, hurtEntity: b };
		emit("entityHurt", ev);
		return ev.damage;
	};
	assert.equal(hit(), 4 * 1.5);
	for (let t = 0; t < genetics.fatigueAfter(1) + 20; t += 10) {
		hit();
		step(10);
	}
	assert.ok(a.effects.slowness, "tired");
	assert.ok(Math.abs(hit() - 4 * 1.5 * genetics.FATIGUE_DAMAGE) < 1e-9, "tired bite is weaker");
});

await check("breeding: the puppy inherits from the two nearest parents, with lineage and generation", () => {
	const { p, wolf } = scene();
	const [mom, dad, far] = p.adopt(wolf(0, { variant: 6 }), wolf(1, { variant: 6 }), wolf(30));
	step(40);
	mom.nameTag = "Freya";
	dad.nameTag = "Fenrir";
	for (const g of GENES) {
		mom.props[`dogfight:${g}`] = 8;
		dad.props[`dogfight:${g}`] = 6;
	}
	const pup = wolf(0.5, { baby: true });
	emit("entitySpawn", { entity: pup, cause: "Born" });
	step(3);
	const lineage = JSON.parse(pup.dyn["dogfight:lineage"]);
	assert.deepEqual(lineage.parents.map((x) => x.name).sort(), ["Fenrir", "Freya"]);
	assert.equal(pup.dyn["dogfight:gen"], 2);
	for (const g of GENES) assert.ok(pup.props[`dogfight:${g}`] >= 5 && pup.props[`dogfight:${g}`] <= 11);
	assert.equal(typeof mom.dyn["dogfight:last_bred"], "number");
	assert.equal(far.dyn["dogfight:last_bred"], undefined);
	// Bred again right away: the puppy is strained.
	const pup2 = wolf(0.5, { baby: true });
	emit("entitySpawn", { entity: pup2, cause: "Born" });
	step(3);
	const notes = JSON.parse(pup2.dyn["dogfight:mutations"]);
	assert.ok(notes.some((n) => n.kind === "strain"));
	const belowBoth = GENES.filter((g) => pup2.props[`dogfight:${g}`] < 6).length;
	assert.ok(belowBoth >= 2, `genes worse than both parents: ${belowBoth} of 5`); // each gene: 95%
	// A grandchild knows its grandparents.
	pup2.components["minecraft:is_baby"] = undefined;
	p.adopt(pup2);
	const other = p.adopt(wolf(1.2))[0];
	step(40);
	sys.currentTick += 3 * 24000;
	const pup3 = wolf(0.8, { baby: true });
	mom.alive = dad.alive = false;
	emit("entitySpawn", { entity: pup3, cause: "Born" });
	step(3);
	assert.equal(pup3.dyn["dogfight:gen"], 3);
	assert.ok(JSON.parse(pup3.dyn["dogfight:lineage"]).grandparents.some((g) => g.name === "Freya"));
	assert.ok(other);
});

await check("keeper: a Kennel Table employs the nearest unemployed adult villager", () => {
	const { p } = scene();
	const nitwit = overworld.add(new Entity(overworld, "minecraft:villager_v2", { x: 10, y: 64, z: 1 }));
	nitwit.components["minecraft:variant"] = { value: 14 };
	const kid = overworld.add(new Entity(overworld, "minecraft:villager_v2", { x: 10, y: 64, z: 2 }));
	kid.components["minecraft:variant"] = { value: 0 };
	kid.components["minecraft:is_baby"] = {};
	const jobless = overworld.add(new Entity(overworld, "minecraft:villager_v2", { x: 14, y: 64, z: 0 }));
	jobless.components["minecraft:variant"] = { value: 0 };
	jobless.nameTag = "Gregory";
	overworld.placeBlock(p, { x: 10, y: 64, z: 0 }, "dogfight:kennel_table");
	step(40);
	const keepers = overworld.getEntities({ type: "dogfight:animal_keeper" });
	assert.equal(keepers.length, 1);
	assert.equal(jobless.alive, false);
	assert.equal(nitwit.alive, true);
	assert.equal(kid.alive, true);
	assert.equal(keepers[0].nameTag, "Gregory");
	const another = overworld.add(new Entity(overworld, "minecraft:villager_v2", { x: 11, y: 64, z: 0 }));
	another.components["minecraft:variant"] = { value: 0 };
	step(80);
	assert.equal(overworld.getEntities({ type: "dogfight:animal_keeper" }).length, 1, "one Keeper per table");
	overworld.breakBlock(p, { x: 10, y: 64, z: 0 });
	assert.deepEqual(JSON.parse(worldDyn["dogfight:tables"]), []);
});

function keeperScene() {
	const s = scene();
	const keeper = overworld.add(new Entity(overworld, "dogfight:animal_keeper", { x: 3, y: 64, z: 3 }));
	keeper.nameTag = "Hob";
	const [fenrir, luna] = s.p.adopt(s.wolf(1), s.wolf(2));
	fenrir.nameTag = "Fenrir";
	luna.nameTag = "Luna";
	step(40);
	return { ...s, keeper, fenrir, luna };
}

await check("exam: a bought report + the wolf on a lead → a signed, sealed report book", () => {
	const { p, keeper, fenrir } = keeperScene();
	p.inventory.addItem(new ItemStack("dogfight:journeyman_report"));
	step(10);
	assert.match(p.lastBar(), /on a lead/);
	assert.ok(p.inventory.slots[0], "order kept until a wolf is on a lead");
	p.leash(fenrir);
	step(10);
	assert.equal(p.inventory.slots[0], undefined, "order used");
	assert.match(p.lastBar(), /examines Fenrir/);
	step(60);
	assert.equal(log.drops.length, 0, "takes several seconds");
	assert.ok(keeper.facing, "the Keeper faces the wolf");
	step(50);
	assert.equal(log.drops.length, 1);
	const book = log.drops[0].stack;
	assert.equal(book.typeId, "minecraft:written_book");
	assert.equal(book.book.title, "Genetic Report");
	assert.equal(book.book.author, "Hob, Animal Keeper");
	const text = book.book.pages.join("\n");
	assert.match(text, /Fenrir/);
	assert.match(text, /Generation: I\b/);
	assert.match(text, /Strength: (Weak|Below Average|Average|Above Average|Strong|Exceptional)/);
	assert.match(text, /Seal [0-9A-F]{4}-[0-9A-F]{4}/);
	const seal = text.match(/Seal ([0-9A-F-]{9})/)[1];
	assert.ok(book.lore.some((l) => l.includes(seal)), "seal in the lore too");
	assert.ok(book.lore.some((l) => l.includes("Sealed by Hob")));
	assert.equal(typeof worldDyn["dogfight:salt"], "string");
});

await check("exam: the master report compares two leashed wolves; one wolf is not enough", () => {
	const { p, fenrir, luna } = keeperScene();
	p.inventory.addItem(new ItemStack("dogfight:master_report"));
	p.leash(fenrir);
	step(10);
	assert.match(p.lastBar(), /both wolves/);
	p.leash(luna);
	step(120);
	const book = log.drops.at(-1)?.stack;
	assert.equal(book?.book.title, "Breeding Report");
	const text = book.book.pages.join("\n");
	assert.match(text, /Fenrir/);
	assert.match(text, /Luna/);
});

await check("exam: if the wolf leaves, the order comes back", () => {
	const { p, fenrir } = keeperScene();
	p.inventory.addItem(new ItemStack("dogfight:novice_report"));
	p.leash(fenrir);
	step(10);
	assert.equal(p.inventory.slots[0], undefined);
	fenrir.alive = false;
	step(4);
	assert.equal(p.inventory.slots[0]?.typeId, "dogfight:novice_report");
	assert.match(p.lastBar(), /returned/);
	step(200);
	assert.equal(log.drops.length, 0);
});


function fightScene(gapX) {
	const s = scene();
	const [a] = s.p.adopt(s.wolf(0));
	const [b] = s.q.adopt(s.wolf(gapX));
	step(40); // genes rolled and applied
	a.interact(s.p, "dogfight:dangerous_steak");
	b.interact(s.q, "dogfight:dangerous_steak");
	step(10);
	assert.equal(state(a), FIGHTING);
	assert.equal(state(b), FIGHTING);
	return { ...s, a, b };
}

await check("fight: dogs side by side bite each other about once a second until one dies", () => {
	const { a, b } = fightScene(1.5);
	step(100);
	assert.ok((a.hurts?.length ?? 0) >= 3 && (b.hurts?.length ?? 0) >= 3, `bites in 5 s: ${a.hurts?.length}, ${b.hurts?.length}`);
	const allowed = new Set(STRENGTH_DAMAGE.flatMap((f) => [4 * f, 4 * f * genetics.FATIGUE_DAMAGE]).map((x) => x.toFixed(4)));
	for (const d of [...a.hurts, ...b.hurts]) assert.ok(allowed.has(d.toFixed(4)), `bite ${d} scaled by Strength`);
	let t = 0;
	while (a.alive && b.alive && t < 1200) {
		step(5);
		t += 5;
	}
	assert.ok(!a.alive || !b.alive, "a fight to the death within a minute");
	const winner = a.alive ? a : b;
	step(10);
	assert.equal(state(winner), CALM);
});

await check("fight: a dog a few blocks away leaps at its enemy", () => {
	const { a, b } = fightScene(5);
	step(10);
	assert.ok(a.impulses?.length > 0 && a.impulses[0].x > 0, "a leaps toward +x");
	assert.ok(b.impulses?.length > 0 && b.impulses[0].x < 0, "b leaps toward -x");
	assert.equal(a.hurts, undefined, "no bites from 5 blocks");
});

await check("fight: if the game refuses an attack between two pets, the bite still lands", () => {
	const { a, b } = fightScene(1.5);
	b.refuseAttacksFrom = a;
	a.refuseAttacksFrom = b;
	step(60);
	assert.ok(a.hurts?.length >= 2 && b.hurts?.length >= 2);
});

await check("fight: calm dogs and teammates are never bitten", () => {
	const s = scene();
	const [r1, r2, calm] = s.p.adopt(s.wolf(0), s.wolf(1), s.wolf(0.5));
	const [blue] = s.q.adopt(s.wolf(20));
	for (const w of [r1, r2]) w.interact(s.p, "dogfight:red_collar");
	blue.interact(s.q, "dogfight:blue_collar");
	for (const w of [r1, r2]) w.interact(s.p, "dogfight:dangerous_steak");
	blue.interact(s.q, "dogfight:dangerous_steak");
	step(60);
	assert.equal(state(r1), FIGHTING);
	assert.equal(r1.hurts, undefined);
	assert.equal(r2.hurts, undefined);
	assert.equal(calm.hurts, undefined);
});

await check("exam: use the report on the wolf next to the Keeper", () => {
	const { p, fenrir } = keeperScene();
	p.inventory.addItem(new ItemStack("dogfight:apprentice_report"));
	assert.equal(fenrir.interact(p, "dogfight:apprentice_report"), false, "the click is ours: the wolf doesn't sit");
	assert.equal(fenrir.props["dogfight:sitting"], false);
	flush();
	assert.equal(p.inventory.slots[0], undefined, "order used");
	assert.match(p.lastBar(), /examines Fenrir/);
	step(110);
	assert.equal(log.drops.at(-1)?.stack.book.title, "Physical Report");
});

await check("exam: pick the wolf anywhere, then bring it to the Keeper", () => {
	const { p, keeper, fenrir } = keeperScene();
	keeper.location = { x: 60, y: 64, z: 3 };
	p.inventory.addItem(new ItemStack("dogfight:novice_report"));
	step(10);
	assert.match(p.lastBar(), /Use the Novice Report on a wolf/);
	fenrir.interact(p, "dogfight:novice_report");
	flush();
	assert.match(p.lastBar(), /Fenrir chosen.*Bring it to an Animal Keeper/);
	assert.ok(p.inventory.slots[0], "order kept until the exam starts");
	step(20);
	assert.equal(log.drops.length, 0);
	p.location = { x: 57, y: 64, z: 3 };
	fenrir.location = { x: 58, y: 64, z: 1 };
	step(10);
	assert.equal(p.inventory.slots[0], undefined);
	step(110);
	assert.equal(log.drops.at(-1)?.stack.book.title, "Health Exam");
	assert.match(log.drops.at(-1).stack.book.pages[0], /Fenrir/);
});

await check("exam: the Master Report is used on both wolves", () => {
	const { p, fenrir, luna } = keeperScene();
	p.inventory.addItem(new ItemStack("dogfight:master_report"));
	fenrir.interact(p, "dogfight:master_report");
	flush();
	assert.match(p.lastBar(), /Fenrir chosen.*Master Report on the second wolf/);
	fenrir.interact(p, "dogfight:master_report");
	flush();
	assert.ok(p.inventory.slots[0], "the same wolf twice doesn't count");
	luna.interact(p, "dogfight:master_report");
	flush();
	assert.equal(p.inventory.slots[0], undefined);
	step(110);
	const text = log.drops.at(-1)?.stack.book.pages.join("\n") ?? "";
	assert.match(text, /Fenrir/);
	assert.match(text, /Luna/);
});

await check("exam: a lead whose holder id doesn't compare still counts", () => {
	const { p, fenrir } = keeperScene();
	p.inventory.addItem(new ItemStack("dogfight:novice_report"));
	Object.assign(fenrir.components["minecraft:leashable"], { isLeashed: true, leashHolder: { typeId: "minecraft:player", id: "other-format", location: { ...p.location } }, leashHolderEntityId: "other-format" });
	step(10);
	assert.equal(p.inventory.slots[0], undefined, "exam started");
});

if (failures) {
	console.log(`\n${failures} failed`);
	process.exit(1);
}
console.log("\nall passed");
