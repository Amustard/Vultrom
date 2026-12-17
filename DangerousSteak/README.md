# Dangerous Steak (Bedrock addon)

A separate addon from Vultrom: its own packs, its own UUIDs and its own downloads.

- **Dangerous Steak** makes tamed dogs fight each other.
- 16 **Collars** set a dog's collar color and decide the teams.
- **Wolf genetics**: every wolf has five genes, and puppies inherit them.
- The **Animal Keeper**, a villager who works at a **Kennel Table**, sells examinations of your wolves as signed report books.
- The **Battle Horn** sends seated, battle-ready dogs into the fight all at once.

## Download

| File | What |
|------|------|
| **[DangerousSteak-1.1.1.mcaddon](./dist/DangerousSteak-1.1.1.mcaddon)** | Both packs (easiest) |
| [DangerousSteak_BP-1.1.1.mcpack](./dist/DangerousSteak_BP-1.1.1.mcpack) | Behavior pack only |
| [DangerousSteak_RP-1.1.1.mcpack](./dist/DangerousSteak_RP-1.1.1.mcpack) | Resource pack only |

Requires Minecraft Bedrock **1.26.50 or newer**. No experiments are needed. Double-click the `.mcaddon`, then turn on **Dangerous Steak Behavior** and **Dangerous Steak Resources** in the world's settings. It works alongside Vultrom.

Updating from 1.0.0: replace both packs. Dogs that already exist keep their collars and teams. When the addon first sees a wolf, it gives that wolf random natural genes.

## Crafting

| Item | Recipe (crafting table) |
|------|--------|
| **Dangerous Steak** | 1 Steak (cooked beef) in the middle, 8 Rotten Flesh around it |
| **Collar** (16 colors) | 1 dye in the middle, 8 String around it. The dye picks the color: Red Dye → Red Collar |
| **Kennel Table** | Top row: Bone, Book, Bone. Middle and bottom rows: 3 planks each (any wood) |
| **Battle Horn** | Bone in the top-right corner; Bone, Bone in the middle row (left and center); Iron Ingot, Leather in the bottom row (left and center). It's a horn shape with a grip. |

The Animal Keeper also sells collars, the Dangerous Steak and the Battle Horn at higher levels.

## Dog fights

1. **Collars** are cosmetic. As the dog's owner, use a Collar on your adult tamed dog to change its collar color. The Collar is used up, except in creative.
2. **Dangerous Steak:** as the owner, feed it to an adult tamed dog. The dog becomes **battle-ready**: it shows **skull bubbles** instead of hearts for **2 minutes**. Feeding it again restarts the 2 minutes.
3. Two battle-ready dogs within 24 blocks of each other **start fighting**. The skull bubbles stop and they **fight to the death**: they chase each other with the normal wolf AI, leap at each other, and bite about once a second (Strength changes how hard). A fight between two average dogs lasts around 10–20 seconds. While it's fighting, a dog won't sit or take anything, and it won't teleport back to you.
4. A dog fed while **sitting** stays battle-ready but waits. It joins in once you stand it up, if that happens before the 2 minutes run out.
5. **Teams:** dogs with the **same Collar color** are teammates and never fight each other. Dogs with **different Collar colors** fight, so 2 red-collar dogs against 2 blue-collar dogs is a 2-on-2. A dog that never got a Collar (it still has the plain red collar it was tamed with) is on no team and fights every other dog. If you dye a collared dog's collar with plain dye, its team changes to the new color.
6. A fight ends for a dog when no enemy dog is still fighting within 48 blocks, usually because the enemies are dead. The winners calm down. A battle-ready dog that finds no opponent in 2 minutes calms down too, with a smoke puff and a whine.
7. Players can eat Dangerous Steak. It fills you up like a steak, but you also get Nausea, Poison and Hunger.

### Battle stay and the Battle Horn

- **Battle stay:** with an **empty hand**, click your own battle-ready dog. It sits ready for battle and won't move. Click it again to stand it up yourself. The battle stay ends on its own when the 2 minutes run out.
- **Battle Horn:** blow it (hold it and press use) and every **seated, battle-ready** dog within **16 blocks** stands up at the same moment, whoever owns it. Then the fight starts.
  - Only dogs that ate Dangerous Steak hear it. Feeding the steak is how an owner opts in. Ordinary seated dogs stay seated.
  - The horn never makes a dog battle-ready by itself.
  - If the battle-ready dogs nearby are all on the same team, nothing happens ("No rival team answers the horn"). A dog never attacks anything but enemy battle-ready dogs.
  - The horn has a 5-second cooldown. It sounds like a raid horn pitched up, with a wolf howl.
- The horn stands up **battle-stay** dogs reliably. Dogs sat the **ordinary way** (empty-hand click before feeding) are released on a best-effort basis; see [Not yet tested in game](#not-yet-tested-in-game). For a planned horn start, put fed dogs in battle stay.

## Wolf genetics

Every wolf has five genes, each from 1 to 10. They are stored on the wolf, so they survive world restarts, unloaded chunks, taming and multiplayer.

| Gene | Effect on a tamed wolf | 1 → 5 → 10 |
|------|--------|-----------|
| **Strength** | Bite damage | ×0.6 → ×1.0 → ×1.5 |
| **Vitality** | Max health | 30 → 40 → 52 |
| **Agility** | Movement speed | 0.27 → 0.30 → 0.34 |
| **Endurance** | How long it fights before tiring out (Slowness and a weaker bite) | 12 s → 28 s → 48 s of non-stop fighting; tired for 13 s → 9 s → 4 s |
| **Resilience** | Knockback resistance | 0% → 20% → 45% |

Gene 5 matches a vanilla tamed wolf. Genes only take effect once a wolf is tamed, so wild wolves behave like vanilla.

- **Natural wolves** (spawned, or already in the world when you add the addon, tamed or not) get random genes centered on Average. Each step up is much rarer: about 1 gene in 20 is Strong (8–9) or better, and only 1 in about 300 is a 10.
- **Puppies** take each gene from one parent or the other, at random. Then a small mutation may happen: about 1 gene in 8 moves by one step, up or down. High genes tend to slip back, so champion lines need work to keep. A jump of +2 is about 1 in 700, and +3 is about 1 in 10,000.
- A puppy takes **its coat** from either parent.
- **Rest:** a wolf that bred less than **3 in-game days** ago is tired. Breed it again right after vanilla's cooldown and its puppy almost surely comes out worse than both parents ("strained" genes). The odds get better as the days pass, and are back to normal after 3 days.
- Each wolf gets a registry number (like `W-3F2A1`) and a **generation**: natural wolves are generation I, and a puppy is one more than its higher parent. The addon also records parents, grandparents and mutations for the reports.

## The Animal Keeper

- Place a **Kennel Table** near a village. The nearest **unemployed** adult villager within 8 blocks takes the job and becomes an **Animal Keeper**: a villager in a leather apron with a bone on the bib. Nitwits, children and villagers with other jobs don't take it. A table employs one Keeper. If its Keeper dies, the next unemployed villager nearby takes over.
- The Keeper is a vanilla-style villager, with the vanilla trade screen, levels and restocking. A name tag renames him, and the reports he signs use that name. Otherwise he gets a random name.
- **Examinations** are sold as glinting books named after their level:

  | Level | Trade | Price | The report |
  |------|------|------|------|
  | Novice | **Novice Report** | 2 emeralds | Health examination: condition, age, collar and team, temper, stamina |
  | Apprentice | **Apprentice Report** | 5 emeralds | Physical attributes: strength, vitality, agility |
  | Journeyman | **Journeyman Report** | 10 emeralds | Complete genetic report: generation and all five genes |
  | Expert | **Expert Report** | 16 emeralds | Ancestry and mutations: parents, grandparents, every mutation, all genes, rest needed |
  | Master | **Master Report** | 24 emeralds | Breeding compatibility of two wolves: likely traits of a puppy (no promises), rest, a verdict |

  Other trades: bones for emeralds, leads, cooked beef, red/blue/yellow/green Collars, armadillo scutes for emeralds, wolf armor, rabbit stew (a recovery meal), Dangerous Steak and the Battle Horn.

- **To get an examination:** buy the report, then **use the report on the wolf** you want examined (tap or right-click the wolf while holding the report; the button says **Examine**). For the Master Report, use it on both wolves, one after the other. The report isn't used up by the click, and the wolf doesn't sit.
  - Near the Keeper (within 8 blocks), the exam starts right away. Anywhere else, the wolf is chosen, and the exam starts once you bring it to a Keeper (within 5 minutes).
  - Holding the wolf on a lead near the Keeper also works.
- During the exam, the Keeper stops, looks the wolf over for about 5 seconds (villager and wolf sounds, page turning, sparkles), then drops a **signed written book**. If the wolf leaves or dies first, you get the report order back.
- Reports describe genes in words, not numbers: **Exceptional** (10), **Strong** (8–9), **Above Average** (6–7), **Average** (4–5), **Below Average** (3), **Weak** (1–2). Example: *"Fenrir — Genetic Examination / Generation: III / Strength: Exceptional / Vitality: Above Average / …"*.
- A report is an ordinary written book: keep it, trade it, put it on a lectern. Its last page is the Keeper's signature: his name, his keeper code (`AK-xxxx`), the day, and a **seal**. The seal is a code made from a secret stored in the world, the Keeper, the wolf and the time.
  - Players can write a book that *says* anything. But they can't give it the item lore under the title ("Sealed by Hob, Animal Keeper", "Seal 1A2B-3C4D"), and they can't produce a seal that matches.
  - Copying a report with a Book and Quill most likely leaves the lore off the copy (not yet checked in game), so a book without the lore isn't an original.

## Balancing

Report prices, the other trades and their levels are tables at the top of `tools/generate.py` (`REPORTS`, `KEEPER_TIERS`). Gene effects and odds are in `DangerousSteak_BP/scripts/genetics.js` (and the matching tables in `generate.py`). After a change, run `DangerousSteak/tools/build-dist.sh`. It regenerates the packs and checks that the two sets of tables still agree.

## Not yet tested in game

Everything here is checked by `tools/test.mjs`: the pack files, and all scripts running against a mock of the Script API, with the wolf's own events from `wolf.json`. Version 1.1.0 was tried in game: dogs chased each other but rarely bit, and the Keeper didn't find leashed wolves. 1.1.1 fixes both (script-driven bites; use the report on the wolf), but **1.1.1 itself hasn't been played yet.** These parts depend on game behavior the tests can't confirm:

- **Horn on dogs sat the ordinary way.** Bedrock gives add-ons no way to stand up a sitting wolf. For these dogs, the horn removes the wolf's "stay while sitting" goal and the resource pack draws the dog standing. If this doesn't free the dog in game, battle stay (which the addon controls fully) still works.
- **Parents.** Bedrock doesn't tell scripts who a puppy's parents are, so the two nearest grown tamed wolves (within 8 blocks) count as the parents. Breed away from other tamed wolves for accurate pedigrees.
- **Owner.** Battle stay works for the player who fed the dog its Dangerous Steak. Feeding and collaring only work for the owner, so that player is the owner.
- **Animal Keeper hiring.** This is done by script, like Vultrom's Jeweler, because add-ons can't add a vanilla job site. The table has to be placed by a player; tables placed with commands or structures aren't tracked.

## Art

- **Mason's art:** the full-size originals are in `art/`: `collars-sheet.png` (a 4×4 sheet of all 16 collars) and `dangerous-steak.png`. `tools/import_art.py` (needs Pillow) shrinks them to the 16×16 item textures and makes both 64×64 pack icons. The originals are upscaled pixel art on a slightly uneven grid, so each 16×16 pixel takes the middle color of its spot in the original.
- **Vanilla-style art:** `tools/make_vanilla_style_art.py` (needs Pillow and internet access) builds these from Mojang's own textures:
  - the Kennel Table (spruce and dark oak; an open book, a bone and a brush on top; a lead and a collar on the front);
  - the Battle Horn (a goat horn in bone white with a gold rim and a red band);
  - the Animal Keeper (a plains villager with the butcher's apron re-tanned as leather and a bone on the bib).
- Report books use the vanilla written-book icon.

To change Mason's art, replace a file in `art/` (same layout), then run:

```bash
python3 DangerousSteak/tools/import_art.py
DangerousSteak/tools/build-dist.sh
```

The skull bubble (`DangerousSteak_RP/textures/particle/dogfight_skull.png`, 8×8) is still the generated placeholder. `make_placeholder_art.py` only draws missing files, so it never overwrites real art.

## Folder layout

| Path | Role |
|------|------|
| `DangerousSteak_BP/` | Behavior pack: items, recipes, `entities/wolf.json`, `entities/animal_keeper.json`, `blocks/kennel_table.json`, `trading/`, `scripts/` |
| `DangerousSteak_BP/scripts/` | `main.js` (feeding, collars, battle stay, the fight scan), `brawl.js` (fight and team rules), `combat.js` (bites and leaps in a fight), `dogstate.js` (sitting and state changes), `genetics.js` (gene rules), `wolves.js` (genes in the world, breeding, bite strength, fatigue), `keeper.js` (Kennel Tables, hiring, examinations), `reports.js` (report text), `horn.js` (Battle Horn), `util.js` |
| `DangerousSteak_RP/` | Resource pack: textures, the skull particle, the Animal Keeper's model, render controller and sounds, the Kennel Table model, the wolf sitting-pose override, text |
| `art/` | Full-size source art (not in the packs) |
| `vanilla/` | Mojang's wolf from [bedrock-samples](https://github.com/Mojang/bedrock-samples) (v1.26.70.3), and Vultrom's Jeweler (a `villager_v2` copy); inputs for `generate.py` |
| `tools/generate.py` | Writes the items, recipes, trades, item and block atlases, lang file, `wolf.json`, the Animal Keeper and the Kennel Table |
| `tools/import_art.py`, `tools/make_vanilla_style_art.py`, `tools/make_placeholder_art.py` | Art |
| `tools/test.mjs` | Pack consistency checks, gene and report rules, and all scripts run against a mock `@minecraft/server` 2.x (`node DangerousSteak/tools/test.mjs`) |
| `tools/build-dist.sh` | Regenerates, tests and zips `dist/` |
| `dist/` | Downloads |

### Technical notes

- **Identifiers:**
  - items `dogfight:dangerous_steak`, `dogfight:<color>_collar`, `dogfight:battle_horn`, `dogfight:<level>_report`;
  - block `dogfight:kennel_table`;
  - entity `dogfight:animal_keeper`;
  - particle `dogfight:skull`.
- **Wolf override:** the behavior pack replaces `minecraft:wolf` with the vanilla wolf plus:
  - **properties:**
    - `dogfight:state` (0 calm, 1 battle-ready, 2 fighting);
    - `dogfight:team` (0 none, 1–16 = collar color + 1);
    - `dogfight:sitting`, which an `environment_sensor` keeps in step with `is_sitting` because the Script API can't read sitting;
    - `dogfight:hold` (battle stay) and `dogfight:released` (horn-released sit), both synced to the client for the sitting pose;
    - the five genes (0 = not rolled yet);
  - **component groups:** `dogfight:vitality_N`, `agility_N` and `resilience_N` for gene effects; `dogfight:hold` (movement 0); `dogfight:stay_slot` (the sit goal, so it can be removed for a release);
  - owner-only `minecraft:interact` entries for the steak and the collars;
  - extra `nearest_attackable_target` entries that send a fighting, standing dog after fighting, standing wolves of other teams;
  - `teleport_to_owner` is off while a dog is fighting or in battle stay.

  Another addon that also replaces the wolf will conflict with this one. After a Minecraft update changes the wolf, put the new `wolf.json` in `vanilla/` and run `tools/build-dist.sh`.
- **Resource pack wolf change:** it overrides `controller.animation.wolf.sitting` so a dog in battle stay is drawn sitting and a released dog is drawn standing.
- **Script** (`@minecraft/server` 2.10.0, timings are in ticks):
  - **Every 10:** the fight scan (wolves tagged `dogfight_active`: skulls, starting and ending fights, the 2-minute timeout stored in world ticks so it survives a reload), examination orders and fatigue.
  - **Every 40:** genes (new wolves, and effects for tamed ones) and Kennel Tables (hiring).
  - **Every 5:** fighting dogs next to an enemy bite (4 damage dealt as the dog's attack, so Strength, fatigue and the victim's retaliation all apply); dogs a few blocks away leap at it.
  - **Every 2:** running examinations.
- **Saved data:**
  - **On each wolf (dynamic properties):** registry number, generation, lineage, mutations, last bred time and owner.
  - **On the world:** the list of Kennel Tables and the seal secret.
