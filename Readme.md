# Dashman Escape

[![Build](https://github.com/Unavailable4u/DashmanEscape/actions/workflows/cmake.yml/badge.svg)](https://github.com/Unavailable4u/DashmanEscape/actions/workflows/cmake.yml)

A small stickman survival game: slip through the right-hand gate while it is **open**, and don't get caught.

## ▶ Play in your browser

**https://unavailable4u.github.io/DashmanEscape/**

Works on desktop, phones and tablets (landscape), with keyboard, mouse, touch or a gamepad. No install; after the first visit it also works offline and can be added to your home screen.

## Game modes

| Mode | What it is |
|---|---|
| **Campaign** | 12 hand-built levels in three worlds (paper, night, furnace) with up to 3 stars each: escape, beat the par time, collect every coin. Ends with a boss fight. |
| **Endless** | Procedurally generated stages with rising difficulty. You keep your score and some health between stages. |
| **Classic** | The original rules: one touch and you are out, 3 dashes then a 10 s cooldown, click to dash. Mirrors the native C++ version. |

## Fighting

Dashman now fights back.

* **3-hit combo** - jab, cross, then a heavy kick that staggers armored enemies. Attacks auto-aim to the nearest enemy, or follow your mouse.
* **Dash = defence and offence** - you are invincible while dashing and a dash strike hurts and staggers whoever you hit. Dash *through* an enemy's wind-up for a **perfect dodge**: free dash charge, rage and slow-mo.
* **Rage meter** fills as you fight; press the special key for a screen-clearing **shockwave**.
* **Enemies**: chasers, sprinters (wind up, then lunge), armored brutes, shooters and a boss with reinforcement phases. They flash a warning before every attack.
* **Pickups**: coins, keys, shields, heart drops and a chrono (slow-motion) crystal.
* **Gates**: some levels open on a timer, some need keys, some open when everyone is defeated.
* Hearts (4 / 5 / 7 on Hard / Normal / Easy), combo score multiplier, screen shake and hit-stop (both can be turned off in Settings).

## Controls

| | Keyboard / mouse | Touch | Gamepad |
|---|---|---|---|
| Move | `W` `A` `S` `D` / arrows | drag on the left (floating joystick) | left stick / d-pad |
| Attack | `J` or left-click | **ATTACK** button / tap the field | `X` |
| Dash | `Space` / `Shift` or right-click | **DASH** button | `A` / `B` / `RB` / `RT` |
| Shockwave | `E` | **SPECIAL** button | `Y` / `LB` / `LT` |
| Pause | `P` or `Esc` | pause button | `Start` |
| Mute | `M` | | |

In Classic mode left-click dashes toward the cursor, as in the original.

## Repository layout

| Path | What it is |
|---|---|
| `docs/` | The browser game, served by GitHub Pages. `js/sim.js` is the pure, deterministic game simulation; `render.js`, `fx.js`, `audio.js`, `input.js`, `ui.js`, `main.js` are the presentation layer. No build step, no dependencies. |
| `game/dashman.cpp` | The original native Windows version (C++ / WinBGIm). Classic rules only. |
| `libbgi/` | WinBGIm-64, the `graphics.h` library the native version uses ([upstream](https://github.com/ki9gpin/WinBGIm-64), original source [winbgim.codecutter.org](http://winbgim.codecutter.org/)). |
| `prototypes/` | An early "glide dash" experiment, not part of the build. |
| `tests/unit/` | Node tests for the simulation (combat, AI, gates, every level solvable by a bot). |
| `tests/web/` | Headless-browser end-to-end tests. |

## Hosting your own copy on GitHub Pages

Fork / push this repo, then **Settings -> Pages -> Build and deployment -> Source: Deploy from a branch**, branch `main`, folder `/docs`. The site appears at `https://<you>.github.io/<repo>/`. (`docs/.nojekyll` is already there.)

## Building the native Windows version

Requires CMake and a 64-bit MinGW-w64 GCC (TDM-GCC, MSYS2, WinLibs, …).

```bat
cmake -S . -B build -G "MinGW Makefiles" -DCMAKE_BUILD_TYPE=Release
cmake --build build
build\dashman.exe
```

Cross-compiling from Linux/macOS:

```sh
sudo apt install g++-mingw-w64-x86-64 cmake
cmake -S . -B build -DCMAKE_TOOLCHAIN_FILE=cmake/mingw-w64-x86_64.cmake -DCMAKE_BUILD_TYPE=Release
cmake --build build          # -> build/dashman.exe (static, runs without MinGW installed)
```

Every push also builds `dashman.exe` in CI; download it from the workflow run's **Artifacts**, or from **Releases** when you push a tag such as `v1.0`.

In VS Code, open the folder and use the CMake Tools extension (Configure → Build → Run `dashman`). Edit `game/dashman.cpp` to change the game.

## Running the tests

```sh
node --test tests/unit/sim.test.js      # simulation tests, Node 20+, no install needed

cd tests/web                            # browser tests
npm install
npx playwright install chromium
npm test                                # SHOTS=out npm test  also saves screenshots
```

## Credits

The `libbgi/` library is the 64-bit port of WinBGIm by ki9gpin, based on the University of Colorado WinBGIm. Check the upstream projects for their licence terms.
