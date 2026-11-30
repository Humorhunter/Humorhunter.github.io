(function () {
  "use strict";

  const canvas = document.getElementById("world-canvas");
  const crosshair = document.getElementById("crosshair");
  const hudLockState = document.getElementById("hud-lock-state");
  const hudCoords = document.getElementById("hud-coords");
  const fallbackEl = document.getElementById("fallback");

  function showFallback(message) {
    if (fallbackEl) {
      fallbackEl.textContent = message;
      fallbackEl.hidden = false;
    }
  }

  if (typeof THREE === "undefined") {
    showFallback("未能加载 3D 引擎，请检查本地资源。");
    return;
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      powerPreference: "high-performance"
    });
  } catch (err) {
    showFallback("当前浏览器不支持 WebGL，无法展示 3D 世界。");
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  // ---------------------------------------------------------------------------
  // Scene, Camera & Monochrome Fog
  // ---------------------------------------------------------------------------
  const BG_COLOR = 0x1b1b1e;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG_COLOR);
  scene.fog = new THREE.FogExp2(BG_COLOR, 0.0052);

  const camera = new THREE.PerspectiveCamera(
    72,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
  );
  camera.rotation.order = "YXZ";

  // Deterministic PRNG so the skyline & lamps stay consistent on every visit
  function createRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  const rng = createRng(20260918);

  // ---------------------------------------------------------------------------
  // Monochrome Sky Dome
  // ---------------------------------------------------------------------------
  function createSkyDome() {
    const geo = new THREE.SphereGeometry(560, 32, 20);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(0x09090b) },
        uHorizonColor: { value: new THREE.Color(0x28282c) },
        uBottomColor: { value: new THREE.Color(0x121214) }
      },
      vertexShader: [
        "varying vec3 vWorldPosition;",
        "void main() {",
        "  vec4 worldPos = modelMatrix * vec4(position, 1.0);",
        "  vWorldPosition = worldPos.xyz;",
        "  gl_Position = projectionMatrix * viewMatrix * worldPos;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform vec3 uTopColor;",
        "uniform vec3 uHorizonColor;",
        "uniform vec3 uBottomColor;",
        "varying vec3 vWorldPosition;",
        "void main() {",
        "  float h = normalize(vWorldPosition).y;",
        "  vec3 col = h >= 0.0",
        "    ? mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.65))",
        "    : mix(uHorizonColor, uBottomColor, pow(clamp(-h, 0.0, 1.0), 0.7));",
        "  gl_FragColor = vec4(col, 1.0);",
        "}"
      ].join("\n")
    });
    const dome = new THREE.Mesh(geo, mat);
    scene.add(dome);
  }
  createSkyDome();

  // ---------------------------------------------------------------------------
  // Lighting
  // ---------------------------------------------------------------------------
  const hemiLight = new THREE.HemisphereLight(0x8c8c92, 0x161618, 0.62);
  scene.add(hemiLight);

  const moonLight = new THREE.DirectionalLight(0xe4e4e8, 0.68);
  moonLight.position.set(-70, 120, 50);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.width = 2048;
  moonLight.shadow.mapSize.height = 2048;
  moonLight.shadow.camera.near = 10;
  moonLight.shadow.camera.far = 360;
  const d = 140;
  moonLight.shadow.camera.left = -d;
  moonLight.shadow.camera.right = d;
  moonLight.shadow.camera.top = d;
  moonLight.shadow.camera.bottom = -d;
  moonLight.shadow.bias = -0.0005;
  scene.add(moonLight);

  // ---------------------------------------------------------------------------
  // Procedural Grayscale Textures
  // ---------------------------------------------------------------------------
  function createGroundTexture() {
    const size = 512;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#1b1b1d";
    ctx.fillRect(0, 0, size, size);

    // Subtle monochrome concrete grain
    for (let i = 0; i < 14000; i++) {
      const x = Math.floor(rng() * size);
      const y = Math.floor(rng() * size);
      const v = Math.floor(23 + rng() * 14);
      ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
      ctx.fillRect(x, y, 1, 1);
    }

    // Fine architectural grid for spatial movement feedback
    ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
    ctx.lineWidth = 1;
    const step = 128;
    for (let p = 0; p < size; p += step) {
      ctx.beginPath();
      ctx.moveTo(p + 0.5, 0);
      ctx.lineTo(p + 0.5, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, p + 0.5);
      ctx.lineTo(size, p + 0.5);
      ctx.stroke();
    }

    // Subtle tile border
    ctx.strokeStyle = "rgba(255, 255, 255, 0.055)";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(320, 320);
    tex.offset.set(0.5, 0.5);
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  function createGlowTexture(innerAlpha, midAlpha) {
    const size = 128;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, "rgba(255, 255, 255, " + innerAlpha + ")");
    grad.addColorStop(0.35, "rgba(220, 220, 224, " + midAlpha + ")");
    grad.addColorStop(1, "rgba(200, 200, 205, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(c);
  }

  function createFacadeTexture(litRatio) {
    const w = 128;
    const h = 256;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#161618";
    ctx.fillRect(0, 0, w, h);

    // Subtle vertical concrete ribs
    for (let x = 0; x < w; x += 16) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
      ctx.fillRect(x, 0, 2, h);
    }

    // Minimalist pale-gray window slits
    const cols = 8;
    const rows = 28;
    const cellW = w / cols;
    const cellH = h / rows;
    for (let r = 1; r < rows - 1; r++) {
      for (let col = 1; col < cols - 1; col++) {
        if (rng() < litRatio) {
          const shade = Math.floor(135 + rng() * 95);
          ctx.fillStyle = "rgb(" + shade + "," + shade + "," + shade + ")";
          ctx.fillRect(
            Math.floor(col * cellW + 4),
            Math.floor(r * cellH + 3),
            Math.max(2, Math.floor(cellW - 8)),
            Math.max(2, Math.floor(cellH - 5))
          );
        }
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  // ---------------------------------------------------------------------------
  // The Plain
  // ---------------------------------------------------------------------------
  const PLAIN_SIZE = 1600;
  const groundMat = new THREE.MeshStandardMaterial({
    map: createGroundTexture(),
    roughness: 0.94,
    metalness: 0.04
  });
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(PLAIN_SIZE, PLAIN_SIZE),
    groundMat
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // ---------------------------------------------------------------------------
  // Colliders
  // ---------------------------------------------------------------------------
  const poleColliders = []; // { x, z, radius }
  const boxColliders = [];  // { minX, maxX, minZ, maxZ }

  // ---------------------------------------------------------------------------
  // Minimalist Streetlamps
  // ---------------------------------------------------------------------------
  const lampHeads = []; // { x, y, z }
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x1a1a1c,
    roughness: 0.6,
    metalness: 0.45
  });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xf5f5f7 });
  const haloTex = createGlowTexture(0.75, 0.22);
  const poolTex = createGlowTexture(0.26, 0.08);
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    color: 0xffffff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  function addStreetLamp(x, z, armAngle) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = armAngle;

    // Base plinth
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.24, 0.35, 10),
      poleMat
    );
    plinth.position.y = 0.175;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    // Tall vertical pole
    const poleHeight = 7.6;
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.095, poleHeight, 10),
      poleMat
    );
    pole.position.y = poleHeight / 2;
    pole.castShadow = true;
    pole.receiveShadow = true;
    group.add(pole);

    // Horizontal cantilever arm
    const armLen = 1.65;
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(armLen, 0.07, 0.07),
      poleMat
    );
    arm.position.set(armLen / 2 - 0.04, poleHeight - 0.08, 0);
    arm.castShadow = true;
    group.add(arm);

    // Luminaire housing
    const headX = armLen - 0.15;
    const headY = poleHeight - 0.14;
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.1, 0.24),
      poleMat
    );
    housing.position.set(headX, headY + 0.02, 0);
    housing.castShadow = true;
    group.add(housing);

    // Glowing monochrome light panel
    const bulb = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.03, 0.16),
      bulbMat
    );
    bulb.position.set(headX, headY - 0.04, 0);
    group.add(bulb);

    // Soft halo sprite around bulb
    const sprite = new THREE.Sprite(haloMat);
    sprite.position.set(headX, headY - 0.08, 0);
    sprite.scale.set(3.8, 3.8, 1);
    group.add(sprite);

    // Subtle ground light pool
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(headX, 0.02, 0);
    group.add(pool);

    scene.add(group);

    // World position of the light source
    const cos = Math.cos(armAngle);
    const sin = Math.sin(armAngle);
    lampHeads.push({
      x: x + headX * cos,
      y: headY - 0.25,
      z: z - headX * sin
    });

    poleColliders.push({ x: x, z: z, radius: 0.42 });
  }

  // Sparse central avenue of streetlamps stretching out onto the plain
  const avenueZ = [-10, -44, -78, -112, -146];
  avenueZ.forEach(function (z) {
    addStreetLamp(-13, z, 0);
    addStreetLamp(13, z, Math.PI);
  });

  // A few solitary outlier streetlamps on the wider plain
  [
    { x: -46, z: -32, a: -Math.PI * 0.25 },
    { x: 48, z: -58, a: Math.PI * 0.75 },
    { x: -58, z: -96, a: -Math.PI * 0.15 },
    { x: 54, z: -124, a: Math.PI * 0.85 },
    { x: -34, z: 38, a: Math.PI * 0.3 },
    { x: 38, z: 30, a: Math.PI * 1.15 }
  ].forEach(function (l) {
    addStreetLamp(l.x, l.z, l.a);
  });

  // Pool of dynamic PointLights assigned to the closest streetlamps each frame
  const DYNAMIC_LIGHTS = 6;
  const dynamicLights = [];
  for (let i = 0; i < DYNAMIC_LIGHTS; i++) {
    const pt = new THREE.PointLight(0xf0f0f4, 1.35, 36, 1.6);
    scene.add(pt);
    dynamicLights.push(pt);
  }

  function updateLampLights(px, pz) {
    const sorted = lampHeads
      .map(function (h) {
        const dx = h.x - px;
        const dz = h.z - pz;
        return { head: h, distSq: dx * dx + dz * dz };
      })
      .sort(function (a, b) {
        return a.distSq - b.distSq;
      });

    for (let i = 0; i < DYNAMIC_LIGHTS; i++) {
      const target = sorted[i];
      if (target) {
        dynamicLights[i].position.set(target.head.x, target.head.y, target.head.z);
        dynamicLights[i].intensity = 1.35;
      } else {
        dynamicLights[i].intensity = 0;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Background Vertical Skyscrapers
  // ---------------------------------------------------------------------------
  function buildSkyline() {
    const windowTex = createFacadeTexture(0.16);
    const dimWindowTex = createFacadeTexture(0.06);

    const towerMaterials = [
      new THREE.MeshStandardMaterial({
        color: 0x202024,
        roughness: 0.9,
        metalness: 0.08
      }),
      new THREE.MeshStandardMaterial({
        color: 0x2a2a2f,
        roughness: 0.88,
        metalness: 0.1
      }),
      new THREE.MeshStandardMaterial({
        color: 0x19191c,
        map: dimWindowTex,
        emissive: 0x8a8a90,
        emissiveMap: dimWindowTex,
        emissiveIntensity: 0.28,
        roughness: 0.85,
        metalness: 0.1
      }),
      new THREE.MeshStandardMaterial({
        color: 0x232328,
        map: windowTex,
        emissive: 0xb8b8be,
        emissiveMap: windowTex,
        emissiveIntensity: 0.34,
        roughness: 0.82,
        metalness: 0.12
      })
    ];

    function addTower(x, z, w, d, h, matIndex, withSetback) {
      const mat = towerMaterials[matIndex % towerMaterials.length];
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      base.position.set(x, h / 2, z);
      base.castShadow = true;
      base.receiveShadow = true;
      scene.add(base);

      if (withSetback && h > 70) {
        const topH = h * (0.22 + rng() * 0.25);
        const topW = w * 0.62;
        const topD = d * 0.62;
        const top = new THREE.Mesh(new THREE.BoxGeometry(topW, topH, topD), mat);
        top.position.set(x, h + topH / 2, z);
        scene.add(top);

        // Occasional thin spire/antenna in monochrome
        if (rng() > 0.45) {
          const spireH = 10 + rng() * 18;
          const spire = new THREE.Mesh(
            new THREE.CylinderGeometry(0.12, 0.25, spireH, 6),
            poleMat
          );
          spire.position.set(x, h + topH + spireH / 2, z);
          scene.add(spire);
        }
      }

      boxColliders.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minZ: z - d / 2,
        maxZ: z + d / 2
      });
    }

    // 1. Dramatic distant skyline cluster straight ahead (-Z) emerging from the mist
    const frontCount = 24;
    for (let i = 0; i < frontCount; i++) {
      const x = (rng() - 0.5) * 380;
      const z = -205 - rng() * 195;
      // Leave central horizon corridor open so streetlamps lead the eye
      if (Math.abs(x) < 22 && z > -255) continue;
      const w = 12 + rng() * 18;
      const d = 12 + rng() * 18;
      const h = 55 + rng() * 105;
      addTower(x, z, w, d, h, Math.floor(rng() * 4), rng() > 0.35);
    }

    // 2. Surrounding 360-degree outer horizon ring of vertical towers
    const ringCount = 50;
    for (let i = 0; i < ringCount; i++) {
      const angle = (i / ringCount) * Math.PI * 2 + (rng() - 0.5) * 0.1;
      const radius = 195 + rng() * 200;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      // Skip duplicating front-center close towers
      if (z < -180 && Math.abs(x) < 26 && radius < 260) continue;
      const w = 10 + rng() * 20;
      const d = 10 + rng() * 20;
      const h = 45 + rng() * 110;
      addTower(x, z, w, d, h, Math.floor(rng() * 4), rng() > 0.5);
    }
  }
  buildSkyline();

  // ---------------------------------------------------------------------------
  // First-Person Player State & Input
  // ---------------------------------------------------------------------------
  const EYE_HEIGHT = 1.7;
  const PLAYER_RADIUS = 0.45;
  const WORLD_BOUND = 350;
  const WALK_SPEED = 8.5;
  const SPRINT_SPEED = 13.5;
  const JUMP_SPEED = 8.4;
  const GRAVITY = 24.0;
  const MOUSE_SENSITIVITY = 0.0021;
  const MAX_PITCH = (85 * Math.PI) / 180;

  const player = {
    x: 0,
    y: EYE_HEIGHT,
    z: 12,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0.02,
    grounded: true,
    walkPhase: 0
  };

  const keys = Object.create(null);
  let isLocked = false;
  let isDragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;

  function syncCamera(bobOffset) {
    camera.position.set(player.x, player.y + bobOffset, player.z);
    camera.rotation.y = player.yaw;
    camera.rotation.x = player.pitch;
  }
  syncCamera(0);
  updateLampLights(player.x, player.z);

  function setLockedUI(locked) {
    isLocked = locked;
    if (crosshair) {
      crosshair.classList.toggle("locked", locked);
    }
    if (hudLockState) {
      hudLockState.textContent = locked ? "ESC 解锁视角" : "点击画面锁定视角";
    }
  }

  function requestLock() {
    if (!canvas.requestPointerLock) return;
    try {
      const maybePromise = canvas.requestPointerLock();
      if (maybePromise && typeof maybePromise.catch === "function") {
        maybePromise.catch(function () {});
      }
    } catch (err) {
      // Ignore; drag-look fallback remains active
    }
  }

  canvas.addEventListener("mousedown", function (e) {
    if (!isLocked && e.button === 0) {
      isDragging = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    }
  });

  window.addEventListener("mouseup", function () {
    isDragging = false;
  });

  canvas.addEventListener("click", function () {
    if (!isLocked) {
      requestLock();
    }
  });

  document.addEventListener("pointerlockchange", function () {
    const locked = document.pointerLockElement === canvas;
    isDragging = false;
    setLockedUI(locked);
  });

  document.addEventListener("mousemove", function (e) {
    let dx = 0;
    let dy = 0;

    if (isLocked) {
      // Guard against sudden pointer jumps on lock acquisition
      if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
      dx = e.movementX;
      dy = e.movementY;
    } else if (isDragging) {
      dx = e.clientX - lastPointerX;
      dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    } else {
      return;
    }

    player.yaw -= dx * MOUSE_SENSITIVITY;
    player.pitch -= dy * MOUSE_SENSITIVITY;
    if (player.pitch > MAX_PITCH) player.pitch = MAX_PITCH;
    if (player.pitch < -MAX_PITCH) player.pitch = -MAX_PITCH;
  });

  window.addEventListener("keydown", function (e) {
    if (
      e.code === "Space" ||
      e.code === "ArrowUp" ||
      e.code === "ArrowDown" ||
      e.code === "ArrowLeft" ||
      e.code === "ArrowRight"
    ) {
      e.preventDefault();
    }

    keys[e.code] = true;

    if (e.code === "Space" && player.grounded) {
      player.vy = JUMP_SPEED;
      player.grounded = false;
    }
  });

  window.addEventListener("keyup", function (e) {
    keys[e.code] = false;
  });

  window.addEventListener("blur", function () {
    isDragging = false;
    for (const k in keys) {
      keys[k] = false;
    }
  });

  window.addEventListener("resize", function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // ---------------------------------------------------------------------------
  // Collision Resolution
  // ---------------------------------------------------------------------------
  function resolveCollisions() {
    // World boundary clamp
    if (player.x > WORLD_BOUND) player.x = WORLD_BOUND;
    if (player.x < -WORLD_BOUND) player.x = -WORLD_BOUND;
    if (player.z > WORLD_BOUND) player.z = WORLD_BOUND;
    if (player.z < -WORLD_BOUND) player.z = -WORLD_BOUND;

    // Streetlamp pole circle collision
    for (let i = 0; i < poleColliders.length; i++) {
      const p = poleColliders[i];
      const dx = player.x - p.x;
      const dz = player.z - p.z;
      const minDist = PLAYER_RADIUS + p.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = minDist - dist;
        player.x += (dx / dist) * push;
        player.z += (dz / dist) * push;
      }
    }

    // Tower AABB collision
    for (let i = 0; i < boxColliders.length; i++) {
      const b = boxColliders[i];
      const closestX = Math.max(b.minX, Math.min(player.x, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(player.z, b.maxZ));
      const dx = player.x - closestX;
      const dz = player.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = PLAYER_RADIUS - dist;
          player.x += (dx / dist) * push;
          player.z += (dz / dist) * push;
        } else {
          player.x += PLAYER_RADIUS;
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Simulation Loop
  // ---------------------------------------------------------------------------
  let lastTime = performance.now();

  function updatePhysics(dt) {
    let moveForward = 0;
    let moveRight = 0;

    if (keys.KeyW || keys.ArrowUp) moveForward += 1;
    if (keys.KeyS || keys.ArrowDown) moveForward -= 1;
    if (keys.KeyD || keys.ArrowRight) moveRight += 1;
    if (keys.KeyA || keys.ArrowLeft) moveRight -= 1;

    const inputLen = Math.hypot(moveForward, moveRight);
    const maxSpeed =
      keys.ShiftLeft || keys.ShiftRight ? SPRINT_SPEED : WALK_SPEED;

    let targetVx = 0;
    let targetVz = 0;
    if (inputLen > 0) {
      const nf = moveForward / inputLen;
      const nr = moveRight / inputLen;
      const sinY = Math.sin(player.yaw);
      const cosY = Math.cos(player.yaw);

      // Forward along (-sinY, -cosY), Right along (cosY, -sinY)
      const dirX = -sinY * nf + cosY * nr;
      const dirZ = -cosY * nf - sinY * nr;
      targetVx = dirX * maxSpeed;
      targetVz = dirZ * maxSpeed;
    }

    const accel = player.grounded ? 14.0 : 5.0;
    const blend = 1 - Math.exp(-accel * dt);
    player.vx += (targetVx - player.vx) * blend;
    player.vz += (targetVz - player.vz) * blend;

    player.x += player.vx * dt;
    player.z += player.vz * dt;

    // Vertical physics (gravity & jump)
    player.vy -= GRAVITY * dt;
    player.y += player.vy * dt;
    if (player.y <= EYE_HEIGHT) {
      player.y = EYE_HEIGHT;
      player.vy = 0;
      player.grounded = true;
    }

    resolveCollisions();

    // Subtle first-person walk head-bob
    const horizSpeed = Math.hypot(player.vx, player.vz);
    let bobOffset = 0;
    if (player.grounded && horizSpeed > 0.4) {
      player.walkPhase += dt * (horizSpeed * 1.15);
      bobOffset = Math.sin(player.walkPhase) * 0.032 * Math.min(1, horizSpeed / WALK_SPEED);
    }

    syncCamera(bobOffset);
    updateLampLights(player.x, player.z);

    if (hudCoords) {
      hudCoords.textContent =
        "X " +
        player.x.toFixed(1) +
        " · Y " +
        player.y.toFixed(1) +
        " · Z " +
        player.z.toFixed(1);
    }
  }

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    updatePhysics(dt);
    renderer.render(scene, camera);
  }

  requestAnimationFrame(animate);
})();
