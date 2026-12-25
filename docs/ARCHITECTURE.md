# Architecture and plan

## Starting point

The game design is in [DESIGN.md](DESIGN.md).

Theatre of War - China is built on the codebase of Theatre of War 1942. Step 1 of the plan is done: the engine runs **scenarios** (eras) and the screens speak **any language** in the locale files. The game offers one era, 三國 (`sanguo`). The inherited 1942 world war (`world1942`) was removed from the game in step 3; it lives on in `tests/fixtures/world1942` as a test fixture, registered by `tests/setup.ts` with `registerScenario()`, because it is the only scenario that uses the engine's planes, submarines, AA guns, research, canals and factories.

## Scenarios (eras)

Each era is a package under `src/scenarios/<id>/`:

```
src/scenarios/
  index.ts             every era the game offers, the default (三國) first
  sanguo/
    index.ts           三國: factions, minor powers, generals, units, stratagems, victory
    map.json           the map (built by tools/build-map-sanguo.mjs)
    places.json        names of its 郡, 州, cities, passes, fords and waters in each language (built with the map)
    pieces.ts          piece silhouettes
    locales/           its other words in each language
  zhanguo/             戰國, the same shape (map built by tools/build-map-zhanguo.mjs)
```

The test fixture `tests/fixtures/world1942/` has the same shape: `index.ts` (factions, units, weapons table, costs, optional rules, victory check, status line), `map.json`, `pieces.ts` and `locales/`. Its map was built by a tool that has since been removed and is kept as it is.

The `Scenario` interface is in `src/engine/scenario.ts`. `useScenario(id)` (in `src/engine/rules.ts`) makes an era active: the engine's `TURN_ORDER`, `UNITS`, `CAPITAL`, `MAP` and the rest are ES module live bindings, so every module sees the active era. A game records its era in `GameState.scenario`; `createGame(seed, options, scenario)` starts one, and `apply()` switches to the game's era if another is active.

Faction ids must be unique across eras (the new-game dialog shows every era's factions, and their colours and names are found by id).

What an era can add beyond factions and units:

- **Unit roles.** The engine still knows some unit ids by role: `inf` (cheap foot), `arm` (fast), `tr` (transport), `bb` (warship that supports landings), plus the 1942 air and special units. An era reuses these ids under its own names (三國: 步兵, 騎兵, 運船, 樓船) and adds its own (`bow`, `mc`, `gen`). `UnitSpec.tags` gives abilities (`cavalry`, `blitz`, `general`), `size` the room on a transport (2 in all), `buyable: false` units that cannot be bought.
- **Generals.** `Scenario.generals` lists them with their faction and leadership; a set-up places one with `@<id>`, as a unit of the era's `general` type with `name` set. In a battle the side's best general lifts the hit numbers of twice the leadership in units by one, weakest first (`ledUnits()` in `game.ts`). `GeneralSpec.trait` gives a general one trait (cavalry, naval, siege, defender, strategist); `src/engine/generals.ts` works out each side's commanders and leadership in effect (`command()`), and `hitNumbers()`, `defenseBonus()` and `engineDamage()` apply the traits.
- **River blockades.** `Scenario.blockades` maps a river crossing's point id to the stretch of river that watches it. `src/engine/blockade.ts` answers whether a crossing is closed (`blockade()`: enemy warships on the stretch). `moveLand` refuses a closed crossing, except in a combat move with own warships on the stretch: then the units stay on their bank with `pendingLanding` (the far bank) and `crossing` (the stretch), the land battle `dependsOn` the river battle, and at its start they cross if the stretch is clear. The computer player passes `crossable()` to `landReach()`, values stretches with `riverGoals()`, and keeps warships on `stations()`.
- **Diplomacy.** `Scenario.diplomacy` sets envoy dice for winning minor powers over (`src/engine/diplomacy.ts`, the `{ t: 'envoy', minor, dice }` command). Favour is kept in `GameState.favour`; `REFUSED` marks a faction that has attacked the minor power. At the mark, the minor power's spaces and units change owner.
- **Reforms.** `Scenario.reforms` lists reforms by tech id, with a price (half for `cheapFor` states) and optional `income` and `envoy` bonuses (`src/engine/reforms.ts`, the `{ t: 'reform', id }` command, once a turn in the research phase). A reform is kept in `GameState.tech` like a stratagem, so its unit effects come from `Scenario.techEffects`; `nationalProduction()` adds its income and `envoyNeed()` its envoy bonus. An era with reforms and an empty `techTable` has no research dice. The computer buys one with `reformPlan()`.
- **Treaties.** `Scenario.treaties` (term, most members) lets great states make leagues during the game (`src/engine/treaties.ts`; commands `offerTreaty`, `answerTreaty`, `leaveLeague`). An offer waits in `GameState.offers` until the other state's turn, and lapses at its end. Members share a side, `league:<founder>`, in `GameState.sides`, so everything that asks `SIDE` treats them as friends; `GameState.leagueSince` holds when each joined, for the price of leaving early. Leaving runs the same withdrawal as breaking a 三國 alliance. Victory stays per state. The computer's `treatyPlan()` keeps the balance of power against `leaderOf()`.
- **Alliances.** `Scenario.alliances` lists alliances a member may break (`{ t: 'breakAlliance' }`, at the start of its turn). A faction's side is then recorded in `GameState.sides`; `SIDE` in `rules.ts` holds the sides of the game last made current with `useSides(state)`, which `apply()`, `createGame()`, the computer player and the screen's `render()` call, so every module sees the sides of the game it is working on.
- **Minor powers.** `Scenario.minors` are factions that hold spaces and defend them but never take a turn, buy or choose: their losses are taken for them. Each has its own side, so everyone may attack them.
- **Weapons.** `Scenario.techEffects` gives each weapon (三國: stratagem) a change to one unit type's attack, defence or move.
- **Words.** An era's locale files may replace shared words (三國 says 郡府 for industrial complex, 運船 for transport). Changing era restores the shared words before loading the new era's.

The movement and combat rules in `src/engine/game.ts` are still mostly those of the inherited game (transports, carriers, submarines, AA guns, strategic bombing). They are shared by every era for now; step 3 splits them into a common core and per-era rule modules (sieges, generals, river warfare) as 三國 needs them. The first such module is `src/engine/siege.ts` (walls, siege engines, cut-off cities), switched on by `Scenario.siege`; units tagged `siege` are siege engines.

### Map features (step 2)

A map can give more than spaces and links; all of it is optional, and a map without it (the 1942 map) plays as before.

- **Terrain:** `territory.terrain` is a key of the era's terrain table (`Scenario.terrain`, or `DEFAULT_TERRAIN` in `rules.ts`: plain, hills, mountains, marsh, jungle). Each kind has an extra movement cost, a defender bonus and a change to attacking cavalry (units tagged `cavalry` in `UnitSpec.tags`).
- **Movement:** a land step costs 1 plus the terrain cost of the space entered. A unit that has not moved yet may always take one step. Crossing a river border away from a ford must be the last step.
- **Borders:** `map.borders` marks land links as `river` (with `ford: true` for an easy crossing) or `pass`. A border that cannot be crossed at all, such as the 長江 away from its fords or a mountain ridge, is simply not a land link; armies cross it by boat.
- **Battle:** defending land units add the terrain bonus and `CITY_DEFENSE` for a walled city every round, and in the first round `BORDER_DEFENSE.river` or `.pass` if every attacking land unit came across that border (`defenseBonus()` in `game.ts`). Bonuses never lift a hit number above `BONUS_CAP` (5).
- **Regions:** `map.regions` groups spaces (州); `territory.region` names its region. Holding every space of a region adds its `bonus` to production.
- **Points:** `territory.points` are named walled cities, passes and fords inside a space, drawn on the board. Their names are `place.<id>`; region names are `region.<id>`.
- **Water:** a zone with `kind: 'river'` is a navigable river stretch. It is drawn above the land and works like a sea zone for boats.
- **Drawing only:** `map.rivers` (river lines and lakes) and `map.regionLines` (州 outlines).

**To add an era:** make `src/scenarios/<id>/` with the files above, add it to `src/scenarios/index.ts`, and run `npm test`: the tests check that both languages have the same keys, that every faction, unit, side, weapon, optional rule and rules section has words, and that the set-up uses real spaces and units.

## Languages

`src/i18n/i18n.ts` holds the translation tables. Game data and the engine never hold display text: they hold **messages**, a key and parameters (`{ k: 'err.tooFar', p: { unit: { k: 'unit.arm' } } }`). A parameter can itself be a message, or a list of messages, which is joined the way the language joins lists. The screen turns messages into words with `tm(msg)`; `t(key, params)` does the same for a key.

- Refusals from the engine are `err.*`, war-diary lines `log.*`, losses `lost.*`, dice labels `dice.*`. Saved games keep messages, so the diary of a loaded game shows in whatever language is chosen.
- Shared words (screens and engine) are in `src/locales/<lang>.json`; each era's words in its own `locales/`. The active era's words are loaded last, so they win when two eras use the same key.
- A translation is a string with `{name}` slots, or `{ "one": …, "other": … }` plural forms chosen by the parameter `n`. Missing words fall back to English, then to the key; a place name falls back to the map file's name.
- Languages now: Traditional Chinese (`zh-Hant`, the default) and English (`en`). The player picks one in the Game menu or the new-game dialog; the choice is remembered. Without a choice, an English browser gets English and everything else Traditional Chinese.
- **To add a language:** add it to `LANGS` and `LANG_NAME` in `src/i18n/i18n.ts`, copy `src/locales/en.json` and each era's `locales/en.json` to the new language and translate them. The tests fail until every key is there.
- Fixed words in the page skeleton carry `data-i` (text), `data-it` (title) or `data-ia` (aria-label) with a key; `applyLang()` in `src/main.ts` fills them.

## The inherited game

The notes below describe the inherited game; its world-war rules are still in the engine and are tested with the `world1942` fixture.

## Goal

A browser board game that plays by the Classic (2nd edition) rules: same turn sequence, units, costs, combat values and special rules. The map, territory divisions, sea zones, starting set-up and playing pieces are this project's own designs.

## Layout

```
src/
  engine/        rules only, no DOM
    types.ts       GameState, Unit, Battle, Decision, Command, events
    scenario.ts    what an era supplies to the engine
    siege.ts       walls of walled cities, siege engines, cut-off cities
    rules.ts       the active era (useScenario), unit values, costs, weapons
    board.ts       the active era's map graph: land borders, coasts, sea links, canals
    setup.ts       createGame() from the era's set-up, national production
    game.ts        apply(state, command) → new state + events; movement, combat, placement, income, victory
  scenarios/     one package per era (see above)
  i18n/          translation: messages, plurals, lists, language choice
  locales/       shared words in each language
  ui/            board, pieces, battle board, dice tray, names in the current language
  ai/            computer player
  net/           transport for online play (later; LocalTransport first)
tools/mapkit.mjs   builds an era's map from tables of spaces, passes, ridges and seas, with Natural Earth rivers
tools/build-map-sanguo.mjs, build-map-zhanguo.mjs  the 三國 and 戰國 tables
tests/           one test per rule; fixtures/world1942 is the world-war scenario the engine tests use
docs/            this file
```

## Core idea: commands

Every action is a small JSON command (`research`, `buy`, `move`, `load`, `unload`, `rocket`, `battleStep`, `casualties`, `retreat`, `subWithdraw`, `place`, `endPhase`). `apply(state, command)` checks it against the rules and returns the new state plus events (dice rolled, captures, losses) for the screen to animate. Dice come from a seeded generator stored in the state.

That gives, for free:
- **Save/load and replay**: a game is its seed plus its command list.
- **Undo** within a phase: replay without the last command.
- **Online play later**: send commands between machines (e.g. Supabase Realtime or a WebSocket relay). The engine and screens do not change.
- **Computer players** issue the same commands as people.

## Rules covered by the engine

| Area | Status |
|---|---|
| Turn sequence: research → buy → combat move → combat → non-combat move → place → income | done |
| Weapons development (5 IPC/die, 6 → weapon table, reroll owned) and all six weapons | done |
| Land movement, blitzing, neutral violation (3 IPC), AA overflight fire | done |
| Land combat: simultaneous fire, owner picks losses, retreat to one origin space, planes cannot capture | done |
| Capture: capitals seize treasury, liberation returns to original owner, AA and complexes captured | done |
| Sea movement: blocking zones, canals (Panama, Suez), transports (capacity, bridging, unload ends move) | done |
| Amphibious assault: sea battle first, battleship one-shot support, no retreat for landed units | done |
| Naval combat: submarine first strike, subs cannot hit planes, sub withdrawal, carriers and fighters | done |
| Air: range across both move phases, no kamikaze, no landing in newly captured territory, carriers hold 2 | done |
| Strategic bombing, rockets, heavy bombers | done |
| Placement: original vs new complexes, sea placement, one AA per territory | done |
| Victory: Allied capitals / Axis capitals / Axis economic 84; individual winner % | done |
| Optional rules (total victory, no new complexes, restricted attack, Axis weapons start, enemy-zone naval placement) | done |
| Allied units on allied transports across turns | partly |

## Steps

1. Project set-up: Vite, TypeScript, Vitest, GitHub Pages workflow. **done**
2. Map: sea zones, islands, canals, neutrals, set-up. **done**
3–6. Rules engine with tests. **first version done** (31 tests)
7. Board UI: pieces, drag and drop, battle board, animated dice, hot-seat hand-over, autosave, undo. **first version done**
8. Computer player for the full rules. **first version done**

## Computer player

`src/ai/ai.ts` reads the state and returns engine commands, so it obeys the same rules as a person. Each power can be set to a person or the computer when a new game starts.

- **Buying:** infantry when its capital is in danger; otherwise tanks and infantry about one to one, a fighter, transports when its armies must cross the sea, and warships when enemy fleets sit by its factories.
- **Attacks:** every enemy territory and fleet in reach is scored by value. Pieces are added until a quick dice simulation gives at least 75% (55% for a capital), then pieces not needed are dropped. An attack is skipped if the pieces it should lose are worth more than what it wins. Landings from transports and strategic bombing are included.
- **Defence:** keeps enough pieces in the capital that the enemy's next-turn attack, including landings from nearby transports, would win less than about one time in eight.
- **Moving up:** armies march toward the nearest front, gathering in strong stacks; transports ferry troops that cannot walk there, or wait beside an enemy coast for the next attack; planes land where they are safe and closest to the front.
- **Battles:** removes the cheapest pieces first while keeping one land unit to take the territory, and retreats when the odds fall below 30%.

Since step 3f it also reads the ground: `landReach()` gives the land paths the engine accepts (terrain costs, river crossings), `fieldOf()` the defenders' terrain, city and river or pass bonuses and the cavalry penalty for its battle odds, and `placeGenerals()` moves each general to where it helps most. `AI_STATS` counts the commands the engine refused it, by reason; `npm run balance` prints them.

Known limits: in long computer-only games both sides can build huge infantry stacks and stall, and amphibious invasions of a well-defended island capital are rare.
9. Polish: phones, save/load, undo, rules help. **first version done**
   - Phones and tablets: the board sits above the side panel; on narrow screens the top bar shows only the current phase and the battle board shrinks to fit.
   - Saves (`src/ui/saves.ts`): the game saves itself after every move; *Game → Save* keeps up to 12 named saves in the browser, or downloads a save file that *Load game → Open a save file* reads on any device. Save files are checked before loading.
   - Undo (button or Ctrl+Z) takes back moves, purchases and placements that rolled no dice.
   - Rules guide (`src/ui/rulesguide.ts`), sounds for dice and pieces (switchable in the Game menu), and purchases listed in the war diary.

## Balance

The map and starting forces are this game's own; the rules are Classic. Balance is checked by measurement with `npm run balance` (computer-only games), aiming for: no capital lost in the first rounds, the Axis share of production staying near its starting 43%, and each power keeping roughly its starting production.

| Check (20 games, 12 rounds) | Before | After |
| --- | --- | --- |
| Moscow lost | 11 games, from round 6 | 3 games, from round 7 |
| Eastern USA lost | 2 games, round 5 | none |
| Axis share of production at round 12 | 31% | 37% |
| Japan's production at round 12 | about 10 | about 25 |

Changes: the Soviet start grew (2 infantry and 1 armor in Moscow, 1 infantry in Archangel, 1 fighter in the Caucasus); Japan has more troops on the mainland (Manchuria, Coastal China, Indochina) and in the island garrisons; Germany has a second fighter at home and stronger North African garrisons. The computer player now counts any land unit beside an enemy transport as a threat, keeps at least two defenders in its capital while enemy transports are in reach, and guards every territory with one of its factories.

Known limit: computer players rarely finish off a capital, so most computer-only games are still undecided after 12 rounds, and Allied wins are rare in them. That says more about the computer player's endgame than about the setup.
