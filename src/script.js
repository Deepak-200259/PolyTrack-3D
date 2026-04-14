import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import * as CANNON from "cannon-es";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { Water } from "three/examples/jsm/objects/Water.js";
import { ShapeType } from "three-to-cannon";
import { createTrimeshPhysicsBody, getPhysicsBody, updateFromCarSpeed } from "./utils";
import {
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
} from "./config";

let game_Instance = null;

class Experience {
 constructor() {
  if (game_Instance) {
   return game_Instance;
  }
  game_Instance = this;
  window.experience = this;
  this.time = {
   delta: 16,
   elapsed: 0,
   start: Date.now(),
   current: Date.now(),
  };
  this.level = 1;
  this.lapStartTime = null;
  this.lapEndTime = null;
  this.canvas = document.getElementById("webgl");
  this.smoothCameraPosition = new THREE.Vector3(10, 10, 10);
  this.smoothCameraTarget = new THREE.Vector3();
  this.getSizes();
  this.scene = new THREE.Scene();
  this.camera = new THREE.PerspectiveCamera(75, this.sizes.width / this.sizes.height, 0.1, 1000);
  this.camera.position.set(0, 5, -40);
  this.camera.lookAt(0, 0, 0);
  this.renderer = new THREE.WebGLRenderer({ antialias: true, canvas: this.canvas });
  this.renderer.setSize(this.sizes.width, this.sizes.height);
  this.renderer.setPixelRatio(this.sizes.pixelRatio);
  this.renderer.toneMapping = THREE.LinearToneMapping;
  this.renderer.toneMappingExposure = this.level > 1 ? 0.25 : 2.75;
  this.cannonWorld = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.81, 0) });
  this.cannonWorld.broadphase = new CANNON.SAPBroadphase(this.cannonWorld);
  this.loadingScreen = document.querySelector("#loadingScreen");
  this.loadingText = document.querySelector("#loading-text");
  this.startScreen = document.querySelector("#start-screen");
  this.startButton = document.querySelector("#start-game");
  this.timerText = document.querySelector("#currentScore");
  this.levelText = document.querySelector("#currentLevel");
  this.finishOverlay = document.querySelector("#finish-overlay");
  this.dashBoard = document.querySelector("#dashboard");
  this.bottomBar = document.querySelector("#bottom-bar");
  if (this.bottomBar) this.bottomBar.style.display = "none";
  this.startButton.addEventListener("click", () => {
   this.startGame();
  });
  if (this.finishOverlay) {
   this.finishOverlay.querySelector("#race-again")?.addEventListener("click", () => window.location.reload());
  }
  this.setupMobileControls();
  this.setLoaders();
  this.addDirectionalLight(new THREE.Vector3(10, 10, 0));
  this.loadAssets().then(() => {
   this.setupEnv();
   this.track = new Track();
  });
  window.addEventListener("resize", () => this.resize());
  document.addEventListener("dragstart", (e) => e.preventDefault());
  document.addEventListener("selectstart", (e) => e.preventDefault());
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  this.resize();
  this.update();
 }

 getSizes() {
  this.sizes = {
   width: window.innerWidth,
   height: window.innerHeight,
   pixelRatio: Math.min(window.devicePixelRatio, 2),
  };
 }

 addDirectionalLight(position) {
  const ambientLight = new THREE.AmbientLight(0xffffff, 1);
  this.scene.add(ambientLight);
  const directionalLight = new THREE.DirectionalLight(0xffffff, 3);
  directionalLight.position.copy(position);
  this.scene.add(directionalLight);
 }

 setupEnv() {
  this.sun = new THREE.Vector3();
  this.sky = new Sky();
  this.sky.scale.setScalar(10000);
  this.scene.add(this.sky);
  this.skyUniforms = this.sky.material.uniforms;
  this.skyUniforms.turbidity.value = 10;
  this.skyUniforms.rayleigh.value = 2;
  this.skyUniforms.mieCoefficient.value = 0.005;
  this.skyUniforms.mieDirectionalG.value = 0.8;
  this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
  this.pmremGenerator.compileEquirectangularShader();
  this.sunNeedsUpdate = true;
  this.updateSun();
  const waterGeometry = new THREE.PlaneGeometry(10000, 10000);
  const texture = this.resources.items.waterNormals;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  this.water = new Water(waterGeometry, {
   textureWidth: 512,
   textureHeight: 512,
   waterNormals: texture,
   sunDirection: new THREE.Vector3(),
   side: THREE.DoubleSide,
   sunColor: 0xffffff,
   waterColor: 0x001e0f,
   distortionScale: 3.7,
   fog: false,
  });
  this.water.rotation.x = -Math.PI / 2;
  this.water.position.y = -5;
  this.scene.add(this.water);
  if (this.sun) {
   this.water.material.uniforms["sunDirection"].value.copy(this.sun).normalize();
  }
 }

 changeLevel() {
  this.level++;
  this.renderer.toneMappingExposure = this.level > 1 ? 0.25 : 2.75;
  this.sunNeedsUpdate = true;
  this.updateSun();
 }

 updateSun() {
  if (!this.sunNeedsUpdate && this.renderTarget) return;
  const parameters = {
   elevation: this.level > 1 ? -40 : 0,
   azimuth: 180,
  };
  const phi = THREE.MathUtils.degToRad(90 - parameters.elevation);
  const theta = THREE.MathUtils.degToRad(parameters.azimuth);
  this.sun.setFromSphericalCoords(1, phi, theta);
  this.sky.material.uniforms["sunPosition"].value.copy(this.sun);
  if (this.water) {
   this.water.material.uniforms["sunDirection"].value.copy(this.sun).normalize();
  }
  if (this.renderTarget) {
   this.renderTarget.dispose();
  }
  this.renderTarget = this.pmremGenerator.fromScene(this.sky, 0.04);
  this.scene.environment = this.renderTarget.texture;
  this.sunNeedsUpdate = false;
 }

 setLoaders() {
  this.loaders = {};
  this.loaders.dracoLoader = new DRACOLoader();
  this.loaders.dracoLoader.setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.6/");
  this.loaders.dracoLoader.setDecoderConfig({ type: "js" });
  this.loaders.gltfLoader = new GLTFLoader();
  this.loaders.gltfLoader.setDRACOLoader(this.loaders.dracoLoader);
  this.loaders.textureLoader = new THREE.TextureLoader();
 }

 async loadAssets() {
  this.resources = {
   items: {},
   loaded: 0,
   loadingComplete: false,
  };
  const promises = [];
  const sources = await SOURCES();
  const total = sources.length;
  this.resources.toLoad = total;
  const updateProgress = () => {
   if (!this.loadingText || total === 0) return;
   const percent = Math.round((this.resources.loaded / total) * 100);
   this.loadingText.textContent = `Loading ${percent}%`;
  };
  promises.push(
   new Promise((resolve, reject) => {
    for (const source of sources) {
     if (source.type === "gltfModel") {
      promises.push(
       this.loaders.gltfLoader.loadAsync(source.path).then((gltf) => {
        this.resources.items[source.name] = gltf;
        this.resources.loaded++;
        updateProgress();
        resolve();
       }),
      );
     }
     if (source.type === "texture") {
      promises.push(
       this.loaders.textureLoader.loadAsync(source.path).then((texture) => {
        this.resources.items[source.name] = texture;
        this.resources.loaded++;
        updateProgress();
        resolve();
       }),
      );
     }
    }
   }),
  );
  await Promise.all(promises);
  if (this.loadingScreen) {
   this.loadingScreen.classList.add("hidden");
  }
 }

 startGame() {
  this.startScreen.style.display = "none";
  if (this.bottomBar) this.bottomBar.style.display = "flex";
  if (this.dashBoard) this.dashBoard.style.display = "flex";
  this.spawnCar();
  if (this.isMobile()) {
   requestAnimationFrame(() => {
    requestAnimationFrame(() => this.createJoystick());
   });
  }
 }

 isMobile() {
  return (
   "ontouchstart" in window ||
   navigator.maxTouchPoints > 0 ||
   (typeof window.matchMedia === "function" && window.matchMedia("(max-width: 768px)").matches)
  );
 }

 resetCheckpoints() {
  if (!this.track?.checkpointZones) return;
  for (const zone of this.track.checkpointZones) {
   zone.hit = false;
   zone.mesh.visible = true;
  }
  this.track.currentStartPosition = { ...this.track.startPoint };
  this.track.currentStartRotation = this.track.startPointRotation;
  if (this.car) {
   const s = this.track.startPoint;
   this.car.setResetPosition(s.x, s.y, s.z, this.track.startPointRotation);
  }
 }

 spawnCar() {
  if (this.car) {
   this.car.destroy();
   this.car = null;
  }
  this.lapStartTime = null;
  this.lapEndTime = null;
  this.resetCheckpoints();
  if (this.finishOverlay) this.finishOverlay.classList.add("hidden");
  const start = this.track.currentStartPosition;
  const startRot = this.track.currentStartRotation;
  this.car = new Car(start, startRot);
 }

 checkCheckpoints(carPosition, vehicle) {
  if (!this.track.checkpointZones) return;
  const x = carPosition.x;
  const z = carPosition.z;
  for (const zone of this.track.checkpointZones) {
   if (zone.hit) continue;
   const dx = x - zone.position.x;
   const dz = z - zone.position.z;
   const distSq = dx * dx + dz * dz;
   if (distSq < zone.radius * zone.radius) {
    zone.hit = true;
    zone.mesh.visible = false;
    if (zone.isFinish) {
     this.lapEndTime = Date.now();
     setTimeout(() => {
      vehicle.stop();
      if (this.level === 1) {
       setTimeout(() => {
        this.changeLevel();
        this.resetCheckpoints();
        if (this.car) {
         this.car.destroy();
         this.car = null;
        }
        this.lapStartTime = null;
        this.lapEndTime = null;
        if (this.finishOverlay) this.finishOverlay.classList.add("hidden");
        const start = this.track.currentStartPosition;
        const startRot = this.track.currentStartRotation;
        this.car = new Car(start, startRot);
       }, 3000);
      }
     }, 200);
    } else {
     const rotRad = (Math.PI / 180) * zone.rotation;
     vehicle.setResetPosition(zone.position.x, zone.position.y, zone.position.z, rotRad);
     this.track.currentStartPosition = { x: zone.position.x, y: zone.position.y, z: zone.position.z };
     this.track.currentStartRotation = rotRad;
    }
   }
  }
 }

 follow(carModel) {
  const carPos = carModel.position.clone();
  const carDirection = new THREE.Vector3();
  carModel.getWorldDirection(carDirection);
  const cameraOffset = carDirection.clone().multiplyScalar(-8);
  const targetPosition = carPos
   .clone()
   .add(cameraOffset)
   .add(new THREE.Vector3(0, 4, 0));
  this.camera.position.lerp(targetPosition, 0.1);
  const lookAtPos = carPos.clone().add(carDirection.clone().multiplyScalar(5));
  this.camera.lookAt(lookAtPos);
 }

 resize() {
  this.getSizes();
  this.camera.aspect = this.sizes.width / this.sizes.height;
  this.camera.updateProjectionMatrix();
  this.renderer.setSize(this.sizes.width, this.sizes.height);
  this.renderer.setPixelRatio(this.sizes.pixelRatio);
 }

 setupMobileControls() {
  const joystickZone = document.getElementById("joystick-zone");
  const btnGas = document.querySelector("#btn-gas");
  const btnBrake = document.querySelector("#btn-brake");
  const exp = this;

  function setCarKeys(keys) {
   if (!exp.car || !exp.car.keys) return;
   Object.keys(keys).forEach((k) => (exp.car.keys[k] = keys[k]));
  }

  function startLapIfNeeded() {
   if (exp.lapStartTime === null) exp.lapStartTime = Date.now();
  }

  if (btnGas) {
   const onDown = (e) => {
    e.preventDefault();
    startLapIfNeeded();
    setCarKeys({ w: true, arrowup: true });
    btnGas.classList.add("active");
   };
   const onUp = (e) => {
    e.preventDefault();
    setCarKeys({ w: false, arrowup: false });
    btnGas.classList.remove("active");
   };
   btnGas.addEventListener("pointerdown", onDown);
   btnGas.addEventListener("pointerup", onUp);
   btnGas.addEventListener("pointercancel", onUp);
   btnGas.addEventListener("pointerleave", onUp);
  }

  if (btnBrake) {
   const onDown = (e) => {
    e.preventDefault();
    startLapIfNeeded();
    setCarKeys({ s: true, arrowdown: true });
    btnBrake.classList.add("active");
   };
   const onUp = (e) => {
    e.preventDefault();
    setCarKeys({ s: false, arrowdown: false });
    btnBrake.classList.remove("active");
   };
   btnBrake.addEventListener("pointerdown", onDown);
   btnBrake.addEventListener("pointerup", onUp);
   btnBrake.addEventListener("pointercancel", onUp);
   btnBrake.addEventListener("pointerleave", onUp);
  }

  this.joystickZone = joystickZone;
 }

 createJoystick() {
  const joystickZone = this.joystickZone;
  if (!joystickZone || typeof window.nipplejs === "undefined" || this.joystickManager) return;
  const exp = this;

  function setCarKeys(keys) {
   if (!exp.car || !exp.car.keys) return;
   Object.keys(keys).forEach((k) => (exp.car.keys[k] = keys[k]));
  }
  function startLapIfNeeded() {
   if (exp.lapStartTime === null) exp.lapStartTime = Date.now();
  }

  const nipplejs = window.nipplejs;
  const zoneSize = Math.min(joystickZone.offsetWidth, joystickZone.offsetHeight, 130);
  this.joystickManager = nipplejs.create({
   zone: joystickZone,
   mode: "static",
   position: { left: "50%", top: "50%" },
   size: Math.max(72, zoneSize * 0.9),
   lockX: true,
   lockY: false,
   shape: "circle",
   restOpacity: 1,
   color: "transparent",
   dynamicPage: true,
  });

  let joystickTouchStart = 0;
  this.joystickManager.on("start", () => {
   startLapIfNeeded();
   joystickTouchStart = Date.now();
  });
  this.joystickManager.on("move", (evt, data) => {
   if (!exp.car || !exp.car.keys) return;
   const force = typeof data.force === "number" ? data.force : 0;
   const x = data.vector ? data.vector.x : 0;
   const deadZone = 0.25;
   const minForce = 0.2;
   const touchDelayMs = 120;
   if (Date.now() - joystickTouchStart < touchDelayMs || force < minForce) {
    exp.car.keys.arrowleft = false;
    exp.car.keys.arrowright = false;
    exp.car.keys.a = false;
    exp.car.keys.d = false;
    return;
   }
   if (x < -deadZone) {
    exp.car.keys.arrowleft = true;
    exp.car.keys.arrowright = false;
    exp.car.keys.a = true;
    exp.car.keys.d = false;
   } else if (x > deadZone) {
    exp.car.keys.arrowleft = false;
    exp.car.keys.arrowright = true;
    exp.car.keys.a = false;
    exp.car.keys.d = true;
   } else {
    exp.car.keys.arrowleft = false;
    exp.car.keys.arrowright = false;
    exp.car.keys.a = false;
    exp.car.keys.d = false;
   }
  });
  this.joystickManager.on("end", () => {
   setCarKeys({ arrowleft: false, arrowright: false, a: false, d: false });
  });
 }

 formatLapTime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(minutes)}:${pad(seconds)}`;
 }

 update() {
  const currentTime = Date.now();
  this.time.delta = currentTime - this.time.current;
  this.time.current = currentTime;
  this.time.elapsed = currentTime - this.time.start;

  if (this.timerText) {
   if (this.lapEndTime !== null) {
    this.timerText.textContent = this.formatLapTime(this.lapEndTime - this.lapStartTime);
   } else if (this.lapStartTime !== null) {
    this.timerText.textContent = this.formatLapTime(currentTime - this.lapStartTime);
   } else {
    this.timerText.textContent = "00:00";
   }
  }

  if (this.levelText) this.levelText.textContent = String(this.level);

  if (this.finishOverlay) {
   if (this.car?.finished && this.level > 1) this.finishOverlay.classList.remove("hidden");
   else this.finishOverlay.classList.add("hidden");
  }

  const deltaTime = this.time.delta * 0.001;
  const fixedTimeStep = 1 / 120; // 120 Hz physics
  const maxSubSteps = 10; // allow multiple substeps on slow frames

  if (this.car) {
   this.car.update();
   this.follow(this.car.chassis);
   updateFromCarSpeed(this.car.getSpeed());
   this.checkCheckpoints(this.car.body.position, this.car);
  } else {
   updateFromCarSpeed(0);
  }

  if (this.water) this.water.material.uniforms["time"].value += deltaTime * 0.5;
  this.renderer.render(this.scene, this.camera);
  this.cannonWorld.step(fixedTimeStep, deltaTime, maxSubSteps);

  window.requestAnimationFrame(() => this.update());
 }
}

class Car {
 constructor(position = { x: 0, y: 1, z: 0 }, rotationY = 0) {
  this.experience = new Experience();
  const { scene, cannonWorld, resources } = this.experience;

  this.scene = scene;
  this.world = cannonWorld;

  this.chassis = resources.items.car.scene;
  this.wheelModel = resources.items.wheel.scene;
  this.wheels = [];

  this.currentSteer = 0;
  this.targetSteer = 0;
  this.keys = {};
  this.finished = false;

  this.position = position;
  this.rotationY = rotationY;

  this.setupVisuals();
  this.setupPhysics(position, rotationY);
  this.setupControls();
  this.sync();
 }

 /* ================= VISUAL ================= */

 setupVisuals() {
  this.scene.add(this.chassis);
  this.chassis.scale.set(2, 2, 2);
  this.chassis.traverse((m) => m.isMesh && (m.castShadow = true));

  for (let i = 0; i < 4; i++) {
   this.wheels[i] = this.wheelModel.clone();
   if (i === 1 || i === 3) this.wheels[i].scale.set(-1 * WHEEL_SCALE.FRONT_WHEEL, 1 * WHEEL_SCALE.FRONT_WHEEL, -1 * WHEEL_SCALE.FRONT_WHEEL);
   else this.wheels[i].scale.set(1 * WHEEL_SCALE.HIND_WHEEL, 1 * WHEEL_SCALE.HIND_WHEEL, 1 * WHEEL_SCALE.HIND_WHEEL);
   this.scene.add(this.wheels[i]);
  }
 }

 setResetPosition(x, y, z, rotationY) {
  this.initialPosition = { x, y, z };
  if (rotationY !== undefined) this.rotationY = rotationY;
 }

 stop() {
  this.finished = true;
 }

 resetCar() {
  this.finished = false;
  this.body.position.set(this.initialPosition.x, this.initialPosition.y + 2, this.initialPosition.z);
  this.body.quaternion.setFromEuler(0, this.rotationY, 0);
  this.body.angularVelocity.set(0, 0, 0);
  this.body.velocity.set(0, 0, 0);
  this.vehicle.setSteeringValue(0, 0);
  this.vehicle.setSteeringValue(0, 1);
  this.vehicle.setSteeringValue(0, 2);
  this.vehicle.setSteeringValue(0, 3);
 }

 destroy() {
  this.vehicle.removeFromWorld(this.world);
  this.scene.remove(this.chassis);
  for (let i = 0; i < 4; i++) this.scene.remove(this.wheels[i]);
 }

 /* ================= PHYSICS ================= */

 setupPhysics(position, rotationY) {
  const shape = new CANNON.Box(new CANNON.Vec3(CHASSIS_DIMENSIONS.x / 2, CHASSIS_DIMENSIONS.y / 2, CHASSIS_DIMENSIONS.z / 2));

  this.body = new CANNON.Body({
   mass: MASS,
   angularDamping: 0.6,
   linearDamping: 0.02,
  });

  this.body.addShape(shape);
  // Shift car 5 units behind (along its backward direction from the front)
  const backX = BEHIND_LINE_START_DISTANCE * Math.sin(this.rotationY);
  const backZ = BEHIND_LINE_START_DISTANCE * Math.cos(this.rotationY);
  this.position.x += backX;
  this.position.z += backZ;
  this.initialPosition = { x: this.position.x, y: this.position.y, z: this.position.z };
  this.body.position.set(this.initialPosition.x, this.initialPosition.y + 2, this.initialPosition.z);

  this.body.quaternion.setFromEuler(0, rotationY, 0);

  this.vehicle = new CANNON.RaycastVehicle({
   chassisBody: this.body,
   indexRightAxis: 0,
   indexUpAxis: 1,
   indexForwardAxis: 2,
  });

  const addWheel = (x, y, z) => {
   return {
    radius: 0.35,
    directionLocal: new CANNON.Vec3(0, -1, 0),
    suspensionStiffness: 55,
    suspensionRestLength: 0.5,
    frictionSlip: 30,
    dampingRelaxation: 2.3,
    dampingCompression: 4.3,
    maxSuspensionForce: 10000,
    rollInfluence: 0.01,
    axleLocal: new CANNON.Vec3(-1, 0, 0),
    chassisConnectionPointLocal: new CANNON.Vec3(x, y, z),
    maxSuspensionTravel: 1,
    customSlidingRotationalSpeed: 30,
   };
  };

  this.vehicle.addWheel(addWheel(0.78 * 2, 0.35, 1.15 * 2));
  this.vehicle.addWheel(addWheel(-0.78 * 2, 0.35, 1.15 * 2));
  this.vehicle.addWheel(addWheel(0.82 * 2, 0.35, -1.4 * 2));
  this.vehicle.addWheel(addWheel(-0.82 * 2, 0.35, -1.4 * 2));

  this.vehicle.addToWorld(this.world);

  this.vehicle.wheelInfos.forEach(
   function (wheel, index) {
    const cylinderShape = new CANNON.Cylinder(wheel.radius, wheel.radius, wheel.radius / 2, 20);
    const wheelBody = new CANNON.Body({
     mass: 1,
     material: new CANNON.Material({ friction: 0 }),
    });
    const quaternion = new CANNON.Quaternion().setFromEuler(-Math.PI / 2, 0, 0);
    wheelBody.addShape(cylinderShape, new CANNON.Vec3(), quaternion);
    // this.wheels[index].wheelBody = wheelBody;
   }.bind(this),
  );
 }

 /* ================= CONTROLS ================= */

 setupControls() {
  const gameKeys = ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"];
  window.addEventListener("keydown", (e) => {
   const key = e.key.toLowerCase();
   this.keys[key] = true;
   if (gameKeys.includes(key) && this.experience.lapStartTime === null) {
    this.experience.lapStartTime = Date.now();
   }
  });
  window.addEventListener("keyup", (e) => (this.keys[e.key.toLowerCase()] = false));
 }

 getSpeed() {
  const v = this.body.velocity;
  return Math.sqrt(v.x * v.x + v.z * v.z);
 }

 /* ================= UPDATE ================= */

 sync() {
  this._rayFrom = new CANNON.Vec3();
  this._rayTo = new CANNON.Vec3();
  this._rayResult = new CANNON.RaycastResult();
  this._localUp = new CANNON.Vec3(0, 1, 0);
  this._upWorld = new CANNON.Vec3();

  this.world.addEventListener("postStep", () => {
   this._rayFrom.copy(this.body.position);
   this._rayTo.set(this.body.position.x, this.body.position.y - RAY_DOWN_LENGTH, this.body.position.z);
   this._rayResult.reset();
   this.world.raycastClosest(this._rayFrom, this._rayTo, { skipBackfaces: true }, this._rayResult);

   const hitTrack = this._rayResult.hasHit && this._rayResult.body !== this.body && this._rayResult.body?.userData?.surface === "track";

   this.body.quaternion.vmult(this._localUp, this._upWorld);
   const isFlipped = this._upWorld.y < -0.3;

   if (!hitTrack || isFlipped) {
    this.resetCar();
    return;
   }

   if (this.finished) {
    for (let i = 0; i < 4; i++) {
     this.vehicle.applyEngineForce(0, i);
     this.vehicle.setBrake(200, i);
    }
    this.chassis.position.copy(this.body.position).add(CHASSIS_MODEL_POSITION);
    this.chassis.quaternion.copy(this.body.quaternion);
    for (let i = 0; i < 4; i++) {
     this.vehicle.updateWheelTransform(i);
     this.wheels[i].position.copy(this.vehicle.wheelInfos[i].worldTransform.position);
     this.wheels[i].quaternion.copy(this.vehicle.wheelInfos[i].worldTransform.quaternion);
    }
    return;
   }

   const speed = this.getSpeed();
   const t = Math.min(speed / MAX_SPEED, 1);

   const maxSteer = THREE.MathUtils.lerp(LOW_SPEED_STEER, HIGH_SPEED_STEER, t);
   const response = THREE.MathUtils.lerp(LOW_RESPONSE, HIGH_RESPONSE, t);

   if (this.keys.a || this.keys.arrowleft) this.targetSteer = 1;
   else if (this.keys.d || this.keys.arrowright) this.targetSteer = -1;
   else this.targetSteer = 0;

   this.currentSteer += (this.targetSteer * maxSteer - this.currentSteer) * response;

   // ✅ FRONT WHEELS STEER
   this.vehicle.setSteeringValue(this.currentSteer, 0);
   this.vehicle.setSteeringValue(this.currentSteer, 1);

   let engineForce = 0;
   if (this.keys.w || this.keys.arrowup) engineForce = -MAX_ENGINE_FORCE;
   if (this.keys.s || this.keys.arrowdown) engineForce = MAX_ENGINE_FORCE;

   for (let i = 0; i < 4; i++) {
    this.vehicle.applyEngineForce(0, i);
    this.vehicle.setBrake(0, i);
   }

   // ✅ REAR WHEELS DRIVE
   this.vehicle.applyEngineForce(engineForce, 2);
   this.vehicle.applyEngineForce(engineForce, 3);

   if (!engineForce) {
    this.body.velocity.scale(0.995, this.body.velocity);
   }

   this.chassis.position.copy(this.body.position).add(CHASSIS_MODEL_POSITION);
   this.chassis.quaternion.copy(this.body.quaternion);

   for (let i = 0; i < 4; i++) {
    this.vehicle.updateWheelTransform(i);
    this.wheels[i].position.copy(this.vehicle.wheelInfos[i].worldTransform.position);
    this.wheels[i].quaternion.copy(this.vehicle.wheelInfos[i].worldTransform.quaternion);
   }

   const updateChassisAndWheels = () => {
    if (this.vehicle.wheelInfos && this.chassis.position && this.wheels[0].position) {
     this.chassis.position.set(
      this.body.position.x + CHASSIS_MODEL_POSITION.x,
      this.body.position.y + CHASSIS_MODEL_POSITION.y,
      this.body.position.z + CHASSIS_MODEL_POSITION.z,
     );
     this.chassis.quaternion.copy(this.body.quaternion);
     for (let i = 0; i < 4; i++) {
      if (this.vehicle.wheelInfos[i]) {
       this.vehicle.updateWheelTransform(i);
       this.wheels[i].position.copy(this.vehicle.wheelInfos[i].worldTransform.position);
       this.wheels[i].quaternion.copy(this.vehicle.wheelInfos[i].worldTransform.quaternion);
      }
     }
    }
   };
   updateChassisAndWheels();
  });
 }

 update() {}
}

class Track {
 constructor() {
  this.experience = new Experience();
  this.scene = this.experience.scene;
  this.resources = this.experience.resources;
  this.world = this.experience.cannonWorld;
  this.trackData = TRACK_DATA;
  this.createTrack();
 }

 createTrack() {
  this.startPoint = null;
  this.finishPoint = null;
  this.checkpointZones = [];
  this.currentStartPosition = null;
  this.currentStartRotation = null;
  let index = 0;
  for (let i = 0; i < this.trackData.data.length; i++) {
   for (let j = 0; j < this.trackData.data[i].length; j++) {
    const tag = this.trackData.data[i][j].t;
    const rotation = this.trackData.data[i][j].r;
    switch (tag) {
     case 1:
      this.createStart(i * 15, j * 15, rotation);
      this.startPoint = { x: i * 15 * this.trackData.size.x, y: this.trackData.size.y, z: j * 15 * this.trackData.size.z };
      this.startPointRotation = (Math.PI / 180) * rotation;
      this.currentStartPosition = { ...this.startPoint };
      this.currentStartRotation = this.startPointRotation;
      index++;
      break;
     case 2:
      this.createStraight(i * 15, j * 15, rotation);
      index == 0 ? index : index++;
      index % 3 ? this.createCheckpoint(i * 15, j * 15, rotation, false) : null;
      break;
     case 3:
      this.createTurn90(i * 15, j * 15, rotation);
      break;
     case 4:
      this.createFinish(i * 15, j * 15, rotation);
      this.finishPoint = { x: i * 15 * this.trackData.size.x, y: 1.5 * this.trackData.size.y, z: j * 15 * this.trackData.size.z };
      this.createCheckpoint(i * 15, j * 15, rotation, true);
      break;
    }
   }
  }
  this.trackLength = index;
 }

 /**
  * Racing-style checkpoint curve: left edge of track → semicircle (apex in middle) → right edge.
  * Also adds a yellow semi-transparent checkpoint zone (sphere/icosahedron) that hides on car touch and sets reset position.
  */
 createCheckpoint(i, j, rotation, finish = false) {
  const halfWidth = 15;
  const arcSegments = 24;
  const points = [];

  points.push(new THREE.Vector3(-halfWidth, 0, 0));
  for (let k = arcSegments; k >= 0; k--) {
   const theta = (k / arcSegments) * Math.PI;
   const x = halfWidth * Math.cos(theta);
   const y = halfWidth * Math.sin(theta);
   points.push(new THREE.Vector3(x, y, 0));
  }
  points.push(new THREE.Vector3(halfWidth, 0, 0));

  const curvePath = new THREE.CatmullRomCurve3(points);
  const tubeRadius = 0.4;
  const tubeGeometry = new THREE.TubeGeometry(curvePath, 32, tubeRadius, 8, false);
  const material = new THREE.MeshStandardMaterial({ color: 0x00ff00 });
  const mesh = new THREE.Mesh(tubeGeometry, material);
  mesh.position.set(i * this.trackData.size.x, this.trackData.size.y, j * this.trackData.size.z);
  mesh.rotation.y = (Math.PI / 180) * rotation;
  this.scene.add(mesh);
  if (finish) {
   const zoneRadius = 10;
   const zoneGeometry = new THREE.IcosahedronGeometry(zoneRadius, 1);
   const zoneMaterial = new THREE.MeshBasicMaterial({
    color: 0x3cdfff,
    transparent: true,
    opacity: 0.35,
   });
   const zoneMesh = new THREE.Mesh(zoneGeometry, zoneMaterial);
   const px = i * this.trackData.size.x;
   const py = this.trackData.size.y + zoneRadius * 0.5;
   const pz = j * this.trackData.size.z;
   zoneMesh.position.set(px, py, pz);
   zoneMesh.rotation.y = (Math.PI / 180) * rotation;
   this.scene.add(zoneMesh);
   this.checkpointZones.push({
    mesh: zoneMesh,
    position: { x: px, y: this.trackData.size.y, z: pz },
    rotation,
    hit: false,
    radius: zoneRadius,
    isFinish: true,
   });
  } else {
   const zoneRadius = 10;
   const zoneGeometry = new THREE.IcosahedronGeometry(zoneRadius, 1);
   const zoneMaterial = new THREE.MeshBasicMaterial({
    color: 0xffff00,
    transparent: true,
    opacity: 0.35,
   });
   const zoneMesh = new THREE.Mesh(zoneGeometry, zoneMaterial);
   const px = i * this.trackData.size.x;
   const py = this.trackData.size.y + zoneRadius * 0.5;
   const pz = j * this.trackData.size.z;
   zoneMesh.position.set(px, py, pz);
   zoneMesh.rotation.y = (Math.PI / 180) * rotation;
   this.scene.add(zoneMesh);
   this.checkpointZones.push({
    mesh: zoneMesh,
    position: { x: px, y: this.trackData.size.y, z: pz },
    rotation,
    hit: false,
    radius: zoneRadius,
   });
  }
 }

 createStart(i, j, rotation) {
  const model = this.resources.items.track.scene;
  let start = null;
  model.traverse((child) => {
   if (child instanceof THREE.Mesh) {
    if (child.name === "Object_18") {
     start = child.clone();
    }
   }
  });
  const startingLine = this.resources.items.startPoint.scene;
  startingLine.scale.set(this.trackData.size.x / 30, this.trackData.size.y / 30, this.trackData.size.z / 30);
  startingLine.position.set(i * this.trackData.size.x, this.trackData.size.y + 5, j * this.trackData.size.z);
  startingLine.rotation.y = (Math.PI / 180) * rotation;
  this.scene.add(startingLine);
  start.scale.set(this.trackData.size.x, this.trackData.size.y, this.trackData.size.z);
  start.position.set(i * this.trackData.size.x, this.trackData.size.y, j * this.trackData.size.z);
  start.rotation.y = (Math.PI / 180) * rotation;
  this.scene.add(start);
  this.createBoundary(i, j, rotation, true);
  this.createBody(start);
 }

 createStraight(i, j, rotation) {
  const model = this.resources.items.track.scene;
  let straight = null;
  model.traverse((child) => {
   if (child instanceof THREE.Mesh) {
    if (child.name === "Object_14") {
     straight = child.clone();
    }
   }
  });

  straight.scale.set(this.trackData.size.x, this.trackData.size.y, this.trackData.size.z);
  straight.position.set(i * this.trackData.size.x, this.trackData.size.y, j * this.trackData.size.z);
  straight.rotation.y = (Math.PI / 180) * rotation;
  this.scene.add(straight);
  this.createBoundary(i, j, rotation, true);
  this.createBody(straight);
 }

 createTurn90(i, j, rotation) {
  const model = this.resources.items.track.scene;
  let turn90 = null;
  model.traverse((child) => {
   if (child instanceof THREE.Mesh) {
    if (child.name === "Object_12") {
     turn90 = child.clone();
    }
   }
  });

  turn90.scale.set(this.trackData.size.x, this.trackData.size.y, this.trackData.size.z);
  turn90.position.set(i * this.trackData.size.x, this.trackData.size.y, j * this.trackData.size.z);
  switch (rotation) {
   case 0:
    turn90.position.set(i * this.trackData.size.x + 7.685 * 2, this.trackData.size.y, j * this.trackData.size.z - 7.685 * 2);
    break;
   case 90:
    turn90.position.set(i * this.trackData.size.x - 7.685 * 2, this.trackData.size.y, j * this.trackData.size.z - 7.685 * 2);
    break;
   case 180:
    turn90.position.set(i * this.trackData.size.x - 7.685 * 2, this.trackData.size.y, j * this.trackData.size.z + 7.685 * 2);
    break;
   case 270:
    turn90.position.set(i * this.trackData.size.x + 7.685 * 2, this.trackData.size.y, j * this.trackData.size.z + 7.685 * 2);
    break;
   default:
    break;
  }
  turn90.rotation.y = (Math.PI / 180) * rotation;
  this.scene.add(turn90);
  this.createBoundary(i, j, rotation, false);
  this.createBody(turn90);
 }

 createFinish(i, j, rotation) {
  const model = this.resources.items.track.scene;
  let finish = null;
  model.traverse((child) => {
   if (child instanceof THREE.Mesh) {
    if (child.name === "Object_18") {
     finish = child.clone();
    }
   }
  });
  finish.scale.set(this.trackData.size.x, this.trackData.size.y, this.trackData.size.z);
  finish.position.set(i * this.trackData.size.x, this.trackData.size.y, j * this.trackData.size.z);
  finish.rotation.y = (Math.PI / 180) * rotation;
  this.scene.add(finish);
  this.createBoundary(i, j, rotation, true);
  this.createBody(finish);
 }

 createBoundary(i, j, rotation, straight = true) {
  const model = this.resources.items.track.scene;
  let boundary1 = null;
  let boundary2 = null;
  let completeBoundary = null;
  model.traverse((child) => {
   if (child instanceof THREE.Mesh) {
    if (child.name === "Object_4") {
     boundary1 = child.clone();
    }
    if (child.name === "Object_6") {
     boundary2 = child.clone();
    }
    if (child.name === "Object_8") {
     completeBoundary = child.clone();
    }
   }
  });
  if (straight) {
   const boundaryLeft = completeBoundary.clone();
   const boundaryRight = completeBoundary.clone();
   const scale = [this.trackData.size.x, this.trackData.size.y, this.trackData.size.z];
   boundaryLeft.scale.set(...scale);
   boundaryRight.scale.set(...scale);
   const cx = i * this.trackData.size.x;
   const cy = this.trackData.size.y;
   const cz = j * this.trackData.size.z;
   const halfWidth = (15 * this.trackData.size.x) / 2;
   const rotDeg = rotation;
   let dx = 0;
   let dz = 0;
   if (rotDeg === 0) dx = halfWidth;
   else if (rotDeg === 90) dz = halfWidth;
   else if (rotDeg === 180) dx = -halfWidth;
   else if (rotDeg === 270) dz = -halfWidth;
   boundaryLeft.position.set(cx - dx, cy, cz - dz);
   boundaryRight.position.set(cx + dx, cy, cz + dz);
   const rotY = (Math.PI / 180) * rotation;
   boundaryLeft.rotation.y = rotY;
   boundaryRight.rotation.y = rotY;
   this.scene.add(boundaryLeft);
   this.scene.add(boundaryRight);
   this.createPhysicsBody(boundaryLeft);
   this.createPhysicsBody(boundaryRight);
  }
 }

 createPhysicsBody(object) {
  const body = getPhysicsBody(object, ShapeType.BOX, new CANNON.Material({ friction: 0 }));
  body.userData = { surface: "track" };
  this.world.addBody(body);
 }

 createBody(object) {
  const body = createTrimeshPhysicsBody(object, new CANNON.Material({ friction: 0 }));
  body.userData = { surface: "track" };
  this.world.addBody(body);
 }
}

window.addEventListener("DOMContentLoaded", () => {
 new Experience();
});
