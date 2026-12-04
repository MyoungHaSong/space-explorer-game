# Pale Tide — a survey of the Lantern Reach

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/MyoungHaSong/space-explorer-game/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/MyoungHaSong/space-explorer-game/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

A space exploration game in plain canvas and WebAudio, no libraries and no assets. Fly the survey skiff
Moth through a procedural star sector with Newtonian thrust and drift, scan worlds for marks, land a rover
on procedural surfaces against its oxygen, sell data and buy upgrades at Lamp Stations, and recover four
Echo Cores before the Pale Tide swallows the Reach from the west. Every run is a new sector; the star chart
makes each jump a choice between fuel, days and the Tide's front.

## Run it

```sh
python3 -m http.server 8080 -d game    # any static server on game/ works; then open http://localhost:8080/
```

The game is `game/index.html` with its modules in `game/src/` (core, world, render, modes).
`main.ts` is the hand-in program: it copies `game/` and `screenshots/` to the output and writes the dossier.
`tools/shoot.mjs` takes the screenshots listed in `shots.json` from the game's own staged scenes,
and `tools/playtest.mjs` plays scripted sessions in headless Chromium and fails on any console error.

Controls: W / left mouse thrust, A D turn, S brake, Shift boost, E / right mouse hold to scan, L land or dock,
M star chart (F there picks the next jump of the plotted course to a located core), C codex, P pause, N mute. On the surface W A S D drive and E holds a site survey.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
