# Theatre of War - China

A turn-based strategy board game for the browser, set in the war in China.

See [docs/DESIGN.md](docs/DESIGN.md) for the game design: four eras (三國 first, then 戰國七雄, 明末清初 and 國共內戰), in Traditional Chinese first.

The first era, **三國** (209, after the Red Cliffs), is playable: 魏 against the 孫劉 alliance on a map of 99 郡, with generals, minor powers, river war on the 長江 and a computer player. The world-war example inherited from [Theatre of War 1942](https://github.com/yukialex/theatre-of-war) is still offered as a second era until 三國 is finished. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the code is organised.

## Develop

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

```bash
npm run map
```

```bash
npm run selfplay
```

```bash
npm run balance
```

The game is in Traditional Chinese first, with English as a second language; see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how eras (scenarios) and languages are organised.

`npm run map:sanguo -- <folder>` rebuilds the 三國 map, `src/scenarios/sanguo/map.json`, and its place names, `places.json`. The 郡, 州, passes, fords, cities, river stretches and seas are tables in `tools/build-map-sanguo.mjs`. It needs two Natural Earth files in `<folder>`, from [natural-earth-vector/geojson](https://github.com/nvkelso/natural-earth-vector/tree/master/geojson): `ne_10m_rivers_lake_centerlines.geojson` and `ne_10m_lakes.geojson`.

`npm run map` rebuilds the 1942 era's map, `src/scenarios/world1942/map.json`, from Natural Earth borders (via the `world-atlas` package). Territories, sea zones, canals and their owners are defined in `tools/build-map.mjs`; starting forces are in `src/scenarios/world1942/index.ts`.

`npm run selfplay` plays computer-only games and prints each power's production round by round; `SEEDS=1,2,3 ROUNDS=20` choose the games and their length. `npm run balance` compares the starting armies and plays a batch of computer games (`GAMES=20 ROUNDS=12`), reporting wins, each power's production by round and when capitals fall. Both take `SCENARIO=<era id>` to choose the era.

## Deploy

Pushing to `main` runs `.github/workflows/pages.yml`, which tests, builds and publishes the site to GitHub Pages. In the repository settings, Pages must be set to deploy from GitHub Actions.
