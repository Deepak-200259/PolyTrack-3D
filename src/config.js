import * as THREE from "three";
/* ================= CONSTANTS ================= */

const CHASSIS_DIMENSIONS = { x: 3.6, y: 0.9, z: 8.6 };
const CHASSIS_MODEL_POSITION = new THREE.Vector3(0, -0.6, 0);

const MASS = 520;
const MAX_ENGINE_FORCE = 900;

const BEHIND_LINE_START_DISTANCE = -40;

const LOW_SPEED_STEER = 0.45;
const HIGH_SPEED_STEER = 0.1;
const MAX_SPEED = 40;

const LOW_RESPONSE = 0.1;
const HIGH_RESPONSE = 0.015;
const RAY_DOWN_LENGTH = 2;
const WHEEL_SCALE = {
 FRONT_WHEEL: 2.1,
 HIND_WHEEL: 2.1,
};

async function loadCarModel() {
 const response = await fetch("./gameAssets.json");
 const data = await response.json();
 return data.car;
}

const SOURCES = async () => {
 const car = await loadCarModel();
 return [
  {
   name: "waterNormals",
   type: "texture",
   path: "./textures/waternormals.jpg",
  },
  {
   name: "car",
   type: "gltfModel",
   path: car,
  },
  {
   name: "wheel",
   type: "gltfModel",
   path: "./models/wheel.gltf",
  },
  {
   name: "track",
   type: "gltfModel",
   path: "./models/track/track.glb",
  },
  {
   name: "startPoint",
   type: "gltfModel",
   path: "./models/track/starting_line.glb",
  },
 ];
};

const TRACK_DATA = {
 size: { x: 2, y: 2, z: 2 },
 tags: {
  empty: 0,
  start: 1,
  straight: 2,
  turn90: 3,
  finish: 4,
 },
 data: [
  [
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 2, r: 90 },
   { t: 0 },
   { t: 0 },
   { t: 2, r: 90 }, // finish ←
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
  ],
  [
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 2, r: 90 },
   { t: 0 },
   { t: 0 },
   { t: 4, r: 90 }, // finish ←
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
  ],
  [
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 1, r: 90 }, // start ↓
   { t: 0 },
   { t: 0 },
   { t: 2, r: 90 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
  ],
  [
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 2, r: 90 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
  ],
  [
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 3, r: 180 }, // ↓ → ←
   { t: 0 },
   { t: 2, r: 0 },
   { t: 2, r: 0 },
   { t: 0 },
   { t: 3, r: 0 }, // ← → ↑
  ],
  [
   { t: 0 },
   { t: 3, r: 270 }, // ↑ → →
   { t: 0 },
   { t: 2, r: 0 },
   { t: 2, r: 0 },
   { t: 2, r: 0 },
   { t: 0 },
   { t: 3, r: 90 }, // → ↓
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
  ],
  [
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 2, r: 90 },
  ],
  [
   { t: 0 },
   { t: 2, r: 90 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 3, r: 270 }, // ↓ → ←
   { t: 0 },
   { t: 0 },
   { t: 3, r: 0 }, // ← → ↑
   { t: 0 },
   { t: 0 },
   { t: 2, r: 90 },
  ],
  [
   { t: 0 },
   { t: 2, r: 90 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 2, r: 90 },
  ],
  [
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
  ],
  [
   { t: 0 },
   { t: 3, r: 180 }, // ↑ → →
   { t: 0 },
   { t: 2, r: 0 },
   { t: 2, r: 0 },
   { t: 2, r: 0 },
   { t: 2, r: 0 },
   { t: 2, r: 0 },
   { t: 0 },
   { t: 3, r: 90 }, // → ↓
   { t: 0 },
   { t: 0 },
   { t: 3, r: 180 }, // ↓ → ←
   { t: 0 },
   { t: 0 },
   { t: 3, r: 90 }, // ← → ↑
  ],
  [
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
   { t: 0 },
  ],
 ],
};

/* ============================================ */

export {
 CHASSIS_DIMENSIONS,
 CHASSIS_MODEL_POSITION,
 MASS,
 MAX_ENGINE_FORCE,
 BEHIND_LINE_START_DISTANCE,
 LOW_SPEED_STEER,
 HIGH_SPEED_STEER,
 MAX_SPEED,
 LOW_RESPONSE,
 HIGH_RESPONSE,
 RAY_DOWN_LENGTH,
 WHEEL_SCALE,
 SOURCES,
 TRACK_DATA,
};
