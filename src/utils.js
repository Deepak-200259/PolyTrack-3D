import * as THREE from "three";
import * as CANNON from "cannon-es";
import { threeToCannon } from "three-to-cannon";

/* Functions to update CSS props (used by dashboard) */
function updateRpm(value) {
 const el = document.querySelector("#revmeter .gauge");
 if (el) el.style.setProperty("--rpm", value);
}

function updateKmh(value) {
 const el = document.querySelector("#speedmeter .gauge");
 if (el) el.style.setProperty("--kmh", Math.round(value));
}

function updateGear(value) {
 const el = document.querySelector("#revmeter .gauge");
 if (el) el.style.setProperty("--gear", value);
}

/* Dashboard driven by car speed (m/s from physics) */
const idleRevs = 750;
const revLimiter = 6700;
const topGear = 6;
const MS_TO_KMH = 3.6;

function speedToGear(kmh) {
 if (kmh <= 0) return 0;
 if (kmh < 25) return 1;
 if (kmh < 50) return 2;
 if (kmh < 75) return 3;
 if (kmh < 100) return 4;
 if (kmh < 140) return 5;
 return 6;
}

function speedToRpm(kmh, gear) {
 if (gear === 0) return idleRevs;
 const ratio = kmh / 200;
 const revs = idleRevs + ratio * (revLimiter - idleRevs);
 return Math.min(Math.max(Math.round(revs), idleRevs), revLimiter);
}

/**
 * Update dashboard from current car speed.
 * @param {number} speedMs - Speed in m/s (e.g. from car.getSpeed()).
 */
export function updateFromCarSpeed(speedMs) {
 const kmh = speedMs * MS_TO_KMH;
 const gear = speedToGear(kmh);
 const rpm = speedToRpm(kmh, gear);
 updateKmh(kmh);
 updateRpm(rpm);
 updateGear(gear);
}

export { updateRpm, updateKmh, updateGear };

export function createTrimeshPhysicsBody(group, physicsMaterial) {
 group.updateMatrixWorld(true);
 const vertices = [];
 const indices = [];
 let vertexOffset = 0;
 group.traverse((child) => {
  if (!child.isMesh || !child.geometry?.attributes.position) return;
  const positions = child.geometry.attributes.position.array;
  const index = child.geometry.index?.array;
  const startVertexIndex = vertexOffset;
  const vertex = new THREE.Vector3();
  for (let i = 0; i < positions.length; i += 3) {
   vertex.set(positions[i], positions[i + 1], positions[i + 2]);
   vertex.applyMatrix4(child.matrixWorld);
   vertices.push(vertex.x, vertex.y, vertex.z);
  }
  if (index) {
   for (let i = 0; i < index.length; i++) {
    indices.push(index[i] + startVertexIndex);
   }
  } else {
   const vertexCount = positions.length / 3;
   for (let i = 0; i < vertexCount; i += 3) {
    if (i + 2 < vertexCount) {
     indices.push(startVertexIndex + i, startVertexIndex + i + 1, startVertexIndex + i + 2);
    }
   }
  }
  vertexOffset += positions.length / 3;
 });
 if (vertices.length > 0 && indices.length > 0) {
  const physicsBody = new CANNON.Body({ mass: 0 });
  physicsBody.addShape(new CANNON.Trimesh(vertices, indices));
  physicsBody.material = physicsMaterial;

  return physicsBody;
 }
}

export function getPhysicsBody(object, shapeType, material, mass = 0) {
 const physicsMaterial = material;

 const quaternion1 = object.quaternion.clone();
 object.quaternion.set(0, 0, 0, 1);
 let result;
 if (shapeType) result = threeToCannon(object, { type: shapeType });
 else result = threeToCannon(object);

 const { shape, offset, quaternion } = result;

 const physicsBody = new CANNON.Body({
  mass: mass,
  allowSleep: false,
  material: physicsMaterial,
 });
 physicsBody.addShape(shape, offset, quaternion);

 object.quaternion.copy(quaternion1);
 physicsBody.position.copy(object.position);
 physicsBody.quaternion.copy(object.quaternion);

 return physicsBody;
}
