# Mechanical Lab M2.9.1

M2.8.1 body motion + M2.9 layer fingertrick changes. No algorithm coefficients changed during extraction.

Entry points: `mechanical-lab.html`, `mechanical-lab-m281.html`, `mechanical-lab-m291.html`. Archived originals: `mechanical-lab-m281-legacy.html` and `mechanical-lab-m29-legacy.html`.

- `math.mjs`: no dependencies
- `cube-core.mjs`: math
- `geometry.mjs`: math, cube-core
- `legacy-physics.mjs`: math, cube-core, geometry
- `contact.mjs`: math, geometry, legacy-physics
- `magnetism.mjs`: math, cube-core, geometry, legacy-physics
- `probes.mjs`: math, cube-core, legacy-physics, contact, magnetism
- `fingertricks.mjs`: math
- `solver.mjs`: math, cube-core, legacy-physics, contact, magnetism, fingertricks
- `inspection.mjs`: math, cube-core
- `body-motion.mjs`: math, cube-core, inspection
- `renderer.mjs`: math, cube-core, geometry
- `app.mjs`: math, cube-core, geometry, magnetism, probes, solver, inspection, body-motion, renderer
- `solver-worker.mjs`: module worker; no HTML source extraction.
- `lab.css`: stylesheet.

Run `node physics/benchmark-max.mjs` for JS/WASM parity, monolith parity, final states and body trace parity. Serve repository root over HTTP to run the browser pages. No bundler required. Preserve normalized units and the 120 Hz integration. All grip, damping and finger profile parameters remain hypotheses, not measured force data.
