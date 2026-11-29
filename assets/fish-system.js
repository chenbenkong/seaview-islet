const SPECIES = Object.freeze([
  { id: "aji", label: "竹荚鱼", length: 0.22, count: 10, speed: 0.72, radius: 12, radiusRange: 5, depth: [0.38, 0.78], frequency: 6.4, direction: 1, school: 1.45 },
  { id: "suzuki", label: "海鲈", length: 0.48, count: 6, speed: 0.82, radius: 10, radiusRange: 4, depth: [0.28, 0.62], frequency: 5.2, direction: -1, school: 1.8 },
  { id: "mebaru", label: "岩鱼", length: 0.26, count: 7, speed: 0.58, radius: 8, radiusRange: 3, depth: [0.22, 0.55], frequency: 5.8, direction: 1, school: 1.25 },
  { id: "saba", label: "鲭鱼", length: 0.36, count: 9, speed: 0.95, radius: 15, radiusRange: 6, depth: [0.32, 0.72], frequency: 6.8, direction: -1, school: 1.7 },
  { id: "tachiuo", label: "带鱼", length: 0.68, count: 5, speed: 0.7, radius: 14, radiusRange: 5, depth: [0.18, 0.48], frequency: 4.8, direction: 1, school: 1.6 },
  { id: "sawara", label: "梭鱼", length: 0.46, count: 5, speed: 1.05, radius: 16, radiusRange: 5, depth: [0.25, 0.58], frequency: 5.6, direction: -1, school: 1.9 },
  { id: "buri", label: "鰤鱼", length: 0.78, count: 4, speed: 0.92, radius: 18, radiusRange: 4, depth: [0.2, 0.52], frequency: 4.9, direction: 1, school: 2.1 },
  { id: "hiramasa", label: "缟鰤", length: 0.7, count: 4, speed: 1.02, radius: 17, radiusRange: 5, depth: [0.22, 0.55], frequency: 5.1, direction: -1, school: 2 },
  { id: "madai", label: "真鲷", length: 0.52, count: 6, speed: 0.62, radius: 9, radiusRange: 3.5, depth: [0.25, 0.6], frequency: 5.4, direction: 1, school: 1.55 },
  { id: "isaki", label: "伊佐木", length: 0.32, count: 8, speed: 0.68, radius: 11, radiusRange: 4, depth: [0.35, 0.75], frequency: 6.1, direction: -1, school: 1.5 },
  { id: "isaki_young", label: "幼年伊佐木", length: 0.13, count: 10, speed: 0.55, radius: 7.5, radiusRange: 2.5, depth: [0.42, 0.82], frequency: 7.2, direction: 1, school: 1.05 },
  { id: "kasago", label: "鲉鱼", length: 0.24, count: 6, speed: 0.48, radius: 7, radiusRange: 2.5, depth: [0.12, 0.4], frequency: 5.7, direction: -1, school: 1.1 },
  { id: "kuchibuto", label: "黑鲷", length: 0.42, count: 6, speed: 0.64, radius: 10.5, radiusRange: 4, depth: [0.22, 0.58], frequency: 5.5, direction: 1, school: 1.6 }
].map(Object.freeze));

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
    seaLevel,
    seabedHeight,
    surfaceHeight
  } = deps;

  const group = new Group();
  group.name = "MarineFish";
  scene.add(group);

  const loader = new GLTFLoader();
  const dummy = new Object3D();
  const transform = new Matrix4();
  const temp = new Vector3();
  const delta = new Vector3();
  const desired = new Vector3();
  const acceleration = new Vector3();
  const centroid = new Vector3();
  const averageVelocity = new Vector3();
  const fishTime = { value: 0 };
  const fishMotion = { value: reducedMotion ? 0 : 1 };
  const states = [];
  const fish = [];
  let loaded = false;
  let loadError = null;
  let elapsed = 0;
  let activeTotal = 0;
  let qualityProfile = { segments: 320 };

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

  function prepareMaterial(source, state) {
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
      Object.assign(shader.uniforms, {
        fishTime,
        fishMotion,
        fishFrequency: { value: state.spec.frequency }
      });
      shader.vertexShader = `
        attribute float fishPhase;
        uniform float fishTime, fishMotion, fishFrequency;
        float marineFishTail(float z) {
          float weight = clamp((0.22 - z) / 0.72, 0.0, 1.0);
          return sin(fishTime * fishFrequency + fishPhase - z * 7.0) * 0.065 * weight * weight * fishMotion;
        }
      ` + shader.vertexShader
        .replace(`#include <beginnormal_vertex>`, `#include <beginnormal_vertex>
          float marineFishSlope = (marineFishTail(position.z + 0.001) - marineFishTail(position.z - 0.001)) / 0.002;
          objectNormal = normalize(vec3(objectNormal.xy, objectNormal.z - marineFishSlope * objectNormal.x));`)
        .replace(`#include <begin_vertex>`, `#include <begin_vertex>
          transformed.x += marineFishTail(position.z);`);
    };
    material.customProgramCacheKey = () => "seaview-marine-fish-tail-v1";
    return material;
  }

  function createInstances(state, mesh) {
    const geometry = normalizeGeometry(mesh.geometry, mesh.matrixWorld);
    const phases = new Float32Array(state.spec.count);
    for (let i = 0; i < phases.length; i++) phases[i] = i * 2.399 + state.index * 1.71;
    geometry.setAttribute("fishPhase", new InstancedBufferAttribute(phases, 1));
    const material = prepareMaterial(mesh.material, state);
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
        fishStart: fish.length,
        centroid: new Vector3(),
        averageVelocity: new Vector3()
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
      for (let i = 0; i < state.spec.count; i++) {
        let x = 0;
        let z = 0;
        let bed = -4;
        let surface = 0;
        for (let attempt = 0; attempt < 12; attempt++) {
          const angle = Math.random() * Math.PI * 2;
          const radius = state.spec.radius + (Math.random() - 0.5) * state.spec.radiusRange * 2;
          x = Math.cos(angle) * radius;
          z = Math.sin(angle) * radius * 0.82;
          bed = seabedHeight(x, z);
          surface = surfaceHeight(x, z, 0, 1.6, 0, 0, 0.3).height;
          if (surface - bed > 1.4) break;
        }
        const depth = state.spec.depth[0] + Math.random() * (state.spec.depth[1] - state.spec.depth[0]);
        const y = bed + Math.max(0.2, surface - bed) * depth;
        const radial = Math.max(0.001, Math.hypot(x, z));
        const direction = state.spec.direction;
        const speed = state.spec.speed * (0.82 + Math.random() * 0.36);
        fish.push({
          species: state,
          specLength: state.spec.length,
          position: new Vector3(x, y, z),
          velocity: new Vector3((-z / radial) * speed * direction, 0, (x / radial) * speed * direction),
          acceleration: new Vector3(),
          lengthScale: 0.82 + Math.random() * 0.36,
          depth,
          seed: Math.random() * 100,
          bank: 0,
          bed,
          surface,
          environmentTimer: Math.random() * 0.25,
          fits: surface - bed > 0.8
        });
      }
    }
  }

  function applyQuality(profile) {
    if (profile) qualityProfile = profile;
    const segments = qualityProfile.segments ?? 320;
    const highBudget = segments >= 320 ? 3 : segments >= 240 ? 2 : 1;
    const density = segments >= 320 ? 1 : segments >= 240 ? 0.72 : 0.5;
    activeTotal = 0;
    for (const state of states) {
      state.active = Math.max(2, Math.round(state.spec.count * density));
      state.highCount = state.low === state.high ? state.active : Math.min(state.active, highBudget);
      activeTotal += state.active;
      for (const mesh of state.high) mesh.count = state.highCount;
      for (const mesh of state.low) mesh.count = state.active - state.highCount;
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
    const step = Math.min(Math.max(dt, 0), 0.05);
    elapsed = time;
    fishTime.value = reducedMotion ? 0 : time;

    for (const state of states) {
      state.centroid.set(0, 0, 0);
      state.averageVelocity.set(0, 0, 0);
      let count = 0;
      for (const item of fish) {
        if (item.species !== state) continue;
        state.centroid.add(item.position);
        state.averageVelocity.add(item.velocity);
        count++;
      }
      if (count) {
        state.centroid.multiplyScalar(1 / count);
        state.averageVelocity.multiplyScalar(1 / count);
      }
    }

    for (const item of fish) {
      const state = item.species;
      const spec = state.spec;
      updateEnvironment(item, step, time, wind);
      acceleration.set(0, 0, 0);

      const radial = Math.max(0.001, Math.hypot(item.position.x, item.position.z));
      const radialX = item.position.x / radial;
      const radialZ = item.position.z / radial;
      const orbitRadius = spec.radius + Math.sin(time * 0.035 + state.index * 1.7) * spec.radiusRange;
      const radiusError = orbitRadius - radial;
      const cruise = spec.speed * spec.direction;
      desired.set(-radialZ * cruise + radialX * radiusError * 0.42, 0, radialX * cruise + radialZ * radiusError * 0.42);
      acceleration.add(desired).sub(item.velocity).multiplyScalar(0.42);

      delta.copy(state.centroid).sub(item.position);
      acceleration.addScaledVector(delta, 0.075);
      delta.copy(state.averageVelocity).sub(item.velocity);
      acceleration.addScaledVector(delta, 0.22);

      for (const other of fish) {
        if (other === item) continue;
        delta.copy(item.position).sub(other.position);
        const distanceSq = delta.lengthSq();
        if (other.species === state && distanceSq < spec.school * spec.school && distanceSq > 0.0001) {
          const distance = Math.sqrt(distanceSq);
          acceleration.addScaledVector(delta, ((spec.school - distance) / spec.school) * 1.9 / distance);
        } else if (other.specLength > spec.length * 1.45 && distanceSq < 12.25 && distanceSq > 0.0001) {
          const distance = Math.sqrt(distanceSq);
          acceleration.addScaledVector(delta, (3.5 - distance) * 1.35 / distance);
        }
      }

      const wander = reducedMotion ? 0 : 1;
      acceleration.x += Math.sin(time * 0.63 + item.seed) * 0.22 * wander;
      acceleration.z += Math.cos(time * 0.57 + item.seed * 1.31) * 0.22 * wander;
      acceleration.y += Math.sin(time * 0.41 + item.seed * 0.77) * 0.16 * wander;

      const waterColumn = Math.max(0.2, item.surface - item.bed);
      const targetDepth = item.depth + Math.sin(time * 0.16 + item.seed) * 0.045;
      const targetY = item.bed + waterColumn * targetDepth;
      acceleration.y += (targetY - item.position.y) * 1.15 - item.velocity.y * 0.9;

      if (radial < spec.radius - spec.radiusRange) {
        acceleration.x += radialX * (spec.radius - spec.radiusRange - radial) * 0.8;
        acceleration.z += radialZ * (spec.radius - spec.radiusRange - radial) * 0.8;
      } else if (radial > spec.radius + spec.radiusRange) {
        acceleration.x -= radialX * (radial - spec.radius - spec.radiusRange) * 0.8;
        acceleration.z -= radialZ * (radial - spec.radius - spec.radiusRange) * 0.8;
      }

      if (item.bed > seaLevel - 1.15) {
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
        item.position.y = Math.max(item.bed + 0.12, seaLevel - 0.45);
      }

      if (radial > 29) {
        item.position.x *= 29 / radial;
        item.position.z *= 29 / radial;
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
        temp.copy(item.position).add(item.velocity);
        dummy.lookAt(temp);
        dummy.rotateZ(item.bank);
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

  function status() {
    return {
      loaded,
      error: loadError,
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
            position: item.position.toArray(),
            velocity: item.velocity.toArray(),
            bed: item.bed,
            surface: item.surface,
            fits: item.fits
          }))
      }))
    };
  }

  return { group, ready, update, setQuality: applyQuality, status };
}
