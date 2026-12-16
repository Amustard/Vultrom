// Tests for the Dangerous Steak addon. Run from anywhere: node DangerousSteak/tools/test.mjs
// 1. Pack consistency: items ↔ recipes ↔ textures, wolf.json properties/events/filters.
// 2. brawl.js rules.
// 3. scripts/main.js against a mock @minecraft/server, with wolf events applied from wolf.json.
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
		console.log(`FAIL ${name}\n     ${String(err.stack ?? err).split("\n").slice(0, 4).join("\n     ")}`);
	}
}

const COLORS = ["white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray", "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black"];
const WOLF = json(join(BP, "entities/wolf.json"))["minecraft:entity"];

// ---------- 1. pack consistency ----------
await check("every item has a recipe, an atlas entry and a texture file", () => {
	const atlas = json(join(RP, "textures/item_texture.json")).texture_data;
	const items = readdirSync(join(BP, "items"));
	assert.equal(items.length, 17);
	for (const file of items) {
		const it = json(join(BP, "items", file))["minecraft:item"];
		const id = it.description.identifier;
		const tex = it.components["minecraft:icon"].textures.default;
		assert.ok(atlas[tex], `${id}: no atlas entry ${tex}`);
		assert.ok(existsSync(join(RP, atlas[tex].textures + ".png")), `${id}: missing ${atlas[tex].textures}.png`);
		const recipe = json(join(BP, "recipes", file))["minecraft:recipe_shaped"];
		assert.equal(recipe.result.item, id);
	}
});

await check("recipes: 8 string around a dye; 8 rotten flesh around a steak", () => {
	for (const c of COLORS) {
		const r = json(join(BP, `recipes/${c}_collar.json`))["minecraft:recipe_shaped"];
		assert.deepEqual(r.pattern, ["SSS", "SDS", "SSS"]);
		assert.equal(r.key.S.item, "minecraft:string");
		assert.equal(r.key.D.item, `minecraft:${c}_dye`);
	}
	const r = json(join(BP, "recipes/dangerous_steak.json"))["minecraft:recipe_shaped"];
	assert.deepEqual(r.pattern, ["RRR", "RSR", "RRR"]);
	assert.equal(r.key.R.item, "minecraft:rotten_flesh");
	assert.equal(r.key.S.item, "minecraft:cooked_beef");
});

function* filtersIn(node) {
	if (Array.isArray(node)) for (const n of node) yield* filtersIn(n);
	else if (node && typeof node === "object") {
		if (typeof node.test === "string") yield node;
		for (const v of Object.values(node)) yield* filtersIn(v);
	}
}

await check("wolf.json: every property filter and set_property uses a declared property", () => {
	const props = WOLF.description.properties;
	for (const f of filtersIn(WOLF)) {
		if (f.test.endsWith("_property")) assert.ok(props[f.domain], `undeclared ${f.domain}`);
	}
	for (const [name, ev] of Object.entries(WOLF.events)) {
		for (const key of Object.keys(ev.set_property ?? {})) assert.ok(props[key], `${name}: undeclared ${key}`);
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
	assert.equal(list.length, 20, "vanilla armor interactions kept");
});

// ---------- 2. brawl.js ----------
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
	const dogs = [
		dog("red1", FIGHTING, { team: 15 }),
		dog("blue1", FIGHTING, { team: 12 }),
		dog("red2", ENRAGED, { team: 15 })
	];
	assert.deepEqual(plan(dogs, 0).start, ["red2"]);
});

await check("brawl: fight ends when no enemy is left (teammates don't count)", () => {
	const r = plan([dog("red1", FIGHTING, { team: 15 }), dog("red2", FIGHTING, { team: 15 })], 0);
	assert.deepEqual(r.end.sort(), ["red1", "red2"]);
	assert.deepEqual(plan([dog("a", FIGHTING), dog("b", FIGHTING)], 0).end, []);
});

// ---------- 3. main.js against a mock API ----------
const sandbox = mkdtempSync(join(tmpdir(), "dogfight-"));
cpSync(join(BP, "scripts"), join(sandbox, "scripts"), { recursive: true });
mkdirSync(join(sandbox, "node_modules/@minecraft/server"), { recursive: true });
writeFileSync(
	join(sandbox, "node_modules/@minecraft/server/package.json"),
	JSON.stringify({ name: "@minecraft/server", type: "module", main: "index.js" })
);
writeFileSync(join(sandbox, "node_modules/@minecraft/server/index.js"), "export const world = globalThis.__mock.world; export const system = globalThis.__mock.system;");

const subs = { trigger: [], interact: [], complete: [] };
const runQueue = [];
let interval;
let time = 5000;
const particles = [];
const effects = [];
const actionbars = [];

class Wolf {
	static next = 1;
	constructor(x) {
		this.id = String(Wolf.next++);
		this.typeId = "minecraft:wolf";
		this.location = { x, y: 64, z: 0 };
		this.props = Object.fromEntries(Object.entries(WOLF.description.properties).map(([k, v]) => [k, v.default]));
		this.dyn = {};
		this.tags = new Set();
		this.color = { value: 14 };
		this.alive = true;
		this.dimension = dim;
	}
	isValid() {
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
		return id === "minecraft:color" ? this.color : undefined;
	}
	triggerEvent(id) {
		const ev = WOLF.events[id];
		assert.ok(ev, `wolf.json has no event ${id}`);
		Object.assign(this.props, ev.set_property ?? {});
		for (const cb of subs.trigger) cb({ entity: this, eventId: id });
	}
	// What the wolf.json interactions and environment sensor do in game:
	feedSteak() {
		if (this.props["dogfight:state"] !== 2) this.triggerEvent("dogfight:fed_dangerous_steak");
	}
	putCollar(color) {
		if (this.props["dogfight:state"] !== 2) this.triggerEvent(`dogfight:collar_${color}`);
	}
	sit(on) {
		this.triggerEvent(on ? "dogfight:sat_down" : "dogfight:stood_up");
	}
}

const player = { onScreenDisplay: { setActionBar: (t) => actionbars.push(t) }, addEffect: (e, d) => effects.push([e, d]) };
let wolves = [];
const dim = {
	getEntities({ type, tags }) {
		return wolves.filter((w) => w.alive && w.typeId === type && tags.every((t) => w.tags.has(t)));
	},
	getPlayers: () => [player],
	spawnParticle: (id, loc) => particles.push(id),
	playSound() {}
};
globalThis.__mock = {
	world: {
		afterEvents: {
			dataDrivenEntityTrigger: { subscribe: (cb) => subs.trigger.push(cb) },
			itemCompleteUse: { subscribe: (cb) => subs.complete.push(cb) }
		},
		beforeEvents: { playerInteractWithEntity: { subscribe: (cb) => subs.interact.push(cb) } },
		getAbsoluteTime: () => time,
		getDimension: (id) => (id === "minecraft:overworld" ? dim : { getEntities: () => [] })
	},
	system: {
		run: (fn) => runQueue.push(fn),
		runInterval: (fn, ticks) => {
			assert.equal(ticks, 10);
			interval = fn;
		}
	}
};
await import(pathToFileURL(join(sandbox, "scripts/main.js")));
const tick = () => {
	time += 10;
	particles.length = 0;
	interval();
	while (runQueue.length) runQueue.shift()();
};
const state = (w) => w.props["dogfight:state"];
const reset = (...xs) => {
	wolves = xs.map((x) => new Wolf(x));
	return wolves;
};

await check("main: feeding one dog enrages it with skull bubbles; nothing else happens", () => {
	const [a, b] = reset(0, 5);
	a.feedSteak();
	assert.equal(state(a), ENRAGED);
	assert.equal(a.dyn["dogfight:rage_until"], time + RAGE_TICKS);
	let skulls = 0;
	for (let i = 0; i < 10; i++) {
		tick();
		skulls += particles.filter((p) => p === "dogfight:skull").length;
	}
	assert.ok(skulls > 0, "skull bubbles shown");
	assert.equal(state(a), ENRAGED);
	assert.equal(state(b), CALM);
});

await check("main: two fed dogs fight; skulls stop; the winner calms down after", () => {
	const [a, b] = reset(0, 5);
	a.feedSteak();
	b.feedSteak();
	tick();
	assert.equal(state(a), FIGHTING);
	assert.equal(state(b), FIGHTING);
	tick();
	assert.equal(particles.filter((p) => p === "dogfight:skull").length, 0);
	b.alive = false; // dies in the fight
	tick();
	assert.equal(state(a), CALM);
	assert.ok(!a.tags.has("dogfight_active"));
});

await check("main: fed while sitting → fights only after standing up", () => {
	const [a, b] = reset(0, 5);
	a.sit(true);
	a.feedSteak();
	b.feedSteak();
	tick();
	assert.equal(state(a), ENRAGED);
	assert.equal(state(b), ENRAGED);
	a.sit(false);
	tick();
	assert.equal(state(a), FIGHTING);
	assert.equal(state(b), FIGHTING);
});

await check("main: rage wears off after 2 minutes", () => {
	const [a] = reset(0);
	a.sit(true);
	a.feedSteak();
	for (let i = 0; i < RAGE_TICKS / 10 - 2; i++) tick();
	assert.equal(state(a), ENRAGED);
	tick();
	tick();
	assert.equal(state(a), CALM);
	assert.equal(a.dyn["dogfight:rage_until"], undefined);
});

await check("main: collars set color and team; teammates don't fight, teams fight each other", () => {
	const [r1, r2, b1, b2] = reset(0, 2, 4, 6);
	r1.putCollar("red");
	r2.putCollar("red");
	assert.equal(r1.color.value, 14);
	assert.equal(r1.props["dogfight:team"], 15);
	b1.putCollar("blue");
	b2.putCollar("blue");
	assert.equal(b1.color.value, 11);
	r1.feedSteak();
	r2.feedSteak();
	tick();
	assert.equal(state(r1), ENRAGED, "same collar color: no fight");
	b1.feedSteak();
	b2.feedSteak();
	tick();
	for (const w of [r1, r2, b1, b2]) assert.equal(state(w), FIGHTING);
	b1.alive = false;
	b2.alive = false;
	tick();
	assert.equal(state(r1), CALM, "red team won");
	assert.equal(state(r2), CALM);
});

await check("main: a fighting dog won't sit or take anything; others still can", () => {
	const [a, b] = reset(0, 5);
	a.feedSteak();
	b.feedSteak();
	tick();
	const ev = { target: a, player, cancel: false };
	subs.interact[0](ev);
	assert.equal(ev.cancel, true);
	while (runQueue.length) runQueue.shift()();
	assert.match(actionbars.at(-1), /fight to the death/);
	const [c] = reset(0);
	const ev2 = { target: c, player, cancel: false };
	subs.interact[0](ev2);
	assert.equal(ev2.cancel, false);
});

await check("main: a player who eats Dangerous Steak gets sick", () => {
	effects.length = 0;
	subs.complete[0]({ itemStack: { typeId: "dogfight:dangerous_steak" }, source: player });
	assert.deepEqual(effects.map((e) => e[0]).sort(), ["hunger", "nausea", "poison"]);
});

if (failures) {
	console.log(`\n${failures} failed`);
	process.exit(1);
}
console.log("\nall passed");
