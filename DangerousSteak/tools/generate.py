#!/usr/bin/env python3
"""Generate the Dangerous Steak addon's data files.

Writes, from the tables below and Mojang's vanilla wolf (vanilla/wolf.json):
  DangerousSteak_BP/items/            dangerous_steak.json + 16 <color>_collar.json
  DangerousSteak_BP/recipes/          the same 17 shaped recipes
  DangerousSteak_BP/entities/wolf.json  vanilla wolf + dog-fight additions (see patch_wolf)
  DangerousSteak_RP/textures/item_texture.json
  DangerousSteak_RP/texts/en_US.lang  interact button labels

Run from anywhere: python3 DangerousSteak/tools/generate.py
After a Minecraft update, replace vanilla/wolf.json with the new
https://github.com/Mojang/bedrock-samples/blob/main/behavior_pack/entities/wolf.json
and run this again.
"""
import copy
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BP = ROOT / "DangerousSteak_BP"
RP = ROOT / "DangerousSteak_RP"
NS = "dogfight"

# Bedrock collar color index (minecraft:color value) = position in this list.
COLORS = [
    ("white", "White"),
    ("orange", "Orange"),
    ("magenta", "Magenta"),
    ("light_blue", "Light Blue"),
    ("yellow", "Yellow"),
    ("lime", "Lime"),
    ("pink", "Pink"),
    ("gray", "Gray"),
    ("light_gray", "Light Gray"),
    ("cyan", "Cyan"),
    ("purple", "Purple"),
    ("blue", "Blue"),
    ("brown", "Brown"),
    ("green", "Green"),
    ("red", "Red"),
    ("black", "Black"),
]

STEAK = f"{NS}:dangerous_steak"
STATE = f"{NS}:state"  # 0 calm, 1 enraged (skull bubbles), 2 fighting
TEAM = f"{NS}:team"  # 0 no Collar (fights every dog), 1..16 = collar color index + 1
SITTING = f"{NS}:sitting"  # mirrors the vanilla sit state so the script can read it
FIGHT_RANGE = 32


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent="\t", ensure_ascii=False) + "\n", encoding="utf-8")


def strip_comments(text):
    """Remove // comments outside strings (Mojang's sample files use them)."""
    out = []
    for line in text.splitlines():
        in_str = False
        esc = False
        for i, ch in enumerate(line):
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = not in_str
            elif ch == "/" and not in_str and line[i : i + 2] == "//":
                line = line[:i]
                break
        out.append(line)
    return "\n".join(out)


def item(identifier, name, texture, extra=None):
    components = {
        "minecraft:max_stack_size": 64,
        "minecraft:icon": {"textures": {"default": texture}},
        "minecraft:display_name": {"value": name},
    }
    components.update(extra or {})
    return {
        "format_version": "1.21.40",
        "minecraft:item": {
            "description": {"identifier": identifier, "menu_category": {"category": "items"}},
            "components": components,
        },
    }


def recipe(identifier, pattern, key):
    return {
        "format_version": "1.20.10",
        "minecraft:recipe_shaped": {
            "description": {"identifier": identifier},
            "tags": ["crafting_table"],
            "pattern": pattern,
            "key": {k: {"item": v} for k, v in key.items()},
            "result": {"item": identifier, "count": 1},
        },
    }


def int_prop(subject, domain, value, operator="=="):
    return {"test": "int_property", "subject": subject, "domain": domain, "operator": operator, "value": value}


def not_sitting(subject):
    return {"test": "bool_property", "subject": subject, "domain": SITTING, "operator": "!="}


def fight_targets():
    """nearest_attackable_target entries: a fighting, standing dog targets every fighting,
    standing wolf of another team. Team 0 (no Collar) is everybody's enemy."""
    base = [
        int_prop("self", STATE, 2),
        not_sitting("self"),
        {"test": "is_family", "subject": "other", "value": "wolf"},
        int_prop("other", STATE, 2),
        not_sitting("other"),
    ]
    entries = [{"filters": {"all_of": base + [int_prop("self", TEAM, 0)]}, "max_dist": FIGHT_RANGE}]
    entries.append({"filters": {"all_of": base + [int_prop("other", TEAM, 0)]}, "max_dist": FIGHT_RANGE})
    for team in range(1, len(COLORS) + 1):
        entries.append(
            {
                "filters": {
                    "all_of": base
                    + [int_prop("self", TEAM, team), int_prop("other", TEAM, team, "!="), int_prop("other", TEAM, 0, "!=")]
                },
                "max_dist": FIGHT_RANGE,
            }
        )
    return entries


def owner_holding(item_id):
    return [
        {"test": "is_family", "subject": "other", "value": "player"},
        {"test": "is_owner", "subject": "other", "value": True},
        {"test": "has_equipment", "subject": "other", "domain": "hand", "value": item_id},
        int_prop("self", STATE, 2, "!="),
    ]


def interactions():
    """Owner-only interactions: they use up the item (not in creative) and fire an event the
    script listens for. They match before the vanilla sit toggle, so feeding doesn't sit the dog."""
    out = [
        {
            "on_interact": {
                "filters": {"all_of": owner_holding(STEAK)},
                "event": f"{NS}:fed_dangerous_steak",
                "target": "self",
            },
            "use_item": True,
            "swing": True,
            "interact_text": "action.interact.dogfight.feed_steak",
        }
    ]
    for color, _ in COLORS:
        out.append(
            {
                "on_interact": {
                    "filters": {"all_of": owner_holding(f"{NS}:{color}_collar")},
                    "event": f"{NS}:collar_{color}",
                    "target": "self",
                },
                "use_item": True,
                "swing": True,
                "interact_text": "action.interact.dogfight.collar",
            }
        )
    return out


def patch_wolf(wolf):
    ent = wolf["minecraft:entity"]
    props = ent["description"].setdefault("properties", {})
    props[STATE] = {"type": "int", "range": [0, 2], "default": 0, "client_sync": False}
    props[TEAM] = {"type": "int", "range": [0, len(COLORS)], "default": 0, "client_sync": False}
    props[SITTING] = {"type": "bool", "default": False, "client_sync": False}

    groups = ent["component_groups"]
    tame = groups["minecraft:wolf_tame"]
    tame["minecraft:behavior.nearest_attackable_target"]["entity_types"].extend(fight_targets())
    # Don't teleport out of a fight to the death.
    teleport = tame["minecraft:behavior.teleport_to_owner"]
    teleport["filters"] = {"all_of": [teleport["filters"], int_prop("self", STATE, 2, "!=")]}

    interact = groups["minecraft:wolf_armorable"]["minecraft:interact"]
    interact["interactions"] = interactions() + interact["interactions"]

    sensor = ent["components"]["minecraft:environment_sensor"]["triggers"]
    sensor.append(
        {
            "filters": {"all_of": [{"test": "is_sitting", "subject": "self", "value": True}, not_sitting("self")]},
            "event": f"{NS}:sat_down",
        }
    )
    sensor.append(
        {
            "filters": {
                "all_of": [
                    {"test": "is_sitting", "subject": "self", "value": False},
                    {"test": "bool_property", "subject": "self", "domain": SITTING},
                ]
            },
            "event": f"{NS}:stood_up",
        }
    )

    events = ent["events"]
    events[f"{NS}:fed_dangerous_steak"] = {"set_property": {STATE: 1}}
    for index, (color, _) in enumerate(COLORS):
        events[f"{NS}:collar_{color}"] = {"set_property": {TEAM: index + 1}}
    events[f"{NS}:sat_down"] = {"set_property": {SITTING: True}}
    events[f"{NS}:stood_up"] = {"set_property": {SITTING: False}}
    # Script-triggered state changes.
    events[f"{NS}:start_fight"] = {"set_property": {STATE: 2}}
    events[f"{NS}:calm_down"] = {"set_property": {STATE: 0}}
    return wolf


def main():
    textures = {}
    lang = [
        "## Dangerous Steak addon — wolf interact buttons (touch / controller)",
        "action.interact.dogfight.feed_steak=Feed Dangerous Steak",
        "action.interact.dogfight.collar=Put On Collar",
    ]

    # Dangerous Steak: 8 rotten flesh around 1 steak. Also edible (script adds side effects).
    textures[f"{NS}_dangerous_steak"] = {"textures": "textures/items/dangerous_steak"}
    write_json(
        BP / "items/dangerous_steak.json",
        item(
            STEAK,
            "Dangerous Steak",
            f"{NS}_dangerous_steak",
            {
                "minecraft:food": {"nutrition": 8, "saturation_modifier": 0.8, "can_always_eat": False},
                "minecraft:use_animation": "eat",
                "minecraft:use_modifiers": {"use_duration": 1.6, "movement_modifier": 0.35},
            },
        ),
    )
    write_json(
        BP / "recipes/dangerous_steak.json",
        recipe(STEAK, ["RRR", "RSR", "RRR"], {"R": "minecraft:rotten_flesh", "S": "minecraft:cooked_beef"}),
    )

    # Collars: 8 string in a ring around 1 dye.
    for color, name in COLORS:
        ident = f"{NS}:{color}_collar"
        tex = f"{NS}_{color}_collar"
        textures[tex] = {"textures": f"textures/items/{color}_collar"}
        write_json(BP / f"items/{color}_collar.json", item(ident, f"{name} Collar", tex))
        write_json(
            BP / f"recipes/{color}_collar.json",
            recipe(ident, ["SSS", "SDS", "SSS"], {"S": "minecraft:string", "D": f"minecraft:{color}_dye"}),
        )

    write_json(
        RP / "textures/item_texture.json",
        {"resource_pack_name": "dangerous_steak", "texture_name": "atlas.items", "texture_data": textures},
    )
    (RP / "texts").mkdir(parents=True, exist_ok=True)
    (RP / "texts/en_US.lang").write_text("\n".join(lang) + "\n", encoding="utf-8")
    write_json(RP / "texts/languages.json", ["en_US"])

    vanilla = json.loads(strip_comments((ROOT / "vanilla/wolf.json").read_text(encoding="utf-8")))
    write_json(BP / "entities/wolf.json", patch_wolf(copy.deepcopy(vanilla)))
    print(f"generated {len(COLORS)} collars, dangerous steak, wolf.json (format {vanilla['format_version']})")


if __name__ == "__main__":
    main()
