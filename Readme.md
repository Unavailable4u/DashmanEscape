# Dashman Escape

[![Build](https://github.com/Unavailable4u/DashmanEscape/actions/workflows/cmake.yml/badge.svg)](https://github.com/Unavailable4u/DashmanEscape/actions/workflows/cmake.yml)

A small stickman survival game: slip through the right-hand gate while it is **open**, and don't get caught.

## ▶ Play in your browser

**https://unavailable4u.github.io/DashmanEscape/**

Works on desktop and on phones/tablets (landscape). No install.

## How to play

| | Keyboard / mouse | Touch |
|---|---|---|
| Move | `W` `A` `S` `D` or arrow keys | drag on the **left** side |
| Dash | left-click toward the cursor (or `Space`) | tap on the **right** side |
| Pause | `P` or `Esc` | Pause button |
| Mute | `M` | Sound button |

* The gate in the right wall is open for 3 s out of every 8 s (see the countdown at the top).
* A new stickman joins the chase every 2 s. You are faster than they are, but there are six of them.
* You get **3 dashes** (200 px each); after the third one they are on a **10 s cooldown**.
* Your best escape time is remembered.

## Repository layout

| Path | What it is |
|---|---|
| `docs/index.html` | The browser version (single file, no dependencies). Served by GitHub Pages. |
| `game/dashman.cpp` | The original native Windows version (C++ / WinBGIm). Same rules. |
| `libbgi/` | WinBGIm-64, the `graphics.h` library the native version uses ([upstream](https://github.com/ki9gpin/WinBGIm-64), original source [winbgim.codecutter.org](http://winbgim.codecutter.org/)). |
| `prototypes/` | An early "glide dash" experiment, not part of the build. |
| `tests/web/` | Headless-browser tests for the web version. |

## Hosting your own copy on GitHub Pages

1. Fork / push this repo.
2. **Settings → Pages → Build and deployment → Source: _GitHub Actions_**.
3. Push to `main` (or run the *Deploy web version to GitHub Pages* workflow). The site appears at `https://<you>.github.io/<repo>/`.

(Alternative without the workflow: Source = *Deploy from a branch*, branch `main`, folder `/docs`.)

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

## Running the web tests

```sh
cd tests/web
npm install
npx playwright install chromium
npm test            # SHOTS=out npm test  also saves screenshots
```

## Credits

The `libbgi/` library is the 64-bit port of WinBGIm by ki9gpin, based on the University of Colorado WinBGIm. Check the upstream projects for their licence terms.
