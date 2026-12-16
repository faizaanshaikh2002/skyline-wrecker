# Skyline Wrecker

**Play it:** https://faizaanshaikh2002.github.io/skyline-wrecker/ · **The prompt it was built from:** [PROMPT.md](PROMPT.md)

Level a city block at dusk with a rocket launcher. Buildings are made of hundreds of physics blocks, so they
crumble, lean and topple for real. **How many rockets do you need?**

Plain HTML + JavaScript modules. Three.js (rendering) and Rapier (physics) load from a CDN, so there is nothing to install.

## Run it locally

```bash
cd rocket-game
python3 -m http.server 8000
```

Open <http://localhost:8000>. (Opening `index.html` directly from disk won't work, because browsers block JS modules on `file://`.)

### Try it on your phone (same Wi-Fi)

```bash
python3 -m http.server 8000 --bind 0.0.0.0
```

Find your Mac's IP in System Settings → Wi-Fi → Details (e.g. `192.168.1.5`) and open `http://192.168.1.5:8000` on
the phone. Some phone browsers only play sound after a tap. The deployed HTTPS link is the real test.

## Controls

| | Desktop | Phone |
|---|---|---|
| Aim | Mouse (click once to lock the pointer, Esc to release) | Drag on the right side |
| Fire | Space | Tap the right side, or the FIRE button |
| Move | WASD / arrow keys | Drag on the left side |
| Rebuild city | R | (Menu → mode) |
| Hide HUD | H | |
| Menu | M | |

**Modes:** *Sandbox* has unlimited rockets. *Challenge* asks you to wreck 75% of the city in as few rockets as possible.

## URL options

| URL | What it does |
|---|---|
| `?demo=1` | Cinematic for screen recording: orbit, then 3 rockets, then the tallest tower falls in slow motion, then a wide shot. Loops forever. Click once to restart the take **with sound**. |
| `?q=high` / `?q=low` | Force quality. Phones get `low` automatically: shorter buildings, fewer particles, smaller shadows. |
| `?fps=1` | Frame-rate and physics counter, for testing. |

Combine them: `http://localhost:8000/?demo=1&q=high`

## Recording the reel

1. Open `?demo=1&q=high` in Chrome.
2. For a 9:16 reel, make the window tall and narrow (or use DevTools → device toolbar at 1080×1920 / 390×844).
   The camera automatically widens its view in portrait.
3. Start the screen recording, then **click once**. The take restarts from the top with sound.
4. For gameplay takes, play normally and press **H** to hide the HUD. The "BUILDING DOWN!" banner still shows.
5. Challenge mode ends with "Skyline flattened in N rockets — how many did you need?", which makes a ready-made comment CTA.

## Deploy for free (get a shareable link)

The game is just static files, so any static host works.

### Option A: Netlify Drop (about 1 minute)
1. Go to <https://app.netlify.com/drop>.
2. Drag the `rocket-game` folder onto the page.
3. You get a link like `https://something.netlify.app`. Create a free account to keep it online, and rename it in
   *Site settings → Change site name* (e.g. `skyline-wrecker.netlify.app`).

### Option B: GitHub Pages
1. Create a **public** repository on GitHub and push this folder to it.
2. Repository → *Settings → Pages* → Source: *Deploy from a branch* → `main` / root → Save.
3. After a minute the game is live at `https://<your-username>.github.io/<repo-name>/`.

Both give HTTPS, which phones need for full-screen and sound.

## Files

```
index.html      page, HUD markup, CDN import map
style.css       HUD / menu styling
src/main.js     boot, game state, main loop
src/world.js    renderer, dusk sky + sky reflections, lights, textured streets, lamps, far skyline, bloom + colour grade
src/city.js     buildings made of physics blocks (brick / concrete / stucco / shop facades), scoring, shatter + structural failure
src/props.js    parked cars, street trees, rooftop aviation lights (all physics)
src/physics.js  Rapier world, sleeping blocks, ray casts, explosion impulse
src/player.js   character, over-the-shoulder camera, mouse/touch input
src/rocket.js   rockets and hit detection
src/fx.js       fire, sparks, smoke, dust, debris, shockwave, camera shake
src/audio.js    synthesized sound (WebAudio, no audio files)
src/hud.js      HUD, banner, menus
src/demo.js     the ?demo=1 cinematic
src/quality.js  high/low quality presets
```
