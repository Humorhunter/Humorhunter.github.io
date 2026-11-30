(function () {
  "use strict";

  const canvas = document.getElementById("world-canvas");
  const crosshair = document.getElementById("crosshair");
  const hudLockState = document.getElementById("hud-lock-state");
  const hudCoords = document.getElementById("hud-coords");
  const langToggleBtn = document.getElementById("lang-toggle");
  const interactPromptEl = document.getElementById("interact-prompt");
  const interactLabelEl = document.getElementById("interact-label");
  const dialogueBoxEl = document.getElementById("dialogue-box");
  const dialogueSpeakerEl = document.getElementById("dialogue-speaker");
  const dialogueTextEl = document.getElementById("dialogue-text");
  const dialogueHintEl = document.getElementById("dialogue-hint");
  const elevatorMenuEl = document.getElementById("elevator-menu");
  const elevatorTitleEl = document.getElementById("elevator-title");
  const elevatorStatusEl = document.getElementById("elevator-status");
  const elevatorButtonsEl = document.getElementById("elevator-buttons");
  const elevatorNoteEl = document.getElementById("elevator-note");
  const fallbackEl = document.getElementById("fallback");

  // ---------------------------------------------------------------------------
  // Language (CH / EN)
  // ---------------------------------------------------------------------------
  const I18N = {
    ch: {
      lockOn: "ESC 解锁",
      lockOff: "点击锁定",
      talk: "对话",
      sit: "坐下",
      speaker: "守望者",
      dialogueClose: "[E] 关闭",
      elevatorTitle: "梯控 // PANEL",
      elevatorStatus: "地下",
      lockedNote: "该楼层暂未开放",
      noEngine: "未能加载 3D 引擎，请检查本地资源。",
      noWebGL: "当前浏览器不支持 WebGL，无法展示 3D 世界。"
    },
    en: {
      lockOn: "ESC",
      lockOff: "CLICK",
      talk: "TALK",
      sit: "SIT",
      speaker: "WATCHER",
      dialogueClose: "[E] CLOSE",
      elevatorTitle: "LIFT // PANEL",
      elevatorStatus: "SUB-LEVEL",
      lockedNote: "THIS SECTOR IS LOCKED",
      noEngine: "Failed to load 3D engine.",
      noWebGL: "WebGL is not supported in this browser."
    }
  };

  let currentLang = localStorage.getItem("hh_lang") === "en" ? "en" : "ch";
  function t(key) {
    return (I18N[currentLang] && I18N[currentLang][key]) || I18N.ch[key] || "";
  }

  function showFallback(message) {
    if (fallbackEl) {
      fallbackEl.textContent = message;
      fallbackEl.hidden = false;
    }
  }

  if (typeof THREE === "undefined") {
    showFallback(t("noEngine"));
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
    showFallback(t("noWebGL"));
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
  function createGroundCanvas() {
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
    return c;
  }

  const groundCanvas = createGroundCanvas();
  const TILE_WORLD_SIZE = 5.0;
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  function createWorldAlignedGroundMaterial(minX, maxX, minZ, maxZ) {
    const tex = new THREE.CanvasTexture(groundCanvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    const repX = (maxX - minX) / TILE_WORLD_SIZE;
    const repZ = (maxZ - minZ) / TILE_WORLD_SIZE;
    tex.repeat.set(repX, repZ);
    // World-aligned offset (shifted by 0.5 tile so x=0 sits centered on a tile)
    tex.offset.set(minX / TILE_WORLD_SIZE + 0.5, -maxZ / TILE_WORLD_SIZE + 0.5);
    tex.anisotropy = maxAniso;
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.94,
      metalness: 0.04
    });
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

    for (let x = 0; x < w; x += 16) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
      ctx.fillRect(x, 0, 2, h);
    }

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
  // Plain with Shaft Cutout for the Descending Bench Unit
  // ---------------------------------------------------------------------------
  const PLAIN_HALF = 800;
  const LIFT_X = 2.6;
  const LIFT_Z = -148.0;
  const LIFT_W = 5.4;
  const LIFT_D = 5.4;
  const HOLE_MIN_X = LIFT_X - LIFT_W / 2;
  const HOLE_MAX_X = LIFT_X + LIFT_W / 2;
  const HOLE_MIN_Z = LIFT_Z - LIFT_D / 2;
  const HOLE_MAX_Z = LIFT_Z + LIFT_D / 2;

  function addPlainStrip(minX, maxX, minZ, maxZ) {
    const w = maxX - minX;
    const d = maxZ - minZ;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      createWorldAlignedGroundMaterial(minX, maxX, minZ, maxZ)
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  addPlainStrip(-PLAIN_HALF, PLAIN_HALF, -PLAIN_HALF, HOLE_MIN_Z); // North
  addPlainStrip(-PLAIN_HALF, PLAIN_HALF, HOLE_MAX_Z, PLAIN_HALF);  // South
  addPlainStrip(-PLAIN_HALF, HOLE_MIN_X, HOLE_MIN_Z, HOLE_MAX_Z);  // West
  addPlainStrip(HOLE_MAX_X, PLAIN_HALF, HOLE_MIN_Z, HOLE_MAX_Z);   // East

  // Underground elevator shaft walls beneath the cutout
  const SHAFT_DEPTH = 26;
  const shaftWallMat = new THREE.MeshStandardMaterial({
    color: 0x141416,
    roughness: 0.92,
    metalness: 0.06
  });
  const shaftBandMat = new THREE.MeshBasicMaterial({ color: 0x2e2e33 });

  function buildShaft() {
    const wallThickness = 0.3;
    const specs = [
      { x: LIFT_X, z: HOLE_MIN_Z - wallThickness / 2, w: LIFT_W + wallThickness * 2, d: wallThickness },
      { x: LIFT_X, z: HOLE_MAX_Z + wallThickness / 2, w: LIFT_W + wallThickness * 2, d: wallThickness },
      { x: HOLE_MIN_X - wallThickness / 2, z: LIFT_Z, w: wallThickness, d: LIFT_D },
      { x: HOLE_MAX_X + wallThickness / 2, z: LIFT_Z, w: wallThickness, d: LIFT_D }
    ];
    specs.forEach(function (s) {
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(s.w, SHAFT_DEPTH, s.d),
        shaftWallMat
      );
      wall.position.set(s.x, -SHAFT_DEPTH / 2 - 0.01, s.z);
      wall.receiveShadow = true;
      scene.add(wall);
    });

    // Subtle monochrome horizontal ring markers inside the shaft for depth cue
    for (let y = -2.5; y >= -18; y -= 2.5) {
      const ringNorth = new THREE.Mesh(
        new THREE.BoxGeometry(LIFT_W - 0.04, 0.05, 0.04),
        shaftBandMat
      );
      ringNorth.position.set(LIFT_X, y, HOLE_MIN_Z + 0.02);
      scene.add(ringNorth);

      const ringSouth = ringNorth.clone();
      ringSouth.position.z = HOLE_MAX_Z - 0.02;
      scene.add(ringSouth);

      const ringWest = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.05, LIFT_D - 0.04),
        shaftBandMat
      );
      ringWest.position.set(HOLE_MIN_X + 0.02, y, LIFT_Z);
      scene.add(ringWest);

      const ringEast = ringWest.clone();
      ringEast.position.x = HOLE_MAX_X - 0.02;
      scene.add(ringEast);
    }

    const shaftLight = new THREE.PointLight(0xd8dce4, 0.85, 22, 1.5);
    shaftLight.position.set(LIFT_X, -4.5, LIFT_Z);
    scene.add(shaftLight);
  }
  buildShaft();

  // ---------------------------------------------------------------------------
  // Descending Ground Unit + Bench
  // ---------------------------------------------------------------------------
  const liftGroup = new THREE.Group();
  liftGroup.position.set(LIFT_X, 0, LIFT_Z);
  scene.add(liftGroup);

  const slabH = 0.36;
  const slabTopMat = createWorldAlignedGroundMaterial(
    HOLE_MIN_X,
    HOLE_MAX_X,
    HOLE_MIN_Z,
    HOLE_MAX_Z
  );
  const slabSideMat = new THREE.MeshStandardMaterial({
    color: 0x161618,
    roughness: 0.9,
    metalness: 0.1
  });
  const slabMesh = new THREE.Mesh(
    new THREE.BoxGeometry(LIFT_W - 0.06, slabH, LIFT_D - 0.06),
    [slabSideMat, slabSideMat, slabTopMat, slabSideMat, slabSideMat, slabSideMat]
  );
  slabMesh.position.y = -slabH / 2;
  slabMesh.receiveShadow = true;
  liftGroup.add(slabMesh);

  // Subtle recessed rim frame on the lift slab so the platform reads intentionally
  const seamMat = new THREE.MeshBasicMaterial({ color: 0x2c2c30 });
  const seamN = new THREE.Mesh(new THREE.BoxGeometry(LIFT_W - 0.06, 0.01, 0.04), seamMat);
  seamN.position.set(0, 0.005, -(LIFT_D - 0.1) / 2);
  liftGroup.add(seamN);
  const seamS = seamN.clone();
  seamS.position.z = (LIFT_D - 0.1) / 2;
  liftGroup.add(seamS);
  const seamW = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.01, LIFT_D - 0.06), seamMat);
  seamW.position.set(-(LIFT_W - 0.1) / 2, 0.005, 0);
  liftGroup.add(seamW);
  const seamE = seamW.clone();
  seamE.position.x = (LIFT_W - 0.1) / 2;
  liftGroup.add(seamE);

  // Minimalist monochrome bench mounted on the descending ground unit
  function buildBench() {
    const bench = new THREE.Group();
    const legMat = new THREE.MeshStandardMaterial({
      color: 0x151517,
      roughness: 0.65,
      metalness: 0.45
    });
    const slatMat = new THREE.MeshStandardMaterial({
      color: 0x3b3b40,
      roughness: 0.8,
      metalness: 0.12
    });

    const legX = 0.88;
    [-legX, legX].forEach(function (lx) {
      const frontLeg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.08), legMat);
      frontLeg.position.set(lx, 0.22, 0.22);
      frontLeg.castShadow = true;
      frontLeg.receiveShadow = true;
      bench.add(frontLeg);

      const backLeg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.86, 0.08), legMat);
      backLeg.position.set(lx, 0.43, -0.22);
      backLeg.castShadow = true;
      backLeg.receiveShadow = true;
      bench.add(backLeg);

      const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.52), legMat);
      crossBar.position.set(lx, 0.4, 0);
      crossBar.castShadow = true;
      bench.add(crossBar);
    });

    // Three seat slats
    [-0.16, 0, 0.16].forEach(function (sz) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.055, 0.13), slatMat);
      slat.position.set(0, 0.465, sz);
      slat.castShadow = true;
      slat.receiveShadow = true;
      bench.add(slat);
    });

    // Two backrest slats
    [0.66, 0.81].forEach(function (by) {
      const backSlat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.05), slatMat);
      backSlat.position.set(0, by, -0.2);
      backSlat.castShadow = true;
      backSlat.receiveShadow = true;
      bench.add(backSlat);
    });

    liftGroup.add(bench);
  }
  buildBench();

  // ---------------------------------------------------------------------------
  // Colliders
  // ---------------------------------------------------------------------------
  const poleColliders = []; // { x, z, radius }
  const boxColliders = [];  // { minX, maxX, minZ, maxZ, activeFn? }

  boxColliders.push({
    minX: LIFT_X - 1.15,
    maxX: LIFT_X + 1.15,
    minZ: LIFT_Z - 0.34,
    maxZ: LIFT_Z + 0.34,
    isBench: true
  });

  // ---------------------------------------------------------------------------
  // Standing NPC (Outside the descending ground unit, remains on main plain)
  // ---------------------------------------------------------------------------
  const NPC_X = -2.8;
  const NPC_Z = -148.0;

  const npcGroup = new THREE.Group();
  npcGroup.position.set(NPC_X, 0, NPC_Z);
  scene.add(npcGroup);

  const npcHeadGroup = new THREE.Group();
  npcHeadGroup.position.set(0, 1.56, 0);
  npcGroup.add(npcHeadGroup);

  const npcBodyGroup = new THREE.Group();
  npcGroup.add(npcBodyGroup);

  (function buildNpc() {
    const coatMat = new THREE.MeshStandardMaterial({
      color: 0x252529,
      roughness: 0.88,
      metalness: 0.08
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x131315,
      roughness: 0.8,
      metalness: 0.15
    });
    const paleMat = new THREE.MeshStandardMaterial({
      color: 0xb8b8be,
      roughness: 0.72,
      metalness: 0.05
    });

    // Legs / boots
    [-0.1, 0.1].forEach(function (lx) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.76, 10), darkMat);
      leg.position.set(lx, 0.38, 0);
      leg.castShadow = true;
      npcBodyGroup.add(leg);
    });

    // Long monochrome coat torso
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.88, 12), coatMat);
    torso.position.set(0, 1.04, 0);
    torso.castShadow = true;
    torso.receiveShadow = true;
    npcBodyGroup.add(torso);

    // Subtle pale collar
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.09, 12), paleMat);
    collar.position.set(0, 1.46, 0);
    npcBodyGroup.add(collar);

    // Arms hanging calmly at sides
    [-0.24, 0.24].forEach(function (ax) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.62, 8), coatMat);
      arm.position.set(ax, 1.12, 0);
      arm.rotation.z = ax < 0 ? 0.06 : -0.06;
      arm.castShadow = true;
      npcBodyGroup.add(arm);
    });

    // Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 14), paleMat);
    head.position.set(0, 0.08, 0);
    head.castShadow = true;
    npcHeadGroup.add(head);
  })();

  poleColliders.push({ x: NPC_X, z: NPC_Z, radius: 0.5 });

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

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.24, 0.35, 10),
      poleMat
    );
    plinth.position.y = 0.175;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    const poleHeight = 7.6;
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.095, poleHeight, 10),
      poleMat
    );
    pole.position.y = poleHeight / 2;
    pole.castShadow = true;
    pole.receiveShadow = true;
    group.add(pole);

    const armLen = 1.65;
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(armLen, 0.07, 0.07),
      poleMat
    );
    arm.position.set(armLen / 2 - 0.04, poleHeight - 0.08, 0);
    arm.castShadow = true;
    group.add(arm);

    const headX = armLen - 0.15;
    const headY = poleHeight - 0.14;
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.1, 0.24),
      poleMat
    );
    housing.position.set(headX, headY + 0.02, 0);
    housing.castShadow = true;
    group.add(housing);

    const bulb = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.03, 0.16),
      bulbMat
    );
    bulb.position.set(headX, headY - 0.04, 0);
    group.add(bulb);

    const sprite = new THREE.Sprite(haloMat);
    sprite.position.set(headX, headY - 0.08, 0);
    sprite.scale.set(3.8, 3.8, 1);
    group.add(sprite);

    const pool = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(headX, 0.02, 0);
    group.add(pool);

    scene.add(group);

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

  // End sentinel lamp shining onto the NPC & bench area
  addStreetLamp(0, -155.5, -Math.PI / 2);

  // Solitary outlier streetlamps on the wider plain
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

    const frontCount = 24;
    for (let i = 0; i < frontCount; i++) {
      const x = (rng() - 0.5) * 380;
      const z = -205 - rng() * 195;
      if (Math.abs(x) < 22 && z > -255) continue;
      const w = 12 + rng() * 18;
      const d = 12 + rng() * 18;
      const h = 55 + rng() * 105;
      addTower(x, z, w, d, h, Math.floor(rng() * 4), rng() > 0.35);
    }

    const ringCount = 50;
    for (let i = 0; i < ringCount; i++) {
      const angle = (i / ringCount) * Math.PI * 2 + (rng() - 0.5) * 0.1;
      const radius = 195 + rng() * 200;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (z < -180 && Math.abs(x) < 26 && radius < 260) continue;
      const w = 10 + rng() * 20;
      const d = 10 + rng() * 20;
      const h = 45 + rng() * 110;
      addTower(x, z, w, d, h, Math.floor(rng() * 4), rng() > 0.5);
    }
  }
  buildSkyline();

  // ---------------------------------------------------------------------------
  // Dialogue & Elevator Menu Rendering
  // ---------------------------------------------------------------------------
  let activeDialogueEntry = null;
  let lastDialogueIndex = -1;

  function resolveDialogueText(entry) {
    if (!entry) return "";
    if (typeof entry === "string") return entry;
    return entry[currentLang] || entry.ch || entry.en || "";
  }

  function openNpcDialogue() {
    const pool = Array.isArray(window.NPC_DIALOGUE_POOL) && window.NPC_DIALOGUE_POOL.length > 0
      ? window.NPC_DIALOGUE_POOL
      : [{ ch: "……", en: "..." }];

    let idx = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && idx === lastDialogueIndex) {
      idx = (idx + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length;
    }
    lastDialogueIndex = idx;
    activeDialogueEntry = pool[idx];

    dialogueSpeakerEl.textContent = t("speaker");
    dialogueTextEl.textContent = resolveDialogueText(activeDialogueEntry);
    dialogueHintEl.textContent = t("dialogueClose");
    dialogueBoxEl.hidden = false;
  }

  function closeNpcDialogue() {
    activeDialogueEntry = null;
    dialogueBoxEl.hidden = true;
  }

  function renderElevatorMenu() {
    const floors = Array.isArray(window.ELEVATOR_FLOORS) && window.ELEVATOR_FLOORS.length > 0
      ? window.ELEVATOR_FLOORS
      : [{ code: "00", ch: "回到平原", en: "RETURN TO PLAIN", action: "surface" }];

    elevatorTitleEl.textContent = t("elevatorTitle");
    elevatorStatusEl.textContent = t("elevatorStatus");
    elevatorNoteEl.textContent = "";
    elevatorButtonsEl.innerHTML = "";

    floors.forEach(function (floor) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "elevator-btn" + (floor.action === "locked" ? " is-locked" : "");

      const lamp = document.createElement("span");
      lamp.className = "elevator-lamp";

      const code = document.createElement("span");
      code.className = "elevator-code";
      code.textContent = floor.code || "--";

      const label = document.createElement("span");
      label.className = "elevator-label";
      label.textContent = floor[currentLang] || floor.ch || floor.en || "";

      btn.appendChild(lamp);
      btn.appendChild(code);
      btn.appendChild(label);

      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        if (floor.action === "surface") {
          startAscendingToSurface();
        } else if (floor.action === "navigate" && floor.url) {
          window.location.href = floor.url;
        } else {
          elevatorNoteEl.textContent = t("lockedNote");
        }
      });

      elevatorButtonsEl.appendChild(btn);
    });
  }

  // ---------------------------------------------------------------------------
  // First-Person Player & Bench/Lift State
  // ---------------------------------------------------------------------------
  const EYE_HEIGHT = 1.7;
  const SEAT_EYE_HEIGHT = 1.18;
  const PLAYER_RADIUS = 0.45;
  const WORLD_BOUND = 350;
  const WALK_SPEED = 8.5;
  const SPRINT_SPEED = 13.5;
  const JUMP_SPEED = 8.4;
  const GRAVITY = 24.0;
  const MOUSE_SENSITIVITY = 0.0021;
  const MAX_PITCH = (85 * Math.PI) / 180;
  const LIFT_TARGET_Y = -7.6;
  const LIFT_SPEED = 1.7;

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

  // mode: "explore" | "seated" | "elevator_menu" | "ascending"
  let mode = "explore";
  let sitElapsed = 0;
  let liftY = 0;
  let nearbyTarget = null; // "npc" | "bench" | null
  let seatStartPos = { x: 0, y: EYE_HEIGHT, z: 0, yaw: 0, pitch: 0 };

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

  function refreshLanguageUI() {
    document.documentElement.lang = currentLang === "en" ? "en" : "zh-CN";
    if (langToggleBtn) {
      const spans = langToggleBtn.querySelectorAll("[data-lang]");
      spans.forEach(function (el) {
        el.classList.toggle("active", el.getAttribute("data-lang") === currentLang);
      });
    }
    if (hudLockState) {
      hudLockState.textContent = isLocked ? t("lockOn") : t("lockOff");
    }
    if (activeDialogueEntry) {
      dialogueSpeakerEl.textContent = t("speaker");
      dialogueTextEl.textContent = resolveDialogueText(activeDialogueEntry);
      dialogueHintEl.textContent = t("dialogueClose");
    }
    if (mode === "elevator_menu") {
      renderElevatorMenu();
    }
    updateInteractionPrompt();
  }

  if (langToggleBtn) {
    langToggleBtn.addEventListener("mousedown", function (e) {
      e.stopPropagation();
    });
    langToggleBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      currentLang = currentLang === "ch" ? "en" : "ch";
      localStorage.setItem("hh_lang", currentLang);
      refreshLanguageUI();
    });
  }

  function setLockedUI(locked) {
    isLocked = locked;
    if (crosshair) {
      crosshair.classList.toggle("locked", locked);
    }
    if (hudLockState) {
      hudLockState.textContent = locked ? t("lockOn") : t("lockOff");
    }
  }
  refreshLanguageUI();

  function requestLock() {
    if (mode === "elevator_menu") return;
    if (!canvas.requestPointerLock) return;
    try {
      const maybePromise = canvas.requestPointerLock();
      if (maybePromise && typeof maybePromise.catch === "function") {
        maybePromise.catch(function () {});
      }
    } catch (err) {
      // Drag-look fallback remains active
    }
  }

  canvas.addEventListener("mousedown", function (e) {
    if (mode === "elevator_menu") return;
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
    if (!isLocked && mode !== "elevator_menu") {
      requestLock();
    }
  });

  document.addEventListener("pointerlockchange", function () {
    const locked = document.pointerLockElement === canvas;
    isDragging = false;
    setLockedUI(locked);
  });

  document.addEventListener("mousemove", function (e) {
    if (mode === "elevator_menu") return;
    let dx = 0;
    let dy = 0;

    if (isLocked) {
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

    if (mode === "seated" || mode === "ascending") {
      // Allow looking around while seated on the bench, centered on forward (+Z / 180deg or -Z)
      const baseYaw = Math.PI;
      let rel = player.yaw - baseYaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      const maxSeatYaw = (75 * Math.PI) / 180;
      rel = Math.max(-maxSeatYaw, Math.min(maxSeatYaw, rel));
      player.yaw = baseYaw + rel;
    }

    if (player.pitch > MAX_PITCH) player.pitch = MAX_PITCH;
    if (player.pitch < -MAX_PITCH) player.pitch = -MAX_PITCH;
  });

  function startSittingOnBench() {
    closeNpcDialogue();
    mode = "seated";
    sitElapsed = 0;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    seatStartPos = {
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      pitch: player.pitch
    };
    interactPromptEl.hidden = true;
  }

  function startAscendingToSurface() {
    elevatorMenuEl.hidden = true;
    mode = "ascending";
  }

  function handleInteractKey() {
    if (mode !== "explore") return;

    if (activeDialogueEntry) {
      closeNpcDialogue();
      return;
    }

    if (nearbyTarget === "npc") {
      openNpcDialogue();
    } else if (nearbyTarget === "bench") {
      startSittingOnBench();
    }
  }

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

    if (e.code === "KeyE" && !e.repeat) {
      handleInteractKey();
    }

    if (e.code === "Escape" && activeDialogueEntry) {
      closeNpcDialogue();
    }

    if (e.code === "Space" && mode === "explore" && player.grounded) {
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
    if (player.x > WORLD_BOUND) player.x = WORLD_BOUND;
    if (player.x < -WORLD_BOUND) player.x = -WORLD_BOUND;
    if (player.z > WORLD_BOUND) player.z = WORLD_BOUND;
    if (player.z < -WORLD_BOUND) player.z = -WORLD_BOUND;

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
  // Proximity Detection & NPC Idle Animation
  // ---------------------------------------------------------------------------
  function updateInteractionPrompt() {
    if (mode !== "explore" || activeDialogueEntry) {
      interactPromptEl.hidden = true;
      return;
    }

    const distNpc = Math.hypot(player.x - NPC_X, player.z - NPC_Z);
    const distBench = Math.hypot(player.x - LIFT_X, player.z - LIFT_Z);

    let target = null;
    if (distNpc <= 3.6 && distBench <= 3.8) {
      target = distNpc <= distBench ? "npc" : "bench";
    } else if (distNpc <= 3.6) {
      target = "npc";
    } else if (distBench <= 3.8) {
      target = "bench";
    }

    nearbyTarget = target;
    if (target === "npc") {
      interactLabelEl.textContent = t("talk");
      interactPromptEl.hidden = false;
    } else if (target === "bench") {
      interactLabelEl.textContent = t("sit");
      interactPromptEl.hidden = false;
    } else {
      interactPromptEl.hidden = true;
    }
  }

  function updateNpcAnimation(timeSec, dt) {
    npcBodyGroup.position.y = Math.sin(timeSec * 1.7) * 0.008;

    const dx = player.x - NPC_X;
    const dz = player.z - NPC_Z;
    const dist = Math.hypot(dx, dz);

    // Subtly turn head toward player when nearby
    let targetHeadYaw = 0;
    if (dist < 10 && dist > 0.2) {
      const worldAngle = Math.atan2(dx, dz);
      targetHeadYaw = Math.max(-0.8, Math.min(0.8, worldAngle));
    }
    npcHeadGroup.rotation.y += (targetHeadYaw - npcHeadGroup.rotation.y) * Math.min(1, dt * 4.5);
  }

  // ---------------------------------------------------------------------------
  // Simulation Loop
  // ---------------------------------------------------------------------------
  let lastTime = performance.now();

  function lerpAngle(a, b, tVal) {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * tVal;
  }

  function updateExplore(dt) {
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

    player.vy -= GRAVITY * dt;
    player.y += player.vy * dt;
    if (player.y <= EYE_HEIGHT) {
      player.y = EYE_HEIGHT;
      player.vy = 0;
      player.grounded = true;
    }

    resolveCollisions();

    if (activeDialogueEntry) {
      const distNpc = Math.hypot(player.x - NPC_X, player.z - NPC_Z);
      if (distNpc > 4.8) {
        closeNpcDialogue();
      }
    }

    const horizSpeed = Math.hypot(player.vx, player.vz);
    let bobOffset = 0;
    if (player.grounded && horizSpeed > 0.4) {
      player.walkPhase += dt * (horizSpeed * 1.15);
      bobOffset = Math.sin(player.walkPhase) * 0.032 * Math.min(1, horizSpeed / WALK_SPEED);
    }

    syncCamera(bobOffset);
    updateInteractionPrompt();
  }

  function updateSeated(dt) {
    sitElapsed += dt;

    // Smoothly settle onto the bench seat over the first 0.55s
    const seatX = LIFT_X;
    const seatZ = LIFT_Z + 0.08;
    const seatTargetYaw = Math.PI; // Facing +Z back down the lit avenue
    const seatTargetPitch = 0.04;

    if (sitElapsed < 0.65) {
      const k = Math.min(1, sitElapsed / 0.55);
      const ease = 1 - Math.pow(1 - k, 3);
      player.x = seatStartPos.x + (seatX - seatStartPos.x) * ease;
      player.z = seatStartPos.z + (seatZ - seatStartPos.z) * ease;
      player.y = seatStartPos.y + (SEAT_EYE_HEIGHT - seatStartPos.y) * ease;
      player.yaw = lerpAngle(seatStartPos.yaw, seatTargetYaw, ease);
      player.pitch = seatStartPos.pitch + (seatTargetPitch - seatStartPos.pitch) * ease;
    } else {
      player.x = seatX;
      player.z = seatZ;
    }

    // Wait 1.0s after sitting, then slowly lower the ground unit (carrying the bench, not the NPC)
    if (sitElapsed >= 1.0) {
      const remaining = Math.abs(LIFT_TARGET_Y - liftY);
      const easeFactor = Math.min(1, Math.max(0.25, remaining / 1.5));
      const rampIn = Math.min(1, (sitElapsed - 1.0) / 0.6);
      liftY -= LIFT_SPEED * easeFactor * rampIn * dt;

      if (liftY <= LIFT_TARGET_Y) {
        liftY = LIFT_TARGET_Y;
        liftGroup.position.y = liftY;
        player.y = liftY + SEAT_EYE_HEIGHT;
        syncCamera(0);

        mode = "elevator_menu";
        if (document.pointerLockElement === canvas && document.exitPointerLock) {
          document.exitPointerLock();
        }
        renderElevatorMenu();
        elevatorMenuEl.hidden = false;
        return;
      }
    }

    liftGroup.position.y = liftY;
    if (sitElapsed >= 0.65) {
      player.y = liftY + SEAT_EYE_HEIGHT;
    }
    syncCamera(0);
  }

  function updateAscending(dt) {
    const remaining = Math.abs(0 - liftY);
    const easeFactor = Math.min(1, Math.max(0.3, remaining / 1.5));
    liftY += LIFT_SPEED * 1.35 * easeFactor * dt;

    if (liftY >= 0) {
      liftY = 0;
      liftGroup.position.y = 0;
      player.x = LIFT_X;
      player.z = LIFT_Z + 1.6;
      player.y = EYE_HEIGHT;
      player.grounded = true;
      mode = "explore";
      syncCamera(0);
      updateInteractionPrompt();
      return;
    }

    liftGroup.position.y = liftY;
    player.y = liftY + SEAT_EYE_HEIGHT;
    syncCamera(0);
  }

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    if (mode === "explore") {
      updateExplore(dt);
    } else if (mode === "seated") {
      updateSeated(dt);
    } else if (mode === "ascending") {
      updateAscending(dt);
    }

    updateNpcAnimation(now / 1000, dt);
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

    renderer.render(scene, camera);
  }

  requestAnimationFrame(animate);
})();
