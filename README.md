# Neon Rush

A polished, single-player arcade highway racer built with HTML, CSS, and vanilla JavaScript. No build step or package installation is required.

## Run it

1. Extract the ZIP file.
2. Open `index.html` in a modern browser.
3. Click **Start Your Engine**.
4. Allow audio after interacting with the page if your browser requests it.

For the most reliable local development experience, open the folder in VS Code and use the **Live Server** extension, then open the local URL it provides.

## Controls

- `A / D` or `← / →`: steer
- `W / ↑`: accelerate
- `S / ↓`: brake
- `P` or `Esc`: pause/resume
- `Enter`: start or restart in the relevant screens
- Touch devices: use the on-screen controls

## Features

- Animated Canvas highway with neon road edges and dashed lane markings
- Traffic spawning, collision detection, near-miss bonuses, and increasing difficulty
- Procedural Web Audio sound effects and synthesized engine tone
- Menu, instructions dialog, countdown, pause, game-over, and retry states
- Local best-distance record using `localStorage`
- Responsive layout and touch controls

## Project structure

```text
neon-rush/
├── index.html   # Menus, HUD, instructions and game canvas
├── style.css    # Neon visual design and responsive layout
├── game.js      # Game loop, rendering, input, traffic, scoring and audio
└── README.md    # Setup and controls
```

## Notes

- Google Fonts are loaded from the web; fallback fonts are defined for offline use.
- Audio is synthesized in the browser, so no external audio files are needed.
- This is a 2D arcade prototype, not a realistic 3D driving simulator.
