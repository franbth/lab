---
name: term-signal
description: Design system and motion patterns for TERM://SIGNAL, a retro-terminal personal landing with phosphor orange, a reactive sine wave, and a Three.js blueprint oscilloscope that explodes and rotates on scroll. Use when editing the landing, waveform, oscilloscope, Anime.js animations, or terminal chrome.
---

# TERM://SIGNAL

Personal lab landing. Not mindreader. Spanish copy, English chrome (`SYS`, `CH`, `IDLE`).

## Tokens

- bg `#0a0a0a` (`void`), panel `#111`, phosphor `#ff6a00` / `#ff8a1a`
- muted `#8a7a6a`, ink `#e8d5c4`, line `#2a2018`
- Font: IBM Plex Mono
- Scanlines and CRT glow live in CSS (`src/index.css`), not Anime.js

## Motion (Anime.js v4)

Always wrap React effects in `createScope({ root }).add(...)` and `scope.revert()` on unmount.

- Wave 2D: animate `amp` / `freq` / `noise` on `signal` in `src/lib/waveBus.ts`. Draw with `sampleWave(x, width)` across the full canvas width + `createTimer` (phase-locked, not the live audio analyser — that flickered). Tone.js (`src/lib/toneEngine.ts`) mirrors oscillator type/freq. Start audio with `ensureTone()` on a pointer gesture. Skip hover tweens when `signal.manual`.
- Scope knobs write `signal` directly (no React state). VOLTS/DIV → amp (scaled to CRT height), TIME/DIV → cycle count, MODE and AC/DC/GND are slide switches (drag or click). POWER tweens `signal.beam` (trace only); graticule stays on the glass. Footer wave ignores scope power. BNC clicks toggle live/mute. V POS, H POS, intensity, focus are CRT-only.
- Scroll on SCOPE rotates and explodes the model. Do not drive the CRT wave from scroll.
- Boot: `scrambleText` on `[data-boot]` nodes.
- Lab list: `stagger` on `.lab-row`.
- Oscilloscope: `import 'animejs/adapters/three'` then a timeline with `onScroll` that rotates the root and moves parts to `userData.explode`.
- Do not re-render the waveform or WebGL canvas through React state.

## 3D

Blueprint / line art in `src/lib/createOscilloscope.ts`: EdgesGeometry, ghost fill, rounded CRT on the left, probe BNCs under the screen, four control modules on the right (vertical, trigger, time/div, power). Knobs and switches are pickable (`userData.control`) and drive `signal`. CRT tube and PCB stay hidden from the front (`setInternalsReveal`) until the chassis rotates. Unlit (`MeshBasicMaterial` / `LineBasicMaterial`). Not PBR, not a product-shot scope, no random GLB, no numbered callouts.
