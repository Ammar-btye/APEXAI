# Apex Racing

A browser-based racing simulator prototype built with Three.js. Drive Formula One, GT3, and NASCAR-inspired cars around Interlagos in a three-lap time attack. Each category has its own power, mass, grip, top speed, and gear ratios.

## Run

Requires Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
```

Open the URL printed by Vite. Run `npm run build` to create a static build.

## Controls

| Key | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake |
| A / ← | Steer left |
| D / → | Steer right |
| Q | Shift down |
| E | Shift up |

## Current scope

This is a playable, single-player browser prototype. It includes a 3D circuit, three vehicle setups, simple acceleration, drag, braking, steering and off-track effects, manual shifting, fuel and tire readouts, lap timing, and a best-lap result. The handling model is written in JavaScript and is not yet a validated vehicle simulation. WebAssembly physics, multiplayer lobbies and authoritative servers, collision and weight-transfer simulation, weather, sectors, and leaderboards remain planned features.

Circuit outline: [Tomislav Bacinger / f1-circuits](https://github.com/bacinger/f1-circuits), MIT license; see `licenses/f1-circuits.txt`.

## ApexAI engineering prototype

Run `npm run dev` and open `/apex/web/` on the printed local URL. The independent
[Interlagos replay and UDP probe](docs/apexai.md) use the same Node installation.
The current page uses synthetic data. Once the PS5 bridge is implemented, live
F1 25 laps will become the authoritative driver history and reference data.
Fixtures remain limited to offline development and tests.
