# The prompt behind Skyline Wrecker

Built with Claude in about an hour. Make an empty folder, open it in Claude Code (or Claude with the folder attached), and paste this:

---

Build a **browser game where you destroy buildings with a rocket launcher**, in this folder.

**Rules**
- Zero installs: plain HTML + JavaScript modules, libraries from a CDN.
- **Three.js** for rendering and **Rapier** (`@dimforge/rapier3d-compat`) for physics, both via CDN imports. One `index.html` + `src/*.js`.
- Must run at 60 fps on a laptop and stay playable on a phone (auto "low" quality on touch devices).

**The game**
- A small city block at **dusk**: warm sunset sky, lit windows, street lamps, a far skyline.
- Every building is made of **hundreds of physics blocks**, so it cracks, leans and topples for real when hit.
- A third-person character with a **rocket launcher**: smoke trail, explosion flash, debris, camera shake, and a short **slow-motion** moment on big hits.
- HUD: % of the city destroyed and rockets used.
- Modes: **Sandbox** (unlimited rockets) and **Challenge** (wreck 75% of the city in as few rockets as possible, then show "Skyline flattened in N rockets — how many did you need?").
- Sounds synthesized with WebAudio (launch whoosh, boom, crumble rumble), no downloaded audio.
- Controls: mouse aim + Space to fire + WASD on desktop; drag to aim and tap to fire on phones.
- A `?demo=1` URL that plays a cinematic: orbit the city, three rockets, the tallest tower falls in slow motion.

Make a plan first, then build it step by step. After each step, tell me how to run it so I can test, and I'll tell you whatever breaks.
