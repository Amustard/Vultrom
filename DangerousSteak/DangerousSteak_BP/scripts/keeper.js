/**
 * Animal Keeper: Kennel Tables turn nearby unemployed villagers into Animal Keepers, and a
 * report bought from a Keeper (vanilla trade screen) becomes an examination of a wolf. The buyer
 * picks the wolf by using the report on it (both wolves for the Master Report), or by holding it
 * on a lead near the Keeper. A few seconds later the Keeper drops a signed written book.
 *
 * Bedrock add-ons can't register a vanilla profession or job site, so a Kennel Table with no
 * Keeper of its own nearby claims the closest unemployed adult villager within 8 blocks by
 * replacing it with dogfight:animal_keeper (vanilla villager_v2 behavior, see
 * entities/animal_keeper.json), the way the Vultrom Jeweler works.
 */
import { world, system, ItemStack } from "@minecraft/server";
import { STATE } from "./dogstate.js";
import { hashCode } from "./genetics.js";
import { REPORT_KINDS, buildReport } from "./reports.js";
import {
	WOLF,
	actionBar,
	displayName,
	distance,
	forEachDimension,
	isBaby,
	isTamed,
	now,
	particles,
	safe,
	sound,
	valid
} from "./util.js";
import { ensureGenes, genOf, isFatigued, lineageOf, mutationsOf, regOf, restDaysOf, restOf } from "./wolves.js";

export const KEEPER = "dogfight:animal_keeper";
export const TABLE = "dogfight:kennel_table";
const VILLAGER = "minecraft:villager_v2";
const TABLES = "dogfight:tables";
const KEEPER_TABLE = "dogfight:table";
const KEEPER_NAME = "dogfight:keeper_name";
const WORLD_SALT = "dogfight:salt";
const CLAIM_RADIUS = 8;
const KEEPER_RANGE = 32;
const EXAM_TICKS = 100;
const SHOP_RANGE = 8;
const LEAD_RANGE = 12;
/** A wolf picked with a report can be brought to a Keeper within 5 minutes. */
const PICK_TICKS = 5 * 60 * 20;
const NAMES = [
	"Alder", "Bramble", "Cobb", "Dunstan", "Elric", "Fenwick", "Garth", "Hob", "Ivo", "Jory", "Kester", "Lark",
	"Merrit", "Nils", "Osric", "Perrin", "Quill", "Rowan", "Silas", "Tobin", "Ulric", "Wendel", "Yarrow", "Zeb"
];

// ---------- Kennel Tables ----------

const key = (dimId, l) => `${dimId}|${Math.floor(l.x)}|${Math.floor(l.y)}|${Math.floor(l.z)}`;

function loadTables() {
	return new Set(safe(() => JSON.parse(String(world.getDynamicProperty(TABLES) ?? "[]"))) ?? []);
}

function saveTables(tables) {
	world.setDynamicProperty(TABLES, JSON.stringify([...tables]));
}

world.afterEvents.playerPlaceBlock.subscribe((ev) => {
	if (ev.block.typeId !== TABLE) return;
	const tables = loadTables();
	tables.add(key(ev.dimension.id, ev.block.location));
	saveTables(tables);
});

world.afterEvents.playerBreakBlock.subscribe((ev) => {
	if (ev.brokenBlockPermutation.type.id !== TABLE) return;
	const tables = loadTables();
	if (tables.delete(key(ev.dimension.id, ev.block.location))) saveTables(tables);
});

function keeperName(keeper) {
	const tag = displayName(keeper, "");
	if (tag) return tag;
	let name = keeper.getDynamicProperty(KEEPER_NAME);
	if (typeof name !== "string") {
		name = NAMES[Math.floor(Math.random() * NAMES.length)];
		keeper.setDynamicProperty(KEEPER_NAME, name);
	}
	return name;
}

/** Every 2 seconds: each Kennel Table without its own Keeper nearby employs a villager. */
export function scanTables() {
	const tables = loadTables();
	let changed = false;
	for (const k of tables) {
		const [dimId, x, y, z] = k.split("|");
		const dim = safe(() => world.getDimension(dimId));
		const loc = { x: +x, y: +y, z: +z };
		const block = safe(() => dim.getBlock(loc));
		if (!block) continue; // not loaded
		if (block.typeId !== TABLE) {
			tables.delete(k);
			changed = true;
			continue;
		}
		const center = { x: loc.x + 0.5, y: loc.y + 0.5, z: loc.z + 0.5 };
		const own = safe(() => dim.getEntities({ type: KEEPER, location: center, maxDistance: KEEPER_RANGE })) ?? [];
		if (own.some((e) => safe(() => e.getDynamicProperty(KEEPER_TABLE)) === k)) continue;
		const villager = (safe(() => dim.getEntities({ type: VILLAGER, location: center, maxDistance: CLAIM_RADIUS, closest: 8 })) ?? []).find(
			(v) => !isBaby(v) && safe(() => v.getComponent("minecraft:variant")?.value) === 0
		);
		if (villager) employ(villager, k, center);
	}
	if (changed) saveTables(tables);
}

function employ(villager, tableKey, tableCenter) {
	const dim = villager.dimension;
	const at = villager.location;
	const rot = safe(() => villager.getRotation());
	const tag = safe(() => villager.nameTag);
	let keeper;
	try {
		keeper = dim.spawnEntity(KEEPER, at);
	} catch (err) {
		console.warn("[dogfight] animal keeper spawn failed:", err);
		return;
	}
	if (!valid(keeper)) return;
	safe(() => villager.remove());
	if (tag) safe(() => (keeper.nameTag = tag));
	if (rot) safe(() => keeper.setRotation(rot));
	keeper.setDynamicProperty(KEEPER_TABLE, tableKey);
	keeperName(keeper);
	particles(keeper, "minecraft:villager_happy", 8, 0.5, 1.2);
	sound(keeper, "mob.villager.yes");
	safe(() => dim.spawnParticle("minecraft:villager_happy", tableCenter));
}

// ---------- Examinations ----------

/** keeper id → exam session; player id → keeper id; player id → wolves picked with a report. */
const exams = new Map();
const examByPlayer = new Map();
const picks = new Map();
const hintTick = new Map();

function hint(player, text) {
	const t = system.currentTick;
	if (t - (hintTick.get(player.id) ?? -1000) < 60) return;
	hintTick.set(player.id, t);
	actionBar(player, text);
}

/** A report order in the player's inventory: the held one first, else any (of this kind). */
function findOrder(player, itemId) {
	const inv = safe(() => player.getComponent("minecraft:inventory").container);
	if (!inv) return undefined;
	const wanted = (stack) => stack && (itemId ? stack.typeId === itemId : !!REPORT_KINDS[stack.typeId]);
	const held = safe(() => player.selectedSlotIndex);
	const slots = [...(typeof held === "number" ? [held] : []), ...Array.from({ length: inv.size }, (_, i) => i)];
	for (const slot of slots) {
		const stack = safe(() => inv.getItem(slot));
		if (wanted(stack)) return { inv, slot, stack };
	}
	return undefined;
}

function takeOne(order) {
	const { inv, slot, stack } = order;
	if (stack.amount > 1) {
		stack.amount -= 1;
		inv.setItem(slot, stack);
	} else inv.setItem(slot, undefined);
}

function giveBack(player, itemId) {
	const inv = safe(() => player.getComponent("minecraft:inventory").container);
	const left = safe(() => inv.addItem(new ItemStack(itemId, 1)));
	if (left) safe(() => player.dimension.spawnItem(left, player.location));
}

/** Is this lead held by this player? Checked several ways, since the holder id is not always comparable. */
function heldBy(wolf, player) {
	const leash = safe(() => wolf.getComponent("minecraft:leashable"));
	if (!leash) return false;
	const holder = safe(() => leash.leashHolder);
	if (holder) {
		if (safe(() => holder.id) === player.id) return true;
		return safe(() => holder.typeId) === "minecraft:player" && distance(holder.location, player.location) < 0.5;
	}
	const holderId = safe(() => leash.leashHolderEntityId);
	if (holderId !== undefined) return String(holderId) === String(player.id);
	return safe(() => leash.isLeashed) === true; // leashed, holder unknown: count it
}

/** Wolves within reach that this player holds on a lead. */
function leashedWolves(player) {
	return (safe(() => player.dimension.getEntities({ type: WOLF, location: player.location, maxDistance: LEAD_RANGE })) ?? []).filter((w) =>
		heldBy(w, player)
	);
}

const nameOf = (wolf) => displayName(wolf, "the wolf");
/** "Novice Report" etc.: the order's name in the trade screen. */
const orderName = (info) => info.kind[0].toUpperCase() + info.kind.slice(1) + " Report";

function keeperNear(player) {
	return safe(() => player.dimension.getEntities({ type: KEEPER, location: player.location, maxDistance: SHOP_RANGE, closest: 1 })[0]);
}

/** The wolves for an exam, or a reason they can't be examined yet. */
function pickedWolves(player, itemId, t) {
	const pick = picks.get(player.id);
	if (!pick || pick.itemId !== itemId || t - pick.tick > PICK_TICKS) return undefined;
	const wolves = pick.wolves.filter((w) => valid(w));
	if (wolves.length !== REPORT_KINDS[itemId].wolves) return undefined;
	return wolves;
}

/** Report used on a wolf: pick it, and start right away if a Keeper is near. */
function useReportOn(player, wolf, itemId) {
	const info = REPORT_KINDS[itemId];
	if (!info || !valid(wolf)) return;
	const t = system.currentTick;
	if (examByPlayer.has(player.id)) {
		actionBar(player, "§eThe Animal Keeper is still examining your wolf.");
		return;
	}
	let wolves = [wolf];
	if (info.wolves === 2) {
		const pick = picks.get(player.id);
		const first = pick && pick.itemId === itemId && t - pick.tick <= PICK_TICKS ? pick.wolves[0] : undefined;
		if (!first || !valid(first) || first.id === wolf.id || pick.wolves.length !== 1) {
			picks.set(player.id, { itemId, wolves: [wolf], tick: t });
			sound(wolf, "item.book.page_turn");
			actionBar(player, `§a${nameOf(wolf)} chosen.§r Now use the ${orderName(info)} on the second wolf.`);
			return;
		}
		wolves = [first, wolf];
	}
	picks.set(player.id, { itemId, wolves, tick: t });
	sound(wolf, "item.book.page_turn");
	particles(wolf, "minecraft:villager_happy", 2, 0.3, 0.8);
	if (!tryStart(player, itemId, wolves)) {
		actionBar(player, `§a${wolves.map(nameOf).join(" and ")} chosen.§r Bring ${wolves.length === 2 ? "them" : "it"} to an Animal Keeper.`);
	}
}

/** Starts an exam if a free Keeper is near and the player still has the order. */
function tryStart(player, itemId, wolves) {
	const keeper = keeperNear(player);
	if (!keeper) return false;
	if (exams.has(keeper.id)) {
		hint(player, "§eThe Animal Keeper is busy with another wolf.");
		return true;
	}
	if (!wolves.every((w) => valid(w) && distance(w.location, keeper.location) <= LEAD_RANGE + 4)) {
		hint(player, "§eBring the wolf closer to the Animal Keeper.");
		return true;
	}
	const order = findOrder(player, itemId);
	if (!order) return false;
	takeOne(order);
	picks.delete(player.id);
	startExam(player, keeper, wolves, itemId);
	return true;
}

// Using a report on a wolf picks it. Cancelled so the wolf doesn't sit and the item stays.
world.beforeEvents.playerInteractWithEntity.subscribe((ev) => {
	const itemId = ev.itemStack?.typeId;
	if (!itemId || !REPORT_KINDS[itemId] || ev.target?.typeId !== WOLF) return;
	ev.cancel = true;
	const { player, target } = ev;
	system.run(() => useReportOn(player, target, itemId));
});

/** Every 10 ticks: players near a Keeper with a picked or leashed wolf get it examined. */
export function scanOrders() {
	const t = system.currentTick;
	for (const player of world.getAllPlayers()) {
		if (examByPlayer.has(player.id)) continue;
		const order = findOrder(player);
		if (!order) continue;
		const itemId = order.stack.typeId;
		const info = REPORT_KINDS[itemId];
		const picked = pickedWolves(player, itemId, t);
		const keeper = keeperNear(player);
		if (!keeper) {
			const heldNow = safe(() => player.getComponent("minecraft:inventory").container.getItem(player.selectedSlotIndex))?.typeId;
			if (heldNow === itemId && !picked) hint(player, `§7Use the ${orderName(info)} on ${info.wolves === 2 ? "two wolves" : "a wolf"} to have ${info.wolves === 2 ? "them" : "it"} examined by an Animal Keeper.`);
			continue;
		}
		if (picked) {
			tryStart(player, itemId, picked);
			continue;
		}
		const wolves = leashedWolves(player);
		if (wolves.length === info.wolves) {
			tryStart(player, itemId, wolves);
			continue;
		}
		hint(
			player,
			info.wolves === 2
				? "§eUse the Master Report on both wolves (or hold both on leads) near the Animal Keeper."
				: "§eUse the report on the wolf to examine (or hold only that wolf on a lead) near the Animal Keeper."
		);
	}
}

function startExam(player, keeper, wolves, itemId) {
	const session = { player, keeper, wolves, itemId, start: system.currentTick, anchor: { ...keeper.location } };
	exams.set(keeper.id, session);
	examByPlayer.set(player.id, keeper.id);
	sound(keeper, "mob.villager.haggle");
	sound(keeper, "item.book.page_turn");
	actionBar(player, `§aThe Animal Keeper examines ${wolves.map((w) => displayName(w, "your wolf")).join(" and ")}...`);
}

function endExam(session) {
	exams.delete(session.keeper.id);
	examByPlayer.delete(session.player.id);
}

function cancelExam(session, why) {
	endExam(session);
	if (valid(session.player)) {
		giveBack(session.player, session.itemId);
		actionBar(session.player, `§c${why} Your report order was returned.`);
	}
	if (valid(session.keeper)) sound(session.keeper, "mob.villager.no");
}

/** Every 2 ticks: keep each examining Keeper still and facing the wolf; finish after 5 s. */
export function tickExams() {
	const t = system.currentTick;
	for (const session of [...exams.values()]) {
		const { keeper, wolves, player } = session;
		if (!valid(keeper)) {
			cancelExam(session, "The Animal Keeper is gone.");
			continue;
		}
		if (!wolves.every((w) => valid(w) && distance(w.location, keeper.location) <= LEAD_RANGE + 4)) {
			cancelExam(session, "The wolf left before the examination was done.");
			continue;
		}
		const elapsed = t - session.start;
		const focus = wolves[Math.floor(elapsed / 40) % wolves.length];
		safe(() => keeper.teleport(session.anchor, { facingLocation: focus.location }));
		if (elapsed % 20 === 0 && elapsed > 0) {
			particles(focus, "minecraft:villager_happy", 2, 0.4, 0.6);
			const sounds = ["item.book.page_turn", "mob.wolf.panting", "mob.villager.idle", "mob.wolf.bark"];
			sound(elapsed % 40 === 0 ? keeper : focus, sounds[(elapsed / 20) % sounds.length]);
		}
		if (elapsed >= EXAM_TICKS) {
			endExam(session);
			finishExam(session);
		}
	}
}

function worldSalt() {
	let salt = world.getDynamicProperty(WORLD_SALT);
	if (typeof salt !== "string") {
		salt = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
		world.setDynamicProperty(WORLD_SALT, salt);
	}
	return salt;
}

export function wolfReport(wolf, t = now()) {
	const genes = ensureGenes(wolf);
	const health = safe(() => wolf.getComponent("minecraft:health"));
	return {
		name: displayName(wolf, "Unnamed Wolf"),
		reg: regOf(wolf),
		gen: genOf(wolf),
		genes,
		health: health?.currentValue ?? 0,
		maxHealth: health?.effectiveMax ?? 0,
		baby: isBaby(wolf),
		collarColor: safe(() => wolf.getComponent("minecraft:color")?.value),
		team: safe(() => wolf.getProperty("dogfight:team")) ?? 0,
		state: safe(() => wolf.getProperty(STATE)) ?? 0,
		fatigued: isFatigued(wolf),
		lineage: lineageOf(wolf),
		mutations: mutationsOf(wolf),
		restDays: restDaysOf(wolf, t),
		rest: restOf(wolf, t)
	};
}

function finishExam(session) {
	const { keeper, wolves, player, itemId } = session;
	const t = now();
	const name = keeperName(keeper);
	const code = "AK-" + hashCode(keeper.id, 4);
	const data = wolves.map((w) => wolfReport(w, t));
	const seal = hashCode([worldSalt(), keeper.id, itemId, t, ...data.map((d) => d.reg)].join("|"), 8).replace(/(.{4})/, "$1-");
	const report = buildReport(itemId, data, { name, code }, { seal, day: Math.floor(t / 24000) + 1 });

	const book = new ItemStack("minecraft:written_book", 1);
	const bookComponent = book.getComponent("minecraft:book");
	bookComponent.setContents(report.pages);
	bookComponent.signBook(report.title, `${name}, Animal Keeper`);
	safe(() => book.setLore(report.lore));

	const dir = valid(player) ? player.location : keeper.location;
	const len = Math.max(0.001, distance(dir, keeper.location));
	const drop = {
		x: keeper.location.x + ((dir.x - keeper.location.x) / len) * 0.8,
		y: keeper.location.y + 1,
		z: keeper.location.z + ((dir.z - keeper.location.z) / len) * 0.8
	};
	safe(() => keeper.dimension.spawnItem(book, drop));
	sound(keeper, "mob.villager.yes");
	sound(keeper, "random.pop");
	particles(keeper, "minecraft:villager_happy", 5, 0.4, 1.4);
	if (valid(player)) actionBar(player, "§aThe Animal Keeper hands over the signed report.");
}
