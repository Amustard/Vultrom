#!/usr/bin/env python3
"""Generate the Dangerous Steak addon's data files.

Writes, from the tables below, Mojang's wolf (vanilla/wolf.json) and the Vultrom Jeweler
villager (vanilla/villager_v2_jeweler.json, Mojang's villager_v2 with one custom profession):

  BP items/       dangerous_steak, 16 <color>_collar, battle_horn, 5 report orders
  BP recipes/     steak, collars, battle horn, kennel table
  BP entities/    wolf.json (vanilla wolf + dog fights, genetics, battle stay),
                  animal_keeper.json
  BP trading/     animal_keeper_trades.json (prices: KEEPER_TIERS below)
  BP blocks/      kennel_table.json
  RP              item_texture.json, terrain_texture.json, en_US.lang, client entity,
                  render controller, sounds.json, wolf sitting animation controller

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
# minecraft:variant value = position (vanilla wolf component groups minecraft:wolf_<name>).
WOLF_VARIANTS = ["pale", "ashen", "black", "chestnut", "rusty", "snowy", "spotted", "striped", "woods"]

STEAK = f"{NS}:dangerous_steak"
HORN = f"{NS}:battle_horn"
STATE = f"{NS}:state"  # 0 calm, 1 battle-ready (skull bubbles), 2 fighting
TEAM = f"{NS}:team"  # 0 no Collar (fights every dog), 1..16 = collar color index + 1
SITTING = f"{NS}:sitting"  # mirrors the vanilla sit flag (the Script API can't read it)
HOLD = f"{NS}:hold"  # battle stay: our own sit for battle-ready dogs, which the horn can end
RELEASED = f"{NS}:released"  # a vanilla-sitting dog the horn got up (best effort)
FIGHT_RANGE = 32

# Genes: wolf int properties 0..10 (0 = not assigned yet). Effects of vitality, agility and
# resilience are component groups picked by dogfight:apply_genes; strength and endurance are
# applied by the script. Keep in step with scripts/genetics.js (tools/test.mjs checks).
GENES = ["strength", "vitality", "agility", "endurance", "resilience"]
VITALITY_HEALTH = [30, 32, 34, 37, 40, 42, 44, 46, 49, 52]
AGILITY_SPEED = [0.27, 0.278, 0.285, 0.293, 0.3, 0.307, 0.315, 0.322, 0.33, 0.34]
RESILIENCE_KNOCKBACK = [0.0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45]
VANILLA_SPEED = 0.3

# Animal Keeper trades: (tier XP needed, [trades]). A trade: (wants [(item, count)], gives
# (item, count), trader_exp, max_uses). Report orders become examinations (scripts/keeper.js).
REPORTS = [
    ("novice_report", "Novice Report", "Basic Health Examination", 2),
    ("apprentice_report", "Apprentice Report", "Physical Attributes Report", 5),
    ("journeyman_report", "Journeyman Report", "Complete Genetic Report", 10),
    ("expert_report", "Expert Report", "Ancestry and Mutation Report", 16),
    ("master_report", "Master Report", "Breeding Compatibility Report", 24),
]
KEEPER_TIERS = [
    (0, [
        ([("minecraft:emerald", REPORTS[0][3])], (f"{NS}:novice_report", 1), 2, 12),
        ([("minecraft:bone", 12)], ("minecraft:emerald", 1), 2, 16),
        ([("minecraft:emerald", 1)], ("minecraft:lead", 1), 1, 12),
    ]),
    (10, [
        ([("minecraft:emerald", REPORTS[1][3])], (f"{NS}:apprentice_report", 1), 5, 12),
        ([("minecraft:emerald", 3)], (f"{NS}:red_collar", 1), 5, 12),
        ([("minecraft:emerald", 3)], (f"{NS}:blue_collar", 1), 5, 12),
        ([("minecraft:emerald", 2)], ("minecraft:cooked_beef", 4), 5, 16),
    ]),
    (70, [
        ([("minecraft:emerald", REPORTS[2][3])], (f"{NS}:journeyman_report", 1), 10, 12),
        ([("minecraft:emerald", 4)], (f"{NS}:yellow_collar", 1), 10, 12),
        ([("minecraft:emerald", 4)], (f"{NS}:green_collar", 1), 10, 12),
        ([("minecraft:armadillo_scute", 3)], ("minecraft:emerald", 1), 10, 12),
    ]),
    (150, [
        ([("minecraft:emerald", REPORTS[3][3])], (f"{NS}:expert_report", 1), 15, 12),
        ([("minecraft:emerald", 14)], ("minecraft:wolf_armor", 1), 15, 3),
        ([("minecraft:emerald", 5)], ("minecraft:rabbit_stew", 1), 15, 12),
    ]),
    (250, [
        ([("minecraft:emerald", REPORTS[4][3])], (f"{NS}:master_report", 1), 20, 12),
        ([("minecraft:emerald", 6)], (f"{NS}:dangerous_steak", 1), 20, 8),
        ([("minecraft:emerald", 10)], (HORN, 1), 20, 4),
    ]),
]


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


def item(identifier, name, texture, extra=None, category="items", stack=64):
    components = {
        "minecraft:max_stack_size": stack,
        "minecraft:icon": {"textures": {"default": texture}},
        "minecraft:display_name": {"value": name},
    }
    components.update(extra or {})
    return {
        "format_version": "1.21.40",
        "minecraft:item": {
            "description": {"identifier": identifier, "menu_category": {"category": category}},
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
            "key": {k: ({"tag": v[4:]} if v.startswith("tag:") else {"item": v}) for k, v in key.items()},
            "result": {"item": identifier, "count": 1},
        },
    }


def int_prop(subject, domain, value, operator="=="):
    return {"test": "int_property", "subject": subject, "domain": domain, "operator": operator, "value": value}


def bool_prop(subject, domain, value=True):
    f = {"test": "bool_property", "subject": subject, "domain": domain}
    if not value:
        f["operator"] = "!="
    return f


def not_sitting(subject):
    """Standing: not in battle stay, and not vanilla-sitting unless the horn released it."""
    return {
        "all_of": [
            bool_prop(subject, HOLD, False),
            {"any_of": [bool_prop(subject, SITTING, False), bool_prop(subject, RELEASED)]},
        ]
    }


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
    # Report orders: anyone may ask for an examination of a tamed wolf. The item stays; the
    # script (keeper.js) cancels the interaction and picks this wolf for the exam. The entry is
    # here so touch screens show an "Examine" button.
    for ident, _, _, _ in REPORTS:
        out.append(
            {
                "on_interact": {
                    "filters": {
                        "all_of": [
                            {"test": "is_family", "subject": "other", "value": "player"},
                            {"test": "has_equipment", "subject": "other", "domain": "hand", "value": f"{NS}:{ident}"},
                        ]
                    },
                    "event": f"{NS}:examine_request",
                    "target": "self",
                },
                "use_item": False,
                "swing": True,
                "interact_text": "action.interact.dogfight.examine",
            }
        )
    return out


def gene_groups():
    groups = {}
    for level in range(1, 11):
        groups[f"{NS}:vitality_{level}"] = {
            "minecraft:health": {"value": VITALITY_HEALTH[level - 1], "max": VITALITY_HEALTH[level - 1]}
        }
        groups[f"{NS}:agility_{level}"] = {"minecraft:movement": {"value": AGILITY_SPEED[level - 1]}}
        groups[f"{NS}:resilience_{level}"] = {
            "minecraft:knockback_resistance": {"value": RESILIENCE_KNOCKBACK[level - 1]}
        }
    groups[f"{NS}:agility_0"] = {"minecraft:movement": {"value": VANILLA_SPEED}}
    groups[f"{NS}:hold"] = {"minecraft:movement": {"value": 0}}
    groups[f"{NS}:stay_slot"] = {"minecraft:behavior.stay_while_sitting": {"priority": 3}}
    return groups


def gene_steps(gene, levels):
    domain = f"{NS}:{gene}"
    all_groups = [f"{NS}:{gene}_{lv}" for lv in levels]
    return [
        {
            "filters": int_prop("self", domain, lv),
            "remove": {"component_groups": all_groups},
            "add": {"component_groups": [f"{NS}:{gene}_{lv}"]},
        }
        for lv in levels
    ]


def patch_wolf(wolf):
    ent = wolf["minecraft:entity"]
    props = ent["description"].setdefault("properties", {})
    props[STATE] = {"type": "int", "range": [0, 2], "default": 0, "client_sync": False}
    props[TEAM] = {"type": "int", "range": [0, len(COLORS)], "default": 0, "client_sync": False}
    props[SITTING] = {"type": "bool", "default": False, "client_sync": False}
    props[HOLD] = {"type": "bool", "default": False, "client_sync": True}
    props[RELEASED] = {"type": "bool", "default": False, "client_sync": True}
    for gene in GENES:
        props[f"{NS}:{gene}"] = {"type": "int", "range": [0, 10], "default": 0, "client_sync": False}
    assert len(props) <= 32, "entities can have at most 32 properties"

    groups = ent["component_groups"]
    groups.update(gene_groups())
    tame = groups["minecraft:wolf_tame"]
    tame["minecraft:behavior.nearest_attackable_target"]["entity_types"].extend(fight_targets())
    # Don't teleport out of a fight to the death or out of a battle stay.
    teleport = tame["minecraft:behavior.teleport_to_owner"]
    teleport["filters"] = {"all_of": [teleport["filters"], int_prop("self", STATE, 2, "!="), bool_prop("self", HOLD, False)]}

    interact = groups["minecraft:wolf_armorable"]["minecraft:interact"]
    interact["interactions"] = interactions() + interact["interactions"]

    sensor = ent["components"]["minecraft:environment_sensor"]["triggers"]
    sensor.append(
        {
            "filters": {"all_of": [{"test": "is_sitting", "subject": "self", "value": True}, bool_prop("self", SITTING, False)]},
            "event": f"{NS}:sat_down",
        }
    )
    sensor.append(
        {
            "filters": {"all_of": [{"test": "is_sitting", "subject": "self", "value": False}, bool_prop("self", SITTING)]},
            "event": f"{NS}:stood_up",
        }
    )

    events = ent["events"]
    events[f"{NS}:fed_dangerous_steak"] = {"set_property": {STATE: 1}}
    for index, (color, _) in enumerate(COLORS):
        events[f"{NS}:collar_{color}"] = {"set_property": {TEAM: index + 1}}
    events[f"{NS}:examine_request"] = {}
    events[f"{NS}:sat_down"] = {"set_property": {SITTING: True}}
    # The owner stood it up: whatever the horn did, the vanilla stay goal is back.
    events[f"{NS}:stood_up"] = {"add": {"component_groups": [f"{NS}:stay_slot"]}, "set_property": {SITTING: False, RELEASED: False}}
    # Script-triggered state changes.
    events[f"{NS}:start_fight"] = {"set_property": {STATE: 2}}
    events[f"{NS}:calm_down"] = {"set_property": {STATE: 0}}

    # Genes → health / speed / knockback groups. Re-adds the battle-stay brake last.
    steps = gene_steps("vitality", range(1, 11)) + gene_steps("agility", range(0, 11)) + gene_steps("resilience", range(1, 11))
    steps.append({"filters": bool_prop("self", HOLD), "remove": {"component_groups": [f"{NS}:hold"]}, "add": {"component_groups": [f"{NS}:hold"]}})
    events[f"{NS}:apply_genes"] = {"sequence": steps}
    events[f"{NS}:apply_agility"] = {"sequence": gene_steps("agility", range(0, 11))}

    # Battle stay: the dog sits (client animation, see RP animation controller) and can't move.
    events[f"{NS}:hold"] = {"add": {"component_groups": [f"{NS}:hold"]}, "set_property": {HOLD: True}}
    # Removing the brake also deletes minecraft:movement, so put the dog's own speed back.
    events[f"{NS}:unhold"] = {
        "sequence": [
            {"remove": {"component_groups": [f"{NS}:hold"]}, "set_property": {HOLD: False}},
            {"trigger": f"{NS}:apply_agility"},
        ]
    }
    # Horn on a vanilla-sitting dog (best effort): drop its stay goal (removing a group deletes
    # the components it names, base ones included) and show it standing; end_release undoes it.
    events[f"{NS}:release_sit"] = {
        "sequence": [
            {"add": {"component_groups": [f"{NS}:stay_slot"]}},
            {"remove": {"component_groups": [f"{NS}:stay_slot"]}, "set_property": {RELEASED: True}},
        ]
    }
    events[f"{NS}:end_release"] = {"add": {"component_groups": [f"{NS}:stay_slot"]}, "set_property": {RELEASED: False}}

    # Puppy coat: the script picks a parent's coat.
    variant_groups = [f"minecraft:wolf_{v}" for v in WOLF_VARIANTS]
    for index, name in enumerate(WOLF_VARIANTS):
        assert groups[f"minecraft:wolf_{name}"]["minecraft:variant"]["value"] == index
        events[f"{NS}:coat_{name}"] = {
            "remove": {"component_groups": variant_groups},
            "add": {"component_groups": [f"minecraft:wolf_{name}"]},
        }
    return wolf


# ---------- Animal Keeper ----------
def animal_keeper(base_text):
    text = (
        base_text.replace("vultrom:jeweler_schedule", f"{NS}:keeper_schedule")
        .replace("vultrom:schedule_work_jeweler", f"{NS}:schedule_work_keeper")
        .replace("vultrom:hand_off_baby", f"{NS}:hand_off_baby")
        .replace("vultrom:stop_sale_celebration", f"{NS}:restart_schedule")
        .replace("vultrom:wander", f"{NS}:wander")
        .replace("vultrom:jeweler", f"{NS}:animal_keeper")
    )
    ent = json.loads(strip_comments(text))
    e = ent["minecraft:entity"]
    e["description"].pop("properties", None)
    groups = e["component_groups"]
    groups.pop("vultrom:sale_celebration")
    e["events"].pop("vultrom:start_sale_celebration")
    restart = e["events"][f"{NS}:restart_schedule"]
    restart["remove"]["component_groups"].remove("vultrom:sale_celebration")
    job = groups[f"{NS}:animal_keeper"]
    job["minecraft:type_family"] = {"family": ["villager", "animal_keeper", "mob"]}
    job["minecraft:economy_trade_table"]["display_name"] = "entity.dogfight:animal_keeper.name"
    job["minecraft:economy_trade_table"]["table"] = "trading/animal_keeper_trades.json"
    assert "vultrom" not in json.dumps(ent), "leftover Jeweler identifiers"
    return ent


def trade_table():
    tiers = []
    for exp, trades in KEEPER_TIERS:
        group = []
        for wants, gives, trader_exp, max_uses in trades:
            group.append(
                {
                    "wants": [{"item": i, "quantity": q} for i, q in wants],
                    "gives": [{"item": gives[0], "quantity": gives[1]}],
                    "trader_exp": trader_exp,
                    "max_uses": max_uses,
                    "reward_exp": True,
                }
            )
        tiers.append({"total_exp_required": exp, "groups": [{"num_to_select": len(group), "trades": group}]})
    return {"tiers": tiers}


def kennel_table_block():
    rotations = {"north": 90, "east": 180, "south": 270, "west": 0}  # front face starts on -X
    mat = lambda tex: {"texture": f"{NS}_kennel_table_{tex}", "render_method": "opaque"}
    return {
        "format_version": "1.21.40",
        "minecraft:block": {
            "description": {
                "identifier": f"{NS}:kennel_table",
                "menu_category": {"category": "items"},
                "traits": {"minecraft:placement_direction": {"enabled_states": ["minecraft:cardinal_direction"]}},
            },
            "components": {
                "minecraft:geometry": "geometry.dogfight.kennel_table",
                "minecraft:material_instances": {
                    "*": mat("side"),
                    "front": mat("front"),
                    "back": mat("back"),
                    "up": mat("top"),
                    "down": mat("bottom"),
                },
                "minecraft:destructible_by_mining": {"seconds_to_destroy": 2.5},
                "minecraft:destructible_by_explosion": {"explosion_resistance": 2.5},
                "minecraft:flammable": {"catch_chance_modifier": 5, "destroy_chance_modifier": 20},
                "minecraft:map_color": "#6B4A2B",
                "minecraft:display_name": "tile.dogfight:kennel_table.name",
                "tag:minecraft:is_axe_item_destructible": {},
            },
            "permutations": [
                {
                    "condition": f"q.block_state('minecraft:cardinal_direction') == '{d}'",
                    "components": {"minecraft:transformation": {"rotation": [0, r, 0]}},
                }
                for d, r in rotations.items()
            ],
        },
    }


def kennel_table_geo():
    face = lambda m: {"uv": [0, 0], "uv_size": [16, 16], "material_instance": m}
    return {
        "format_version": "1.12.0",
        "minecraft:geometry": [
            {
                "description": {
                    "identifier": "geometry.dogfight.kennel_table",
                    "texture_width": 16,
                    "texture_height": 16,
                },
                "bones": [
                    {
                        "name": "table",
                        "pivot": [0, 0, 0],
                        "cubes": [
                            {
                                "origin": [-8, 0, -8],
                                "size": [16, 16, 16],
                                "uv": {
                                    "west": face("front"),
                                    "east": face("back"),
                                    "north": face("side"),
                                    "south": face("side"),
                                    "up": face("up"),
                                    "down": face("down"),
                                },
                            }
                        ],
                    }
                ],
            }
        ],
    }


def keeper_client_entity():
    return {
        "format_version": "1.10.0",
        "minecraft:client_entity": {
            "description": {
                "identifier": f"{NS}:animal_keeper",
                "materials": {"default": "entity_alphatest"},
                "textures": {"default": "textures/entity/dogfight/animal_keeper"},
                "geometry": {"default": "geometry.dogfight.animal_keeper"},
                "scripts": {
                    "scale": "0.9375",
                    "animate": [
                        "general",
                        {"look_at_target": "!query.is_sleeping"},
                        {"move": "query.modified_move_speed"},
                        {"get_in_bed": "query.is_sleeping"},
                    ],
                },
                "animations": {
                    "general": "animation.villager.general",
                    "look_at_target": "animation.common.look_at_target",
                    "move": "animation.villager.move",
                    "get_in_bed": "animation.villager.get_in_bed",
                },
                "render_controllers": ["controller.render.dogfight_animal_keeper"],
                "spawn_egg": {"base_color": "#563C21", "overlay_color": "#E8E2CC"},
            }
        },
    }


def wolf_sitting_controller():
    """Vanilla controller.animation.wolf.sitting, also showing the battle stay as sitting and a
    horn-released dog as standing."""
    sitting = f"(query.is_sitting && !query.property('{RELEASED}')) || query.property('{HOLD}')"
    return {
        "format_version": "1.10.0",
        "animation_controllers": {
            "controller.animation.wolf.sitting": {
                "initial_state": "default",
                "states": {
                    "default": {"animations": ["wolf_leg_default"], "transitions": [{"sitting": sitting}]},
                    "sitting": {
                        "animations": [{"wolf_sitting": "!query.is_baby"}, {"wolf_baby_sitting": "query.is_baby"}],
                        "transitions": [{"default": f"!({sitting})"}],
                    },
                },
            }
        },
    }


def main():
    textures = {}
    lang = [
        "## Dangerous Steak addon",
        "action.interact.dogfight.feed_steak=Feed Dangerous Steak",
        "action.interact.dogfight.collar=Put On Collar",
        "action.interact.dogfight.examine=Examine",
        "entity.dogfight:animal_keeper.name=Animal Keeper",
        "item.spawn_egg.entity.dogfight:animal_keeper.name=Animal Keeper Spawn Egg",
        "tile.dogfight:kennel_table.name=Kennel Table",
    ]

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

    for color, name in COLORS:
        ident = f"{NS}:{color}_collar"
        tex = f"{NS}_{color}_collar"
        textures[tex] = {"textures": f"textures/items/{color}_collar"}
        write_json(BP / f"items/{color}_collar.json", item(ident, f"{name} Collar", tex))
        write_json(
            BP / f"recipes/{color}_collar.json",
            recipe(ident, ["SSS", "SDS", "SSS"], {"S": "minecraft:string", "D": f"minecraft:{color}_dye"}),
        )

    # Battle Horn: 3 bones curved like a horn, an iron mouthpiece and a leather strap.
    textures[f"{NS}_battle_horn"] = {"textures": "textures/items/battle_horn"}
    write_json(
        BP / "items/battle_horn.json",
        item(
            HORN,
            "Battle Horn",
            f"{NS}_battle_horn",
            {"minecraft:cooldown": {"category": "dogfight_battle_horn", "duration": 5.0}},
            category="equipment",
            stack=1,
        ),
    )
    write_json(
        BP / "recipes/battle_horn.json",
        recipe(HORN, ["  B", "BB ", "IL "], {"B": "minecraft:bone", "I": "minecraft:iron_ingot", "L": "minecraft:leather"}),
    )

    # Report orders: what the Animal Keeper sells; they look like signed books.
    textures[f"{NS}_report_order"] = {"textures": "textures/items/book_written"}
    for ident, name, _, _ in REPORTS:
        write_json(
            BP / f"items/{ident}.json",
            item(f"{NS}:{ident}", name, f"{NS}_report_order", {"minecraft:glint": True}, stack=1),
        )

    # Kennel Table: book on top, planks, bones.
    write_json(BP / "blocks/kennel_table.json", kennel_table_block())
    write_json(
        BP / "recipes/kennel_table.json",
        recipe(f"{NS}:kennel_table", ["BKB", "PPP", "PPP"], {"B": "minecraft:bone", "K": "minecraft:book", "P": "tag:minecraft:planks"}),
    )
    write_json(RP / "models/blocks/kennel_table.geo.json", kennel_table_geo())
    write_json(
        RP / "textures/terrain_texture.json",
        {
            "resource_pack_name": "dangerous_steak",
            "texture_name": "atlas.terrain",
            "padding": 8,
            "num_mip_levels": 4,
            "texture_data": {
                f"{NS}_kennel_table_{f}": {"textures": f"textures/blocks/kennel_table_{f}"}
                for f in ("top", "front", "side", "back", "bottom")
            },
        },
    )

    # Animal Keeper.
    base = (ROOT / "vanilla/villager_v2_jeweler.json").read_text(encoding="utf-8")
    write_json(BP / "entities/animal_keeper.json", animal_keeper(base))
    write_json(BP / "trading/animal_keeper_trades.json", trade_table())
    write_json(RP / "entity/animal_keeper.entity.json", keeper_client_entity())
    write_json(
        RP / "render_controllers/animal_keeper.render_controllers.json",
        {
            "format_version": "1.8.0",
            "render_controllers": {
                "controller.render.dogfight_animal_keeper": {
                    "geometry": "Geometry.default",
                    "materials": [{"*": "Material.default"}],
                    "textures": ["Texture.default"],
                }
            },
        },
    )
    write_json(
        RP / "sounds.json",
        {
            "entity_sounds": {
                "entities": {
                    f"{NS}:animal_keeper": {
                        "volume": 1.0,
                        "pitch": [0.8, 1.2],
                        "events": {
                            "ambient": "mob.villager.idle",
                            "hurt": "mob.villager.hit",
                            "death": "mob.villager.death",
                            "death.to.zombie": "mob.villager.death",
                            "haggle": "mob.villager.haggle",
                            "haggle.yes": "mob.villager.yes",
                            "haggle.no": "mob.villager.no",
                        },
                    }
                }
            }
        },
    )
    write_json(RP / "animation_controllers/wolf_sitting.animation_controllers.json", wolf_sitting_controller())

    write_json(
        RP / "textures/item_texture.json",
        {"resource_pack_name": "dangerous_steak", "texture_name": "atlas.items", "texture_data": textures},
    )
    (RP / "texts").mkdir(parents=True, exist_ok=True)
    (RP / "texts/en_US.lang").write_text("\n".join(lang) + "\n", encoding="utf-8")
    write_json(RP / "texts/languages.json", ["en_US"])

    vanilla = json.loads(strip_comments((ROOT / "vanilla/wolf.json").read_text(encoding="utf-8")))
    write_json(BP / "entities/wolf.json", patch_wolf(copy.deepcopy(vanilla)))
    print(f"generated items, recipes, wolf.json (format {vanilla['format_version']}), animal keeper, kennel table")


if __name__ == "__main__":
    main()
