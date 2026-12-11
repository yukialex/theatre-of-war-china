// Every scenario (era) the game offers, first the default. A new era is added here.
import type { Scenario } from '../engine/scenario';
import { sanguo } from './sanguo';
import { world1942 } from './world1942';

export const SCENARIOS: Record<string, Scenario> = { [sanguo.id]: sanguo, [world1942.id]: world1942 };
export const SCENARIO_LIST: Scenario[] = Object.values(SCENARIOS);
export const DEFAULT_SCENARIO = sanguo.id;
