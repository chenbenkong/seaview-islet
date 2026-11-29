const FISH_COUNT_SCALE = 3.6;
const FISH_SIZE_SCALE = 2;

const SPECIES = Object.freeze([
  { id: "aji", label: "竹荚鱼", length: 0.22, count: 16, speed: 0.72, radius: 12, radiusRange: 5, depth: [0.38, 0.78], frequency: 6.4, direction: 1, school: 1.45, pelagic: true },
  { id: "suzuki", label: "海鲈", length: 0.48, count: 8, speed: 0.82, radius: 10, radiusRange: 4, depth: [0.28, 0.62], frequency: 5.2, direction: -1, school: 1.8, pelagic: true },
  { id: "mebaru", label: "岩鱼", length: 0.26, count: 8, speed: 0.58, radius: 8, radiusRange: 3, depth: [0.22, 0.55], frequency: 5.8, direction: 1, school: 1.25 },
  { id: "saba", label: "鲭鱼", length: 0.36, count: 14, speed: 0.95, radius: 15, radiusRange: 6, depth: [0.32, 0.72], frequency: 6.8, direction: -1, school: 1.7, pelagic: true },
  { id: "tachiuo", label: "带鱼", length: 0.68, count: 7, speed: 0.7, radius: 14, radiusRange: 5, depth: [0.18, 0.48], frequency: 4.8, direction: 1, school: 1.6, pelagic: true },
  { id: "sawara", label: "梭鱼", length: 0.46, count: 8, speed: 1.05, radius: 16, radiusRange: 5, depth: [0.25, 0.58], frequency: 5.6, direction: -1, school: 1.9, pelagic: true },
  { id: "buri", label: "鰤鱼", length: 0.78, count: 6, speed: 0.92, radius: 18, radiusRange: 4, depth: [0.2, 0.52], frequency: 4.9, direction: 1, school: 2.1, pelagic: true },
  { id: "hiramasa", label: "缟鰤", length: 0.7, count: 6, speed: 1.02, radius: 17, radiusRange: 5, depth: [0.22, 0.55], frequency: 5.1, direction: -1, school: 2, pelagic: true },
  { id: "madai", label: "真鲷", length: 0.52, count: 7, speed: 0.62, radius: 9, radiusRange: 3.5, depth: [0.25, 0.6], frequency: 5.4, direction: 1, school: 1.55 },
  { id: "isaki", label: "伊佐木", length: 0.32, count: 10, speed: 0.68, radius: 11, radiusRange: 4, depth: [0.35, 0.75], frequency: 6.1, direction: -1, school: 1.5 },
  { id: "isaki_young", label: "幼年伊佐木", length: 0.13, count: 12, speed: 0.55, radius: 7.5, radiusRange: 2.5, depth: [0.42, 0.82], frequency: 7.2, direction: 1, school: 1.05 },
  { id: "kasago", label: "鲉鱼", length: 0.24, count: 7, speed: 0.48, radius: 7, radiusRange: 2.5, depth: [0.12, 0.4], frequency: 5.7, direction: -1, school: 1.1 },
  { id: "kuchibuto", label: "黑鲷", length: 0.42, count: 7, speed: 0.64, radius: 10.5, radiusRange: 4, depth: [0.22, 0.58], frequency: 5.5, direction: 1, school: 1.6 }
].map((spec) => Object.freeze({
  ...spec,
  count: Math.round(spec.count * FISH_COUNT_SCALE),
  length: spec.length * FISH_SIZE_SCALE,
  school: spec.school * 1.2
})));

export function createMarineFishSystem(scene, reducedMotion, deps) {
  const {
    Group,
    Vector3,
    Object3D,
    Matrix4,
    GLTFLoader,
    InstancedMesh,
    InstancedBufferAttribute,
    DynamicDrawUsage,
    MathUtils,
    islandScale = 1,
    viewRadius = 150,
    seabedHeight,
    surfaceHeight
  } = deps;

  const group = new Group();
  group.name = "MarineFish";
  scene.add(group);

  const loader = new GLTFLoader();
  const dummy = new Object3D();
  const heading = new Object3D();
  const transform = new Matrix4();
  const temp = new Vector3();
  const delta = new Vector3();
  const desired = new Vector3();
  const acceleration = new Vector3();
  const fishTime = { value: 0 };
  const fishMotion = { value: reducedMotion ? 0 : 1 };
  const states = [];
  const fish = [];
  const activeFish = [];
  let loaded = false;
  let loadError = null;
  let elapsed = 0;
  let activeTotal = 0;
  let qualityProfile = { segments: 320 };
  let observableRadius = MathUtils.clamp(viewRadius, 60, 280);
  let currentWind = null;

  function normalizeGeometry(source, matrixWorld) {
    const geometry = source.clone();
    geometry.applyMatrix4(matrixWorld);
    geometry.computeBoundingBox();
    const size = new Vector3();
    geometry.boundingBox.getSize(size);
    const scale = 1 / Math.max(size.x, 0.0001);
    geometry.scale(scale, scale, scale);
    geometry.applyMatrix4(transform.makeRotationY(-Math.PI / 2));
    geometry.computeBoundingBox();
    const center = new Vector3();
    geometry.boundingBox.getCenter(center);
    geometry.translate(-center.x, -center.y, -center.z);
    geometry.computeBoundingSphere();
    return geometry;
  }

  function prepareMaterial(source) {
    const material = source.clone();
    material.side = 2;
    material.transparent = false;
    material.alphaTest = 0.24;
    material.depthWrite = true;
    material.metalness = 0.08;
    material.roughness = 0.62;
    material.envMapIntensity = 0.52;
    material.needsUpdate = true;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { fishTime, fishMotion });
      shader.vertexShader = `
        attribute float fishPhase, fishFrequency, fishAmplitude;
        uniform float fishTime, fishMotion;
        float marineFishTail(float z) {
          float weight = 1.0 - smoothstep(-0.52, 0.46, z);
          float beat = fishFrequency * (1.0 + sin(fishTime * 0.73 + fishPhase * 1.31) * 0.12 + sin(fishTime * 1.37 - fishPhase * 0.47) * 0.07);
          float primary = sin(fishTime * beat + fishPhase - z * 8.5);
          float harmonic = sin(fishTime * beat * 1.87 - fishPhase * 0.63 - z * 13.5);
          return (primary + harmonic * 0.24) * fishAmplitude * pow(weight, 1.35) * fishMotion;
        }
        float marineFishHeave(float z) {
          float weight = 1.0 - smoothstep(-0.5, 0.4, z);
          return sin(fishTime * fishFrequency * 0.52 + fishPhase * 0.7 + z * 2.4)
            * fishAmplitude * 0.11 * weight * fishMotion;
        }
      ` + shader.vertexShader
        .replace(`#include <beginnormal_vertex>`, `#include <beginnormal_vertex>
          float marineFishSlopeX = (marineFishTail(position.z + 0.001) - marineFishTail(position.z - 0.001)) / 0.002;
          float marineFishSlopeY = (marineFishHeave(position.z + 0.001) - marineFishHeave(position.z - 0.001)) / 0.002;
          objectNormal = normalize(vec3(
            objectNormal.x - marineFishSlopeX * objectNormal.z,
            objectNormal.y - marineFishSlopeY * objectNormal.z,
            objectNormal.z
          ));`)
        .replace(`#include <begin_vertex>`, `#include <begin_vertex>
          transformed.x += marineFishTail(position.z);
          transformed.y += marineFishHeave(position.z);`);
    };
    material.customProgramCacheKey = () => "seaview-marine-fish-tail-v2";
    return material;
  }

  function createInstances(state, mesh) {
    const geometry = normalizeGeometry(mesh.geometry, mesh.matrixWorld);
    const phases = new Float32Array(state.spec.count);
    const frequencies = new Float32Array(state.spec.count);
    const amplitudes = new Float32Array(state.spec.count);
    for (let i = 0; i < phases.length; i++) {
      const variation = Math.sin(i * 91.7 + state.index * 13.1) * 0.5 + 0.5;
      phases[i] = Math.random() * Math.PI * 2;
      frequencies[i] = state.spec.frequency * (0.72 + variation * 0.6);
      amplitudes[i] = (state.spec.id === "tachiuo" ? 0.088 : 0.068) * (0.72 + variation * 0.56);
    }
    geometry.setAttribute("fishPhase", new InstancedBufferAttribute(phases, 1));
    geometry.setAttribute("fishFrequency", new InstancedBufferAttribute(frequencies, 1));
    geometry.setAttribute("fishAmplitude", new InstancedBufferAttribute(amplitudes, 1));
    const material = prepareMaterial(mesh.material);
    const instances = new InstancedMesh(geometry, material, state.spec.count);
    instances.name = `Fish_${state.spec.id}`;
    instances.instanceMatrix.setUsage(DynamicDrawUsage);
    instances.count = 0;
    instances.castShadow = false;
    instances.receiveShadow = true;
    instances.frustumCulled = false;
    group.add(instances);
    return instances;
  }

  function collectMeshes(state, gltf) {
    const meshes = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((object) => {
      if (object.isMesh) meshes.push(createInstances(state, object));
    });
    return meshes;
  }

  const ready = Promise.all(SPECIES.map(async (spec, index) => {
    try {
      const [high, low] = await Promise.all([
        loader.loadAsync(`./assets/fish/${spec.id}.glb`),
        loader.loadAsync(`./assets/fish/${spec.id}_lo.glb`).catch(() => null)
      ]);
      if (!high) return;
      const state = {
        spec,
        index,
        high: [],
        low: [],
        active: 0,
        highCount: 0,
        fishStart: fish.length
      };
      state.high = collectMeshes(state, high);
      state.low = low ? collectMeshes(state, low) : state.high;
      states.push(state);
    } catch (error) {
      loadError = `${spec.id}: ${error.message}`;
    }
  })).then(() => {
    states.sort((a, b) => a.index - b.index);
    loaded = states.length > 0;
    if (loaded) initializeFish();
    applyQuality();
  }).catch((error) => {
    loadError = error.message;
    loaded = false;
  });

  function initializeFish() {
    for (const state of states) {
      state.fishStart = fish.length;
      const schoolCount = Math.max(2, Math.min(5, Math.ceil(state.spec.count / 4)));
      const minimumRatio = Math.min(0.78, (23 * islandScale + 4) / observableRadius);
      const bandEnd = state.spec.pelagic ? 0.98 : Math.min(0.88, minimumRatio + 0.4);
      const bandStart = state.spec.pelagic ? Math.max(minimumRatio, 0.18) : minimumRatio;
      const spread = Math.min(state.spec.school * 1.9, observableRadius * 0.03);
      for (let i = 0; i < state.spec.count; i++) {
        const schoolId = i % schoolCount;
        const schoolAngle = schoolId / schoolCount * Math.PI * 2 + state.index * 0.91;
        const bandRatio = bandStart + schoolId / (schoolCount - 1) * (bandEnd - bandStart);
        let x = 0;
        let z = 0;
        let bed = -4;
        let surface = 0;
        for (let attempt = 0; attempt < 16; attempt++) {
          const ratio = MathUtils.clamp(
            bandRatio + (Math.random() - 0.5) * 0.08 + Math.min(0.58, attempt * 0.038),
            minimumRatio,
            1
          );
          const angle = schoolAngle + (Math.random() - 0.5) * Math.min(0.32, spread / Math.max(1, ratio * observableRadius));
          x = Math.cos(angle) * ratio * observableRadius + (Math.random() - 0.5) * spread;
          z = Math.sin(angle) * ratio * observableRadius + (Math.random() - 0.5) * spread;
          bed = seabedHeight(x, z);
          surface = surfaceHeight(x, z, 0, 1.6, 0, 0, 0.3).height;
          if (surface - bed > 1.4) break;
        }
        const depthRange = state.spec.depth[1] - state.spec.depth[0];
        const depth = state.spec.pelagic && i % 4 === 0
          ? state.spec.depth[0] + Math.random() * Math.min(depthRange, 0.2)
          : state.spec.depth[0] + Math.random() * depthRange;
        const waterColumn = Math.max(0.2, surface - bed);
        const visibleColumn = state.spec.pelagic ? Math.min(waterColumn, 6 + state.spec.length * 3) : waterColumn;
        const y = state.spec.pelagic
          ? surface - visibleColumn * depth - 0.12
          : bed + waterColumn * depth;
        const radial = Math.max(0.001, Math.hypot(x, z));
        const direction = state.spec.direction;
        const speed = state.spec.speed * (0.82 + Math.random() * 0.36);
        const velocity = new Vector3((-z / radial) * speed * direction, 0, (x / radial) * speed * direction);
        heading.position.set(x, y, z);
        temp.set(x, y, z).add(velocity);
        heading.lookAt(temp);
        fish.push({
          species: state,
          schoolId,
          rangeRatio: MathUtils.clamp(radial / observableRadius, minimumRatio, 1),
          orbitRatio: MathUtils.clamp(radial / observableRadius, minimumRatio, 1),
          specLength: state.spec.length,
          position: new Vector3(x, y, z),
          velocity,
          quaternion: heading.quaternion.clone(),
          acceleration: new Vector3(),
          lengthScale: 0.82 + Math.random() * 0.36,
          headingRate: 1.7 + Math.random() * 2.3,
          speedBias: 0.78 + Math.random() * 0.44,
          cruisePhase: Math.random() * Math.PI * 2,
          cruiseRate: 0.14 + Math.random() * 0.22,
          wanderRate: 0.65 + Math.random() * 0.8,
          personalSpace: state.spec.school * (0.78 + Math.random() * 0.5),
          cohesion: 0.025 + Math.random() * 0.04,
          alignment: 0.07 + Math.random() * 0.11,
          animationPhase: state.high[0].geometry.attributes.fishPhase.getX(i),
          animationFrequency: state.high[0].geometry.attributes.fishFrequency.getX(i),
          animationAmplitude: state.high[0].geometry.attributes.fishAmplitude.getX(i),
          depth,
          seed: Math.random() * 100,
          bank: 0,
          bed,
          surface,
          environmentTimer: Math.random() * 0.25,
          fits: surface - bed > 0.8,
          enabled: true
        });
      }
    }
    for (const state of states) {
      state.items = fish.slice(state.fishStart);
      for (const item of state.items) {
        item.schoolMembers = state.items.filter((other) => other.schoolId === item.schoolId);
        item.speciesMembers = state.items;
        item.predators = fish.filter((other) => other.specLength > item.specLength * 1.45);
      }
    }
  }

  function applyQuality(profile) {
    if (profile) qualityProfile = profile;
    const segments = qualityProfile.segments ?? 320;
    const highBudget = segments >= 320 ? 4 : segments >= 240 ? 3 : 2;
    const density = segments >= 320 ? 1 : segments >= 240 ? 0.72 : 0.5;
    activeTotal = 0;
    for (const state of states) {
      state.active = Math.max(2, Math.round(state.spec.count * density));
      state.highCount = state.low === state.high ? state.active : Math.min(state.active, highBudget);
      activeTotal += state.active;
      for (const mesh of state.high) mesh.count = state.highCount;
      for (const mesh of state.low) mesh.count = state.active - state.highCount;
      for (let i = 0; i < state.items.length; i++) state.items[i].enabled = i < state.active;
    }
    activeFish.length = 0;
    for (const state of states) {
      activeFish.push(...state.items.slice(0, state.active));
    }
  }

  function updateEnvironment(item, dt, time, wind) {
    item.environmentTimer -= dt;
    if (item.environmentTimer > 0) return;
    item.environmentTimer = 0.18 + Math.random() * 0.12;
    item.bed = seabedHeight(item.position.x, item.position.z);
    item.surface = surfaceHeight(
      item.position.x,
      item.position.z,
      time,
      wind?.oceanWind ?? 1.6,
      wind?.galeAmount ?? 0,
      wind?.gust ?? 0,
      0.3
    ).height;
  }

  function update(dt, time, wind) {
    if (!loaded) return;
    currentWind = wind;
    const step = Math.min(Math.max(dt, 0), 0.05);
    elapsed = time;
    fishTime.value = reducedMotion ? 0 : time;

    for (const item of activeFish) {
      const state = item.species;
      const spec = state.spec;
      updateEnvironment(item, step, time, wind);
      acceleration.set(0, 0, 0);

      const radial = Math.max(0.001, Math.hypot(item.position.x, item.position.z));
      const radialX = item.position.x / radial;
      const radialZ = item.position.z / radial;
      const orbitRadius = item.orbitRatio * observableRadius * (1 + Math.sin(time * 0.035 + item.seed * 1.7) * 0.025);
      const tolerance = observableRadius * 0.035;
      const minRadius = Math.max(20 * islandScale, orbitRadius - tolerance);
      const maxRadius = orbitRadius + tolerance;
      const radiusError = orbitRadius - radial;
      const cruisePulse = 1 + Math.sin(time * item.cruiseRate + item.cruisePhase) * 0.1;
      const cruise = spec.speed * spec.direction * item.speedBias * cruisePulse;
      desired.set(-radialZ * cruise + radialX * radiusError * 0.42, 0, radialX * cruise + radialZ * radiusError * 0.42);
      acceleration.add(desired).sub(item.velocity).multiplyScalar(0.42);

      const schoolRange = spec.school * 4;
      let neighbors = 0;
      let schoolX = 0;
      let schoolY = 0;
      let schoolZ = 0;
      let schoolVX = 0;
      let schoolVY = 0;
      let schoolVZ = 0;
      for (const other of item.schoolMembers) {
        if (other === item || !other.enabled) continue;
        delta.copy(item.position).sub(other.position);
        const distanceSq = delta.lengthSq();
        if (distanceSq < schoolRange * schoolRange && distanceSq > 0.0001) {
          neighbors++;
          schoolX += other.position.x;
          schoolY += other.position.y;
          schoolZ += other.position.z;
          schoolVX += other.velocity.x;
          schoolVY += other.velocity.y;
          schoolVZ += other.velocity.z;
        }
      }
      for (const other of item.speciesMembers) {
        if (other === item || !other.enabled) continue;
        delta.copy(item.position).sub(other.position);
        const distanceSq = delta.lengthSq();
        if (distanceSq < item.personalSpace * item.personalSpace && distanceSq > 0.0001) {
          const distance = Math.sqrt(distanceSq);
          acceleration.addScaledVector(delta, ((item.personalSpace - distance) / item.personalSpace) * 2.05 / distance);
        }
      }
      for (const other of item.predators) {
        if (!other.enabled) continue;
        delta.copy(item.position).sub(other.position);
        const distanceSq = delta.lengthSq();
        if (distanceSq < 12.25 && distanceSq > 0.0001) {
          const distance = Math.sqrt(distanceSq);
          acceleration.addScaledVector(delta, (3.5 - distance) * 1.35 / distance);
        }
      }
      if (neighbors > 1) {
        const inverse = 1 / neighbors;
        acceleration.x += (schoolX * inverse - item.position.x) * item.cohesion;
        acceleration.y += (schoolY * inverse - item.position.y) * item.cohesion * 0.65;
        acceleration.z += (schoolZ * inverse - item.position.z) * item.cohesion;
        acceleration.x += (schoolVX * inverse - item.velocity.x) * item.alignment;
        acceleration.y += (schoolVY * inverse - item.velocity.y) * item.alignment * 0.65;
        acceleration.z += (schoolVZ * inverse - item.velocity.z) * item.alignment;
      }

      const wander = reducedMotion ? 0 : 1;
      acceleration.x += (Math.sin(time * 0.37 * item.wanderRate + item.seed) + Math.sin(time * 0.83 * item.wanderRate + item.seed * 1.7) * 0.45) * 0.2 * wander;
      acceleration.z += (Math.cos(time * 0.31 * item.wanderRate + item.seed * 1.13) + Math.cos(time * 0.71 * item.wanderRate + item.seed * 0.79) * 0.4) * 0.2 * wander;
      acceleration.y += Math.sin(time * 0.29 + item.seed * 0.77) * 0.12 * wander;

      const waterColumn = Math.max(0.2, item.surface - item.bed);
      const targetDepth = item.depth
        + Math.sin(time * 0.16 + item.seed) * 0.045
        + Math.sin(time * 0.41 + item.seed * 0.53) * 0.018;
      const visibleColumn = spec.pelagic ? Math.min(waterColumn, 6 + spec.length * 3) : waterColumn;
      const targetY = spec.pelagic
        ? item.surface - visibleColumn * targetDepth - 0.12
        : item.bed + waterColumn * targetDepth;
      acceleration.y += (targetY - item.position.y) * 1.15 - item.velocity.y * 0.9;

      if (radial < minRadius) {
        acceleration.x += radialX * (minRadius - radial) * 0.8;
        acceleration.z += radialZ * (minRadius - radial) * 0.8;
      } else if (radial > maxRadius) {
        acceleration.x -= radialX * (radial - maxRadius) * 0.8;
        acceleration.z -= radialZ * (radial - maxRadius) * 0.8;
      }

      if (item.bed > item.surface - 1.15) {
        acceleration.x += radialX * 3.2;
        acceleration.z += radialZ * 3.2;
        acceleration.y += 1.4;
      }

      item.velocity.addScaledVector(acceleration, step);
      const horizontalSpeed = Math.hypot(item.velocity.x, item.velocity.z);
      const maxSpeed = spec.speed * 1.45;
      const minSpeed = spec.speed * 0.42;
      if (horizontalSpeed > maxSpeed) {
        const scale = maxSpeed / horizontalSpeed;
        item.velocity.x *= scale;
        item.velocity.z *= scale;
      } else if (horizontalSpeed < minSpeed && horizontalSpeed > 0.001) {
        const scale = minSpeed / horizontalSpeed;
        item.velocity.x *= scale;
        item.velocity.z *= scale;
      }
      item.velocity.y = MathUtils.clamp(item.velocity.y, -0.55, 0.55);
      item.position.addScaledVector(item.velocity, step);

      const clearance = spec.length * item.lengthScale * 0.32 + 0.1;
      const lower = item.bed + clearance;
      const upper = item.surface - clearance;
      item.fits = upper > lower;
      if (item.fits) {
        if (item.position.y < lower) {
          item.position.y = lower;
          item.velocity.y = Math.abs(item.velocity.y) * 0.25;
        } else if (item.position.y > upper) {
          item.position.y = upper;
          item.velocity.y = -Math.abs(item.velocity.y) * 0.25;
        }
      } else {
        item.position.y = Math.max(item.bed + 0.12, item.surface - 0.45);
      }

      const outerRadius = observableRadius * 1.08;
      if (radial > outerRadius) {
        item.position.x *= outerRadius / radial;
        item.position.z *= outerRadius / radial;
        item.velocity.x *= -0.35;
        item.velocity.z *= -0.35;
      }

      const turn = (item.velocity.x * acceleration.z - item.velocity.z * acceleration.x) / Math.max(0.2, horizontalSpeed * horizontalSpeed);
      item.bank = MathUtils.damp(item.bank, MathUtils.clamp(turn * 0.18, -0.42, 0.42), 4.5, step);
      item.acceleration.copy(acceleration);
    }

    for (const state of states) {
      for (let i = 0; i < state.active; i++) {
        const item = fish[state.fishStart + i];
        if (!item) continue;
        dummy.position.copy(item.position);
        heading.position.copy(item.position);
        temp.copy(item.position).add(item.velocity);
        heading.lookAt(temp);
        heading.rotateY(reducedMotion ? 0 : Math.sin(time * 0.91 + item.seed) * 0.045);
        heading.rotateZ(item.bank + (reducedMotion ? 0 : Math.sin(time * 1.27 + item.seed * 0.63) * 0.028));
        item.quaternion.slerp(heading.quaternion, 1 - Math.exp(-item.headingRate * step));
        dummy.quaternion.copy(item.quaternion);
        dummy.scale.setScalar(item.fits ? state.spec.length * item.lengthScale : 0);
        dummy.updateMatrix();
        if (i < state.highCount) {
          for (const mesh of state.high) mesh.setMatrixAt(i, dummy.matrix);
        } else {
          for (const mesh of state.low) mesh.setMatrixAt(i - state.highCount, dummy.matrix);
        }
      }
      for (const mesh of state.high) mesh.instanceMatrix.needsUpdate = true;
      for (const mesh of state.low) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function setViewRange(radius) {
    observableRadius = MathUtils.clamp(Number(radius) || 150, 60, 280);
    if (!loaded) return observableRadius;
    const minimumRatio = Math.min(0.78, (23 * islandScale + 4) / observableRadius);
    for (const item of fish) {
      const angle = Math.atan2(item.position.z, item.position.x);
      item.orbitRatio = Math.max(item.rangeRatio, minimumRatio);
      const distance = item.orbitRatio * observableRadius;
      item.position.x = Math.cos(angle) * distance;
      item.position.z = Math.sin(angle) * distance;
      item.environmentTimer = 0;
      updateEnvironment(item, 0, elapsed, currentWind);
      const waterColumn = Math.max(0.2, item.surface - item.bed);
      const visibleColumn = item.species.spec.pelagic ? Math.min(waterColumn, 6 + item.species.spec.length * 3) : waterColumn;
      item.position.y = item.species.spec.pelagic
        ? item.surface - visibleColumn * item.depth - 0.12
        : item.bed + waterColumn * item.depth;
      item.velocity.y = 0;
    }
    return observableRadius;
  }

  function status() {
    const activeInstances = fish.filter((item, index) => index >= item.species.fishStart && index < item.species.fishStart + item.species.active);
    const radialBands = [0, 0, 0];
    let fitted = 0;
    for (const item of activeInstances) {
      const ratio = Math.hypot(item.position.x, item.position.z) / observableRadius;
      radialBands[ratio < 0.45 ? 0 : ratio < 0.75 ? 1 : 2]++;
      if (item.fits) fitted++;
    }
    return {
      loaded,
      error: loadError,
      viewRadius: observableRadius,
      countScale: FISH_COUNT_SCALE,
      sizeScale: FISH_SIZE_SCALE,
      fitted,
      distribution: { near: radialBands[0], mid: radialBands[1], far: radialBands[2] },
      radialRange: activeInstances.length ? [
        Math.min(...activeInstances.map((item) => Math.hypot(item.position.x, item.position.z))),
        Math.max(...activeInstances.map((item) => Math.hypot(item.position.x, item.position.z)))
      ] : [0, 0],
      count: loaded ? activeTotal : 0,
      perSpecies: states.length ? Math.min(...states.map((state) => state.active)) : 0,
      species: states.map((state) => ({
        id: state.spec.id,
        label: state.spec.label,
        length: state.spec.length,
        draws: state.high.length + (state.low === state.high ? 0 : state.low.length),
        active: state.active,
        highDetail: state.highCount,
        instances: fish
          .filter((item) => item.species === state)
          .slice(0, state.active)
          .map((item) => ({
            schoolId: item.schoolId,
            animation: {
              phase: item.animationPhase,
              frequency: item.animationFrequency,
              amplitude: item.animationAmplitude,
              headingRate: item.headingRate,
              wanderRate: item.wanderRate
            },
            rangeRatio: item.rangeRatio,
            orbitRatio: item.orbitRatio,
            position: item.position.toArray(),
            velocity: item.velocity.toArray(),
            bed: item.bed,
            surface: item.surface,
            fits: item.fits
          }))
      }))
    };
  }

  return { group, ready, update, setQuality: applyQuality, setViewRange, status };
}
