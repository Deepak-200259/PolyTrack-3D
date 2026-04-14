# PolyTrack 3D

A 3D racing game built with **Three.js** and **cannon-es**. Drive through checkpoints, complete two laps across two levels (day and night), and finish the race. Supports **customizable car assets** and a data-driven track layout.

---

## Features

- **Two levels**: Level 1 (day) and Level 2 (night) with different lighting and sky
- **Customizable car**: Car model is loaded from config; swap GLB/GLTF files to change the vehicle
- **Checkpoint system**: Progress through checkpoints; respawn at the last checkpoint when leaving the track or flipping
- **Racing dashboard**: RPM, speed (km/h), and gear display
- **Controls**: Keyboard (WASD / arrows) on desktop; optional joystick and gas/brake on touch devices
- **Physics**: cannon-es raycast vehicle with rear-wheel drive and front-wheel steering

---

## Tech Stack

| Dependency       | Purpose                    |
|------------------|----------------------------|
| **three**        | 3D rendering, scene, models |
| **cannon-es**    | Physics (vehicle, track collision) |
| **three-to-cannon** | Mesh → physics shapes for track |
| **nipplejs**     | Touch joystick on mobile   |
| **Vite**         | Build and dev server       |

---

## Getting Started

```bash
cd polytrack_3d
npm install
npm run dev
```

Open the URL shown in the terminal (e.g. `http://localhost:5173`). Use **W** / **S** (or Up/Down) to accelerate/brake and **A** / **D** (or Left/Right) to steer.

---

## Customizable Car Assets

The car model is **configurable** and loaded at runtime from `public/gameAssets.json`:

```json
{
  "car": "https://cdn.example.com/path/to/car_model.glb"
}
```

You can point `car` to:

- A **relative path** (e.g. `./models/car.glb`) for a local file
- A **full URL** to a hosted GLB/GLTF (as in the example above)

Supported formats: **GLB** or **GLTF**. The game uses a single chassis body for physics; the model is scaled and positioned via `config.js` (`CHASSIS_DIMENSIONS`, `CHASSIS_MODEL_POSITION`). Pre-made car assets live under `assets/glb/` (e.g. Mustang, McLaren, Pagani, SUV); use any of these paths in `gameAssets.json` to switch cars.

---

## Levels: Day and Night

The game has **two levels** on the same track layout:

| Level | Environment | Lighting |
|-------|-------------|----------|
| **1** | Day         | Bright exposure, sun at elevation 0° |
| **2** | Night       | Low exposure (0.25), sun at -40° elevation |

- **Level creation** is done in code: `changeLevel()` in `script.js` increments the level and updates:
  - `renderer.toneMappingExposure` (2.75 for day, 0.25 for night)
  - Sun position via spherical coordinates (elevation/azimuth) for sky and water
  - Sky/environment is updated from the same sun so day/night feel consistent.
- After finishing the first lap you automatically advance to level 2 (night). Completing the second lap shows the finish overlay.

---

## Track Management and Creation

The track is **data-driven**: layout and segment types come from **`config.js`** via the **`TRACK_DATA`** object. The **`Track`** class in `script.js` reads this data and builds the scene and physics.

### Track data structure

- **`TRACK_DATA.size`**: `{ x, y, z }` scale factor for segment meshes (e.g. `2, 2, 2`).
- **`TRACK_DATA.tags`**: Numeric meaning of `t`:
  - `0` = empty
  - `1` = start
  - `2` = straight
  - `3` = turn 90°
  - `4` = finish
- **`TRACK_DATA.data`**: A 2D grid (rows × columns). Each cell is `{ t: tag, r: rotation }` where `r` is rotation in degrees (0, 90, 180, 270).

The grid is in “tile” units; positions are computed as `i * 15 * size.x` (and similar for z) so spacing matches the segment size.

### How the track is built

1. **Loop over grid**  
   `Track.createTrack()` iterates over `TRACK_DATA.data` and, for each cell, reads `t` and `r`.

2. **Segment creation**  
   Depending on `t`, it calls:
   - **Start** (`1`): `createStart()` — starting line mesh from track GLB, boundary, physics body; sets `startPoint` and checkpoint start.
   - **Straight** (`2`): `createStraight()` — straight segment mesh, boundary, physics; optionally adds a checkpoint (every 3rd segment).
   - **Turn 90°** (`3`): `createTurn90()` — curved segment, rotated and offset by `7.685 * 2` per rotation.
   - **Finish** (`4`): `createFinish()` — finish mesh, boundary, physics, and the final checkpoint zone.

3. **Meshes**  
   Segments are cloned from a single **track GLB** (`public/models/track/track.glb`) by mesh name (e.g. `Object_14` straight, `Object_12` turn, `Object_18` start/finish). Boundaries use `Object_4`, `Object_6`, `Object_8`. Starting line visual uses `public/models/track/starting_line.glb`.

4. **Physics**  
   - Track surfaces: **trimesh** bodies from the segment geometry (`createTrimeshPhysicsBody` in `utils.js`), with `userData.surface = "track"`.
   - Boundaries: **box** bodies via `getPhysicsBody` for walls. All use a friction-less cannon material; the car uses the raycast vehicle’s own friction.

5. **Checkpoints**  
   Checkpoints are curved tubes (Catmull-Rom) with a yellow semi-transparent zone (icosahedron); the finish zone is cyan. When the car enters a zone, it becomes the new respawn point; the finish zone ends the lap and triggers level change or race end.

To **create or edit a level layout**, change the `TRACK_DATA.data` grid and, if needed, `TRACK_DATA.size` and segment names in the track GLB.

---

## Car Physics

The car uses **cannon-es** `RaycastVehicle` with a box chassis and four raycast “wheels.”

- **Chassis**: `CANNON.Box` with `CHASSIS_DIMENSIONS` from config; mass 520 kg, angular damping 0.6, linear damping 0.02.
- **Wheels**: Four wheels added with suspension (stiffness, rest length, damping, max force), slip friction, and axle/chassis connection points. Only the **rear two wheels** receive engine force; **front two** are used for steering.
- **Engine**: `MAX_ENGINE_FORCE` (900) applied as negative for “forward” (W) and positive for reverse (S). No throttle: full force when key held.
- **Steering**: Speed-dependent: `LOW_SPEED_STEER` (0.45) at low speed, `HIGH_SPEED_STEER` (0.1) at high speed, lerped by `getSpeed() / MAX_SPEED`. Steering value is smoothed with `LOW_RESPONSE` / `HIGH_RESPONSE` for stability.
- **Ground check**: Each physics step a **ray** is cast downward from the chassis. If the ray doesn’t hit a body with `userData.surface === "track"`, or the car is flipped (`upWorld.y < -0.3`), the car is **reset** to the last checkpoint.
- **Respawn**: Position and rotation are set from the checkpoint (or start); velocities and steering are zeroed.

Constants (mass, forces, steering, ray length, wheel scale) are in **`config.js`** so you can tune feel without touching the main vehicle logic.

---

## Project Structure

```
polytrack_3d/
├── public/
│   ├── gameAssets.json      # Car model path (and other assets config)
│   ├── models/
│   │   ├── track/           # track.glb, starting_line.glb
│   │   └── wheel.gltf
│   └── textures/
├── assets/glb/              # Optional car GLB/GLTF files
├── src/
│   ├── config.js            # TRACK_DATA, physics/dimensions constants, SOURCES
│   ├── script.js            # Experience, Car, Track, camera, levels, checkpoints
│   ├── style.css            # UI, dashboard, mobile controls
│   └── utils.js             # Physics helpers, dashboard updates from speed
├── index.html
├── vite.config.js
└── package.json
```

---

## Build

```bash
npm run build
npm run preview   # Optional: preview production build
```

---

## License

Private / project-specific. See repository or author for terms.
