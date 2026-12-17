/**
 * Animal Keeper report books: pure text, no @minecraft/server (tools/test.mjs checks them).
 * buildReport(kind, wolves, keeper, meta) → { title, pages, lore } for a signed written book.
 * Pages stay short (a Bedrock book page shows about 14 short lines).
 */
import { CLASSES, GENES, GENE_LABELS, classify, forecast, roman } from "./genetics.js";

export const REPORT_KINDS = {
	"dogfight:novice_report": { kind: "novice", title: "Health Exam", heading: "Health Examination", wolves: 1 },
	"dogfight:apprentice_report": { kind: "apprentice", title: "Physical Report", heading: "Physical Attributes", wolves: 1 },
	"dogfight:journeyman_report": { kind: "journeyman", title: "Genetic Report", heading: "Genetic Examination", wolves: 1 },
	"dogfight:expert_report": { kind: "expert", title: "Ancestry Report", heading: "Ancestry and Mutations", wolves: 1 },
	"dogfight:master_report": { kind: "master", title: "Breeding Report", heading: "Breeding Compatibility", wolves: 2 }
};

const COLOR_NAMES = [
	"White", "Orange", "Magenta", "Light Blue", "Yellow", "Lime", "Pink", "Gray",
	"Light Gray", "Cyan", "Purple", "Blue", "Brown", "Green", "Red", "Black"
];
const PHYSICAL_NOTES = {
	strength: { Exceptional: "a crushing bite", Strong: "a hard bite", "Above Average": "a firm bite", Average: "an ordinary bite", "Below Average": "a soft bite", Weak: "a feeble bite" },
	vitality: { Exceptional: "a mighty frame", Strong: "a sturdy frame", "Above Average": "a solid frame", Average: "an ordinary frame", "Below Average": "a slight frame", Weak: "a frail frame" },
	agility: { Exceptional: "blinding speed", Strong: "a quick stride", "Above Average": "a lively pace", Average: "an ordinary pace", "Below Average": "a slow pace", Weak: "a plodding gait" }
};

function header(wolf, heading) {
	return `§l${wolf.name}§r\n${heading}\n§8${wolf.reg}§r\n`;
}

function condition(wolf) {
	const ratio = wolf.maxHealth > 0 ? wolf.health / wolf.maxHealth : 1;
	if (ratio >= 0.95) return "Healthy";
	if (ratio >= 0.7) return "Lightly wounded";
	if (ratio >= 0.35) return "Wounded";
	return "Badly wounded";
}

function collar(wolf) {
	const color = COLOR_NAMES[wolf.collarColor] ?? "None";
	return wolf.team > 0 ? `${color} (${COLOR_NAMES[wolf.team - 1]} team)` : `${color} (no team)`;
}

function temper(wolf) {
	return wolf.state === 2 ? "In a fight" : wolf.state === 1 ? "Battle-ready" : "Calm";
}

function signature(keeper, meta) {
	return `Examined by\n§o${keeper.name}§r\nAnimal Keeper\n§8${keeper.code}§r\n\nDay ${meta.day}\n§8Seal ${meta.seal}§r`;
}

function geneLines(wolf, genes) {
	return genes.map((g) => `${GENE_LABELS[g]}: ${classify(wolf.genes[g])}`).join("\n");
}

function parentLine(p) {
	return p ? `${p.name}\n§8${p.reg}, gen. ${roman(p.gen ?? 1)}§r` : "Unknown";
}

function mutationLines(wolf) {
	const list = wolf.mutations ?? [];
	if (list.length === 0) return ["No mutations found."];
	return list.map((m) => {
		const sign = m.delta > 0 ? "+" : "−";
		const what = m.kind === "strain" ? "strained" : m.delta > 0 ? "improved" : "weakened";
		return `${GENE_LABELS[m.gene]} ${what} ${sign}${Math.abs(m.delta)}`;
	});
}

function restLine(wolf) {
	if (wolf.baby) return "Too young to breed.";
	return wolf.restDays > 0 ? `Needs ${wolf.restDays} more day${wolf.restDays === 1 ? "" : "s"} of rest before breeding.` : "Rested and ready to breed.";
}

export function buildReport(itemId, wolves, keeper, meta) {
	const info = REPORT_KINDS[itemId];
	if (!info) throw new Error(`not a report order: ${itemId}`);
	const [wolf, mate] = wolves;
	const pages = [];
	switch (info.kind) {
		case "novice":
			pages.push(
				header(wolf, info.heading) +
					`\nCondition: ${condition(wolf)}\nAge: ${wolf.baby ? "Puppy" : "Adult"}\nCollar: ${collar(wolf)}\nTemper: ${temper(wolf)}\nStamina: ${wolf.fatigued ? "Tired" : "Rested"}`
			);
			break;
		case "apprentice": {
			const lines = ["strength", "vitality", "agility"].map((g) => {
				const c = classify(wolf.genes[g]);
				return `${GENE_LABELS[g]}: ${c}\n§8${PHYSICAL_NOTES[g][c]}§r`;
			});
			pages.push(header(wolf, info.heading) + "\n" + lines.join("\n"));
			break;
		}
		case "journeyman":
			pages.push(header(wolf, info.heading) + `\nGeneration: ${roman(wolf.gen)}\n\n` + geneLines(wolf, GENES));
			break;
		case "expert": {
			const parents = wolf.lineage?.parents ?? [];
			const grand = wolf.lineage?.grandparents ?? [];
			pages.push(
				header(wolf, info.heading) +
					`\nGeneration: ${roman(wolf.gen)}\n\n§lParents§r\n${parentLine(parents[0])}\n${parentLine(parents[1])}`
			);
			pages.push(
				`§lGrandparents§r\n${grand.length ? grand.map((g) => `${g.name} §8${g.reg}§r`).join("\n") : "Unknown"}`
			);
			const strained = (wolf.mutations ?? []).some((m) => m.kind === "strain");
			pages.push(
				`§lMutations§r\n${mutationLines(wolf).join("\n")}` +
					(strained ? "\n\n§8Strained: weakened because its parents were bred again too soon.§r" : "")
			);
			pages.push(`§lGenes§r\n${geneLines(wolf, GENES)}\n\n${restLine(wolf)}`);
			break;
		}
		case "master": {
			pages.push(
				`§lBreeding Compatibility§r\n\n${wolf.name}\n§8${wolf.reg}§r\nand\n${mate.name}\n§8${mate.reg}§r\n\n${restLine(wolf)}\n${restLine(mate)}`
			);
			const rest = Math.min(wolf.rest ?? 1, mate.rest ?? 1);
			const lines = forecast(wolf.genes, mate.genes, rest).map((f) => `${GENE_LABELS[f.gene]}:\n ${f.likely}`);
			pages.push(`§lLikely in a puppy§r\n${lines.join("\n")}`);
			let verdict;
			if (wolf.baby || mate.baby) verdict = "One of them is a puppy. Come back when both are grown.";
			else if (rest < 0.7) verdict = "Rest them first. Bred now, the puppy will very likely be weaker than both parents.";
			else {
				const score = GENES.reduce((s, g) => s + wolf.genes[g] + mate.genes[g], 0) / 10;
				verdict = score >= 7 ? "A promising pairing." : score >= 4.5 ? "A sound pairing." : "A modest pairing.";
			}
			pages.push(`§lVerdict§r\n${verdict}\n\nPuppies take each trait from either parent and may turn out stronger or weaker. Nothing here is certain.`);
			break;
		}
	}
	pages.push(signature(keeper, meta));
	const names = wolves.map((w) => w.name).join(" & ");
	return {
		title: info.title,
		pages,
		lore: [`§7${names}`, `§6Sealed by ${keeper.name}, Animal Keeper`, `§8Seal ${meta.seal}`]
	};
}

export { CLASSES };
