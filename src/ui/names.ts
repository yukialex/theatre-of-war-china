// Names of game things in the current language.
import { t, tm } from '../i18n/i18n';
import { placeMsg } from '../engine/board';
import type { Power, UnitType } from '../engine/types';

const cap = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
/** a faction's name */
export const fname = (p: Power) => t('faction.' + p);
/** a space's name */
export const pname = (id: string) => tm(placeMsg(id));
/** a unit type's name as a heading ("Infantry"); 'ic' is the industrial complex */
export const uname = (u: UnitType) => cap(t('unit.' + u));
/** a unit type's name inside a sentence ("infantry") */
export const uname1 = (u: UnitType) => t('unit.' + u);
export const techName = (x: string) => t('tech.' + x);
/** an amount of the scenario's money, such as "12 IPCs" */
export const money = (n: number) => t('money', { n });
