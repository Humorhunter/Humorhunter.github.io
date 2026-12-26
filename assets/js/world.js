(function () {
  "use strict";

  const canvas = document.getElementById("world-canvas");
  const crosshair = document.getElementById("crosshair");
  const hudLockState = document.getElementById("hud-lock-state");
  const hudCoords = document.getElementById("hud-coords");
  const langToggleBtn = document.getElementById("lang-toggle");
  const interactPromptEl = document.getElementById("interact-prompt");
  const dialogueBoxEl = document.getElementById("dialogue-box");
  const dialogueTextEl = document.getElementById("dialogue-text");
  const fallbackEl = document.getElementById("fallback");
  const audio = window.WorldAudio || null;
  const analytics = window.WorldAnalytics || null;

  // ---------------------------------------------------------------------------
  // Language (CH / EN)
  // ---------------------------------------------------------------------------
  const I18N = {
    ch: {
      lockOn: "ESC 解锁",
      lockOff: "点击锁定",
      noEngine: "未能加载 3D 引擎，请检查本地资源。",
      noWebGL: "当前浏览器不支持 WebGL，无法展示 3D 世界。"
    },
    en: {
      lockOn: "ESC",
      lockOff: "CLICK",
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
    scene.add(new THREE.Mesh(geo, mat));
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

    for (let i = 0; i < 14000; i++) {
      const x = Math.floor(rng() * size);
      const y = Math.floor(rng() * size);
      const v = Math.floor(23 + rng() * 14);
      ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
      ctx.fillRect(x, y, 1, 1);
    }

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
  // Plain with Seamless Cutout for the Descending Bench Unit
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

  addPlainStrip(-PLAIN_HALF, PLAIN_HALF, -PLAIN_HALF, HOLE_MIN_Z);
  addPlainStrip(-PLAIN_HALF, PLAIN_HALF, HOLE_MAX_Z, PLAIN_HALF);
  addPlainStrip(-PLAIN_HALF, HOLE_MIN_X, HOLE_MIN_Z, HOLE_MAX_Z);
  addPlainStrip(HOLE_MAX_X, PLAIN_HALF, HOLE_MIN_Z, HOLE_MAX_Z);

  // Underground elevator shaft walls beneath the cutout
  const SHAFT_DEPTH = 26;
  const shaftWallMat = new THREE.MeshStandardMaterial({
    color: 0x161619,
    roughness: 0.9,
    metalness: 0.08
  });
  const shaftBandMat = new THREE.MeshBasicMaterial({ color: 0x2d2d32 });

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

    for (let y = -2.5; y >= -18; y -= 2.5) {
      const ringNorth = new THREE.Mesh(
        new THREE.BoxGeometry(LIFT_W - 0.04, 0.04, 0.04),
        shaftBandMat
      );
      ringNorth.position.set(LIFT_X, y, HOLE_MIN_Z + 0.02);
      scene.add(ringNorth);

      const ringSouth = ringNorth.clone();
      ringSouth.position.z = HOLE_MAX_Z - 0.02;
      scene.add(ringSouth);

      const ringWest = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.04, LIFT_D - 0.04),
        shaftBandMat
      );
      ringWest.position.set(HOLE_MIN_X + 0.02, y, LIFT_Z);
      scene.add(ringWest);

      const ringEast = ringWest.clone();
      ringEast.position.x = HOLE_MAX_X - 0.02;
      scene.add(ringEast);
    }
  }
  buildShaft();

  // Sliding ceiling panels that seal the overhead shaft opening after stopping
  const ceilingHalfW = LIFT_W / 2;
  const ceilingThickness = 0.36;
  const ceilingBottomMat = new THREE.MeshStandardMaterial({
    color: 0x1b1b1f,
    roughness: 0.9,
    metalness: 0.08
  });

  const ceilingLeft = new THREE.Mesh(
    new THREE.BoxGeometry(ceilingHalfW, ceilingThickness, LIFT_D),
    [
      ceilingBottomMat,
      ceilingBottomMat,
      createWorldAlignedGroundMaterial(HOLE_MIN_X, LIFT_X, HOLE_MIN_Z, HOLE_MAX_Z),
      ceilingBottomMat,
      ceilingBottomMat,
      ceilingBottomMat
    ]
  );
  const ceilingRight = new THREE.Mesh(
    new THREE.BoxGeometry(ceilingHalfW, ceilingThickness, LIFT_D),
    [
      ceilingBottomMat,
      ceilingBottomMat,
      createWorldAlignedGroundMaterial(LIFT_X, HOLE_MAX_X, HOLE_MIN_Z, HOLE_MAX_Z),
      ceilingBottomMat,
      ceilingBottomMat,
      ceilingBottomMat
    ]
  );
  ceilingLeft.position.set(LIFT_X - ceilingHalfW * 1.5, -ceilingThickness / 2, LIFT_Z);
  ceilingRight.position.set(LIFT_X + ceilingHalfW * 1.5, -ceilingThickness / 2, LIFT_Z);
  ceilingLeft.visible = false;
  ceilingRight.visible = false;
  scene.add(ceilingLeft);
  scene.add(ceilingRight);

  function setCeilingProgress(p) {
    const clamped = Math.max(0, Math.min(1, p));
    const visible = clamped > 0.005;
    ceilingLeft.visible = visible;
    ceilingRight.visible = visible;
    const ease = 1 - Math.pow(1 - clamped, 3);
    const retract = (1 - ease) * ceilingHalfW;
    ceilingLeft.position.x = LIFT_X - ceilingHalfW / 2 - retract;
    ceilingRight.position.x = LIFT_X + ceilingHalfW / 2 + retract;
  }

  // Underground illumination (starts off, turns on once ceiling closes)
  const chamberLight = new THREE.PointLight(0xf2f2f6, 0, 18, 1.4);
  chamberLight.position.set(LIFT_X, -3.2, LIFT_Z);
  scene.add(chamberLight);

  const wallPanelLight = new THREE.PointLight(0xffffff, 0, 8, 1.5);
  wallPanelLight.position.set(LIFT_X, -6.1, LIFT_Z + 1.4);
  scene.add(wallPanelLight);

  // ---------------------------------------------------------------------------
  // Descending Ground Unit (Flush & Seamless with Surrounding Plain)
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
  // Exact match to cutout dimensions so there are zero visible seams or gaps
  const slabMesh = new THREE.Mesh(
    new THREE.BoxGeometry(LIFT_W, slabH, LIFT_D),
    [slabSideMat, slabSideMat, slabTopMat, slabSideMat, slabSideMat, slabSideMat]
  );
  slabMesh.position.y = -slabH / 2;
  slabMesh.receiveShadow = true;
  liftGroup.add(slabMesh);

  // ---------------------------------------------------------------------------
  // Monochrome Conversion Helper for GLB Models
  // ---------------------------------------------------------------------------
  function toGrayscaleLuminance(r, g, b) {
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  function convertModelToMonochrome(root) {
    root.traverse(function (obj) {
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;

      if (obj.geometry && obj.geometry.attributes && obj.geometry.attributes.color) {
        const attr = obj.geometry.attributes.color;
        for (let i = 0; i < attr.count; i++) {
          const lum = toGrayscaleLuminance(attr.getX(i), attr.getY(i), attr.getZ(i));
          attr.setXYZ(i, lum, lum, lum);
        }
        attr.needsUpdate = true;
      }

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach(function (mat) {
        if (!mat) return;
        if (mat.color) {
          const lum = toGrayscaleLuminance(mat.color.r, mat.color.g, mat.color.b);
          mat.color.setRGB(lum, lum, lum);
        }
        if (mat.emissive) {
          const elum = toGrayscaleLuminance(mat.emissive.r, mat.emissive.g, mat.emissive.b);
          mat.emissive.setRGB(elum, elum, elum);
        }
        mat.needsUpdate = true;
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Bench & Standing NPC (Loaded from local GLBs)
  // ---------------------------------------------------------------------------
  const NPC_X = -2.8;
  const NPC_Z = -148.0;

  const npcGroup = new THREE.Group();
  npcGroup.position.set(NPC_X, 0, NPC_Z);
  scene.add(npcGroup);

  let npcMixer = null;

  const gltfLoader =
    typeof THREE.GLTFLoader === "function" ? new THREE.GLTFLoader() : null;

  if (gltfLoader) {
    gltfLoader.load(
      "assets/models/station-bench-5f56b4/station-bench-5f56b4.glb",
      function (gltf) {
        const benchModel = gltf.scene;
        benchModel.scale.setScalar(1.32);
        convertModelToMonochrome(benchModel);
        liftGroup.add(benchModel);
      },
      undefined,
      function (err) {
        console.warn("Bench GLB load failed:", err);
      }
    );

    gltfLoader.load(
      "assets/models/tai-chi-elder-base/tai-chi-elder-base.glb",
      function (gltf) {
        const npcModel = gltf.scene;
        npcModel.scale.setScalar(1.41);
        convertModelToMonochrome(npcModel);
        npcGroup.add(npcModel);

        if (gltf.animations && gltf.animations.length > 0) {
          npcMixer = new THREE.AnimationMixer(npcModel);
          const idleClip =
            THREE.AnimationClip.findByName(gltf.animations, "Idle") ||
            gltf.animations[0];
          if (idleClip) {
            npcMixer.clipAction(idleClip).play();
          }
        }
      },
      undefined,
      function (err) {
        console.warn("NPC GLB load failed:", err);
      }
    );
  }

  // ---------------------------------------------------------------------------
  // Underground 3D Wall Elevator Button Panel (Facing Seated Player on South Wall)
  // ---------------------------------------------------------------------------
  const LIFT_TARGET_Y = -7.6;
  const SEAT_EYE_HEIGHT = 1.24;
  const wallPanelGroup = new THREE.Group();
  wallPanelGroup.position.set(LIFT_X, LIFT_TARGET_Y + 1.32, HOLE_MAX_Z - 0.05);
  wallPanelGroup.visible = false;
  scene.add(wallPanelGroup);

  const wallButtonMeshes = [];
  let statsMesh = null;
  let statsCanvas = null;
  let statsTexture = null;

  function drawStatsCanvas(stats) {
    if (!statsCanvas) return;
    const ctx = statsCanvas.getContext("2d");
    const w = statsCanvas.width;
    const h = statsCanvas.height;

    ctx.fillStyle = "#101013";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, w - 4, h - 4);

    const visitsText = stats ? String(stats.visits) : "--";
    const liftsText = stats ? String(stats.elevators) : "--";
    const label =
      currentLang === "en"
        ? "VISITS " + visitsText + "   ·   LIFT " + liftsText
        : "访客 " + visitsText + "   ·   乘梯 " + liftsText;
    ctx.fillStyle = "rgba(245, 245, 247, 0.9)";
    ctx.font = "600 40px ui-monospace, SFMono-Regular, Menlo, 'PingFang SC', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, w / 2, h / 2 + 2);
  }

  function refreshStatsDisplay() {
    if (!statsMesh || !statsTexture) return;
    const stats = analytics ? analytics.getStats() : null;
    drawStatsCanvas(stats);
    statsTexture.needsUpdate = true;
  }

  function drawWallButtonCanvas(canvasEl, floor, isHovered) {
    const ctx = canvasEl.getContext("2d");
    const w = canvasEl.width;
    const h = canvasEl.height;

    ctx.fillStyle = isHovered ? "#2a2a2f" : "#141417";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = isHovered ? "#ffffff" : "rgba(255, 255, 255, 0.34)";
    ctx.lineWidth = isHovered ? 4 : 2;
    ctx.strokeRect(2, 2, w - 4, h - 4);

    // Indicator circle
    ctx.beginPath();
    ctx.arc(46, h / 2, 13, 0, Math.PI * 2);
    if (isHovered && floor.action !== "locked") {
      ctx.fillStyle = "#ffffff";
      ctx.fill();
    } else {
      ctx.strokeStyle =
        floor.action === "locked" ? "rgba(255, 255, 255, 0.32)" : "rgba(255, 255, 255, 0.85)";
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Floor code
    ctx.fillStyle =
      floor.action === "locked" ? "rgba(242, 242, 242, 0.45)" : "#f5f5f7";
    ctx.font = "600 32px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textBaseline = "middle";
    ctx.fillText(floor.code || "--", 82, h / 2 + 1);

    // Floor label in active language
    const label = floor[currentLang] || floor.ch || floor.en || "";
    ctx.font = "500 30px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.fillText(label, 162, h / 2 + 1);
  }

  function buildWallElevatorPanel() {
    while (wallPanelGroup.children.length > 0) {
      wallPanelGroup.remove(wallPanelGroup.children[0]);
    }
    wallButtonMeshes.length = 0;

    const floors =
      Array.isArray(window.ELEVATOR_FLOORS) && window.ELEVATOR_FLOORS.length > 0
        ? window.ELEVATOR_FLOORS
        : [{ code: "00", ch: "回到地面", en: "SURFACE", action: "surface" }];

    const btnW = 0.98;
    const btnH = 0.24;
    const btnStep = 0.32;
    const panelH = Math.max(0.55, floors.length * btnStep + 0.26);

    const backing = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, panelH, 0.05),
      new THREE.MeshStandardMaterial({
        color: 0x0f0f11,
        roughness: 0.7,
        metalness: 0.35
      })
    );
    wallPanelGroup.add(backing);

    const sideMat = new THREE.MeshStandardMaterial({
      color: 0x1a1a1e,
      roughness: 0.65,
      metalness: 0.35
    });

    const startY = ((floors.length - 1) * btnStep) / 2;
    floors.forEach(function (floor, idx) {
      const btnCanvas = document.createElement("canvas");
      btnCanvas.width = 512;
      btnCanvas.height = 128;
      drawWallButtonCanvas(btnCanvas, floor, false);

      const faceTex = new THREE.CanvasTexture(btnCanvas);
      faceTex.encoding = THREE.sRGBEncoding;

      const faceMat = new THREE.MeshStandardMaterial({
        map: faceTex,
        emissive: 0xffffff,
        emissiveMap: faceTex,
        emissiveIntensity: 0.55,
        roughness: 0.5,
        metalness: 0.1
      });

      // Front face is -Z (index 5 in BoxGeometry material array)
      const btnMesh = new THREE.Mesh(
        new THREE.BoxGeometry(btnW, btnH, 0.055),
        [sideMat, sideMat, sideMat, sideMat, sideMat, faceMat]
      );
      btnMesh.position.set(0, startY - idx * btnStep, -0.04);
      btnMesh.userData = {
        floor: floor,
        canvas: btnCanvas,
        texture: faceTex,
        faceMat: faceMat,
        hovered: false,
        flashTimer: 0
      };

      wallPanelGroup.add(btnMesh);
      wallButtonMeshes.push(btnMesh);
    });

    // High-mounted monochrome stats board on the back (North) wall facing +Z
    statsCanvas = document.createElement("canvas");
    statsCanvas.width = 768;
    statsCanvas.height = 192;
    drawStatsCanvas(analytics ? analytics.getStats() : null);
    statsTexture = new THREE.CanvasTexture(statsCanvas);
    statsTexture.encoding = THREE.sRGBEncoding;

    const statsMat = new THREE.MeshStandardMaterial({
      map: statsTexture,
      emissive: 0xffffff,
      emissiveMap: statsTexture,
      emissiveIntensity: 0.72,
      roughness: 0.45,
      metalness: 0.1
    });
    // Front face is +Z (index 4 in BoxGeometry material array)
    statsMesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.56, 0.05),
      [sideMat, sideMat, sideMat, sideMat, statsMat, sideMat]
    );
    statsMesh.position.set(LIFT_X, LIFT_TARGET_Y + 2.85, HOLE_MIN_Z + 0.05);
    statsMesh.visible = false;
    scene.add(statsMesh);

    if (analytics) {
      analytics.subscribeStats(refreshStatsDisplay);
    }
  }
  buildWallElevatorPanel();

  // ---------------------------------------------------------------------------
  // Colliders
  // ---------------------------------------------------------------------------
  const poleColliders = [];
  const boxColliders = [];

  boxColliders.push({
    minX: LIFT_X - 1.05,
    maxX: LIFT_X + 1.05,
    minZ: LIFT_Z - 0.5,
    maxZ: LIFT_Z + 0.5,
    isBench: true
  });

  poleColliders.push({ x: NPC_X, z: NPC_Z, radius: 0.5 });

  // ---------------------------------------------------------------------------
  // Minimalist Streetlamps
  // ---------------------------------------------------------------------------
  const lampHeads = [];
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

  const avenueZ = [-10, -44, -78, -112, -146];
  avenueZ.forEach(function (z) {
    addStreetLamp(-13, z, 0);
    addStreetLamp(13, z, Math.PI);
  });

  // End sentinel lamp lighting the NPC & bench area
  addStreetLamp(0, -155.5, -Math.PI / 2);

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
  // World-Space Projection & NPC Dialogue Pool Polling
  // ---------------------------------------------------------------------------
  const projVec = new THREE.Vector3();

  function projectToScreen(wx, wy, wz) {
    projVec.set(wx, wy, wz);
    projVec.project(camera);
    if (projVec.z < -1 || projVec.z > 1) {
      return { visible: false, x: 0, y: 0 };
    }
    const sx = (projVec.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-projVec.y * 0.5 + 0.5) * window.innerHeight;
    const inView =
      sx >= -60 &&
      sx <= window.innerWidth + 60 &&
      sy >= -60 &&
      sy <= window.innerHeight + 60;
    return { visible: inView, x: sx, y: sy };
  }

  let activeDialogueEntry = null;
  let dialogueIndex = -1;

  function getDialoguePool() {
    return Array.isArray(window.NPC_DIALOGUE_POOL) && window.NPC_DIALOGUE_POOL.length > 0
      ? window.NPC_DIALOGUE_POOL
      : [{ ch: "……", en: "..." }];
  }

  function resolveDialogueText(entry) {
    if (!entry) return "";
    if (typeof entry === "string") return entry;
    return entry[currentLang] || entry.ch || entry.en || "";
  }

  function openNpcDialogue() {
    const pool = getDialoguePool();
    dialogueIndex = Math.floor(Math.random() * pool.length);
    activeDialogueEntry = pool[dialogueIndex];
    dialogueTextEl.textContent = resolveDialogueText(activeDialogueEntry);
    updateWorldAnchoredOverlays();
    if (audio) audio.playDialogueNext();
  }

  function advanceNpcDialogue() {
    if (!activeDialogueEntry) return;
    const pool = getDialoguePool();
    dialogueIndex = (dialogueIndex + 1) % pool.length;
    activeDialogueEntry = pool[dialogueIndex];
    dialogueTextEl.textContent = resolveDialogueText(activeDialogueEntry);
    if (audio) audio.playDialogueNext();
  }

  function closeNpcDialogue() {
    if (activeDialogueEntry && audio) {
      audio.playDialogueClose();
    }
    activeDialogueEntry = null;
    dialogueBoxEl.hidden = true;
  }

  dialogueBoxEl.addEventListener("mousedown", function (e) {
    e.stopPropagation();
  });

  dialogueBoxEl.addEventListener("click", function (e) {
    e.stopPropagation();
    if (activeDialogueEntry) {
      advanceNpcDialogue();
    }
  });

  // ---------------------------------------------------------------------------
  // First-Person Player & State Machine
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

  // mode: "explore" | "seated" | "closing_ceiling" | "elevator_bottom" | "opening_ceiling" | "ascending"
  let mode = "explore";
  let sitElapsed = 0;
  let liftY = 0;
  let ceilingProgress = 0;
  let chamberLightLevel = 0;
  let nearbyTarget = null; // "npc" | "bench" | null
  let hoveredButton = null;
  let isSeatedAtBottom = true;
  let elevatorHumActive = false;
  let seatStartPos = { x: 0, y: EYE_HEIGHT, z: 0, yaw: 0, pitch: 0 };

  const keys = Object.create(null);
  let isLocked = false;
  let isDragging = false;
  let didDragSinceDown = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let pointerNdcX = 0;
  let pointerNdcY = 0;

  const raycaster = new THREE.Raycaster();

  function syncCamera(bobOffset) {
    camera.position.set(player.x, player.y + bobOffset, player.z);
    camera.rotation.y = player.yaw;
    camera.rotation.x = player.pitch;
  }
  syncCamera(0);
  updateLampLights(player.x, player.z);

  function refreshWallButtonLabels() {
    wallButtonMeshes.forEach(function (mesh) {
      const ud = mesh.userData;
      drawWallButtonCanvas(ud.canvas, ud.floor, ud.hovered);
      ud.texture.needsUpdate = true;
    });
  }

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
      dialogueTextEl.textContent = resolveDialogueText(activeDialogueEntry);
    }
    refreshWallButtonLabels();
    refreshStatsDisplay();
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

  function triggerWallButton(btnMesh) {
    if (!btnMesh || !btnMesh.userData || !btnMesh.userData.floor) return;
    const floor = btnMesh.userData.floor;
    if (floor.action === "surface") {
      if (audio) audio.playButtonPress();
      startOpeningCeilingToAscend();
    } else if (floor.action === "navigate" && floor.url) {
      if (audio) audio.playButtonPress();
      window.location.href = floor.url;
    } else {
      if (audio) audio.playButtonLocked();
      btnMesh.userData.flashTimer = 0.25;
    }
  }

  canvas.addEventListener("mousedown", function (e) {
    if (e.button !== 0) return;

    // While locked, left-click interacts with dialogue or aimed wall button
    if (isLocked) {
      if (activeDialogueEntry) {
        advanceNpcDialogue();
      } else if (mode === "elevator_bottom" && hoveredButton) {
        triggerWallButton(hoveredButton);
      }
      return;
    }

    didDragSinceDown = false;
    isDragging = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  });

  window.addEventListener("mouseup", function () {
    isDragging = false;
  });

  canvas.addEventListener("click", function () {
    if (isLocked) return;

    if (activeDialogueEntry && !didDragSinceDown) {
      advanceNpcDialogue();
      return;
    }

    if (mode === "elevator_bottom" && hoveredButton && !didDragSinceDown) {
      triggerWallButton(hoveredButton);
      return;
    }

    if (!didDragSinceDown) {
      requestLock();
    }
  });

  document.addEventListener("pointerlockchange", function () {
    const locked = document.pointerLockElement === canvas;
    isDragging = false;
    setLockedUI(locked);
  });

  document.addEventListener("mousemove", function (e) {
    pointerNdcX = (e.clientX / window.innerWidth) * 2 - 1;
    pointerNdcY = -(e.clientY / window.innerHeight) * 2 + 1;

    let dx = 0;
    let dy = 0;

    if (isLocked) {
      if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
      dx = e.movementX;
      dy = e.movementY;
    } else if (isDragging) {
      dx = e.clientX - lastPointerX;
      dy = e.clientY - lastPointerY;
      if (Math.hypot(dx, dy) > 2) {
        didDragSinceDown = true;
      }
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    } else {
      return;
    }

    player.yaw -= dx * MOUSE_SENSITIVITY;
    player.pitch -= dy * MOUSE_SENSITIVITY;

    if (mode !== "explore" && !(mode === "elevator_bottom" && !isSeatedAtBottom)) {
      // Seated / shaft-transit camera clamp around forward (+Z / PI)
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
    elevatorHumActive = false;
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
    if (audio) {
      audio.setSurfaceMode(false);
      audio.playSit();
    }
  }

  function standUpInChamber() {
    isSeatedAtBottom = false;
    player.x = LIFT_X;
    player.z = LIFT_Z + 1.15;
    player.y = LIFT_TARGET_Y + EYE_HEIGHT;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    player.grounded = true;
    syncCamera(0);
    updateNearbyTarget();
    if (audio) audio.playSit();
  }

  function sitBackDownInChamber() {
    isSeatedAtBottom = true;
    player.x = LIFT_X;
    player.z = LIFT_Z + 0.08;
    player.y = LIFT_TARGET_Y + SEAT_EYE_HEIGHT;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    player.yaw = Math.PI;
    player.pitch = 0.04;
    nearbyTarget = null;
    syncCamera(0);
    if (audio) audio.playSit();
  }

  function startOpeningCeilingToAscend() {
    hoveredButton = null;
    if (crosshair) crosshair.classList.remove("aiming");
    wallPanelGroup.visible = false;
    if (statsMesh) statsMesh.visible = false;
    if (!isSeatedAtBottom) {
      isSeatedAtBottom = true;
      player.x = LIFT_X;
      player.z = LIFT_Z + 0.08;
      player.y = LIFT_TARGET_Y + SEAT_EYE_HEIGHT;
      player.vx = 0;
      player.vy = 0;
      player.vz = 0;
      player.yaw = Math.PI;
      player.pitch = 0.04;
      syncCamera(0);
    }
    mode = "opening_ceiling";
    if (audio) audio.playCeilingSlide(false);
  }

  function handleInteractKey() {
    if (mode === "elevator_bottom") {
      if (isSeatedAtBottom) {
        standUpInChamber();
      } else if (hoveredButton) {
        triggerWallButton(hoveredButton);
      } else if (nearbyTarget === "bench") {
        sitBackDownInChamber();
      }
      return;
    }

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

    const canJump =
      mode === "explore" || (mode === "elevator_bottom" && !isSeatedAtBottom);
    if (e.code === "Space" && canJump && player.grounded) {
      player.vy = JUMP_SPEED;
      player.grounded = false;
      if (audio) audio.playJump();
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

    if (mode === "elevator_bottom" && !isSeatedAtBottom) {
      const margin = PLAYER_RADIUS + 0.06;
      if (player.x > HOLE_MAX_X - margin) player.x = HOLE_MAX_X - margin;
      if (player.x < HOLE_MIN_X + margin) player.x = HOLE_MIN_X + margin;
      if (player.z > HOLE_MAX_Z - margin) player.z = HOLE_MAX_Z - margin;
      if (player.z < HOLE_MIN_Z + margin) player.z = HOLE_MIN_Z + margin;
    }

    for (let i = 0; i < boxColliders.length; i++) {
      const b = boxColliders[i];
      if (b.isBench && isSeatedAtBottom && mode !== "explore") continue;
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
  // World-Space Prompts & NPC Animation
  // ---------------------------------------------------------------------------
  function updateNearbyTarget() {
    if (mode === "elevator_bottom" && !isSeatedAtBottom) {
      const distBench = Math.hypot(player.x - LIFT_X, player.z - LIFT_Z);
      nearbyTarget = !hoveredButton && distBench <= 2.5 ? "bench" : null;
      return;
    }

    if (mode !== "explore") {
      nearbyTarget = null;
      return;
    }
    const distNpc = Math.hypot(player.x - NPC_X, player.z - NPC_Z);
    const distBench = Math.hypot(player.x - LIFT_X, player.z - LIFT_Z);

    if (distNpc <= 3.6 && distBench <= 3.8) {
      nearbyTarget = distNpc <= distBench ? "npc" : "bench";
    } else if (distNpc <= 3.6) {
      nearbyTarget = "npc";
    } else if (distBench <= 3.8) {
      nearbyTarget = "bench";
    } else {
      nearbyTarget = null;
    }
  }

  function updateWorldAnchoredOverlays() {
    const canShowPrompt =
      (mode === "explore" && !activeDialogueEntry && nearbyTarget) ||
      (mode === "elevator_bottom" && !isSeatedAtBottom && nearbyTarget === "bench");

    if (canShowPrompt) {
      const benchY = mode === "elevator_bottom" ? LIFT_TARGET_Y + 1.38 : 1.38;
      const anchor =
        nearbyTarget === "npc"
          ? projectToScreen(NPC_X + 0.24, 1.88, NPC_Z)
          : projectToScreen(LIFT_X, benchY, LIFT_Z);

      if (anchor.visible) {
        interactPromptEl.style.left = anchor.x.toFixed(1) + "px";
        interactPromptEl.style.top = anchor.y.toFixed(1) + "px";
        interactPromptEl.hidden = false;
      } else {
        interactPromptEl.hidden = true;
      }
    } else {
      interactPromptEl.hidden = true;
    }

    if (mode === "explore" && activeDialogueEntry) {
      const anchor = projectToScreen(NPC_X + 0.55, 1.54, NPC_Z);
      if (anchor.visible) {
        dialogueBoxEl.style.left = anchor.x.toFixed(1) + "px";
        dialogueBoxEl.style.top = anchor.y.toFixed(1) + "px";
        dialogueBoxEl.hidden = false;
      } else {
        dialogueBoxEl.hidden = true;
      }
    } else {
      dialogueBoxEl.hidden = true;
    }
  }

  function updateNpcAnimation(dt) {
    if (npcMixer) {
      npcMixer.update(dt);
    }
    const dx = player.x - NPC_X;
    const dz = player.z - NPC_Z;
    const dist = Math.hypot(dx, dz);

    let targetYaw = 0;
    if (dist < 10 && dist > 0.2) {
      targetYaw = Math.max(-0.85, Math.min(0.85, Math.atan2(dx, dz)));
    }
    npcGroup.rotation.y += (targetYaw - npcGroup.rotation.y) * Math.min(1, dt * 3.5);
  }

  // ---------------------------------------------------------------------------
  // 3D Wall Button Crosshair Raycasting
  // ---------------------------------------------------------------------------
  function updateWallButtonAiming(dt) {
    let hitBtn = null;

    if (mode === "elevator_bottom" && wallPanelGroup.visible) {
      raycaster.setFromCamera({ x: 0, y: 0 }, camera);
      let hits = raycaster.intersectObjects(wallButtonMeshes, false);

      if (hits.length === 0 && !isLocked) {
        raycaster.setFromCamera({ x: pointerNdcX, y: pointerNdcY }, camera);
        hits = raycaster.intersectObjects(wallButtonMeshes, false);
      }

      if (hits.length > 0) {
        hitBtn = hits[0].object;
      }
    }

    const prevHovered = hoveredButton;
    hoveredButton = hitBtn;
    if (hitBtn && hitBtn !== prevHovered && audio) {
      audio.playButtonHover();
    }
    if (crosshair) {
      crosshair.classList.toggle("aiming", Boolean(hitBtn));
    }

    wallButtonMeshes.forEach(function (mesh) {
      const ud = mesh.userData;
      const isHovered = mesh === hitBtn;
      if (ud.flashTimer > 0) {
        ud.flashTimer = Math.max(0, ud.flashTimer - dt);
      }

      if (ud.hovered !== isHovered) {
        ud.hovered = isHovered;
        drawWallButtonCanvas(ud.canvas, ud.floor, isHovered);
        ud.texture.needsUpdate = true;
      }

      const targetEmissive =
        ud.flashTimer > 0 ? 1.35 : isHovered ? 1.05 : 0.52;
      ud.faceMat.emissiveIntensity +=
        (targetEmissive - ud.faceMat.emissiveIntensity) * Math.min(1, dt * 12);

      const targetZ = isHovered ? -0.055 : -0.04;
      mesh.position.z += (targetZ - mesh.position.z) * Math.min(1, dt * 14);
    });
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

  function updateHorizontalAndVerticalPhysics(dt, floorBaseY, checkDialogueDist) {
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

    const wasGrounded = player.grounded;
    const targetEyeY = floorBaseY + EYE_HEIGHT;
    player.vy -= GRAVITY * dt;
    player.y += player.vy * dt;
    if (player.y <= targetEyeY) {
      player.y = targetEyeY;
      player.vy = 0;
      player.grounded = true;
      if (!wasGrounded && audio) {
        audio.playLand();
      }
    }

    resolveCollisions();

    if (checkDialogueDist && activeDialogueEntry) {
      const distNpc = Math.hypot(player.x - NPC_X, player.z - NPC_Z);
      if (distNpc > 4.8) {
        closeNpcDialogue();
      }
    }

    const horizSpeed = Math.hypot(player.vx, player.vz);
    let bobOffset = 0;
    if (player.grounded && horizSpeed > 0.4) {
      const prevStep = Math.floor((player.walkPhase + Math.PI * 0.5) / (Math.PI * 2));
      player.walkPhase += dt * (horizSpeed * 1.15);
      const nextStep = Math.floor((player.walkPhase + Math.PI * 0.5) / (Math.PI * 2));
      if (nextStep > prevStep && audio) {
        audio.playFootstep(Boolean(keys.ShiftLeft || keys.ShiftRight));
      }
      bobOffset =
        Math.sin(player.walkPhase) * 0.032 * Math.min(1, horizSpeed / WALK_SPEED);
    }

    syncCamera(bobOffset);
    updateNearbyTarget();
  }

  function updateExplore(dt) {
    updateHorizontalAndVerticalPhysics(dt, 0, true);
  }

  function updateSeated(dt) {
    sitElapsed += dt;

    const seatX = LIFT_X;
    const seatZ = LIFT_Z + 0.08;
    const seatTargetYaw = Math.PI;
    const seatTargetPitch = 0.04;

    if (sitElapsed < 0.65) {
      const k = Math.min(1, sitElapsed / 0.55);
      const ease = 1 - Math.pow(1 - k, 3);
      player.x = seatStartPos.x + (seatX - seatStartPos.x) * ease;
      player.z = seatStartPos.z + (seatZ - seatStartPos.z) * ease;
      player.y = seatStartPos.y + (SEAT_EYE_HEIGHT - seatStartPos.y) * ease;
      player.yaw = lerpAngle(seatStartPos.yaw, seatTargetYaw, ease);
      player.pitch =
        seatStartPos.pitch + (seatTargetPitch - seatStartPos.pitch) * ease;
    } else {
      player.x = seatX;
      player.z = seatZ;
    }

    // Wait 1.0s after sitting, then slowly lower ground unit (with bench, without NPC)
    if (sitElapsed >= 1.0) {
      if (!elevatorHumActive && audio) {
        elevatorHumActive = true;
        audio.setElevatorHum(true);
      }
      const remaining = Math.abs(LIFT_TARGET_Y - liftY);
      const easeFactor = Math.min(1, Math.max(0.28, remaining / 1.5));
      const rampIn = Math.min(1, (sitElapsed - 1.0) / 0.6);
      liftY -= LIFT_SPEED * easeFactor * rampIn * dt;

      if (liftY <= LIFT_TARGET_Y) {
        liftY = LIFT_TARGET_Y;
        liftGroup.position.y = liftY;
        player.y = liftY + SEAT_EYE_HEIGHT;
        syncCamera(0);
        mode = "closing_ceiling";
        if (audio) {
          elevatorHumActive = false;
          audio.setElevatorHum(false);
          audio.playCeilingSlide(true);
        }
        return;
      }
    }

    liftGroup.position.y = liftY;
    if (sitElapsed >= 0.65) {
      player.y = liftY + SEAT_EYE_HEIGHT;
    }
    syncCamera(0);
  }

  function updateClosingCeiling(dt) {
    ceilingProgress = Math.min(1, ceilingProgress + dt * 1.25);
    setCeilingProgress(ceilingProgress);

    if (ceilingProgress >= 1) {
      isSeatedAtBottom = true;
      wallPanelGroup.visible = true;
      if (statsMesh) {
        refreshStatsDisplay();
        statsMesh.visible = true;
      }
      mode = "elevator_bottom";
      if (analytics) {
        analytics.trackElevator();
      }
      if (audio) {
        audio.playCeilingLock();
        audio.playLightsOn();
      }
    }
    syncCamera(0);
  }

  function updateElevatorBottom(dt) {
    chamberLightLevel = Math.min(1, chamberLightLevel + dt * 1.6);
    chamberLight.intensity = chamberLightLevel * 2.4;
    wallPanelLight.intensity = chamberLightLevel * 1.15;
    if (isSeatedAtBottom) {
      syncCamera(0);
    } else {
      updateHorizontalAndVerticalPhysics(dt, LIFT_TARGET_Y, false);
    }
  }

  function updateOpeningCeiling(dt) {
    chamberLightLevel = Math.max(0, chamberLightLevel - dt * 2.4);
    chamberLight.intensity = chamberLightLevel * 2.4;
    wallPanelLight.intensity = chamberLightLevel * 1.15;

    ceilingProgress = Math.max(0, ceilingProgress - dt * 1.45);
    setCeilingProgress(ceilingProgress);

    if (ceilingProgress <= 0) {
      mode = "ascending";
      if (audio) audio.setElevatorHum(true);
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
      if (audio) {
        audio.setElevatorHum(false);
        audio.setSurfaceMode(true);
      }
      syncCamera(0);
      updateNearbyTarget();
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
    } else if (mode === "closing_ceiling") {
      updateClosingCeiling(dt);
    } else if (mode === "elevator_bottom") {
      updateElevatorBottom(dt);
    } else if (mode === "opening_ceiling") {
      updateOpeningCeiling(dt);
    } else if (mode === "ascending") {
      updateAscending(dt);
    }

    updateNpcAnimation(dt);
    updateLampLights(player.x, player.z);
    updateWallButtonAiming(dt);
    updateWorldAnchoredOverlays();
    if (audio) audio.update(dt);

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
