/**
 * A dog's battle state on the wolf (entity properties from entities/wolf.json) and the moves
 * between states. Sitting comes in three kinds:
 *   vanilla sit   dogfight:sitting mirrors the vanilla flag (environment sensor);
 *   battle stay   dogfight:hold — our own sit for battle-ready dogs: the owner sits a fed dog
 *                 with an empty hand, the wolf can't move and shows the sitting pose (RP
 *                 animation controller). The Battle Horn ends it.
 *   released      dogfight:released — the horn got a vanilla-sitting dog up (best effort:
 *                 its stay goal is removed and it is drawn standing; the vanilla flag stays).
 */
import { ENRAGED, FIGHTING, CALM } from "./brawl.js";
import { safe } from "./util.js";

export const STATE = "dogfight:state";
export const TEAM = "dogfight:team";
export const SITTING = "dogfight:sitting";
export const HOLD = "dogfight:hold";
export const RELEASED = "dogfight:released";
export const OWNER = "dogfight:owner";
export const RAGE_UNTIL = "dogfight:rage_until";
export const ACTIVE_TAG = "dogfight_active";
export { ENRAGED, FIGHTING, CALM };

export const stateOf = (wolf) => safe(() => wolf.getProperty(STATE)) ?? CALM;
export const isHeld = (wolf) => safe(() => wolf.getProperty(HOLD)) === true;
export const isVanillaSitting = (wolf) => safe(() => wolf.getProperty(SITTING)) === true;
export const isReleased = (wolf) => safe(() => wolf.getProperty(RELEASED)) === true;

/** Sitting as far as fights are concerned. */
export function isSitting(wolf) {
	return (isVanillaSitting(wolf) && !isReleased(wolf)) || isHeld(wolf);
}

export function hold(wolf) {
	if (!isHeld(wolf)) wolf.triggerEvent("dogfight:hold");
}

export function unhold(wolf) {
	if (isHeld(wolf)) wolf.triggerEvent("dogfight:unhold");
}

/** Get a seated battle-ready dog up: ends the battle stay, or releases a vanilla sit. */
export function standUp(wolf) {
	if (isHeld(wolf)) unhold(wolf);
	else if (isVanillaSitting(wolf) && !isReleased(wolf)) wolf.triggerEvent("dogfight:release_sit");
}

/** FIGHTING or CALM; ENRAGED only comes from the feeding interaction. */
export function setState(wolf, state) {
	if (state === FIGHTING) {
		wolf.triggerEvent("dogfight:start_fight");
		wolf.addTag(ACTIVE_TAG);
	} else {
		wolf.triggerEvent("dogfight:calm_down");
		wolf.removeTag(ACTIVE_TAG);
		wolf.setDynamicProperty(RAGE_UNTIL, undefined);
		if (isReleased(wolf)) wolf.triggerEvent("dogfight:end_release"); // back to its vanilla sit
		if (isHeld(wolf)) unhold(wolf); // a battle stay ends with the rage: the dog follows its owner again
	}
}
