# Dangerous Steak (Bedrock addon)

A separate addon from Vultrom: its own packs, its own UUIDs and its own downloads. It adds **Dangerous Steak**, which makes tamed dogs fight each other, and 16 **Collars** that set a dog's collar color and decide the teams.

## Download

| File | What |
|------|------|
| **[DangerousSteak-1.0.0.mcaddon](./dist/DangerousSteak-1.0.0.mcaddon)** | Both packs (easiest) |
| [DangerousSteak_BP-1.0.0.mcpack](./dist/DangerousSteak_BP-1.0.0.mcpack) | Behavior pack only |
| [DangerousSteak_RP-1.0.0.mcpack](./dist/DangerousSteak_RP-1.0.0.mcpack) | Resource pack only |

Requires Minecraft Bedrock **1.26.50 or newer**. No experiments. Double-click the `.mcaddon`, then turn on **Dangerous Steak Behavior** and **Dangerous Steak Resources** in the world's settings. It works alongside Vultrom.

## Crafting

| Item | Recipe (crafting table) |
|------|--------|
| **Dangerous Steak** | 1 Steak (cooked beef) in the middle, 8 Rotten Flesh around it |
| **Collar** (16 colors) | 1 dye in the middle, 8 String around it. The dye picks the color: Red Dye → Red Collar |

## How it works

1. **Collars** are cosmetic. As the dog's owner, use a Collar on your adult tamed dog to change its collar color. The Collar is used up, except in creative.
2. **Dangerous Steak:** as the owner, feed it to an adult tamed dog. The dog gets **skull bubbles** instead of hearts, and stays in a fighting mood for **2 minutes**. Feeding it again restarts the 2 minutes.
3. Two dogs in a fighting mood that are within 24 blocks of each other **start fighting**. The skull bubbles stop and they **fight to the death**. While it's fighting, a dog won't sit or take anything, and it won't teleport back to you.
4. A dog fed while **sitting** keeps its fighting mood but waits. It joins in once you stand it up, if that happens before the 2 minutes run out.
5. **Teams:** dogs wearing the **same Collar color** are teammates and never fight each other. Dogs with **different Collar colors** fight. So 2 red-collar dogs against 2 blue-collar dogs is a 2-on-2. A dog that never got a Collar (the plain red collar it was tamed with) is on no team and fights every other dog. If you dye a collared dog's collar with plain dye, its team changes to the new color.
6. A fight ends for a dog when no enemy dog is still fighting within 48 blocks, usually because the enemies are dead. The winners calm down. A fighting-mood dog that finds no opponent in 2 minutes calms down too (smoke puff and a whine).
7. Players can eat Dangerous Steak too. It fills you up like a steak, but you also get Nausea, Poison and Hunger.

## Art

Mason's art: the full-size originals are in `art/` (`collars-sheet.png`, a 4×4 sheet of all 16 collars, and `dangerous-steak.png`). `tools/import_art.py` (needs Pillow) shrinks them to the 16×16 item textures in `DangerousSteak_RP/textures/items/` and makes both 64×64 pack icons from the steak. The originals are upscaled pixel art on a slightly uneven grid, so each 16×16 pixel takes the middle color of its spot in the original.

To change the art, replace a file in `art/` (same layout), then run:

```bash
python3 DangerousSteak/tools/import_art.py
DangerousSteak/tools/build-dist.sh
```

The skull bubble (`DangerousSteak_RP/textures/particle/dogfight_skull.png`, 8×8) is still the generated placeholder. `make_placeholder_art.py` only draws missing files, so it never overwrites the real art.

## Folder layout

| Path | Role |
|------|------|
| `DangerousSteak_BP/` | Behavior pack: items, recipes, `entities/wolf.json`, `scripts/main.js` (events, the half-second fight scan, messages), `scripts/brawl.js` (fight and team rules) |
| `DangerousSteak_RP/` | Resource pack: item textures, the skull particle (`particles/skull.json`), interact-button text |
| `art/` | Full-size source art (not in the packs) |
| `vanilla/wolf.json` | Mojang's wolf from [bedrock-samples](https://github.com/Mojang/bedrock-samples) (v1.26.70.3), the input for `generate.py` |
| `tools/generate.py` | Writes the items, recipes, item atlas, lang file and `entities/wolf.json` |
| `tools/import_art.py` | `art/` → 16×16 item textures and pack icons |
| `tools/make_placeholder_art.py` | Draws any missing placeholder textures |
| `tools/test.mjs` | Pack consistency checks, fight rules, and `main.js` run against a mock `@minecraft/server` (`node DangerousSteak/tools/test.mjs`) |
| `tools/build-dist.sh` | Regenerates, tests and zips `dist/` |
| `dist/` | Downloads |

### Technical notes

- **Identifiers:** `dogfight:dangerous_steak`, `dogfight:<color>_collar`, particle `dogfight:skull`.
- **Wolf override:** the behavior pack replaces `minecraft:wolf` with the vanilla wolf plus:
  - three properties: `dogfight:state` (0 calm, 1 fighting mood, 2 fighting), `dogfight:team` (0 none, 1–16 = collar color + 1) and `dogfight:sitting`, which an `environment_sensor` keeps in step with `is_sitting` because the Script API can't read sitting;
  - owner-only `minecraft:interact` entries for the steak and the collars;
  - extra `nearest_attackable_target` entries that send a fighting, standing dog after fighting, standing wolves of other teams;
  - a fighting dog no longer gets `teleport_to_owner`.

  Another addon that also replaces the wolf will conflict with this one. After a Minecraft update changes the wolf, put the new `wolf.json` in `vanilla/` and run `tools/build-dist.sh`.
- **Script** (`@minecraft/server` 1.15.0): every 10 ticks it scans wolves tagged `dogfight_active`, shows skull particles, starts and ends fights, and times out the fighting mood using a rage end time stored in world ticks (`dogfight:rage_until`), so the timer survives a reload.
