# Theatre of War - China: design

## Vision

A turn-based strategy board game about China's wars, from the Warring States to the civil war. The game is in Chinese first (Traditional Chinese) and built so other languages can be added. Each era is its own game, chosen when a new game starts, all played on one engine.

| Era | Factions | Status |
|---|---|---|
| 三國 | 魏 蜀 吳 | first to be built |
| 戰國七雄 | 齊 楚 燕 韓 趙 魏 秦 | planned |
| 明末清初 | 明 清 李自成 (大順) | planned |
| 國共內戰 | 國民政府 共產黨 | planned |

Eras do not link into a campaign; each is complete on its own.

## Principles

- **One engine, many scenarios.** The engine knows about spaces, units, movement, combat, production and turns. Everything specific to an era (map, factions, units, set-up, victory, special rules) is scenario data plus optional rule modules.
- **Commands and events.** Kept from the original engine: every action is a JSON command, `apply(state, command)` returns the new state and events, dice come from a seed stored in the state. Save/load, undo, replay, computer players and later online play all follow from this.
- **History, our own design.** Historical people, places and events are used freely. Art, portraits, character statistics and rules are this project's own; nothing is copied from other games.
- **Playable on a phone.** Maps stay at a size that a person can read and tap on a small screen.

## Language

- All text on screen comes from locale files: `src/locales/zh-Hant.json` and `src/locales/en.json`, plus each era's own; `zh-Hans` later.
- Game data never holds display text, only IDs. Names are looked up by key: `place.nanyang` → 南陽, `unit.cavalry` → 騎兵, `faction.shu` → 蜀, `general.guanyu` → 關羽.
- Numbers, dates and lists are formatted with `Intl` for the current locale.
- The language is chosen in the Game menu and remembered; the default follows the browser, falling back to Traditional Chinese.
- Fonts: a system Chinese font stack (PingFang TC, Microsoft JhengHei, Noto Sans TC). Layouts are checked with longer English text so a translation does not break them.

## Map

### Two levels

- **Space:** the place pieces stand and fight over. For 三國 this is the 郡 (commandery). About 80–150 spaces per era.
- **Region:** a group of spaces. For 三國 this is the 州. Holding every space of a region gives a bonus (extra income or recruits).
- **縣 and other points** are not spaces. A space can hold special points: a walled city, a pass (關), a ford or a port. They change how fighting and movement work in that space.

Names follow each era: 郡/州 under 三國, 郡 under 戰國, 府/省 for 明末清初, 縣/省 for 國共內戰. The engine sees only spaces and regions.

### Terrain

| Feature | Effect |
|---|---|
| Plain | normal |
| Hills | movement cost +1, defender bonus |
| Mountains | movement cost +2, cavalry and siege equipment slowed, strong defender bonus |
| Marsh, jungle | movement cost +1, cavalry penalty |
| River border | crossing ends land movement except at a ford or bridge; defender bonus against attacks across it |
| Navigable river | warships and transports move along it |
| Pass (關) | the only way through a mountain border; small garrisons defend very well |
| Walled city | a siege: attackers need several rounds or siege equipment/cannon; defenders get a bonus |
| Great Wall, Grand Canal | border and route features used by the eras that need them |
| Road, railway | faster movement (railway only in 國共內戰) |

### Map data

- Terrain (relief, rivers, coast) comes from public data, as the current map builder already does with Natural Earth.
- Historical borders: CHGIS (China Historical GIS, Harvard and Fudan) was checked and is **not used**. Its V6 licence allows academic research only and forbids commercial use and redistribution ([CHGIS V6](https://chgis.fas.harvard.edu/data/chgis/v6/), [Dataverse](https://dataverse.harvard.edu/dataverse/chgis_v6)), and its prefecture boundaries are complete only for 1350–1911, so 三國 borders would have gaps anyway.
- Instead each era's spaces are this game's own design: a table of spaces with a point near each seat, grown over a fine grid up to a set distance, unable to cross the 長江 (below 夷陵) or the main ridges (秦嶺, 大巴山). Borders follow those barriers and are otherwise approximate. Coastline, rivers and lakes are Natural Earth (public domain).
- One builder per era writes `src/scenarios/<era>/map.json`: `tools/build-map-sanguo.mjs` for 三國 and `tools/build-map-zhanguo.mjs` for 戰國, both tables for the shared `tools/mapkit.mjs` (see the README).

## Engine changes

| Now | Becomes |
|---|---|
| Fixed five powers, fixed turn order in `rules.ts` | factions and turn order from the scenario |
| One unit table | unit table per scenario, from a shared list of unit abilities |
| Territories and sea zones | spaces with terrain, regions, river and pass borders, special points |
| Weapons development | era rule module: none for 三國 at first; 變法 for 戰國, etc. |
| Capitals and IPC victory | victory conditions from the scenario |
| Strings in the code | locale keys |

New rule modules, switched on by the scenario: generals, sieges, river warfare, alliances, events, supply, guerrillas, roaming factions.

## Turn

Kept close to the current six steps, renamed for the setting:

1. 徵兵 recruit (buy units)
2. 進軍 attack move
3. 交戰 battles
4. 調動 non-combat move
5. 部署 place new units
6. 收稅 collect income

Era modules may add a step, such as 外交 diplomacy for 戰國.

## Units

Each unit has: cost, attack, defence, movement, and abilities (first strike, cavalry charge, ignores terrain, siege, carries troops, and so on). Values are set per era and tuned with the balance tool.

| Unit | 戰國 | 三國 | 明末清初 | 國共內戰 |
|---|---|---|---|---|
| 步兵 infantry | ✓ | ✓ | ✓ | ✓ |
| 弓弩兵 archers/crossbows | ✓ | ✓ | ✓ | — |
| 騎兵 cavalry | ✓ | ✓ | ✓ | few |
| 戰車 chariots | ✓ | — | — | — |
| 攻城器械 siege equipment | ✓ | ✓ | — | — |
| 戰船 warships | river boats | 樓船, 艨艟, 走舸 | ✓ | gunboats |
| 火槍隊 musketeers | — | — | ✓ | — |
| 大炮 cannon/artillery | — | — | ✓ | ✓ |
| 坦克 tanks | — | — | — | ✓ |
| 飛機 aircraft | — | — | — | ✓ |

## Generals (名將)

Shared by all eras.

- A general is a named historical figure, placed with an army. Each has a leadership value: the side's best general makes twice that many of its units hit one better.
- A general may have one trait, which works for every general of the side in the battle (`src/engine/generals.ts`):
  - **Cavalry commander (騎戰):** the side's attacking cavalry ignore the terrain penalty, and are led first.
  - **Naval commander (水戰):** leads ships. At sea only naval commanders lead, from aboard a ship in the zone or from a land space on its shore.
  - **Siege expert (攻城):** knocks down a point of wall at the start of every round of an assault, like a siege engine.
  - **Defender (善守):** leads as if one leadership higher when defending on land.
  - **Strategist (謀略):** the enemy's best general leads as if one leadership lower in a land battle; when attacking, defenders get no first-round river or pass bonus.
- A general can be killed or captured when their army loses; captured generals may defect.
- Each era has its own list, and some appear or die on historical dates (optional rule).
- Portraits, if any, are this project's own art.

## First era: 三國

### Setting

Start in 209, just after 赤壁. 曹操's 魏 holds the north, 孫權's 吳 the lower 長江, 劉備's 蜀 has a foothold in 荊州 and must take 益州. A later start (219 or 220, three kingdoms established) can be a second set-up for the same map.

### Map

The Han 州: 司隸, 豫, 兗, 徐, 青, 冀, 幽, 并, 涼, 雍, 益, 荊, 揚, 交. Spaces are their 郡, about 100. Key features:

- 長江 as the great divide: navigable, crossable only with boats or at a few fords.
- Passes into 益州 (劍閣, 陽平關) and into 關中 (潼關, 函谷關).
- Walled cities: 許昌, 洛陽, 鄴, 長安, 成都, 建業, 襄陽, 江陵, 合肥.
- Minor powers that start neutral and can be attacked or won over: 劉璋 (益州), 張魯 (漢中), 馬超/韓遂 (涼州), 士燮 (交州), and the 南中 peoples.

### Factions

| Faction | Strengths | Weaknesses |
|---|---|---|
| 魏 | most land and income, strong cavalry, many generals | long borders on two fronts, weak navy |
| 蜀 | strong generals, passes that protect 益州 | small income, must expand to survive |
| 吳 | best navy, 長江 as a moat | poor at offensive land war in the north |

### Rules specific to 三國

- **River and naval war:** armies cross the 長江 only by boat or at a ford; naval battles decide who controls each stretch of river.
- **River blockades (done):** each 長江 crossing is watched by one stretch of river: 京口—江口, 牛渚—濡須, 尋陽—潯陽江, 赤壁—夏口, 公安—荊江 (`Scenario.blockades`). While enemy warships (not troop boats) are on that stretch, no army may cross there, in either direction and even between a side's own 郡. In a combat move, an army may still cross if its own warships sail onto the stretch in the same move: the crossing waits for the river battle, goes ahead if the river is won (the defenders keep their first-round river bonus), and the troops stay on their bank if it is not. New ships cannot be launched onto a stretch the enemy holds, so 魏 must first win a river port (such as 江陵) or find the stretch by 九江 empty.
- **Sieges (done):** each walled city has 2 points of wall. While any wall stands, defenders get the city bonus (+1), and the walls take the attacker's hits first, one point per hit. Siege engines (衝車: cost 4, attack 1, defence 1, move 1, a whole troop boat each) knock down a point each at the start of every round of an assault, two with the 霹靂車 stratagem (which also gives them +1 attack). Damage stays between turns; the owner mends one point at the start of each of its turns (minor powers at the start of each round). A walled city whose land neighbours are all enemy-held is cut off: it mends nothing and pays no income. The engine part lives in `src/engine/siege.ts` and is switched on by `Scenario.siege`.
- **Fire attack (火攻):** a once-a-battle option for some generals, stronger in wind and against massed ships.
- **Alliances (孫劉, done):** 吳 and 蜀 start as one side, sworn until round 8. At the start of its turn, before buying or moving, either may break the alliance and become a side of its own; before round 8 that costs half its treasury. Its armies standing in the former ally's 郡 then attack there in this turn's battles (taking any that are unguarded); the former ally's armies in its 郡 withdraw to a neighbouring 郡 of their own, or are interned. Troops aboard a former ally's boats are interned. An alliance cannot be made again. After the break 吳 and 蜀 each win alone: by taking 許, or at the turn limit by holding 5 walled cities and more than the other; 魏 wins otherwise. The computer never breaks an alliance (a shared victory is its own), but treats a former ally as an enemy.
- **Envoys to minor powers (done):** at the start of its turn, before moving, a faction may send one envoy to a minor power whose land borders its own. Each die costs 5 and wins a point of favour on 2 or less, unless the minor power leans one way. At the mark the minor power joins the faction with all its land and troops (generals included). Attacking a minor power ends talks with it for good. Marks and leanings: 劉璋 4 (蜀 on 3 or less; will not receive 魏 or 吳), 張魯 5 (魏 on 3 or less), 西涼 4 (will not receive 魏 or 吳), 公孫康 2 (魏 on 3 or less), 士燮 2 (吳 on 3 or less; will not receive 魏). The computer courts the minor power that is the best bargain for its gold, counting walled cities, and does not attack one it is courting.
- **Grain (糧草, optional):** an army far from friendly spaces loses strength.

### Victory

- **Unification:** hold the other two capitals.
- **Time limit:** after a set number of turns, the faction with the most victory points (capitals, walled cities, complete 州) wins.

## Computer player

`src/ai/ai.ts` keeps its approach (score targets, quick dice simulations, defend the capital, march to the front), with scenario-aware parts: terrain and river costs, sieges, generals, alliances. Each era gets self-play and balance runs (`npm run selfplay`, `npm run balance`) before release.

## Plan

1. **Engine around scenarios and locales.** Move every string to `zh-Hant`/`en` locale files and every era-specific rule into scenario data, with the current game as the first scenario. No change to play; the existing tests must keep passing. **Done** (see [ARCHITECTURE.md](ARCHITECTURE.md)).
2. **Spaces, regions and terrain.** Two-level map, terrain table, river and pass borders, special points, region bonuses; a map builder for China. **Done:** the 三國 map has 99 郡 in 14 州, 15 passes, 5 長江 fords, 8 navigable river stretches and 6 seas (see "三國 map" below).
3. **三國.** Map, factions, units, generals, sieges, river war, alliances, victory; computer player; balance. Then the inherited world-war scenario is removed. **First release.**
   - **3a, done:** 三國 is playable and the default era. 魏 (turns first) against the 孫劉 alliance (吳, then 蜀); five minor powers that defend but never move; 19 generals with leadership 1–3; infantry, crossbowmen, cavalry, troop boats, assault junks and tower ships; six stratagems; seats of government (郡府) where troops are raised; victory by capitals or, with the 15-round limit, by walled cities (the alliance needs 5). In 8 computer-only games the alliance won 5 and 魏 3.
   - **Done in step 3b:** sieges (walls, siege engines, cut-off cities); minor powers' pieces drawn on the map.
   - **Done in step 3c:** general traits (see "Generals" above): 騎戰, 水戰, 攻城, 善守 and 謀略, given to 15 of the 19 generals; shown in the info panel and on the battle board, and counted in the computer's odds. In 8 computer-only games 魏 won 5 and the alliance 3 (4–4 on the same games without traits).
   - **Done in step 3d:** the 孫劉 alliance can be broken (see "Rules specific to 三國"). Balance unchanged, since the computer keeps faith: 魏 5, alliance 3 in 8 games.
   - **Done in step 3e:** envoys to minor powers (see "Rules specific to 三國"). In 8 computer-only games 劉璋 joined 蜀 in every game (rounds 4–10) and 西涼 joined 蜀 in five; the alliance won 5 and 魏 3. Tried and dropped: 張魯 at 4 (魏 won him in round 2–8 and every game, 8–0 for 魏), and a walled-city target of 4 (6–2 for 魏).
   - **Done in step 3f:** the computer player reads the ground. Its paths follow the movement rules (terrain costs, river crossings end a move), so the engine no longer refuses its moves (621 refusals for terrain or rivers in 4 games before, none after); its battle odds count the defenders' terrain, walled-city and first-round river or pass bonuses and the cavalry penalty; and its generals go where they help most (the strongest army at the front; cavalry commanders with cavalry, defenders to threatened walled cities, naval commanders to the shore of the fleet, siege experts next to enemy walled cities), never alone into an empty space.
   - **Balance broken by 3f:** with armies that reach the front, 魏's income (about three times 吳's) decides the war: 魏 won 8 of 8, taking 建業 across the 長江 at 牛渚 by rounds 4–7. The old balance rested on the computer's clumsiness. Needs a scenario or rule change (see "Open questions").
   - **Done in step 3g:** river blockades (see "Rules specific to 三國"). The computer plans no crossing over a river the enemy holds; it fights for a stretch before crossing behind its fleet, valuing the stretch by the prize across it; it keeps warships on the stretches that guard its own land, buys warships to hold them or to win them, and does not fear enemy armies across a river it holds. Balance restored: in 8 computer-only games (15 rounds) 魏 won 5 and the alliance 3; 建業 fell in one game (round 11), 長沙 in one (round 13). A first version let a yard launch ships under the enemy's fleet; 魏 then simply outbuilt 吳 on the river (8–0), so that was dropped.
   - **Done in step 3h:** the world-war era is no longer offered. Its scenario moved to `tests/fixtures/world1942`, where it tests the engine rules no Chinese era uses yet (planes, submarines, AA guns, research, canals, factories), which 國共內戰 will want; its map builder was removed. Old world-war saves are refused as an unknown era.
   - **Done in step 3i:** larger balance runs, 40 games with the 15-round limit and 20 without it (up to round 30), which found four faults in the computer player, now fixed: its battle odds gave up after 12 rounds of combat, so it never assaulted a large stack; it valued a capital at little more than its income, so a rich 魏 never paid the price of storming 建業, and the alliance would not storm 許 even though that wins the war (a capture that wins now outweighs any loss; a capital is worth its owner's treasury and four turns of its income); it judged distance to the front without blockades, so 魏's armies waited at a held crossing (牛渚) instead of marching to an open one (京口); and 吳 stacked its whole fleet on one stretch, leaving the other open (warships a stretch can spare now go to one that is short, and new ships go there first). It also crashed when weighing a minor power's army, which has no research list.
   - **Balance after 3i:** with the turn limit, 魏 18 and the alliance 22 of 40 games. 12 games ended by conquest (4 before the fixes); the rest at the limit, where the alliance held 0–1 walled cities in 14 games and 9–10 in 15, so the war usually tips well before round 15. Without the turn limit, the alliance won 11 of 20, 魏 6, and 3 were still undecided at round 30: the longer the war, the more the alliance gains, so the limit is what gives 魏 its chances. 劉璋 joined 蜀 in 32 of 40 games and 士燮 joined 吳 in 13; 張魯 and 公孫康 never joined anyone, because the computer 魏 never sends envoys (its bargain rule finds them too dear). Teaching it to court them would favour 魏 and needs a balance run of its own.
   - **Step 3 is done** apart from that open point.
4. **戰國七雄.** Seven factions, 合縱連橫 alliances, 變法 reforms, chariots.
   - **Done in step 4a:** 戰國 is playable as a second era (see "戰國" below): seven states each for itself, nine minor powers that can be won over by envoys, chariots as a unit of their own, victory by four of the seven capitals or, with the 20-round limit, by the most walled cities. The era picker is back in the new-game dialog. The map builder was split into shared code (`tools/mapkit.mjs`) and one table file per era; the 三國 map it builds is byte for byte the same as before.
   - **Balance after 4a:** in 20 computer-only games (20 rounds) 楚 won 13 and 秦 7; the other five states never won. A first version gave 楚 income 21 against 7–11 for the rest, and 楚 won 18 of 20; 楚's poorer southern 郡 now produce less (16), and 秦 one more (8). The computer has no idea of a balance of power yet, so nothing stops the leader; 合縱連橫 (step 4c) is the rule meant to do that.
   - **Done in step 4b:** chariots fight worse in rough ground, attacking or defending: −1 in hills, −2 in mountains and marsh (a new `chariot` column in the terrain table, `TerrainSpec.chariot`); cavalry lose only 1, attacking into mountains and marsh. The computer's odds count it. Balance moved further to 楚, whose plains suit chariots: 16 of 20 games, 秦 (hills and mountains) 4.
   - **Done in step 4c:** 合縱連橫 (see "戰國" below): a state offers a treaty at the start of its turn, the other answers at the start of its own; allies share a side but each still wins for itself; leagues of up to three, kept three rounds or left at half the treasury. The computer joins with others against the leader (income plus 3 a walled city, a quarter more than any other), never with the leader, and leaves a league the leader has joined. In 20 computer-only games: 秦 11, 燕 3, 趙 2, 齊 2, 楚 2 (楚 16, 秦 4 before). Leagues form in the first rounds (typically 齊–魏–韓 and 趙–秦–燕 against 楚) and change sides around rounds 9–16.
   - **Done in step 4d:** 變法 (see "戰國" below) replace the stratagem dice in 戰國: a state pays for one reform a turn, eight in all, each with a lasting effect on income, a unit, siege engines or envoys, at half price for the states where it began. The computer buys the reform worth most for its price (income counted for eight turns, a unit's better values twice per unit it has) when it costs at most 60% of its treasury.
   - **Fixed along the way:** the computer could put one unit both in a landing and in a march on the same target, and the engine refused the second move; and it placed new units at seats that were already full. In 8 三國 games its refused commands fell from about 1,300 to 39.
   - **Balance after 4d:** in 40 computer-only games (20 rounds): 秦 15, 楚 14, 齊 5, 趙 5, 魏 1; 燕 and 韓 never won. All ended at the turn limit, none by four capitals. The computers made 206 treaties and left 51; every state made at least one reform, 輕重之術 most (100 times in all, counting the ones bought by states other than 齊), 黃金臺 least (7). In 8 三國 games: alliance 5, 魏 3.
   - **Done in step 4e:** generals of the era (see "戰國" below), 18 in all, with the 三國 rules for leadership and traits; a cavalry commander also helps attacking chariots. With them 秦 won 23 of 40 games (白起 leads its main army), 楚 6, 齊, 趙 and 魏 3 each, 燕 2, 韓 0; one game ended by four capitals.
   - **Balance of 燕 and 韓 (step 4f):** after the generals, 秦 won 23 of 40 and 韓 none. The computers' leagues did not stop it: 秦 sits behind its passes, and the coalition logic changed little (four versions of it all came out 18–24 for 秦, within the noise of 40 games). What worked was the board:
     - 韓 and 燕 each get a second walled city, 陽翟 (韓's capital before 新鄭) and 下都 at 武陽 (燕's lower capital), with stronger garrisons there.
     - 白起 is a siege expert and 司馬錯 the strategist, so 秦's best general no longer cancels the pass bonus of 函谷關 and the rest.
     - 魏's 安邑 and 河西 and 楚's 宛, 秦's first targets, have stronger garrisons, and so has 周's 雒邑.
     - 中山 needs 5 favour, not 4, so 齊 no longer wins it in most games.
     - The computer values walled cities as targets (+6) and the leading state's spaces half again as much (`AI_TUNING`).
     - Result, 80 games (two sets of 40, only the second with 河西 strengthened; 秦 won 12 and 13): 秦 25, 齊 22, 燕 13, 楚 9, 趙 6, 韓 3, 魏 2. Every game still ends at the turn limit. 魏, in the middle, is now the weakest; 齊 takes 下都 from 燕 in about half the games.
5. **明末清初.** Firearms, cannon, 八旗, a roaming rebel faction, historical events.
6. **國共內戰.** Railways, supply, guerrillas, aircraft and tanks.
7. English translation, Simplified Chinese, and later online play.

## 三國 map

Built by `tools/build-map-sanguo.mjs`; all of its data is in that file's tables.

- **Spaces:** 99 郡 of about 209, some merged where they were too small to play (任城 into 東平, 濟北 into 泰山, 樂安 into 齊國, 趙國 into 魏郡 and 鉅鹿, 玄菟 into 遼東). 敦煌, 樂浪, 朔方 and 五原 are left off the board. 夷洲 (Taiwan) and 珠崖 (Hainan) are off-board land.
- **州:** 司隸 (河南, 河內, 河東, 弘農); 雍州 (三輔, 北地, 安定, 漢陽); 涼州; 豫, 兗, 徐, 青, 冀, 幽, 并; 益州 including 漢中 and 上庸; 荊州 with 襄陽 split from 南郡 (208); 揚州 with the new 郡 of 孫氏 (廬陵, 鄱陽, 新都, 建安); 交州. The 州 grouping of the north-west is simplified.
- **Holders in 209** (provisional): 曹操 the north, 南陽, 襄陽 and 九江; 孫權 江東 with 南郡 and 廬江; 劉備 江夏 and the four 郡 south of the 長江 in 荊州; minor powers 劉璋 (益州), 張魯 (漢中), 馬超·韓遂 (涼州 and the west of 雍州), 公孫康 (遼東), 士燮 (交州). 雲中, 上郡 and 上庸 are held by no one.
- **Terrain** per 郡: plain, hills, mountains, marsh (雲夢 江夏, 廣陵, 吳郡), jungle (the far south).
- **長江:** below 夷陵 it can be crossed without boats only at 公安, 赤壁, 尋陽, 牛渚 and 京口. Elsewhere armies need ships on the river stretches (巴江, 三峽, 荊江, 夏口, 潯陽江, 濡須, 江口, plus the 漢水). 黃河, 淮水, 漢水 and 渭水 crossings are river borders; 孟津 (河南–河內) is a ford.
- **Passes:** 潼關, 函谷關, 武關, 斜谷, 子午谷, 陽平關, 劍閣, 米倉道, 陰平道, 夷陵, 井陘, 壺關, 天井關, 句注, 居庸關. The 秦嶺 and 大巴山 close every other border into 漢中 and 益州 from the north.
- **Walled cities:** 洛陽, 許, 鄴, 長安, 成都, 建業, 襄陽, 江陵, 合肥, 宛, 壽春, 南鄭.
- The rivers are today's courses from Natural Earth. The 淮水 then reached the sea on its own; the board does not show that.

## 戰國

Provisional choices of step 4a, all open to change.

- **Start:** 334 BC, the year the rulers of 齊 and 魏 recognised each other as kings at 徐州 (徐州相王). Turn order 齊, 楚, 燕, 韓, 趙, 魏, 秦, the order in which they are traditionally named; each state is its own side. 秦 is played by a person by default, the rest by the computer.
- **Map** (`tools/build-map-zhanguo.mjs`): 69 spaces in the 九州 (雍, 梁, 冀, 并, 幽, 青, 兗, 徐, 豫, 荊, 揚; simplified), 3 seas (渤海, 黃海, 東海), no navigable river stretches yet. Ridges: 秦嶺, 大巴山, 太行山. Passes: 函谷關, 武關, 褒斜道, 石牛道, 扞關, 井陘, 滏口陘, 太行陘, 句注, 居庸關; 孟津 is a ford. No river is a barrier: 楚 holds both banks of the 長江. 魏 is the state with the id `liang` (it was also called 梁 after moving to 大梁), since `wei` is 曹魏 in 三國.
- **Walled cities:** the seven capitals (咸陽, 大梁, 新鄭, 邯鄲, 臨淄, 郢, 薊) and 安邑, 晉陽, 即墨, 宛, 陳, 陽翟 (韓's old capital), 下都 (燕's lower capital at 武陽), 成周, 靈壽. 宜陽 was left out because, with 周 between it and 韓, it would start cut off.
- **Minor powers:** 周 (雒邑), 宋, 魯, 衛, 中山, 蜀, 巴, 越, 義渠. Envoys as in 三國, with leanings: 衛 to 魏; 中山 to 齊 and against 趙; 巴 to 秦; 越 to 齊 and against 楚; 義渠 against 秦; 魯 against 齊. The steppe (雲中, 雁門, 右北平, 遼西, 遼東) is held by no one.
- **Units:** infantry, crossbowmen, chariots (cost 6, attack 3, defence 2, move 2; −1 fighting in hills and −2 in mountains and marsh, attacking or defending; they cannot ride through an empty enemy space), cavalry, siege engines, troop boats, assault junks.
- **Generals:** 18, two or three a state, on the board from the start though not all were in the field in 334 BC: 齊 孫臏 3 謀, 田忌 2 騎, 田單 2 守; 楚 項燕 2 守, 昭陽 2 攻, 莊蹻 1 騎; 燕 樂毅 3 謀, 秦開 2 騎, 劇辛 1; 韓 暴鳶 2 守, 公仲侈 1 謀; 趙 廉頗 3 守, 李牧 2 騎, 趙奢 2 謀; 魏 公孫衍 2 謀, 芒卯 2 攻; 秦 白起 3 攻, 司馬錯 2 謀. A cavalry commander's attacking chariots, like his cavalry, lose nothing for rough ground and are led first. No naval commanders.
- **變法:** no stratagem dice; at the start of its turn, before buying, a state may pay for one reform a turn, with a lasting effect: 李悝變法 (20 gold, income +3), 輕重之術 (16, income +2), 商鞅變法 (20, infantry attack +1), 武卒 (20, infantry defence +1), 勁弩 (16, crossbowmen attack +1), 胡服騎射 (20, cavalry attack and defence +1), 公輸攻城術 (16, siege engines attack +1 and knock down one more point of wall), 黃金臺 (16, envoy dice hit on one more). The states where a reform began pay half: 齊 輕重, 秦 商鞅, 楚 and 魏 武卒, 韓 勁弩, 趙 胡服騎射, 燕 黃金臺. By 334 BC 魏 has 李悝's, 秦 商鞅's and 韓 its crossbows.
- **合縱連橫:** treaties as above (`treaties: { term: 3, maxMembers: 3 }`). An offer waits for the other state's turn, so a person playing either side answers on their own turn; nothing interrupts the turn of the state that offers.
- **Victory:** hold 4 of the 7 capitals; or, with the turn limit, the most walled cities at the end of round 20, then the larger income, then the earlier in turn order.

## Open questions


- 三國 map details to check: the seat points, which 郡 each faction holds in 209, the 郡 production values and 州 bonuses (all provisional until balance runs in step 3).
- Which 三國 generals to include, and their values.
- Whether minor powers should ever move on their own (now they only defend, and can be won over by envoys).
