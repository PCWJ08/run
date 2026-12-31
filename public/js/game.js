(() => {
  "use strict";
  const ASSET_CONFIG = Object.freeze({
    root: "glb/",
    // 文件名一律小写 kebab-case：线上托管区分大小写而 Windows 本地不区分，
    // 混用大小写会出现「本地跑通、线上 404」。
    player: { dir: "player/", model: "player.glb", files: ["player.glb", "neutral-idle.glb", "strut-walking.glb", "run-jump.glb", "joyful-jump.glb", "ninja-run.glb", "orc-idle.glb", "drunk-run.glb", "death.glb", "hit.glb", "hook-punch.glb", "punch-combo.glb", "roundhouse-kick.glb", "hair.glb"], deferred: ["parts.glb"] },
    boss: { dir: "boss/", model: "boss.glb", files: ["boss.glb", "idle.glb", "cycle-sprint.glb", "goofy-running.glb"], deferred: true }
  });
  const ACTION_SPECS = Object.freeze({
    player: {
      idle: { keys: ["neutralidle", "idle"], pick: "longest" },
      walk: { keys: ["strutwalking", "walk"], pick: "shortest" },
      jump: { keys: ["runjump", "jump"], pick: "longest" },
      joyful: { keys: ["joyfuljump", "joyful"], pick: "longest" },
      ninja: { keys: ["ninjarun", "ninja"], pick: "longest" },
      orc: { keys: ["orcidle", "orc"], pick: "longest" },
      drunk: { keys: ["drunkrun", "drunk"], pick: "longest" },
      fall: { keys: ["death", "fall"], pick: "longest" },
      hit: { keys: ["hit"], pick: "longest" },
      hookPunch: { keys: ["hookpunch"], pick: "longest" },
      punchCombo: { keys: ["punchcombo"], pick: "longest" },
      roundhouseKick: { keys: ["roundhousekick"], pick: "longest" }
    },
    boss: {
      idle: { keys: ["idle"], pick: "longest" },
      sprint: { keys: ["cyclesprint", "sprint"], pick: "longest" },
      run: { keys: ["goofyrunning", "goofy"], pick: "longest" }
    }
  });
  const PLAYER_REQUIRED_ACTIONS = ["idle", "walk", "ninja", "drunk", "orc", "fall", "jump", "joyful"];
  const PLAYER_ATTACK_ACTIONS = ["hookPunch", "punchCombo", "roundhouseKick"];
  const PLAYER_ONE_SHOT_ACTIONS = ["jump", "joyful", "fall", "hit", ...PLAYER_ATTACK_ACTIONS];
  const ASSET_PROGRESS = Object.freeze({ start: 30, end: 96 });
  const assetReport = { files: [], failed: [], actions: { player: {}, boss: {} } };
  function normalizeAssetName(value) {
    return String(value || "").toLowerCase().replace(/\.glb$/i, "").replace(/[^a-z0-9]/g, "");
  }
  function assetUrl(group, file) {
    return ASSET_CONFIG.root + ASSET_CONFIG[group].dir + encodeURIComponent(file);
  }
  function assetMatchScore(haystack, needle) {
    if (!haystack || !needle) return 0;
    if (haystack === needle) return 3;
    if (haystack.startsWith(needle) || needle.startsWith(haystack)) return 2;
    if (haystack.includes(needle) || needle.includes(haystack)) return 1;
    return 0;
  }
  function collectClipEntries(group, assets) {
    const entries = [], modelKey = normalizeAssetName(ASSET_CONFIG[group].model);
    for (const file of ASSET_CONFIG[group].files) {
      const gltf = assets.get(assetUrl(group, file));
      if (!gltf || !gltf.animations || !gltf.animations.length) continue;
      const fileKey = normalizeAssetName(file);
      for (const clip of gltf.animations) entries.push({ file, fileKey, clipKey: normalizeAssetName(clip.name), clip, isModel: fileKey === modelKey });
    }
    return entries;
  }
  function resolveClip(entries, spec, label) {
    const scoreOf = (entry) => {
      let best = 0;
      for (const key of spec.keys) best = Math.max(best, assetMatchScore(entry.fileKey, key), assetMatchScore(entry.clipKey, key));
      return best;
    };
    const pickBest = (list) => {
      let best = 0, pool2 = [];
      for (const entry of list) {
        const score2 = scoreOf(entry);
        if (score2 > best) {
          best = score2;
          pool2 = [entry];
        } else if (score2 === best && score2 > 0) pool2.push(entry);
      }
      return pool2;
    };
    let pool = pickBest(entries.filter((entry) => !entry.isModel));
    if (!pool.length) pool = pickBest(entries.filter((entry) => entry.isModel));
    if (!pool.length) {
      console.warn("[assets] 未找到动作：" + label + "（关键词：" + spec.keys.join("/") + "）");
      return null;
    }
    if (spec.pick === "shortest") {
      const usable = pool.filter((entry) => entry.clip.duration > 0.5);
      if (usable.length) pool = usable;
      return pool.reduce((a, b) => a.clip.duration < b.clip.duration ? a : b).clip;
    }
    return pool.reduce((a, b) => a.clip.duration > b.clip.duration ? a : b).clip;
  }
  function bindActionClips(group, assets) {
    const entries = collectClipEntries(group, assets), clips = {};
    for (const [name, spec] of Object.entries(ACTION_SPECS[group])) {
      const clip = resolveClip(entries, spec, group + "." + name);
      if (!clip) continue;
      clips[name] = clip;
      const source = entries.find((entry) => entry.clip === clip);
      assetReport.actions[group][name] = { file: source.file, clip: clip.name, duration: +clip.duration.toFixed(3) };
    }
    return clips;
  }
  function createAssetProgressSet(start, end, silent) {
    const items = /* @__PURE__ */ new Map();
    let ratioMax = 0, frame = 0;
    return {
      items,
      report(label) {
        if (silent || frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          let loaded = 0, total = 0, done = 0;
          for (const item of items.values()) {
            loaded += item.loaded;
            total += Math.max(item.total, item.loaded);
            if (item.done) done++;
          }
          const ratio = total > 0 ? Math.min(1, loaded / total) : 0;
          ratioMax = Math.max(ratioMax, ratio);
          progress(Math.round(start + (end - start) * ratioMax), label);
          if (loadDetail) loadDetail.textContent = done >= items.size ? "资源就绪" : "正在读取模型与动作";
        });
      }
    };
  }
  const loadDetail = document.getElementById("loadDetail");
  const assetProgress = createAssetProgressSet(ASSET_PROGRESS.start, ASSET_PROGRESS.end);
  function loadAsset(loader, url, label, required, progressSet) {
    progressSet.items.set(url, { loaded: 0, total: 0, done: false });
    return new Promise((resolve, reject) => {
      loader.load(
        url,
        (gltf) => {
          const item = progressSet.items.get(url);
          item.done = true;
          item.loaded = Math.max(item.loaded, item.total);
          progressSet.report(label);
          resolve(gltf);
        },
        (event) => {
          const item = progressSet.items.get(url);
          if (!item) return;
          if (event && event.loaded) item.loaded = event.loaded;
          if (event && event.total) item.total = event.total;
          progressSet.report(label);
        },
        (error) => {
          const item = progressSet.items.get(url);
          if (item) {
            item.done = true;
            item.loaded = Math.max(item.loaded, item.total);
          }
          progressSet.report(label);
          const message = "资产加载失败：" + url;
          const hint = location.protocol === "file:" ? "（当前以 file:// 打开，浏览器会拦截模型读取；请改用本地静态服务器访问）" : "（请确认 glb 目录完整、文件未被改名，并检查网络连接）";
          if (required) {
            reject(new Error(message + hint));
            return;
          }
          console.warn("[assets] " + message + "，已跳过");
          assetReport.failed.push(url);
          resolve(null);
        }
      );
    });
  }
  function collectAssetJobs(stage) {
    const jobs = [];
    for (const group of ["player", "boss"]) {
      const config = ASSET_CONFIG[group];
      if (stage === "deferred") {
        if (config.deferred === true) config.files.forEach((file) => jobs.push({ group, file, required: file === config.model }));
        else (config.deferred || []).forEach((file) => jobs.push({ group, file, required: false }));
      } else if (config.deferred !== true) {
        config.files.forEach((file) => jobs.push({ group, file, required: file === config.model }));
      }
    }
    return jobs;
  }
  async function loadAssetStage(stage, label, progressSet) {
    const loader = new THREE.GLTFLoader(), assets = /* @__PURE__ */ new Map();
    const jobs = collectAssetJobs(stage);
    await Promise.all(jobs.map((job) => {
      const url = assetUrl(job.group, job.file);
      return loadAsset(loader, url, label, job.required, progressSet).then((gltf) => {
        if (gltf) {
          assets.set(url, gltf);
          assetReport.files.push(url);
        }
      });
    }));
    assetReport.files = Array.from(new Set(assetReport.files)).sort();
    return assets;
  }
  const CONFIG = Object.freeze({
    track: { straight: 84.39, innerRadius: 36.5, lanes: 8, laneWidth: 1.22 },
    field: { length: 105, width: 68 },
    fence: { halfX: 102, halfZ: 68, height: 2.5 },
    stand: { frontZ: -50.2, rows: 8, width: 108 },
    lights: { height: 25, positions: [[-83, -55], [83, -55], [-83, 55], [83, 55]] }
  });
  const viewport = document.getElementById("viewport");
  const loading = document.getElementById("loading");
  const progressFill = document.getElementById("progressFill");
  const loadLabel = document.getElementById("loadLabel");
  const isTouchDevice = new URLSearchParams(location.search).has("touch") || matchMedia("(pointer:coarse)").matches && !matchMedia("(any-pointer:fine)").matches || matchMedia("(hover:none)").matches && matchMedia("(pointer:coarse)").matches;
  const MAX_PIXEL_RATIO = isTouchDevice ? 1 : 1.5;
  if (isTouchDevice) document.body.classList.add("touch");
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(11063534);
  scene.fog = new THREE.FogExp2(15004155, 105e-5);
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.12, 720);
  camera.position.set(126, 106, 142);
  const renderer = new THREE.WebGLRenderer({ antialias: !isTouchDevice, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  viewport.appendChild(renderer.domElement);
  const controls = new THREE.PointerLockControls(camera, renderer.domElement);
  controls.pointerSpeed = 0.82;
  controls.minPolarAngle = 0;
  controls.maxPolarAngle = Math.PI;
  let viewMode = "third", thirdDistance = 6, baseFov = 60;
  const components = {};
  const colliders = [];
  function addBoxCollider(center, size, name) {
    const c = new THREE.Vector3(...center), half = new THREE.Vector3(...size).multiplyScalar(0.5);
    colliders.push({ name, box: new THREE.Box3(c.clone().sub(half), c.clone().add(half)) });
  }
  let seed = 82371;
  function random() {
    seed = seed * 1664525 + 1013904223 >>> 0;
    return seed / 4294967296;
  }
  function material(color, roughness = 0.8, metalness = 0, extra = {}) {
    return new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: roughness, metalness: metalness }, extra));
  }
  function box(parent, size, position, mat, rotation = null) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
    mesh.position.set(...position);
    if (rotation) mesh.rotation.set(...rotation);
    parent.add(mesh);
    return mesh;
  }
  function cylinderBetween(parent, a, b, radius, mat, segments = 10) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
    const direction = end.clone().sub(start);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, direction.length(), segments), mat);
    mesh.position.copy(start.add(end).multiplyScalar(0.5));
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    parent.add(mesh);
    return mesh;
  }
  function canvasTexture(width, height, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext("2d"), width, height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return texture;
  }
  function noiseTexture(base, light, dark, count = 6e3) {
    const texture = canvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < count; i++) {
        ctx.fillStyle = random() > 0.52 ? light : dark;
        ctx.globalAlpha = 0.018 + random() * 0.055;
        const s = 0.4 + random() * 1.6;
        ctx.fillRect(random() * w, random() * h, s, s);
      }
      ctx.globalAlpha = 1;
    });
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return texture;
  }
  function nextFrame() {
    return new Promise((resolve) => requestAnimationFrame(resolve));
  }
  let sharedShadowTexture;
  function contactShadow(parent, x, z, width, depth, opacity = 0.3, y = 0.04) {
    if (!sharedShadowTexture) sharedShadowTexture = canvasTexture(128, 128, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
      g.addColorStop(0, "rgba(0,0,0,.72)");
      g.addColorStop(0.38, "rgba(0,0,0,.38)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshBasicMaterial({ map: sharedShadowTexture, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(x, y, z);
    shadow.renderOrder = 1;
    parent.add(shadow);
    return shadow;
  }
  function progress(value, label) {
    if (window.__runBoot) window.__runBoot.stop();
    if (progressFill) progressFill.style.width = value + "%";
    if (loadLabel) loadLabel.textContent = label;
  }
  function addComponent(name, group) {
    group.name = name;
    components[name] = group;
    scene.add(group);
    return group;
  }
  function capsuleShape(radius, halfStraight) {
    const shape = new THREE.Shape();
    shape.moveTo(-halfStraight, radius);
    shape.lineTo(halfStraight, radius);
    shape.absarc(halfStraight, 0, radius, Math.PI / 2, -Math.PI / 2, true);
    shape.lineTo(-halfStraight, -radius);
    shape.absarc(-halfStraight, 0, radius, -Math.PI / 2, Math.PI / 2, true);
    return shape;
  }
  function capsulePoints(radius, y = 0.06, segments = 64) {
    const half = CONFIG.track.straight / 2, points = [];
    for (let i = 0; i <= segments; i++) {
      const a = -Math.PI / 2 + i / segments * Math.PI;
      points.push(new THREE.Vector3(half + Math.cos(a) * radius, y, Math.sin(a) * radius));
    }
    for (let i = 0; i <= segments; i++) {
      const a = Math.PI / 2 + i / segments * Math.PI;
      points.push(new THREE.Vector3(-half + Math.cos(a) * radius, y, Math.sin(a) * radius));
    }
    return points;
  }
  function groundRibbon(parent, points, width, mat, closed) {
    const count = points.length, positions = new Float32Array(count * 6), normals = new Float32Array(count * 6), indices = [];
    for (let i = 0; i < count; i++) {
      const p = points[i], a = closed ? points[(i - 1 + count) % count] : points[Math.max(0, i - 1)], b = closed ? points[(i + 1) % count] : points[Math.min(count - 1, i + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz) || 1, nx = -dz / length * width / 2, nz = dx / length * width / 2;
      positions.set([p.x + nx, p.y, p.z + nz, p.x - nx, p.y, p.z - nz], i * 6);
      normals.set([0, 1, 0, 0, 1, 0], i * 6);
    }
    const limit = closed ? count : count - 1;
    for (let i = 0; i < limit; i++) {
      const j = (i + 1) % count;
      indices.push(i * 2, j * 2, i * 2 + 1, i * 2 + 1, j * 2, j * 2 + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    geometry.setIndex(indices);
    const mesh = new THREE.Mesh(geometry, mat);
    parent.add(mesh);
    return mesh;
  }
  function flatRing(parent, inner, outer, x, z, mat, thetaStart = 0, thetaLength = Math.PI * 2) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 64, 1, thetaStart, thetaLength), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.075, z);
    parent.add(mesh);
    return mesh;
  }
  function createEnvironment() {
    const group = new THREE.Group();
    const groundMat = material(2372667, 0.98);
    box(group, [650, 0.3, 650], [0, -0.24, 0], groundMat);
    const apronTex = noiseTexture("#b8c0c0", "#e3e7e5", "#758286", 4200);
    apronTex.repeat.set(0.12, 0.12);
    const apronMat = material(5858922, 0.96, 0, { map: apronTex });
    box(group, [211, 0.12, 140], [0, -0.075, 0], apronMat);
    const curb = material(8227208, 0.88);
    box(group, [207, 0.14, 0.24], [0, 0.02, 65.8], curb);
    box(group, [207, 0.14, 0.24], [0, 0.02, -65.8], curb);
    box(group, [0.24, 0.14, 131.6], [99.2, 0.02, 0], curb);
    box(group, [0.24, 0.14, 131.6], [-99.2, 0.02, 0], curb);
    const drainMat = material(3161152, 0.75, 0.25);
    box(group, [190, 0.035, 0.22], [0, 0.025, 49.2], drainMat);
    box(group, [190, 0.035, 0.22], [0, 0.025, -49.2], drainMat);
    return addComponent("Environment", group);
  }
  function createTrack() {
    const group = new THREE.Group(), t = CONFIG.track, half = t.straight / 2;
    const outerR = t.innerRadius + t.lanes * t.laneWidth;
    const shape = capsuleShape(outerR, half);
    const hole = new THREE.Path();
    hole.moveTo(-half, t.innerRadius);
    hole.lineTo(half, t.innerRadius);
    hole.absarc(half, 0, t.innerRadius, Math.PI / 2, -Math.PI / 2, true);
    hole.lineTo(-half, -t.innerRadius);
    hole.absarc(-half, 0, t.innerRadius, -Math.PI / 2, Math.PI / 2, true);
    shape.holes.push(hole);
    const trackTex = noiseTexture("#c5d0d4", "#ffffff", "#788b95", 11e3);
    trackTex.repeat.set(0.085, 0.085);
    const trackMat = material(3497850, 0.94, 0, { map: trackTex });
    const track = new THREE.Mesh(new THREE.ShapeGeometry(shape, 72), trackMat);
    track.rotation.x = -Math.PI / 2;
    track.position.y = 0.012;
    group.add(track);
    const laneMat = material(14411496, 0.86, 0, { transparent: true, opacity: 0.8 });
    for (let i = 0; i <= t.lanes; i++) groundRibbon(group, capsulePoints(t.innerRadius + i * t.laneWidth, 0.056), 0.03, laneMat, true);
    const innerCurb = material(11123127, 0.78);
    const curbCurve = new THREE.CatmullRomCurve3(capsulePoints(t.innerRadius - 0.09, 0.075, 56), true, "centripetal");
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curbCurve, 180, 0.065, 4, true), innerCurb));
    const finishX = 18, midR = t.innerRadius + t.lanes * t.laneWidth / 2;
    const marking = material(14476508, 0.86);
    box(group, [0.16, 0.012, t.lanes * t.laneWidth], [finishX, 0.068, midR], marking);
    box(group, [0.1, 0.012, t.lanes * t.laneWidth], [-26, 0.068, -midR], marking);
    for (let lane = 0; lane < t.lanes; lane++) {
      const numberTex = canvasTexture(96, 96, (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = "#d9e3df";
        ctx.font = "500 62px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(lane + 1), w / 2, h / 2);
      });
      const number = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25), new THREE.MeshStandardMaterial({ map: numberTex, transparent: true, opacity: 0.7, depthWrite: false, roughness: 0.85 }));
      number.rotation.x = -Math.PI / 2;
      number.rotation.z = -Math.PI / 2;
      number.position.set(finishX - 2, 0.071, t.innerRadius + (lane + 0.5) * t.laneWidth);
      group.add(number);
      const staggerX = -12 + lane * 2;
      box(group, [0.09, 0.01, t.laneWidth * 0.72], [staggerX, 0.064, -t.innerRadius - (lane + 0.5) * t.laneWidth], marking);
    }
    return addComponent("Track_400M", group);
  }
  function createFootballField() {
    const group = new THREE.Group(), f = CONFIG.field, half = CONFIG.track.straight / 2;
    const innerTex = noiseTexture("#315c43", "#6a8c62", "#193d2e", 7e3);
    innerTex.repeat.set(0.08, 0.08);
    const inner = new THREE.Mesh(new THREE.ShapeGeometry(capsuleShape(CONFIG.track.innerRadius - 0.12, half), 64), material(3497797, 0.97, 0, { map: innerTex }));
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.025;
    group.add(inner);
    const grassDetail = noiseTexture("#d2d9cd", "#ffffff", "#829480", 11e3);
    grassDetail.repeat.set(1, 7);
    const grassA = material(3961170, 0.96, 0, { map: grassDetail }), grassB = material(4356184, 0.96, 0, { map: grassDetail });
    const strips = 15, stripW = f.length / strips;
    for (let i = 0; i < strips; i++) box(group, [stripW + 0.015, 0.025, f.width], [-f.length / 2 + (i + 0.5) * stripW, 0.047, 0], i % 2 ? grassA : grassB);
    const white = material(14148050, 0.9), arcMat = material(14148050, 0.9);
    const mark = (w, d, x, z) => box(group, [w, 0.018, d], [x, 0.078, z], white);
    mark(f.length + 0.12, 0.12, 0, -f.width / 2);
    mark(f.length + 0.12, 0.12, 0, f.width / 2);
    mark(0.12, f.width, -f.length / 2, 0);
    mark(0.12, f.width, f.length / 2, 0);
    mark(0.12, f.width, 0, 0);
    flatRing(group, 9.03, 9.15, 0, 0, white);
    const centerSpot = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), white);
    centerSpot.rotation.x = -Math.PI / 2;
    centerSpot.position.y = 0.079;
    group.add(centerSpot);
    for (const sign of [-1, 1]) {
      const goalX = sign * f.length / 2, penX = sign * (f.length / 2 - 16.5), sixX = sign * (f.length / 2 - 5.5);
      mark(16.5, 0.12, (goalX + penX) / 2, -20.16);
      mark(16.5, 0.12, (goalX + penX) / 2, 20.16);
      mark(0.12, 40.32, penX, 0);
      mark(5.5, 0.12, (goalX + sixX) / 2, -9.16);
      mark(5.5, 0.12, (goalX + sixX) / 2, 9.16);
      mark(0.12, 18.32, sixX, 0);
      const spotX = sign * (f.length / 2 - 11);
      const spot = new THREE.Mesh(new THREE.CircleGeometry(0.14, 12), white);
      spot.rotation.x = -Math.PI / 2;
      spot.position.set(spotX, 0.08, 0);
      group.add(spot);
      const arc = [], alpha = Math.acos(5.5 / 9.15);
      for (let i = 0; i <= 32; i++) {
        const a = -alpha + 2 * alpha * i / 32;
        arc.push(new THREE.Vector3(spotX - sign * 9.15 * Math.cos(a), 0.083, 9.15 * Math.sin(a)));
      }
      groundRibbon(group, arc, 0.06, arcMat, false);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const arc = [];
      for (let i = 0; i <= 16; i++) {
        const a = i / 16 * Math.PI / 2;
        arc.push(new THREE.Vector3(sx * (f.length / 2 - Math.sin(a)), 0.083, sz * (f.width / 2 - Math.cos(a))));
      }
      groundRibbon(group, arc, 0.06, arcMat, false);
    }
    const goals = new THREE.Group();
    goals.name = "Goals";
    goals.add(createGoal(-1), createGoal(1));
    group.add(goals);
    return addComponent("FootballField_105x68", group);
  }
  function createGoal(sign) {
    const group = new THREE.Group();
    group.name = sign < 0 ? "Goal_West" : "Goal_East";
    const x = sign * 52.5, back = sign * 54.55, z = 3.66, h = 2.44, backH = 2.03;
    const frame = material(12174271, 0.58, 0.16);
    for (const side of [-1, 1]) {
      box(group, [0.24, 0.035, 0.24], [x, 0.072, side * z], frame);
      box(group, [0.2, 0.03, 0.2], [back, 0.065, side * z], frame);
      contactShadow(group, x, side * z, 1, 0.9, 0.43, 0.083);
      contactShadow(group, back, side * z, 0.72, 0.66, 0.36, 0.083);
      addBoxCollider([x, 1.25, side * z], [0.25, 2.5, 0.25], "球门前柱");
      addBoxCollider([back, 1.04, side * z], [0.2, 2.08, 0.2], "球门后柱");
      addBoxCollider([(x + back) / 2, 0.09, side * z], [Math.abs(back - x) + 0.12, 0.16, 0.16], "球门侧底框");
      addBoxCollider([(x + back) / 2, 1.15, side * z], [Math.abs(back - x), 2.2, 0.08], "球门侧网");
      cylinderBetween(group, [x, 0.06, side * z], [x, h, side * z], 0.062, frame, 12);
      cylinderBetween(group, [x, h, side * z], [back, backH, side * z], 0.038, frame, 8);
      cylinderBetween(group, [back, 0.04, side * z], [back, backH, side * z], 0.034, frame, 8);
      cylinderBetween(group, [x, 0.08, side * z], [back, 0.08, side * z], 0.028, frame, 8);
    }
    cylinderBetween(group, [x, h, -z], [x, h, z], 0.062, frame, 12);
    cylinderBetween(group, [back, backH, -z], [back, backH, z], 0.032, frame, 8);
    cylinderBetween(group, [back, 0.07, -z], [back, 0.07, z], 0.027, frame, 8);
    addBoxCollider([x, h, 0], [0.18, 0.18, 7.4], "球门横梁");
    addBoxCollider([back, 1.02, 0], [0.12, 2.04, 7.35], "球门后网");
    const vertices = [];
    const seg = (a, b) => vertices.push(...a, ...b);
    const bow = (yy, zz) => sign * 0.13 * Math.sin(Math.PI * yy / backH) * Math.cos(zz / z * Math.PI / 2);
    for (let i = 0; i <= 22; i++) {
      const zz = -z + i / 22 * z * 2;
      for (let j = 0; j < 6; j++) {
        const y1 = 0.08 + (backH - 0.08) * j / 6, y2 = 0.08 + (backH - 0.08) * (j + 1) / 6;
        seg([back + bow(y1, zz), y1, zz], [back + bow(y2, zz), y2, zz]);
      }
      for (let j = 0; j < 6; j++) {
        const t1 = j / 6, t2 = (j + 1) / 6, x1 = x + (back - x) * t1, x2 = x + (back - x) * t2;
        const y1 = h + (backH - h) * t1 - 0.1 * Math.sin(Math.PI * t1) * Math.cos(zz / z * Math.PI / 2);
        const y2 = h + (backH - h) * t2 - 0.1 * Math.sin(Math.PI * t2) * Math.cos(zz / z * Math.PI / 2);
        seg([x1, y1, zz], [x2, y2, zz]);
      }
    }
    for (let i = 0; i <= 7; i++) {
      const yy = 0.08 + i / 7 * (backH - 0.08);
      for (let j = 0; j < 22; j++) {
        const z1 = -z + j / 22 * z * 2, z2 = -z + (j + 1) / 22 * z * 2;
        seg([back + bow(yy, z1), yy, z1], [back + bow(yy, z2), yy, z2]);
      }
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i <= 7; i++) {
        const xx = x + (back - x) * i / 7, top = h + (backH - h) * i / 7;
        seg([xx, 0.08, side * z], [xx, top, side * z]);
      }
      for (let i = 0; i <= 7; i++) {
        const yy = 0.08 + i / 7 * (h - 0.08), endY = Math.min(yy, backH);
        seg([x, yy, side * z], [back, endY, side * z]);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    group.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 12043713, transparent: true, opacity: 0.29, depthWrite: false })));
    return group;
  }
  function createGrandstand() {
    const group = new THREE.Group(), s = CONFIG.stand;
    contactShadow(group, 0, -51.4, 112, 4.5, 0.24, 8e-3);
    const concreteTex = noiseTexture("#747b78", "#a0a49d", "#424b4b", 3e3);
    concreteTex.repeat.set(0.12, 0.12);
    const concrete = material(7371383, 0.93, 0, { map: concreteTex });
    const nosing = material(8358277, 0.88), dark = material(2438206, 0.76, 0.12), steel = material(10661806, 0.56, 0.4);
    const seatMat = material(16777215, 0.62, 0.06);
    const seats = [];
    for (let row = 0; row < s.rows; row++) {
      const height = (row + 1) * 0.43, z = s.frontZ - row * 1.16;
      box(group, [s.width, height, 1.17], [0, height / 2, z], concrete);
      box(group, [s.width, 0.045, 0.075], [0, height + 0.018, z + 0.55], nosing);
      for (let x = -52.4; x <= 52.4; x += 0.82) {
        const inAisle = [-38, -19, 0, 19, 38].some((a) => Math.abs(x - a) < 1.06);
        if (inAisle) continue;
        if (Math.abs(x) < 18 && row > 5) continue;
        seats.push({ x, y: height, z });
      }
    }
    const panGeo = new THREE.BoxGeometry(0.56, 0.085, 0.47), backGeo = new THREE.BoxGeometry(0.56, 0.48, 0.075), legGeo = new THREE.BoxGeometry(0.055, 0.34, 0.055);
    const pans = new THREE.InstancedMesh(panGeo, seatMat, seats.length), backs = new THREE.InstancedMesh(backGeo, seatMat, seats.length), legs = new THREE.InstancedMesh(legGeo, dark, seats.length);
    const dummy = new THREE.Object3D(), color = new THREE.Color();
    seats.forEach((p, i) => {
      dummy.position.set(p.x, p.y + 0.37, p.z + 0.03);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      pans.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, p.y + 0.64, p.z - 0.18);
      dummy.rotation.x = -0.1;
      dummy.updateMatrix();
      backs.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, p.y + 0.18, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      legs.setMatrixAt(i, dummy.matrix);
      color.setHSL(0.585 + random() * 0.012, 0.49, 0.22 + random() * 0.035);
      pans.setColorAt(i, color);
      backs.setColorAt(i, color);
    });
    group.add(pans, backs, legs);
    for (const x of [-38, -19, 0, 19, 38]) {
      for (let row = 0; row < s.rows; row++) {
        const h = (row + 1) * 0.43, z = s.frontZ - row * 1.16;
        box(group, [1.28, 0.045, 1.12], [x, h + 0.045, z], nosing);
        box(group, [1.12, 0.018, 0.055], [x, h + 0.074, z + 0.48], material(11642228, 0.82));
      }
      for (const side of [-1, 1]) {
        const xx = x + side * 0.64;
        cylinderBetween(group, [xx, 0.95, s.frontZ + 0.52], [xx, s.rows * 0.43 + 0.9, s.frontZ - (s.rows - 1) * 1.16 - 0.48], 0.032, steel, 8);
        for (let row = 0; row < s.rows; row += 2) {
          const z = s.frontZ - row * 1.16 + 0.35, y = (row + 1) * 0.43;
          cylinderBetween(group, [xx, y, z], [xx, y + 0.83, z], 0.027, steel, 7);
        }
      }
    }
    const roofMat = material(8556690, 0.62, 0.12), roofEdge = material(3692140, 0.58, 0.22);
    const roofPanels = 18;
    for (let i = 0; i < roofPanels; i++) {
      const t = i / (roofPanels - 1), z = -49.15 - t * 14.3, y = 8.15 + 1.15 * Math.sin(t * Math.PI);
      const nextT = Math.min(1, t + 1e-3), dy = 1.15 * (Math.sin(nextT * Math.PI) - Math.sin(t * Math.PI)), dz = -14.3 * (nextT - t);
      const panel = box(group, [42.5, 0.13, 0.84], [0, y, z], roofMat, [Math.atan2(dy, dz), 0, 0]);
      panel.name = "Canopy_Panel";
    }
    box(group, [42.7, 1.3, 0.18], [0, 8.18, -48.72], roofEdge);
    box(group, [42.7, 0.26, 0.16], [0, 8.13, -63.5], roofEdge);
    for (const x of [-19, -9.5, 9.5, 19]) {
      cylinderBetween(group, [x, 0.15, -61.5], [x, 8.45, -61.5], 0.16, roofMat, 12);
      cylinderBetween(group, [x, 5.7, -61.5], [x, 8.25, -50], 0.09, steel, 10);
      box(group, [0.72, 0.18, 0.72], [x, 0.09, -61.5], concrete);
      addBoxCollider([x, 4.25, -61.5], [0.42, 8.5, 0.42], "主席台支柱");
    }
    cylinderBetween(group, [-21, 8.35, -61.5], [21, 8.35, -61.5], 0.1, roofEdge, 10);
    const glass = material(7508894, 0.24, 0.18, { transparent: true, opacity: 0.26, depthWrite: false });
    box(group, [38, 0.85, 0.055], [0, 1.13, -49.38], glass);
    cylinderBetween(group, [-19, 1.58, -49.34], [19, 1.58, -49.34], 0.035, steel, 8);
    const signTex = canvasTexture(1536, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#e2e9e7";
      ctx.font = "600 104px Microsoft YaHei, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("杭州电子科技大学", w / 2, h / 2 + 2);
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(32, 1.1), new THREE.MeshBasicMaterial({ map: signTex, transparent: true, opacity: 0.96 }));
    sign.position.set(0, 8.18, -48.615);
    group.add(sign);
    box(group, [40, 3.1, 0.36], [0, 1.55, -63.5], concrete);
    const windowMat = material(1781819, 0.3, 0.28, { emissive: 2440006, emissiveIntensity: 0.28 });
    for (let x = -16; x <= 16; x += 4) box(group, [2.7, 1.35, 0.05], [x, 1.75, -63.28], windowMat);
    box(group, [111, 0.62, 0.28], [0, 0.31, -48.75], dark);
    const adTex = canvasTexture(768, 80, (ctx, w, h) => {
      ctx.fillStyle = "#253e50";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#9db6c0";
      ctx.font = "400 28px Microsoft YaHei, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("阳光乐跑  ·  400 米标准跑道", w / 2, h / 2);
    });
    const ad = new THREE.Mesh(new THREE.PlaneGeometry(31, 0.54), new THREE.MeshStandardMaterial({ map: adTex, roughness: 0.8, emissive: 1518391, emissiveIntensity: 0.35 }));
    ad.position.set(0, 0.34, -48.595);
    group.add(ad);
    const practical = material(13030349, 0.45, 0.05);
    for (const x of [-12, 12]) box(group, [14, 0.055, 0.12], [x, 7.98, -55.7], practical);
    addBoxCollider([0, 1.75, -54.26], [108, 3.5, 10.68], "主席台阶梯");
    addBoxCollider([0, 1.55, -63.5], [40, 3.1, 0.5], "主席台后墙");
    addBoxCollider([0, 0.31, -48.75], [111, 0.62, 0.34], "主席台前墙");
    return addComponent("Grandstand_and_MainStage", group);
  }
  function createFence() {
    const group = new THREE.Group(), f = CONFIG.fence;
    const fenceMat = material(9548446, 0.78, 0.12), railMat = material(10139813, 0.72, 0.16);
    const positions = [];
    for (let x = -f.halfX; x <= f.halfX + 0.01; x += 3.4) {
      positions.push([x, -f.halfZ], [x, f.halfZ]);
    }
    for (let z = -f.halfZ + 3.4; z < f.halfZ; z += 3.4) {
      positions.push([-f.halfX, z], [f.halfX, z]);
    }
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.065, f.height, 7), fenceMat, positions.length), dummy = new THREE.Object3D();
    positions.forEach((p, i) => {
      dummy.position.set(p[0], f.height / 2, p[1]);
      dummy.updateMatrix();
      posts.setMatrixAt(i, dummy.matrix);
    });
    group.add(posts);
    const bars = [];
    for (let x = -f.halfX; x <= f.halfX; x += 0.62) {
      bars.push([x, -f.halfZ], [x, f.halfZ]);
    }
    for (let z = -f.halfZ; z <= f.halfZ; z += 0.62) {
      bars.push([-f.halfX, z], [f.halfX, z]);
    }
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.026, f.height - 0.36, 0.026), fenceMat, bars.length);
    bars.forEach((p, i) => {
      dummy.position.set(p[0], f.height / 2 - 0.02, p[1]);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    group.add(mesh);
    for (const y of [0.25, 1.35, 2.35]) {
      box(group, [f.halfX * 2, 0.045, 0.045], [0, y, -f.halfZ], railMat);
      box(group, [f.halfX * 2, 0.045, 0.045], [0, y, f.halfZ], railMat);
      box(group, [0.045, 0.045, f.halfZ * 2], [-f.halfX, y, 0], railMat);
      box(group, [0.045, 0.045, f.halfZ * 2], [f.halfX, y, 0], railMat);
    }
    const plinth = material(5860707, 0.9);
    box(group, [f.halfX * 2 + 0.18, 0.13, 0.16], [0, 0.065, -f.halfZ], plinth);
    box(group, [f.halfX * 2 + 0.18, 0.13, 0.16], [0, 0.065, f.halfZ], plinth);
    box(group, [0.16, 0.13, f.halfZ * 2], [-f.halfX, 0.065, 0], plinth);
    box(group, [0.16, 0.13, f.halfZ * 2], [f.halfX, 0.065, 0], plinth);
    addBoxCollider([0, f.height / 2, -f.halfZ], [f.halfX * 2, f.height, 0.18], "北侧护栏");
    addBoxCollider([0, f.height / 2, f.halfZ], [f.halfX * 2, f.height, 0.18], "南侧护栏");
    addBoxCollider([-f.halfX, f.height / 2, 0], [0.18, f.height, f.halfZ * 2], "西侧护栏");
    addBoxCollider([f.halfX, f.height / 2, 0], [0.18, f.height, f.halfZ * 2], "东侧护栏");
    return addComponent("PerimeterFence", group);
  }
  function createFloodlights() {
    const group = new THREE.Group(), poleMat = material(10135722, 0.52, 0.42), housing = material(2569018, 0.46, 0.48), lampMat = material(14870749, 0.28, 0.05);
    CONFIG.lights.positions.forEach((p, index) => {
      const tower = new THREE.Group();
      tower.name = "Floodlight_" + (index + 1);
      tower.position.set(p[0], 0, p[1]);
      const h = CONFIG.lights.height;
      addBoxCollider([p[0], h / 2, p[1]], [0.62, h, 0.62], "高杆灯");
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.42, h, 12), poleMat);
      mast.position.y = h / 2;
      tower.add(mast);
      box(tower, [1.25, 0.32, 1.25], [0, 0.16, 0], material(8160643, 0.92));
      contactShadow(tower, 0, 0, 2.3, 2.3, 0.36, 8e-3);
      box(tower, [0.52, 0.8, 0.4], [0, 0.64, 0], housing);
      const rungY = [];
      for (let y = 1.4; y < h - 1; y += 0.75) rungY.push(y);
      const rungs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.025, 0.035), poleMat, rungY.length), rungDummy = new THREE.Object3D();
      rungY.forEach((y, i) => {
        rungDummy.position.set(0, y, 0.25);
        rungDummy.updateMatrix();
        rungs.setMatrixAt(i, rungDummy.matrix);
      });
      tower.add(rungs);
      const rack = new THREE.Group();
      rack.position.y = h;
      tower.add(rack);
      rack.lookAt(new THREE.Vector3(p[0] * 0.27, 0, p[1] * 0.27));
      box(rack, [5, 0.12, 0.14], [0, -1.12, 0], poleMat);
      box(rack, [5, 0.12, 0.14], [0, 1.12, 0], poleMat);
      for (let row = 0; row < 2; row++) for (let col = 0; col < 4; col++) {
        const x = (col - 1.5) * 1.18, y = (row - 0.5) * 1.12;
        box(rack, [1.02, 0.73, 0.3], [x, y, 0], housing, [-0.1, 0, 0]);
        box(rack, [0.85, 0.55, 0.022], [x, y, 0.171], lampMat, [-0.1, 0, 0]);
      }
      group.add(tower);
    });
    return addComponent("CornerFloodlights", group);
  }
  function createFaceRecognitionSystem() {
    const system = new THREE.Group(), terminalMat = material(9872292, 0.52, 0.32), dark = material(1516331, 0.42, 0.35), trim = material(11450549, 0.38, 0.48);
    const bodyShape = new THREE.Shape(), bw = 0.46, bh = 0.68, bx = -bw / 2, by = -bh / 2, br = 0.055;
    bodyShape.moveTo(bx + br, by);
    bodyShape.lineTo(bx + bw - br, by);
    bodyShape.quadraticCurveTo(bx + bw, by, bx + bw, by + br);
    bodyShape.lineTo(bx + bw, by + bh - br);
    bodyShape.quadraticCurveTo(bx + bw, by + bh, bx + bw - br, by + bh);
    bodyShape.lineTo(bx + br, by + bh);
    bodyShape.quadraticCurveTo(bx, by + bh, bx, by + bh - br);
    bodyShape.lineTo(bx, by + br);
    bodyShape.quadraticCurveTo(bx, by, bx + br, by);
    const bodyGeometry = new THREE.ExtrudeGeometry(bodyShape, { depth: 0.15, steps: 1, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 });
    bodyGeometry.translate(0, 0, -0.075);
    const screenTex = canvasTexture(256, 420, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#21465d");
      g.addColorStop(1, "#0c1e2b");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(140,211,213,.55)";
      ctx.lineWidth = 3;
      ctx.strokeRect(43, 92, w - 86, 190);
      const c = 18;
      ctx.strokeStyle = "#a1dad5";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(43, 92 + c);
      ctx.lineTo(43, 92);
      ctx.lineTo(43 + c, 92);
      ctx.moveTo(w - 43 - c, 92);
      ctx.lineTo(w - 43, 92);
      ctx.lineTo(w - 43, 92 + c);
      ctx.moveTo(43, 282 - c);
      ctx.lineTo(43, 282);
      ctx.lineTo(43 + c, 282);
      ctx.moveTo(w - 43 - c, 282);
      ctx.lineTo(w - 43, 282);
      ctx.lineTo(w - 43, 282 - c);
      ctx.stroke();
      ctx.fillStyle = "#d2e3e2";
      ctx.textAlign = "center";
      ctx.font = "500 27px Microsoft YaHei, sans-serif";
      ctx.fillText("刷脸通行", w / 2, 52);
      ctx.fillStyle = "#82aaaF";
      ctx.font = "14px Microsoft YaHei, sans-serif";
      ctx.fillText("请正视摄像头", w / 2, 330);
      ctx.fillStyle = "#7fb7af";
      ctx.fillRect(76, 363, 104, 4);
    });
    const screenMat = new THREE.MeshStandardMaterial({ color: 9544872, map: screenTex, roughness: 0.48, metalness: 0.03, emissive: 7117733, emissiveMap: screenTex, emissiveIntensity: 0.35 });
    const TERMINAL_SPACING = 2.6;
    const headLampGlow = material(13953279, 0.3, 0);
    for (let i = 0; i < 8; i++) {
      const unit = new THREE.Group();
      unit.name = "FaceTerminal_" + String(i + 1).padStart(2, "0");
      unit.position.set(i * TERMINAL_SPACING, 0, 0);
      box(unit, [0.5, 0.065, 0.46], [0, 0.035, 0], dark);
      contactShadow(unit, 0, 0, 0.9, 0.8, 0.55, 0.012);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 0.92, 10), terminalMat);
      post.position.y = 0.5;
      unit.add(post);
      box(unit, [0.19, 0.15, 0.16], [0, 0.92, 0], dark);
      const head = new THREE.Group();
      head.position.set(0, 1.34, 0);
      head.rotation.x = -0.13;
      unit.add(head);
      const body = new THREE.Mesh(bodyGeometry, terminalMat);
      head.add(body);
      box(head, [0.397, 0.59, 0.025], [0, 0.015, 0.102], dark);
      const screen2 = new THREE.Mesh(new THREE.PlaneGeometry(0.325, 0.465), screenMat);
      screen2.position.set(0, 0.012, 0.119);
      head.add(screen2);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.018, 12), dark);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, 0.282, 0.118);
      head.add(lens);
      const led = material(8635827, 0.3, 0, { emissive: 8635827, emissiveIntensity: 1.2 });
      box(head, [0.055, 0.015, 0.012], [0, -0.303, 0.119], led);
      box(unit, [0.12, 0.2, 0.11], [0.27, 1.18, 0], dark);
      box(unit, [0.07, 0.015, 0.07], [0.27, 1.29, 0.02], led);
      cylinderBetween(unit, [0, 1.66, 0], [0, 2.05, 0], 0.022, terminalMat, 8);
      box(unit, [0.3, 0.05, 0.26], [0, 2.07, 0.13], dark);
      box(unit, [0.24, 0.012, 0.19], [0, 2.04, 0.13], headLampGlow);
      const sector = new THREE.Mesh(new THREE.RingGeometry(0.35, 2, 24, 1, -Math.PI / 2 - Math.PI / 3, Math.PI * 2 / 3), new THREE.MeshBasicMaterial({ color: 6279423, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
      sector.rotation.x = -Math.PI / 2;
      sector.position.set(0, 0.03, 0);
      unit.add(sector);
      scanSectors.push(sector);
      system.add(unit);
    }
    const queueMat = material(6453875, 0.9);
    for (let i = 0; i < 8; i++) box(system, [0.45, 0.01, 0.03], [i * TERMINAL_SPACING, 0.025, 1.4], queueMat);
    const lamp = new THREE.Group();
    lamp.name = "TerminalReadingLamp";
    const lx = -2, lz = 1.8, lampMetal = material(7307136, 0.55, 0.4), lampGlow = material(14868422, 0.35, 0);
    box(lamp, [0.34, 0.07, 0.34], [lx, 0.035, lz], lampMetal);
    contactShadow(lamp, lx, lz, 0.7, 0.65, 0.35, 0.012);
    cylinderBetween(lamp, [lx, 0.07, lz], [lx, 2.65, lz], 0.035, lampMetal, 9);
    cylinderBetween(lamp, [lx, 2.65, lz], [lx + 0.48, 2.65, lz - 0.32], 0.032, lampMetal, 9);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.18, 16, 1, true), new THREE.MeshStandardMaterial({ color: 7833479, roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide }));
    shade.position.set(lx + 0.48, 2.55, lz - 0.32);
    lamp.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 7), lampGlow);
    bulb.position.set(lx + 0.48, 2.47, lz - 0.32);
    lamp.add(bulb);
    system.add(lamp);
    system.rotation.y = Math.PI / 2;
    system.position.set(-99.25, 0, -40);
    system.updateMatrixWorld(true);
    const worldPoint = new THREE.Vector3();
    const terminalForward = new THREE.Vector3(0, 0, 1).transformDirection(system.matrixWorld);
    for (let i = 0; i < 8; i++) {
      worldPoint.set(i * TERMINAL_SPACING, 0.88, 0).applyMatrix4(system.matrixWorld);
      addBoxCollider(worldPoint.toArray(), [0.58, 1.76, 0.58], "刷脸终端");
      faceTerminals.push({ index: i, x: worldPoint.x, z: worldPoint.z, fx: terminalForward.x, fz: terminalForward.z, sector: scanSectors[i] });
    }
    worldPoint.set(lx, 1.33, lz).applyMatrix4(system.matrixWorld);
    addBoxCollider(worldPoint.toArray(), [0.3, 2.66, 0.3], "入口小灯");
    return addComponent("FaceRecognition_8_Terminals", system);
  }
  function createSky() {
    const group = new THREE.Group();
    const skyGeo = new THREE.SphereGeometry(470, 28, 16), skyColors = [], pos = skyGeo.attributes.position;
    const top = new THREE.Color(5084630), horizon = new THREE.Color(15004155), bottom = new THREE.Color(12964802), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const yy = pos.getY(i) / 470;
      if (yy >= 0) c.copy(horizon).lerp(top, Math.pow(yy, 0.55));
      else c.copy(horizon).lerp(bottom, Math.min(1, -yy * 2));
      skyColors.push(c.r, c.g, c.b);
    }
    skyGeo.setAttribute("color", new THREE.Float32BufferAttribute(skyColors, 3));
    const dome = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    dome.name = "GradientDayDome";
    group.add(dome);
    return addComponent("DaySky", group);
  }
  const SUN_DIRECTION = new THREE.Vector3(22, 59.5, 30).normalize(), WORLD_UP = new THREE.Vector3(0, 1, 0);
  const SHADOW_HALF = 60, SHADOW_DISTANCE = 150;
  const SHADOW_MAP_SIZE = isTouchDevice ? 1024 : 4096, SHADOW_BIAS = -45e-5, SHADOW_NORMAL_BIAS = 0.02;
  const sunRight = new THREE.Vector3(), sunUp = new THREE.Vector3(), sunFocus = new THREE.Vector3();
  let sunLight = null;
  function updateSunShadow() {
    if (!sunLight || !player) return;
    sunRight.crossVectors(WORLD_UP, SUN_DIRECTION).normalize();
    sunUp.crossVectors(SUN_DIRECTION, sunRight);
    const texel = SHADOW_HALF * 2 / sunLight.shadow.mapSize.x, focus = player.root.position;
    sunFocus.set(0, 0, 0).addScaledVector(sunRight, Math.round(focus.dot(sunRight) / texel) * texel).addScaledVector(sunUp, Math.round(focus.dot(sunUp) / texel) * texel).addScaledVector(SUN_DIRECTION, focus.dot(SUN_DIRECTION));
    sunLight.target.position.copy(sunFocus);
    sunLight.position.copy(sunFocus).addScaledVector(SUN_DIRECTION, SHADOW_DISTANCE);
    sunLight.target.updateMatrixWorld();
  }
  function applyShadowQuality(size) {
    sunLight.shadow.mapSize.set(size, size);
    sunLight.shadow.bias = SHADOW_BIAS * SHADOW_MAP_SIZE / size;
    sunLight.shadow.normalBias = SHADOW_NORMAL_BIAS * SHADOW_MAP_SIZE / size;
    if (sunLight.shadow.map) {
      sunLight.shadow.map.dispose();
      sunLight.shadow.map = null;
    }
  }
  function degradeShadowMap() {
    if (!sunLight) return;
    if (sunLight.shadow.mapSize.x <= 1024) {
      sunLight.castShadow = false;
      return;
    }
    applyShadowQuality(sunLight.shadow.mapSize.x / 2);
  }
  function enableShadows(root = scene) {
    const bounds = new THREE.Box3();
    root.updateWorldMatrix(true, true);
    root.traverse((object) => {
      if (!object.isMesh) return;
      const mats = Array.isArray(object.material) ? object.material : [object.material];
      const lit = mats.length > 0 && mats.every((mat) => mat && mat.isMeshStandardMaterial === true);
      if (!lit) {
        object.castShadow = false;
        object.receiveShadow = false;
        return;
      }
      bounds.setFromObject(object);
      const sizeX = bounds.max.x - bounds.min.x, sizeY = bounds.max.y - bounds.min.y, sizeZ = bounds.max.z - bounds.min.z;
      object.receiveShadow = true;
      object.castShadow = mats.every((mat) => mat.transparent !== true) && sizeY >= 0.05 && !(sizeX > 80 && sizeZ > 80 && sizeY < 1);
    });
  }
  function createLighting() {
    const group = new THREE.Group();
    group.add(new THREE.HemisphereLight(14873087, 11121562, 1.35));
    group.add(new THREE.AmbientLight(16777215, 0.5));
    sunLight = new THREE.DirectionalLight(16773324, 3.3);
    sunLight.castShadow = true;
    applyShadowQuality(SHADOW_MAP_SIZE);
    const shadowCamera = sunLight.shadow.camera;
    shadowCamera.left = -SHADOW_HALF;
    shadowCamera.right = SHADOW_HALF;
    shadowCamera.top = SHADOW_HALF;
    shadowCamera.bottom = -SHADOW_HALF;
    shadowCamera.near = 40;
    shadowCamera.far = SHADOW_DISTANCE + 130;
    shadowCamera.updateProjectionMatrix();
    group.add(sunLight, sunLight.target);
    updateSunShadow();
    return addComponent("NoonLighting", group);
  }
  let player = null, stamina = 100, health = 100, gameOver = false, deathAnimationFinished = false, uiTimer = 0, playerSprinting = false;
  let hairProp = null, hairHealAmount = 0, hairDropAt = 0;
  let deathFallbackTimer = 0;
  function showGameOverPanel() {
    if (deathAnimationFinished) return;
    deathAnimationFinished = true;
    clearTimeout(deathFallbackTimer);
    deathFallbackTimer = 0;
    if (finalScore) finalScore.textContent = formatScore(score);
    document.getElementById("gameOver").classList.add("show");
    onRunFinished();
  }
  const PLAYER_CONFIG = Object.freeze({ height: 1.85, walkSpeed: 4.5, ninjaSpeed: 14, drunkSpeed: 6, walkAnimationSpeed: 1.42, ninjaAnimationSpeed: 1.55, jumpVelocity: 8.6, gravity: 16.5, spawn: [-72, -33] });
  const STAMINA_RULES = Object.freeze({ weakThreshold: 20 });
  const HEALTH_RULES = Object.freeze({ max: 100, staminaZeroDrain: 10, bossRamMin: 20, bossRamMax: 30 });
  const HAIR_RULES = Object.freeze({ pickupRadius: 1, pickupDelayMs: 3e3, propScale: 2.2 });
  const SCORE_RULES = Object.freeze({ intervalMs: 1e4, intervalPoints: 5, dodgePoints: 10 });
  const PLAYER_HIT = Object.freeze({ stunSeconds: 0.55, knockbackSpeed: 15, knockbackDecay: 7, knockbackLift: 3.2, timeScale: 2.6, recoverSeconds: 0.4 });
  let hitStunTimer = 0, hitRecoverTimer = 0;
  const knockback = new THREE.Vector3();
  function prepareClip(clip, name) {
    const result = clip.clone();
    result.name = name;
    result.tracks = result.tracks.filter((track) => !track.name.startsWith("Armature."));
    if (name === "jump" || name === "joyful") {
      const hips = result.tracks.find((track) => track.name.includes("Hips") && track.name.endsWith(".position"));
      if (hips) {
        const baseZ = hips.values[2];
        for (let i = 2; i < hips.values.length; i += 3) hips.values[i] = baseZ;
      }
    }
    return result;
  }
  function createCarbonReflection() {
    const faces = [];
    for (let face = 0; face < 6; face++) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext("2d");
      const gradient = ctx.createLinearGradient(0, 0, 64, 64);
      gradient.addColorStop(0, "#111820");
      gradient.addColorStop(0.42, "#62727b");
      gradient.addColorStop(0.5, "#b7c4c8");
      gradient.addColorStop(0.58, "#34434d");
      gradient.addColorStop(1, "#090e14");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = "rgba(220,235,238,.35)";
      ctx.fillRect(8 + face * 5, 0, 3, 64);
      faces.push(canvas);
    }
    const cube = new THREE.CubeTexture(faces);
    cube.colorSpace = THREE.SRGBColorSpace;
    cube.needsUpdate = true;
    const generator = new THREE.PMREMGenerator(renderer), target = generator.fromCubemap(cube);
    cube.dispose();
    generator.dispose();
    return target.texture;
  }
  function carbonTexture() {
    const texture = canvasTexture(128, 128, (ctx, w, h) => {
      ctx.fillStyle = "#777";
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) {
        const alternate = (x + y) / 8 % 2 === 0;
        ctx.fillStyle = alternate ? "#a4a4a4" : "#484848";
        ctx.fillRect(x, y, 8, 4);
        ctx.fillStyle = alternate ? "#555" : "#999";
        ctx.fillRect(x, y + 4, 8, 4);
        ctx.fillStyle = "rgba(255,255,255,.16)";
        ctx.fillRect(x, y, 8, 1);
      }
    });
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(14, 14);
    return texture;
  }
  function createSpeedTrail() {
    const count = 28, positions = new Float32Array(count * 6), colors = new Float32Array(count * 6), meta = [];
    for (let i = 0; i < count; i++) {
      meta.push({ x: (random() - 0.5) * 2.2, y: 0.18 + random() * 1.65, offset: random() * 6.5, length: 0.35 + random() * 0.95 });
      colors.set([0.88, 0.94, 1], i * 6);
      colors.set([0.04, 0.07, 0.1], i * 6 + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false }));
    lines.frustumCulled = false;
    const group = new THREE.Group();
    group.name = "NinjaSpeedTrail";
    group.visible = false;
    group.add(lines);
    addComponent("NinjaSpeedLines", group);
    return { group, geometry, meta, count };
  }
  function updateSpeedTrail() {
    const trail = player.speedTrail, active = playerSprinting && viewMode === "third" && !gameOver;
    trail.group.visible = active;
    if (!active) return;
    trail.group.position.copy(player.root.position);
    trail.group.rotation.y = player.visual.rotation.y;
    const positions = trail.geometry.attributes.position.array, time = performance.now() * 1e-3;
    for (let i = 0; i < trail.count; i++) {
      const m = trail.meta[i], z = -((time * 15 + m.offset) % 6.5), j = i * 6;
      positions[j] = m.x;
      positions[j + 1] = m.y;
      positions[j + 2] = z;
      positions[j + 3] = m.x;
      positions[j + 4] = m.y;
      positions[j + 5] = z - m.length;
    }
    trail.geometry.attributes.position.needsUpdate = true;
  }
  function buildSkinTransferGrid(geometry) {
    const positions = geometry.attributes.position, cellSize = 4e-4, grid = /* @__PURE__ */ new Map();
    const key = (x, y, z) => Math.round(x / cellSize) + "_" + Math.round(y / cellSize) + "_" + Math.round(z / cellSize);
    for (let i = 0; i < positions.count; i++) {
      const k = key(positions.getX(i), positions.getY(i), positions.getZ(i));
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    }
    return {
      nearest(x, y, z) {
        const cx = Math.round(x / cellSize), cy = Math.round(y / cellSize), cz = Math.round(z / cellSize);
        let best = -1, bestD2 = Infinity;
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
          const bucket = grid.get(cx + dx + "_" + (cy + dy) + "_" + (cz + dz));
          if (!bucket) continue;
          for (let n = 0; n < bucket.length; n++) {
            const index = bucket[n];
            const px = positions.getX(index) - x, py = positions.getY(index) - y, pz = positions.getZ(index) - z;
            const d2 = px * px + py * py + pz * pz;
            if (d2 < bestD2) {
              bestD2 = d2;
              best = index;
            }
          }
        }
        if (best >= 0) return best;
        for (let i = 0; i < positions.count; i++) {
          const px = positions.getX(i) - x, py = positions.getY(i) - y, pz = positions.getZ(i) - z;
          const d2 = px * px + py * py + pz * pz;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = i;
          }
        }
        return best;
      }
    };
  }
  const PLAYER_PARTS = Object.freeze({ hair: "part_1", body: "part_4" });
  const PLAYER_SKIN = Object.freeze({ DEFAULT: "default", COLOR: "color", FLASH: "flash" });
  const SKIN_CYCLE = Object.freeze([PLAYER_SKIN.DEFAULT, PLAYER_SKIN.COLOR, PLAYER_SKIN.FLASH]);
  const FLASH_SKIN = Object.freeze({ interval: 0.15, reducedInterval: 0.6 });
  const prefersReducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let flashSkinLight = false, flashSkinTimer = 0;
  function createPlayerParts(assets, playerMesh, reflection) {
    const partsAsset = assets.get(assetUrl("player", "parts.glb"));
    if (!partsAsset || !playerMesh) return null;
    partsAsset.scene.updateMatrixWorld(true);
    const geometries = [];
    partsAsset.scene.traverse((object) => {
      if (!object.isMesh) return;
      const source = object.geometry, sourcePosition = source.attributes.position;
      const positions = new Float32Array(sourcePosition.count * 3);
      for (let i = 0; i < sourcePosition.count; i++) {
        positions[i * 3] = sourcePosition.getX(i);
        positions[i * 3 + 1] = sourcePosition.getY(i);
        positions[i * 3 + 2] = sourcePosition.getZ(i);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geometry.setIndex(source.index);
      if (source.attributes.normal) {
        const sourceNormal = source.attributes.normal, normals = new Float32Array(sourceNormal.count * 3);
        for (let i = 0; i < sourceNormal.count; i++) {
          normals[i * 3] = sourceNormal.getX(i);
          normals[i * 3 + 1] = sourceNormal.getY(i);
          normals[i * 3 + 2] = sourceNormal.getZ(i);
        }
        geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
      }
      if (source.attributes.color) geometry.setAttribute("color", source.attributes.color);
      geometry.applyMatrix4(object.matrixWorld);
      geometries.push({ name: object.name, geometry });
    });
    if (!geometries.length) return null;
    const playerGeometry = playerMesh.geometry;
    playerGeometry.computeBoundingBox();
    const playerBox = playerGeometry.boundingBox.clone();
    const partsBox = new THREE.Box3();
    geometries.forEach((entry) => {
      entry.geometry.computeBoundingBox();
      partsBox.union(entry.geometry.boundingBox);
    });
    const playerSize = playerBox.getSize(new THREE.Vector3()), partsSize = partsBox.getSize(new THREE.Vector3());
    const scale = playerSize.y / Math.max(1e-6, partsSize.y);
    const offset = new THREE.Vector3(
      playerBox.min.x - partsBox.min.x * scale,
      playerBox.min.y - partsBox.min.y * scale,
      playerBox.min.z - partsBox.min.z * scale
    );
    const colorMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.25, envMap: reflection, envMapIntensity: 0.55 });
    colorMaterial.name = "PlayerPartsColorMaterial";
    const defaultMaterial = new THREE.MeshStandardMaterial({ color: 3159610, roughness: 0.58, metalness: 0.58, envMap: reflection, envMapIntensity: 0.85 });
    defaultMaterial.name = "PlayerPartsDefaultMaterial";
    const grid = buildSkinTransferGrid(playerGeometry);
    const playerSkinIndex = playerGeometry.attributes.skinIndex, playerSkinWeight = playerGeometry.attributes.skinWeight;
    const readJoint = (attr, index, component) => component === 0 ? attr.getX(index) : component === 1 ? attr.getY(index) : component === 2 ? attr.getZ(index) : attr.getW(index);
    const group = new THREE.Group();
    group.name = "PlayerParts";
    group.visible = false;
    const parts = /* @__PURE__ */ new Map();
    geometries.forEach((entry) => {
      const geometry = entry.geometry;
      const positions = geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) positions.setXYZ(i, positions.getX(i) * scale + offset.x, positions.getY(i) * scale + offset.y, positions.getZ(i) * scale + offset.z);
      positions.needsUpdate = true;
      const skinIndices = new Uint16Array(positions.count * 4), skinWeights = new Float32Array(positions.count * 4);
      for (let i = 0; i < positions.count; i++) {
        const nearest = grid.nearest(positions.getX(i), positions.getY(i), positions.getZ(i));
        for (let k = 0; k < 4; k++) {
          skinIndices[i * 4 + k] = readJoint(playerSkinIndex, nearest, k);
          skinWeights[i * 4 + k] = readJoint(playerSkinWeight, nearest, k);
        }
      }
      geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndices, 4));
      geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeights, 4));
      const mesh = new THREE.SkinnedMesh(geometry, defaultMaterial);
      mesh.name = "PlayerPart_" + entry.name;
      mesh.frustumCulled = false;
      mesh.bind(playerMesh.skeleton, playerMesh.bindMatrix);
      mesh.normalizeSkinWeights();
      group.add(mesh);
      parts.set(entry.name, mesh);
    });
    return { group, parts, colorMaterial, defaultMaterial };
  }
  function createPlayer(assets) {
    const modelAsset = assets.get(assetUrl("player", ASSET_CONFIG.player.model));
    if (!modelAsset) throw new Error("缺少 player.glb，无法创建玩家");
    const clips = bindActionClips("player", assets);
    if (!clips.idle) throw new Error("player 缺少 idle 动作，无法创建玩家");
    const root = new THREE.Group();
    root.name = "Player_ThirdPerson";
    const visual = new THREE.Group();
    visual.name = "PlayerVisual";
    root.add(visual);
    const model = modelAsset.scene;
    model.name = "PlayerMeshAndSkeleton";
    visual.add(model);
    const carbon = carbonTexture(), reflection = createCarbonReflection();
    model.traverse((object) => {
      if (object.isMesh) {
        const originals = Array.isArray(object.material) ? object.material : [object.material];
        originals.forEach((mat) => {
          mat.color.set(3159610);
          mat.metalness = 0.58;
          mat.roughness = 0.58;
          mat.bumpMap = carbon;
          mat.bumpScale = 0.012;
          mat.envMap = reflection;
          mat.envMapIntensity = 0.85;
          mat.needsUpdate = true;
        });
        object.frustumCulled = false;
      }
    });
    const mixer = new THREE.AnimationMixer(model);
    const actions = {};
    for (const [name, clip] of Object.entries(clips)) {
      if (!PLAYER_REQUIRED_ACTIONS.includes(name) && !PLAYER_ONE_SHOT_ACTIONS.includes(name)) continue;
      actions[name] = mixer.clipAction(prepareClip(clip, name));
    }
    for (const name of PLAYER_REQUIRED_ACTIONS) {
      if (actions[name]) continue;
      console.warn("[assets] player 缺少动作 " + name + "，已回退到 idle");
      actions[name] = mixer.clipAction(prepareClip(clips.idle, name));
    }
    Object.values(actions).forEach((action) => {
      if (!PLAYER_ONE_SHOT_ACTIONS.includes(action.getClip().name)) {
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.play();
        action.setEffectiveWeight(0);
      }
    });
    for (const name of PLAYER_ONE_SHOT_ACTIONS) {
      if (!actions[name]) continue;
      actions[name].setLoop(THREE.LoopOnce, 1);
      actions[name].clampWhenFinished = true;
      actions[name].stop();
    }
    mixer.addEventListener("finished", (event) => {
      if (event.action === actions.fall && gameOver) showGameOverPanel();
    });
    actions.idle.setEffectiveWeight(1);
    actions.walk.setEffectiveTimeScale(PLAYER_CONFIG.walkAnimationSpeed);
    actions.ninja.setEffectiveTimeScale(PLAYER_CONFIG.ninjaAnimationSpeed);
    actions.jump.setEffectiveTimeScale(1.22);
    actions.joyful.setEffectiveTimeScale(1.75);
    mixer.update(0);
    model.updateMatrixWorld(true);
    model.traverse((object) => {
      if (object.isSkinnedMesh) object.computeBoundingBox();
    });
    let bounds = new THREE.Box3().setFromObject(model), size = bounds.getSize(new THREE.Vector3());
    const scale = PLAYER_CONFIG.height / Math.max(1e-3, size.y);
    model.scale.multiplyScalar(scale);
    model.updateMatrixWorld(true);
    model.traverse((object) => {
      if (object.isSkinnedMesh) object.computeBoundingBox();
    });
    bounds = new THREE.Box3().setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= bounds.min.y;
    visual.rotation.y = Math.PI;
    const shadowGroup = new THREE.Group();
    shadowGroup.name = "PlayerGroundShadows";
    addComponent("PlayerShadows", shadowGroup);
    const footBones = [], toeBones = [];
    model.traverse((object) => {
      if (object.name.includes("LeftFoot") || object.name.includes("RightFoot")) footBones.push(object);
      else if (object.name.includes("Toe")) toeBones.push(object);
    });
    const footShadows = footBones.map(() => contactShadow(shadowGroup, 0, 0, 0.54, 0.38, 0.45, 0.014));
    root.position.set(PLAYER_CONFIG.spawn[0], 0.014, PLAYER_CONFIG.spawn[1]);
    let playerMesh = null;
    model.traverse((object) => {
      if (object.isSkinnedMesh) playerMesh = object;
    });
    addComponent("Player", root);
    const speedTrail = createSpeedTrail();
    return { root, visual, model, mixer, actions, currentAction: actions.idle, speedTrail, footBones, toeBones, footShadows, playerMesh, reflection, partsModel: null, hasHair: true, invisible: false, skin: PLAYER_SKIN.DEFAULT, currentAnimation: "idle", jumpType: null, bobPhase: 0, bobStrength: 0, planarVelocity: new THREE.Vector3(), verticalVelocity: 0, grounded: true, height: PLAYER_CONFIG.height, footOffset: model.position.y };
  }
  function attachPlayerParts(assets) {
    if (!player || !player.playerMesh || player.partsModel) return;
    const parts = createPlayerParts(assets, player.playerMesh, player.reflection);
    if (!parts) {
      console.warn("[skin] 缺少 parts.glb，掉发 / 隐身 / 换肤不可用");
      return;
    }
    parts.group.position.copy(player.playerMesh.position);
    parts.group.quaternion.copy(player.playerMesh.quaternion);
    parts.group.scale.copy(player.playerMesh.scale);
    player.playerMesh.parent.add(parts.group);
    player.partsModel = parts;
    enableShadows(parts.group);
    syncPlayerAppearance();
  }
  function createHairPickup(assets) {
    const asset = assets.get(assetUrl("player", "hair.glb"));
    if (!asset) {
      console.warn("[hair] 缺少 hair.glb，掉落特效不可用");
      return null;
    }
    const group = new THREE.Group();
    group.name = "HairPickup";
    const model = asset.scene.clone(true);
    model.traverse((object) => {
      if (object.isMesh) {
        object.frustumCulled = false;
        object.castShadow = false;
        object.receiveShadow = false;
      }
    });
    model.updateMatrixWorld(true);
    model.scale.setScalar(HAIR_RULES.propScale);
    model.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(model);
    const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
    model.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);
    group.add(model);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.44, 48), new THREE.MeshBasicMaterial({ color: 16761466, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    ring.renderOrder = 2;
    group.add(ring);
    const glowTexture = canvasTexture(128, 128, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, "rgba(255,204,132,.9)");
      g.addColorStop(0.45, "rgba(255,150,86,.28)");
      g.addColorStop(1, "rgba(255,120,60,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: glowTexture, color: 16756838, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.012;
    glow.renderOrder = 2;
    group.add(glow);
    group.visible = false;
    group.userData.ring = ring;
    group.userData.glow = glow;
    addComponent("HairPickup", group);
    return group;
  }
  const cloakHint = document.getElementById("cloakHint"), skinHint = document.getElementById("skinHint");
  function syncAppearanceHints() {
    if (!player) return;
    if (cloakHint) cloakHint.classList.toggle("on", player.invisible);
    if (skinHint) {
      skinHint.classList.toggle("on", player.skin !== PLAYER_SKIN.DEFAULT);
      skinHint.classList.toggle("locked", !player.partsModel);
    }
  }
  let touchAppearanceSync = null;
  function playerSkinMaterial() {
    const parts = player.partsModel;
    if (player.skin === PLAYER_SKIN.COLOR || player.skin === PLAYER_SKIN.FLASH && flashSkinLight) return parts.colorMaterial;
    return parts.defaultMaterial;
  }
  function syncPlayerAppearance() {
    if (!player) return;
    const third = viewMode === "third";
    const parts = player.partsModel;
    const complete = player.hasHair && !player.invisible;
    const useOriginal = complete && player.skin === PLAYER_SKIN.DEFAULT;
    if (parts) {
      const material2 = playerSkinMaterial();
      parts.parts.forEach((mesh, name) => {
        mesh.material = material2;
        if (name === PLAYER_PARTS.hair) mesh.visible = player.hasHair;
        else if (name === PLAYER_PARTS.body) mesh.visible = !player.invisible;
      });
      parts.group.visible = !useOriginal;
    }
    if (player.playerMesh) player.playerMesh.visible = useOriginal;
    player.model.traverse((object) => {
      if (!object.isMesh) return;
      const mats = Array.isArray(object.material) ? object.material : [object.material];
      mats.forEach((mat) => {
        mat.colorWrite = third;
        mat.depthWrite = third;
      });
    });
    if (touchAppearanceSync) touchAppearanceSync();
    syncAppearanceHints();
  }
  function setPlayerHairVisible(visible) {
    if (!player) return;
    player.hasHair = visible;
    syncPlayerAppearance();
  }
  function setPlayerInvisible(value) {
    if (!player) return;
    player.invisible = !!value;
    syncPlayerAppearance();
  }
  function togglePlayerInvisible() {
    if (!player || gameOver) return;
    if (!player.partsModel) {
      console.warn("[skin] 分块模型尚未就绪，隐身暂不可用");
      return;
    }
    setPlayerInvisible(!player.invisible);
  }
  function togglePlayerSkin() {
    if (!player || gameOver) return;
    if (!player.partsModel) {
      console.warn("[skin] 分块模型尚未就绪，换肤暂不可用");
      return;
    }
    player.skin = SKIN_CYCLE[(SKIN_CYCLE.indexOf(player.skin) + 1) % SKIN_CYCLE.length];
    flashSkinTimer = 0;
    flashSkinLight = false;
    syncPlayerAppearance();
  }
  function updateFlashSkin(dt) {
    if (!player || player.skin !== PLAYER_SKIN.FLASH || !player.partsModel) return;
    flashSkinTimer += dt;
    const interval = prefersReducedMotion.matches ? FLASH_SKIN.reducedInterval : FLASH_SKIN.interval;
    if (flashSkinTimer < interval) return;
    flashSkinTimer = 0;
    flashSkinLight = !flashSkinLight;
    const material2 = playerSkinMaterial();
    player.partsModel.parts.forEach((mesh) => {
      mesh.material = material2;
    });
  }
  function playerAppearance() {
    return player ? { hasHair: player.hasHair, invisible: player.invisible, skin: player.skin, complete: player.hasHair && !player.invisible, partsReady: !!player.partsModel } : null;
  }
  function dropPlayerHair(damage) {
    if (!hairProp || !player.hasHair) return;
    hairHealAmount = damage;
    hairDropAt = performance.now();
    const position = player.root.position;
    hairProp.position.set(position.x, groundHeightAt(position.x, position.z) + 0.012, position.z);
    hairProp.rotation.y = Math.random() * Math.PI * 2;
    hairProp.visible = true;
    setPlayerHairVisible(false);
  }
  function pickupPlayerHair() {
    if (!hairProp || !hairProp.visible) return;
    hairProp.visible = false;
    hairDropAt = 0;
    health = Math.min(HEALTH_RULES.max, health + hairHealAmount);
    hairHealAmount = 0;
    setPlayerHairVisible(true);
    updateStaminaUI();
  }
  function resetHair() {
    hairHealAmount = 0;
    hairDropAt = 0;
    if (hairProp) hairProp.visible = false;
    setPlayerHairVisible(true);
  }
  function updateHairPickup(dt) {
    if (!hairProp || !hairProp.visible) return;
    const now = performance.now();
    hairProp.rotation.y += dt * 1.25;
    const ring = hairProp.userData.ring, glow = hairProp.userData.glow;
    if (ring) {
      ring.material.opacity = 0.3 + 0.16 * Math.sin(now * 4e-3);
      ring.scale.setScalar(1 + 0.06 * Math.sin(now * 3e-3));
    }
    if (glow) {
      glow.material.opacity = 0.22 + 0.1 * Math.sin(now * 35e-4);
    }
    if (gameOver) return;
    if (now - hairDropAt < HAIR_RULES.pickupDelayMs) return;
    const dx = player.root.position.x - hairProp.position.x, dz = player.root.position.z - hairProp.position.z;
    if (dx * dx + dz * dz <= HAIR_RULES.pickupRadius * HAIR_RULES.pickupRadius) pickupPlayerHair();
  }
  function hairState() {
    return { dropped: !!(hairProp && hairProp.visible), hasHair: player ? player.hasHair : false, heal: hairHealAmount, dropAt: hairDropAt, canPick: !!(hairProp && hairProp.visible && !gameOver && performance.now() - hairDropAt >= HAIR_RULES.pickupDelayMs) };
  }
  const BOSS_CONFIG = Object.freeze({ height: 2.15, position: [0, 0] });
  let boss = null;
  // 模型资源不可用时的降级对手：保证追逃流程完整进行，避免剧情阶段阻塞
  function createFallbackBossModel() {
    const group = new THREE.Group();
    const uniform = material(0x263544, 0.85), skin = material(0xd9a57c, 0.9), dark = material(0x111820, 0.9), red = material(0xb62a1e, 0.55);
    box(group, [0.58, 0.82, 0.34], [0, 1.32, 0], uniform);
    box(group, [0.26, 0.26, 0.26], [0, 1.92, 0], skin);
    box(group, [0.32, 0.08, 0.34], [0, 2.08, 0], dark);
    box(group, [0.36, 0.06, 0.12], [0, 2.04, 0.22], dark);
    cylinderBetween(group, [-0.2, 0.9, 0], [-0.22, 0.05, 0], 0.11, dark);
    cylinderBetween(group, [0.2, 0.9, 0], [0.22, 0.05, 0], 0.11, dark);
    cylinderBetween(group, [-0.34, 1.65, 0], [-0.42, 1.0, 0.1], 0.09, uniform);
    cylinderBetween(group, [0.34, 1.65, 0], [0.42, 1.0, 0.1], 0.09, uniform);
    box(group, [0.62, 0.08, 0.36], [0, 0.88, 0], dark);
    box(group, [0.14, 0.14, 0.02], [0, 1.32, 0.18], red);
    return group;
  }
  function createBoss(assets) {
    const modelAsset = assets.get(assetUrl("boss", ASSET_CONFIG.boss.model));
    if (!modelAsset) console.warn("[assets] 缺少 boss.glb，改用简化保安模型");
    const clips = modelAsset ? bindActionClips("boss", assets) : {};
    const root = new THREE.Group();
    root.name = "Boss_SecurityGuard";
    const model = modelAsset ? modelAsset.scene : createFallbackBossModel();
    model.name = "BossMeshAndSkeleton";
    root.add(model);
    const bodyMaterials = [];
    model.traverse((object) => {
      if (object.isMesh) {
        object.frustumCulled = false;
        const list = Array.isArray(object.material) ? object.material : [object.material];
        list.forEach((mat) => {
          if (mat && mat.emissive && !bodyMaterials.includes(mat)) bodyMaterials.push(mat);
        });
      }
    });
    const mixer = new THREE.AnimationMixer(model), actions = {};
    for (const [name, clip] of Object.entries(clips)) actions[name] = mixer.clipAction(prepareClip(clip, name));
    const idle = actions.idle || Object.values(actions)[0] || null;
    if (!idle) console.warn("[assets] boss 未绑定到任何动作");
    else {
      idle.setLoop(THREE.LoopRepeat, Infinity);
      idle.play();
    }
    mixer.update(0);
    model.updateMatrixWorld(true);
    model.traverse((object) => {
      if (object.isSkinnedMesh) object.computeBoundingBox();
    });
    let bounds = new THREE.Box3().setFromObject(model), size = bounds.getSize(new THREE.Vector3());
    const scale = BOSS_CONFIG.height / Math.max(1e-3, size.y);
    model.scale.multiplyScalar(scale);
    model.updateMatrixWorld(true);
    model.traverse((object) => {
      if (object.isSkinnedMesh) object.computeBoundingBox();
    });
    bounds = new THREE.Box3().setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= bounds.min.y;
    root.position.set(BOSS_CONFIG.position[0], groundHeightAt(BOSS_CONFIG.position[0], BOSS_CONFIG.position[1]), BOSS_CONFIG.position[1]);
    root.visible = false;
    const aura = new THREE.PointLight(16725284, 0, 9, 2);
    aura.position.set(0, 1.2, 0.35);
    root.add(aura);
    const ringMaterial = new THREE.MeshBasicMaterial({ color: 14163474, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 56), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    ring.visible = false;
    root.add(ring);
    addComponent("Boss", root);
    enableShadows(root);
    return { root, model, mixer, actions, currentAction: idle, currentAnimation: idle ? idle.getClip().name : null, aura, ring, ringMaterial, bodyMaterials, glow: 0, modelBaseY: model.position.y, modelBaseZ: model.position.z };
  }
  function playBossAnimation(name) {
    if (!boss) return false;
    const next = boss.actions[name];
    if (!next) {
      console.warn("[boss] 未绑定动作：" + name);
      return false;
    }
    if (boss.currentAction !== next) {
      const previous = boss.currentAction;
      next.reset().setEffectiveWeight(1).play();
      if (previous) previous.crossFadeTo(next, 0.25, false);
      boss.currentAction = next;
    }
    boss.currentAnimation = name;
    return true;
  }
  function showBoss() {
    if (!boss) return;
    boss.root.position.set(BOSS_CONFIG.position[0], groundHeightAt(BOSS_CONFIG.position[0], BOSS_CONFIG.position[1]), BOSS_CONFIG.position[1]);
    boss.root.visible = true;
    if (player) boss.root.rotation.y = Math.atan2(player.root.position.x - boss.root.position.x, player.root.position.z - boss.root.position.z);
    if (!playBossAnimation("idle") && boss.currentAction) boss.currentAction.reset().play();
    resetBossAI();
  }
  function hideBoss() {
    if (!boss) return;
    boss.root.visible = false;
    resetBossAI();
  }
  const BOSS_STATE = Object.freeze({ IDLE: "BOSS_IDLE", CHASE: "BOSS_CHASE", WINDUP: "BOSS_WINDUP", SPRINT: "BOSS_SPRINT", EXHAUSTED: "BOSS_EXHAUSTED" });
  const BOSS_AI = Object.freeze({
    idleSeconds: 0.8,
    chaseSpeed: 10.5,
    // 持续追踪速度
    approachSpeed: 18,
    // 远距离（>40 米）疾跑入场，避免开场空跑
    approachDistance: 40,
    sprintTriggerDistance: 10,
    // 距离 ≤10 米触发冲刺
    warnDistance: 14,
    // 距离 ≤14 米开始亮红光预警，10 米时恰好升到前摇起点亮度
    windupRange: [0.18, 0.5],
    // 冲刺前摇：每次在区间内随机（原地停住、全身爆红光），玩家无法预判出手时机
    sprintSpeed: 18,
    // 冲刺速度
    sprintTurnRate: 1.5,
    // 冲刺途中的最大转向速率（rad/s）：以直线猛冲为主，只做小幅修正
    sprintSeconds: 1,
    // 冲刺最长持续 1 秒
    exhaustedRange: [1.8, 3.2],
    // 冲刺结束后力竭：每次在区间内随机（原地站立播放 Idle），喘息窗口长短不定
    ramRadius: 0.85,
    // 冲撞判定半径（水平距离）：与最小间距 .76 接近，撞上时模型已经贴上
    ramFollowThrough: 0.2,
    // 撞到玩家后 Boss 带着余势滑行的时间
    minSeparation: 0.76,
    // 与玩家保持最小间距，避免模型重叠
    jumpDodgeHeight: 0.6,
    // 跳跃躲避需要离地至少 0.6 米
    radius: 0.45,
    stepLength: 0.35
  });
  const BOSS_RAMP = Object.freeze({
    rampSeconds: 150,
    chaseSpeed: 14.5,
    approachSpeed: 22,
    sprintSpeed: 21,
    windupRange: [0.12, 0.3],
    exhaustedRange: [0.7, 1.2]
  });
  function bossDifficulty() {
    const ms = battleRunning ? performance.now() - battleStartedAt : battleElapsedMs;
    return Math.max(0, Math.min(1, ms / (BOSS_RAMP.rampSeconds * 1e3)));
  }
  function rampValue(base, peak) {
    return base + (peak - base) * bossDifficulty();
  }
  function rampRange(base, peak) {
    return [rampValue(base[0], peak[0]), rampValue(base[1], peak[1])];
  }
  let bossAiState = BOSS_STATE.IDLE, bossTimer = 0, bossSprintHit = false, bossRamSlide = 0;
  let bossWindupSeconds = BOSS_AI.windupRange[0], bossExhaustedSeconds = BOSS_AI.exhaustedRange[1];
  let bossPhaseNotified = false;
  function pickBossSeconds(range) {
    return range[0] + Math.random() * (range[1] - range[0]);
  }
  const bossMoveDirection = new THREE.Vector3(), bossToPlayer = new THREE.Vector3(), bossSprintDirection = new THREE.Vector3();
  function setBossGlow(level) {
    if (!boss) return;
    boss.glow = level;
    boss.aura.intensity = level * 160;
    boss.bodyMaterials.forEach((mat) => {
      mat.emissive.setHex(16722456);
      mat.emissiveIntensity = level * 1.6;
    });
  }
  function setBossRing(scale, opacity, colorHex) {
    if (!boss) return;
    boss.ring.visible = opacity > 0.01;
    boss.ring.scale.setScalar(scale);
    boss.ringMaterial.opacity = opacity;
    boss.ringMaterial.color.setHex(colorHex);
  }
  function resetBossAI() {
    bossAiState = BOSS_STATE.IDLE;
    bossTimer = 0;
    bossSprintHit = false;
    bossRamSlide = 0;
    bossPhaseNotified = false;
    setBossGlow(0);
    setBossRing(1, 0, 14163474);
    if (boss) boss.model.rotation.x = 0;
  }
  function setBossState(next) {
    if (bossAiState === next) return;
    bossAiState = next;
    bossTimer = 0;
    if (next === BOSS_STATE.WINDUP) bossWindupSeconds = pickBossSeconds(rampRange(BOSS_AI.windupRange, BOSS_RAMP.windupRange));
    else if (next === BOSS_STATE.EXHAUSTED) bossExhaustedSeconds = pickBossSeconds(rampRange(BOSS_AI.exhaustedRange, BOSS_RAMP.exhaustedRange));
    if (next === BOSS_STATE.SPRINT) {
      bossSprintHit = false;
      playSfx("horror", bossPan());
    } else if (next !== BOSS_STATE.WINDUP) {
      setBossGlow(0);
      setBossRing(1, 0, 14163474);
    }
  }
  function faceBoss(directionX, directionZ) {
    if (Math.abs(directionX) + Math.abs(directionZ) < 1e-6) return;
    boss.root.rotation.y = Math.atan2(directionX, directionZ);
  }
  function bossBlocked(x, z) {
    const margin = 1.2, f = CONFIG.fence;
    return Math.abs(x) > f.halfX - margin || Math.abs(z) > f.halfZ - margin;
  }
  function bossInsideObstacle(x, z) {
    const y = boss.root.position.y;
    for (const collider of colliders) {
      const b = collider.box;
      if (y + BOSS_CONFIG.height <= b.min.y || y >= b.max.y) continue;
      if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z) return collider;
    }
    return null;
  }
  let bossBlockedByPlayer = false;
  function moveBoss(dx, dz) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / BOSS_AI.stepLength)), sx = dx / steps, sz = dz / steps;
    let moved = false;
    bossBlockedByPlayer = false;
    for (let i = 0; i < steps; i++) {
      const oldX = boss.root.position.x, oldZ = boss.root.position.z;
      boss.root.position.x += sx;
      if (bossBlocked(boss.root.position.x, boss.root.position.z)) boss.root.position.x = oldX;
      else if (bossTouchesPlayer(boss.root.position.x, boss.root.position.z)) {
        boss.root.position.x = oldX;
        bossBlockedByPlayer = true;
      } else moved = true;
      boss.root.position.z += sz;
      if (bossBlocked(boss.root.position.x, boss.root.position.z)) boss.root.position.z = oldZ;
      else if (bossTouchesPlayer(boss.root.position.x, boss.root.position.z)) {
        boss.root.position.z = oldZ;
        bossBlockedByPlayer = true;
      } else moved = true;
    }
    boss.root.position.y = groundHeightAt(boss.root.position.x, boss.root.position.z);
    if (!bossPhaseNotified && bossInsideObstacle(boss.root.position.x, boss.root.position.z)) {
      bossPhaseNotified = true;
      showToast("保安大叔穿墙而过 · 不是 bug，他持证上岗");
    }
    return moved;
  }
  function playerIsGrounded() {
    if (player.grounded) return true;
    return player.root.position.y - supportHeightAt(player.root.position.x, player.root.position.z) < BOSS_AI.jumpDodgeHeight;
  }
  function bossTouchesPlayer(x, z) {
    if (!player || !playerIsGrounded()) return false;
    const dx = x - player.root.position.x, dz = z - player.root.position.z;
    return dx * dx + dz * dz < BOSS_AI.minSeparation * BOSS_AI.minSeparation;
  }
  function chaseBoss(dt, speed, distance) {
    if (distance < BOSS_AI.minSeparation) return;
    bossMoveDirection.copy(bossToPlayer).multiplyScalar(1 / distance);
    faceBoss(bossMoveDirection.x, bossMoveDirection.z);
    moveBoss(bossMoveDirection.x * speed * dt, bossMoveDirection.z * speed * dt);
  }
  function ramPlayer() {
    applyPlayerHit(bossSprintDirection.x, bossSprintDirection.z);
    if (!gameOver) {
      playSfx("hit", bossPan());
      addShake(0.32);
    }
  }
  function updateBossLean(target, dt) {
    boss.model.rotation.x += (target - boss.model.rotation.x) * (1 - Math.exp(-14 * dt));
    boss.model.position.y = boss.modelBaseY + 0.15 * Math.sin(Math.abs(boss.model.rotation.x));
    boss.model.position.z = boss.modelBaseZ;
  }
  function updateBoss(dt) {
    if (!boss || !player) return;
    if (gameOver || gameState !== STATE.BATTLE) {
      if (boss.currentAnimation !== "idle") playBossAnimation("idle");
      updateBossLean(0, dt);
      boss.mixer.update(dt);
      return;
    }
    bossTimer += dt;
    bossToPlayer.set(player.root.position.x - boss.root.position.x, 0, player.root.position.z - boss.root.position.z);
    const distance = bossToPlayer.length();
    let desired = "idle";
    if (bossAiState === BOSS_STATE.IDLE) {
      if (bossTimer >= BOSS_AI.idleSeconds) setBossState(BOSS_STATE.CHASE);
    } else if (bossAiState === BOSS_STATE.CHASE) {
      desired = "run";
      chaseBoss(dt, distance > BOSS_AI.approachDistance ? rampValue(BOSS_AI.approachSpeed, BOSS_RAMP.approachSpeed) : rampValue(BOSS_AI.chaseSpeed, BOSS_RAMP.chaseSpeed), distance);
      const warn = Math.max(0, Math.min(1, (BOSS_AI.warnDistance - distance) / (BOSS_AI.warnDistance - BOSS_AI.sprintTriggerDistance)));
      setBossGlow(warn * 0.35);
      setBossRing(1 + warn * 0.15, warn * 0.3, 14163474);
      if (distance <= BOSS_AI.sprintTriggerDistance) setBossState(BOSS_STATE.WINDUP);
    } else if (bossAiState === BOSS_STATE.WINDUP) {
      desired = boss.currentAnimation;
      faceBoss(bossToPlayer.x, bossToPlayer.z);
      const level = Math.min(1, bossTimer / bossWindupSeconds);
      setBossGlow(0.35 + level * 0.65);
      setBossRing(1.15 + level * 0.1, 0.3 + level * 0.5, 14163474);
      if (bossTimer >= bossWindupSeconds) {
        if (distance > 1e-3) bossSprintDirection.copy(bossToPlayer).multiplyScalar(1 / distance);
        else bossSprintDirection.set(Math.sin(boss.root.rotation.y), 0, Math.cos(boss.root.rotation.y));
        setBossState(BOSS_STATE.SPRINT);
      }
    } else if (bossAiState === BOSS_STATE.SPRINT) {
      desired = "sprint";
      const fade = Math.min(1, bossTimer / 0.1) * Math.max(0, 1 - bossTimer / BOSS_AI.sprintSeconds);
      setBossGlow(0.6 + fade * 0.4);
      setBossRing(1.25 + Math.sin(bossTimer * 18) * 0.15, 0.75, 14163474);
      if (distance > 1e-3) {
        const current = Math.atan2(bossSprintDirection.x, bossSprintDirection.z), target = Math.atan2(bossToPlayer.x, bossToPlayer.z);
        const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
        const angle = current + Math.max(-BOSS_AI.sprintTurnRate * dt, Math.min(BOSS_AI.sprintTurnRate * dt, delta));
        bossSprintDirection.set(Math.sin(angle), 0, Math.cos(angle));
      }
      faceBoss(bossSprintDirection.x, bossSprintDirection.z);
      const sprintSpeed = rampValue(BOSS_AI.sprintSpeed, BOSS_RAMP.sprintSpeed);
      const moved = moveBoss(bossSprintDirection.x * sprintSpeed * dt, bossSprintDirection.z * sprintSpeed * dt);
      const gap = Math.hypot(player.root.position.x - boss.root.position.x, player.root.position.z - boss.root.position.z);
      if (!bossSprintHit && (gap <= BOSS_AI.ramRadius || bossBlockedByPlayer) && playerIsGrounded()) {
        bossSprintHit = true;
        ramPlayer();
        bossRamSlide = BOSS_AI.ramFollowThrough;
        desired = "idle";
        setBossState(BOSS_STATE.EXHAUSTED);
      } else if (bossTimer >= BOSS_AI.sprintSeconds || !moved) {
        if (!bossSprintHit && moved) awardScore(SCORE_RULES.dodgePoints);
        desired = "idle";
        setBossState(BOSS_STATE.EXHAUSTED);
      }
    } else if (bossAiState === BOSS_STATE.EXHAUSTED) {
      desired = "idle";
      if (bossRamSlide > 0) {
        const ratio = bossRamSlide / BOSS_AI.ramFollowThrough;
        moveBoss(bossSprintDirection.x * rampValue(BOSS_AI.sprintSpeed, BOSS_RAMP.sprintSpeed) * ratio * dt, bossSprintDirection.z * rampValue(BOSS_AI.sprintSpeed, BOSS_RAMP.sprintSpeed) * ratio * dt);
        bossRamSlide = Math.max(0, bossRamSlide - dt);
      }
      if (bossTimer >= bossExhaustedSeconds) setBossState(BOSS_STATE.CHASE);
    }
    playBossAnimation(desired);
    updateBossLean(bossAiState === BOSS_STATE.SPRINT ? 0.3 : 0, dt);
    boss.mixer.update(dt);
  }
  function placeBoss(x, z) {
    if (!boss) return;
    boss.root.position.set(x, groundHeightAt(x, z), z);
  }
  function bossState() {
    if (!boss) return null;
    const distance = player ? Math.hypot(player.root.position.x - boss.root.position.x, player.root.position.z - boss.root.position.z) : 0;
    return { visible: boss.root.visible, state: bossAiState, timer: +bossTimer.toFixed(3), distance: +distance.toFixed(2), glow: +(boss.glow || 0).toFixed(3), position: boss.root.position.toArray(), rotation: boss.root.rotation.y, animation: boss.currentAnimation, actions: Object.keys(boss.actions), difficulty: +bossDifficulty().toFixed(3), windupSeconds: +bossWindupSeconds.toFixed(3), exhaustedSeconds: +bossExhaustedSeconds.toFixed(3) };
  }
  const SFX_FILES = Object.freeze({ punch: "", hit: "", horror: "", defeat: "" });
  const sfxAudioCache = {};
  let audioContext = null, audioMaster = null, audioBossPanner = null;
  function ensureAudio() {
    if (audioContext) return audioContext;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioContext = new Ctx();
      const limiter = audioContext.createDynamicsCompressor();
      limiter.threshold.value = -14;
      limiter.knee.value = 18;
      limiter.ratio.value = 6;
      limiter.attack.value = 3e-3;
      limiter.release.value = 0.18;
      audioMaster = audioContext.createGain();
      audioMaster.gain.value = 0.55;
      audioMaster.connect(limiter);
      limiter.connect(audioContext.destination);
      if (audioContext.createStereoPanner) {
        audioBossPanner = audioContext.createStereoPanner();
        audioBossPanner.connect(audioMaster);
      }
    } catch (error) {
      console.warn("[sfx] 音频初始化失败", error);
      audioContext = null;
    }
    return audioContext;
  }
  function sfxVary() {
    return 0.92 + Math.random() * 0.16;
  }
  function sfxNoise(ctx, { duration = 0.2, attack = 5e-3, hold = 0, frequency = 900, q = 0.8, type = "bandpass", gain = 0.5, sweepTo = 0 }) {
    const now = ctx.currentTime, length = Math.max(1, Math.floor(ctx.sampleRate * duration)), buffer = ctx.createBuffer(1, length, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, now);
    filter.Q.value = q;
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, now + duration);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(1e-4, now);
    amp.gain.linearRampToValueAtTime(gain, now + attack);
    if (hold > 0) amp.gain.setValueAtTime(gain, now + attack + Math.min(hold, duration - attack - 0.01));
    amp.gain.exponentialRampToValueAtTime(1e-4, now + duration);
    source.connect(filter);
    filter.connect(amp);
    amp.connect(audioMaster);
    source.start(now);
    source.stop(now + duration + 0.02);
  }
  function sfxTone(ctx, { frequency = 220, duration = 0.2, attack = 4e-3, hold = 0, type = "sine", gain = 0.4, sweepTo = 0, delay = 0, lowpass = 0, vibratoRate = 0, vibratoDepth = 0 }) {
    const now = ctx.currentTime + delay, osc = ctx.createOscillator(), amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, now);
    if (sweepTo) osc.frequency.exponentialRampToValueAtTime(sweepTo, now + duration);
    if (vibratoRate > 0 && vibratoDepth > 0) {
      const lfo = ctx.createOscillator(), lfoDepth = ctx.createGain();
      lfo.frequency.value = vibratoRate;
      lfoDepth.gain.value = vibratoDepth;
      lfo.connect(lfoDepth);
      lfoDepth.connect(osc.frequency);
      lfo.start(now);
      lfo.stop(now + duration + 0.02);
    }
    amp.gain.setValueAtTime(1e-4, now);
    amp.gain.linearRampToValueAtTime(gain, now + attack);
    if (hold > 0) amp.gain.setValueAtTime(gain, now + attack + Math.min(hold, duration - attack - 0.01));
    amp.gain.exponentialRampToValueAtTime(1e-4, now + duration);
    if (lowpass > 0) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = lowpass;
      osc.connect(filter);
      filter.connect(amp);
    } else osc.connect(amp);
    amp.connect(audioMaster);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }
  const SFX_SYNTH = Object.freeze({
    punch(ctx) {
      const v = sfxVary();
      sfxTone(ctx, { frequency: 540 * v, duration: 0.1, attack: 3e-3, type: "triangle", gain: 0.34, sweepTo: 1240 * v });
      sfxTone(ctx, { frequency: 1320 * v, duration: 0.08, attack: 3e-3, type: "sine", gain: 0.16, sweepTo: 1980 * v, delay: 0.035 });
      sfxNoise(ctx, { duration: 0.06, attack: 4e-3, frequency: 3400 * v, q: 1.3, type: "bandpass", gain: 0.12, sweepTo: 1500 * v });
    },
    // 挥拳：三角波上滑 + 高频点缀 + 短促带通噪声
    hit(ctx) {
      const v = sfxVary();
      sfxTone(ctx, { frequency: 150 * v, duration: 0.2, type: "sine", gain: 0.75, sweepTo: 48 });
      sfxNoise(ctx, { duration: 0.07, attack: 2e-3, frequency: 1100 * v, q: 0.9, type: "bandpass", gain: 0.5 });
      sfxNoise(ctx, { duration: 0.03, attack: 1e-3, frequency: 5200, q: 1.5, type: "highpass", gain: 0.26 });
    },
    // 冲撞：低频闷响 + 带通破裂声 + 高通瞬态
    horror(ctx) {
      const v = sfxVary();
      sfxTone(ctx, { frequency: 52, duration: 1.1, attack: 0.06, hold: 0.5, type: "sine", gain: 0.3, sweepTo: 38 });
      sfxTone(ctx, { frequency: 110 * v, duration: 1.1, attack: 0.09, hold: 0.45, type: "sawtooth", gain: 0.15, sweepTo: 233 * v, lowpass: 820 });
      sfxTone(ctx, { frequency: 116.5 * v, duration: 1.1, attack: 0.09, hold: 0.45, type: "sawtooth", gain: 0.13, sweepTo: 247 * v, lowpass: 820 });
      sfxTone(ctx, { frequency: 1568 * v, duration: 0.95, attack: 0.32, hold: 0.35, type: "sine", gain: 0.08, sweepTo: 2093 * v, delay: 0.05, vibratoRate: 9, vibratoDepth: 26 });
      sfxTone(ctx, { frequency: 1661 * v, duration: 0.95, attack: 0.32, hold: 0.35, type: "sine", gain: 0.06, sweepTo: 2217 * v, delay: 0.05, vibratoRate: 7.3, vibratoDepth: 22 });
      sfxNoise(ctx, { duration: 1.05, attack: 0.28, hold: 0.4, frequency: 300 * v, q: 0.8, type: "bandpass", gain: 0.55, sweepTo: 1500 * v });
    },
    defeat(ctx) {
      [784, 622, 494].forEach((f, i) => sfxTone(ctx, { frequency: f, duration: 0.26, attack: 6e-3, type: "triangle", gain: 0.26, sweepTo: f * 0.94, delay: i * 0.17 }));
      sfxTone(ctx, { frequency: 392, duration: 0.5, attack: 0.02, hold: 0.12, type: "sine", gain: 0.2, sweepTo: 294, delay: 0.51 });
    }
    // 失败：三音下行 + 收尾长音
  });
  function playSfx(name, pan = 0) {
    const file = SFX_FILES[name];
    if (file) {
      let audio = sfxAudioCache[name];
      if (!audio) {
        audio = new Audio(file);
        audio.preload = "auto";
        sfxAudioCache[name] = audio;
      }
      audio.currentTime = 0;
      const played = audio.play();
      if (played && played.catch) played.catch(() => {
      });
      return;
    }
    const ctx = ensureAudio();
    if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume().catch(() => {
    });
    const synth = SFX_SYNTH[name];
    if (!synth) return;
    if (!audioBossPanner) {
      synth(ctx);
      return;
    }
    audioBossPanner.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime, 0.01);
    const previous = audioMaster;
    audioMaster = audioBossPanner;
    try {
      synth(ctx);
    } finally {
      audioMaster = previous;
    }
  }
  function panOf(position, scale = 1) {
    const dx = position.x - camera.position.x, dz = position.z - camera.position.z, length = Math.hypot(dx, dz) || 1, e = camera.matrixWorld.elements;
    return Math.max(-1, Math.min(1, (dx * e[0] + dz * e[2]) / length * scale));
  }
  function bossPan() {
    return boss && camera ? panOf(boss.root.position) : 0;
  }
  function unlockAudio() {
    const ctx = ensureAudio();
    if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {
    });
  }
  addEventListener("pointerdown", unlockAudio);
  addEventListener("touchend", unlockAudio, { passive: true });
  addEventListener("click", unlockAudio);
  let toastTimer = 0;
  function showToast(text, duration = 3200) {
    const el = document.getElementById("toast");
    if (!el) return;
    clearTimeout(toastTimer);
    el.textContent = text;
    el.classList.add("show");
    toastTimer = setTimeout(() => {
      el.classList.remove("show");
      toastTimer = 0;
    }, duration);
  }
  let shakeAmount = 0;
  const shakeOffset = new THREE.Vector3();
  function addShake(amount) {
    shakeAmount = Math.max(shakeAmount, amount);
  }
  function beginFrameShake() {
    camera.position.sub(shakeOffset);
    shakeOffset.set(0, 0, 0);
  }
  function endFrameShake(dt) {
    shakeAmount = Math.max(0, shakeAmount - dt * 0.9);
    if (shakeAmount <= 0) return;
    shakeOffset.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(shakeAmount * 2);
    camera.position.add(shakeOffset);
  }
  const adrenaline = document.getElementById("adrenaline");
  let adrenalineLevel = 0, adrenalineShown = false;
  function updateAdrenaline(distance, active, pressure = 1) {
    const level = active ? Math.max(0, Math.min(1, (40 - distance) / 37)) * pressure : 0;
    const shouldShow = level > 0.02;
    if (Math.abs(level - adrenalineLevel) < 0.01 && shouldShow === adrenalineShown) return;
    adrenalineLevel = level;
    adrenalineShown = shouldShow;
    if (!adrenaline) return;
    adrenaline.style.opacity = level.toFixed(3);
    adrenaline.style.setProperty("--beat", (0.74 - level * 0.44).toFixed(2) + "s");
    adrenaline.classList.toggle("show", shouldShow);
  }
  const keys = /* @__PURE__ */ Object.create(null), clock = new THREE.Clock();
  let fallbackLook = false, lastMoveSpeed = 0, lockHintTimer = 0;
  let perfElapsed = 0, perfFrames = 0, perfWarmup = 120, renderPixelRatio = renderer.getPixelRatio(), pixelRatioCeiling = Math.min(devicePixelRatio, MAX_PIXEL_RATIO);
  const followFocus = new THREE.Vector3(), moveDirection = new THREE.Vector3(), forward = new THREE.Vector3(), right = new THREE.Vector3();
  const viewDirection = new THREE.Vector3(), desiredCamera = new THREE.Vector3(), headPosition = new THREE.Vector3(), cameraOffset = new THREE.Vector3(), footWorld = new THREE.Vector3(), cameraKickOffset = new THREE.Vector3();
  const motionState = document.getElementById("motionState"), viewModeLabel = document.getElementById("viewModeLabel");
  function groundHeightAt(x, z) {
    if (Math.abs(x) <= CONFIG.field.length / 2 && Math.abs(z) <= CONFIG.field.width / 2) return 0.061;
    const half = CONFIG.track.straight / 2, cx = Math.max(-half, Math.min(half, x));
    const distance = Math.hypot(x - cx, z), outer = CONFIG.track.innerRadius + CONFIG.track.lanes * CONFIG.track.laneWidth;
    if (distance <= CONFIG.track.innerRadius) return 0.027;
    return distance <= outer ? 0.014 : -0.015;
  }
  function colliderAt(x, z, y = player.root.position.y) {
    const radius = 0.31, top = y + player.height;
    for (const collider of colliders) {
      const b = collider.box;
      if (top <= b.min.y || y >= b.max.y) continue;
      const closestX = Math.max(b.min.x, Math.min(b.max.x, x)), closestZ = Math.max(b.min.z, Math.min(b.max.z, z));
      const dx = x - closestX, dz = z - closestZ;
      if (dx * dx + dz * dz < radius * radius) return collider;
    }
    return null;
  }
  function collidesAt(x, z, y = player.root.position.y) {
    return colliderAt(x, z, y) !== null;
  }
  function cameraBlocked(x, y, z) {
    for (const collider of colliders) {
      const b = collider.box;
      if (y < b.min.y - 0.15 || y > b.max.y + 0.15) continue;
      if (x > b.min.x - 0.2 && x < b.max.x + 0.2 && z > b.min.z - 0.2 && z < b.max.z + 0.2) return true;
    }
    return false;
  }
  function supportHeightAt(x, z, y = player.root.position.y) {
    let h = groundHeightAt(x, z);
    const margin = 0.31;
    for (const collider of colliders) {
      const b = collider.box;
      if (b.max.y <= h + 5e-3 || b.max.y > y + 0.06) continue;
      if (x < b.min.x - margin || x > b.max.x + margin || z < b.min.z - margin || z > b.max.z + margin) continue;
      if (b.max.y > h) h = b.max.y;
    }
    return h;
  }
  function moveWithCollisions(dx, dz) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.1)), sx = dx / steps, sz = dz / steps;
    for (let i = 0; i < steps; i++) {
      const oldX = player.root.position.x;
      player.root.position.x += sx;
      if (colliderAt(player.root.position.x, player.root.position.z)) {
        player.root.position.x = oldX;
        player.planarVelocity.x = 0;
      }
      const oldZ = player.root.position.z;
      player.root.position.z += sz;
      if (colliderAt(player.root.position.x, player.root.position.z)) {
        player.root.position.z = oldZ;
        player.planarVelocity.z = 0;
      }
    }
    for (let iter = 0; iter < 3; iter++) {
      const hit = colliderAt(player.root.position.x, player.root.position.z);
      if (!hit) break;
      const b = hit.box, px = player.root.position.x, pz = player.root.position.z;
      const cx = Math.max(b.min.x, Math.min(b.max.x, px)), cz = Math.max(b.min.z, Math.min(b.max.z, pz));
      const ddx = px - cx, ddz = pz - cz, d2 = ddx * ddx + ddz * ddz;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2), push = 0.31 - d;
        player.root.position.x += ddx / d * push;
        player.root.position.z += ddz / d * push;
      } else {
        const exL = px - b.min.x + 0.31, exR = b.max.x - px + 0.31, exF = pz - b.min.z + 0.31, exB = b.max.z - pz + 0.31;
        const m = Math.min(exL, exR, exF, exB);
        if (m === exL) player.root.position.x = b.min.x - 0.31;
        else if (m === exR) player.root.position.x = b.max.x + 0.31;
        else if (m === exF) player.root.position.z = b.min.z - 0.31;
        else player.root.position.z = b.max.z + 0.31;
      }
    }
  }
  function setMotionLabel(name) {
    const labels = { idle: "静止", walk: "步行", ninja: "忍者加速", drunk: "虚弱跑动", orc: "虚弱站立", jump: "移动跳", joyful: "原地跳", fall: "倒地", hit: "受击", hookPunch: "勾拳", punchCombo: "组合拳", roundhouseKick: "回旋踢" };
    if (motionState.dataset.state !== name) {
      motionState.dataset.state = name;
      motionState.innerHTML = "<i></i>" + labels[name];
    }
  }
  function tryJump() {
    if (!player || !player.grounded || gameOver || hitStunTimer > 0 || stamina < STAMINA_RULES.weakThreshold) return;
    stamina = Math.max(0, stamina - 4);
    const sprinting = movementInput() && shiftHeld();
    player.jumpType = sprinting ? "jump" : "joyful";
    player.grounded = false;
    player.verticalVelocity = PLAYER_CONFIG.jumpVelocity;
    player.root.position.y += 2e-3;
    if (attackTimer <= 0) {
      player.actions[player.jumpType].reset().play();
      setPlayerAnimation(player.jumpType);
    }
  }
  function resetCamera() {
    if (!player) return;
    thirdDistance = 6;
    baseFov = 60;
    camera.fov = 60;
    camera.updateProjectionMatrix();
    if (viewMode === "first") {
      camera.position.copy(player.root.position).add(new THREE.Vector3(0, 1.67, 0));
      camera.lookAt(player.root.position.clone().add(new THREE.Vector3(0, 1.67, -5)));
    } else {
      camera.position.copy(player.root.position).add(new THREE.Vector3(0, 2.6, 6));
      camera.lookAt(player.root.position.clone().add(new THREE.Vector3(0, 1.18, -1)));
    }
  }
  function toggleView() {
    if (!player || gameOver) return;
    viewMode = viewMode === "third" ? "first" : "third";
    syncPlayerAppearance();
    player.speedTrail.group.visible = false;
    viewModeLabel.textContent = viewMode === "third" ? "第三人称" : "第一人称";
    camera.getWorldDirection(viewDirection);
    if (viewMode === "third") {
      followFocus.copy(player.root.position).add(new THREE.Vector3(0, 1.25, 0));
      camera.position.copy(followFocus).addScaledVector(viewDirection, -thirdDistance);
    }
    player.bobPhase = 0;
    player.bobStrength = 0;
  }
  function resetPlayer() {
    if (!player) return;
    player.root.position.set(PLAYER_CONFIG.spawn[0], groundHeightAt(...PLAYER_CONFIG.spawn), PLAYER_CONFIG.spawn[1]);
    player.planarVelocity.set(0, 0, 0);
    player.verticalVelocity = 0;
    player.grounded = true;
    player.jumpType = null;
    player.visual.rotation.set(0, Math.PI, 0);
    footLift = 0;
    player.visual.position.y = 0;
    Object.keys(keys).forEach((key) => keys[key] = false);
    resetCamera();
  }
  function setPlayerAnimation(name) {
    if (gameOver && name !== "fall") return;
    const next = player.actions[name];
    if (!next) return;
    if (player.currentAction !== next) {
      const previous = player.currentAction;
      next.reset().setEffectiveWeight(1).play();
      if (previous) previous.crossFadeTo(next, CROSSFADE.locomotion, false);
      player.currentAction = next;
    }
    player.currentAnimation = name;
    setMotionLabel(name);
  }
  function staminaStage() {
    return stamina <= 0 ? "exhausted" : stamina < STAMINA_RULES.weakThreshold ? "weak" : "normal";
  }
  function shiftHeld() {
    return !!(keys.ShiftLeft || keys.ShiftRight);
  }
  const staminaUICache = { key: "", healthKey: "", warning: null };
  function updateStaminaUI() {
    const stage = staminaStage(), dimmed = stamina >= 99.99 && player.currentAnimation === "idle", key = stage + "-" + dimmed, panel = document.getElementById("staminaPanel"), names = { normal: "正常", weak: "虚弱", exhausted: "力竭" };
    if (staminaUICache.key !== key) {
      staminaUICache.key = key;
      panel.className = "stamina-panel state-" + stage + (dimmed ? " dimmed" : "");
      document.getElementById("staminaState").textContent = "体力 · " + names[stage];
    }
    document.getElementById("staminaFill").style.transform = "scaleX(" + stamina / 100 + ")";
    const healthStage = health <= 0 ? "depleted" : health <= 30 ? "critical" : health < 100 ? "hurt" : "full";
    if (staminaUICache.healthKey !== healthStage) {
      staminaUICache.healthKey = healthStage;
      const healthPanel = document.getElementById("healthPanel"), healthLabel = document.getElementById("healthLabel");
      if (healthPanel) healthPanel.className = "health-panel state-" + healthStage;
      if (healthLabel) healthLabel.textContent = healthStage === "full" ? "生命 · 完好" : healthStage === "hurt" ? "生命 · 受损" : healthStage === "critical" ? "生命 · 危险" : "生命 · 耗尽";
    }
    const healthFill = document.getElementById("healthFill");
    if (healthFill) healthFill.style.transform = "scaleX(" + health / HEALTH_RULES.max + ")";
    const warning = stamina === 0 && health > 0 && !gameOver;
    if (staminaUICache.warning !== warning) {
      staminaUICache.warning = warning;
      document.getElementById("deathWarning").hidden = !warning;
      document.body.classList.toggle("death-running", warning);
    }
    if (warning) {
      const progress2 = 1 - health / HEALTH_RULES.max, duration = 1.5 - progress2 * 1.1;
      document.getElementById("deathVignette").style.setProperty("--breath-duration", duration.toFixed(2) + "s");
    }
  }
  function updateStamina(dt, moving, sprinting, ninja) {
    const exhaustedRun = stamina === 0 && shiftHeld() && (hitStunTimer > 0 || hitRecoverTimer > 0 || lastMoveSpeed > 0.8);
    const stage = staminaStage(), exerting = sprinting && lastMoveSpeed > 0.8;
    if (exerting) {
      if (stage === "normal") stamina -= (ninja ? 10 : 6) * dt;
      else if (stage === "weak") stamina -= 5 * dt;
    } else if (!exhaustedRun && player.grounded) {
      stamina += (moving ? 8 : 12) * dt;
    }
    stamina = Math.max(0, Math.min(100, stamina));
    if (stamina < 1e-6) stamina = 0;
    if (!gameOver && stamina === 0 && health > 0) {
      health = Math.max(0, health - HEALTH_RULES.staminaZeroDrain * dt);
      if (health <= 0) triggerDeath();
    }
    uiTimer -= dt;
    if (uiTimer <= 0) {
      uiTimer = 0.05;
      updateStaminaUI();
    }
  }
  const PLAYER_ATTACK = Object.freeze({
    windupTimeScale: 3.4,
    // 蓄力段倍速
    strikeTimeScale: 2.2,
    // 出击段倍速
    recoverTimeScale: 3.4,
    // 收招段倍速
    cameraPush: 0.85,
    // 出击镜头前推距离（米）
    fovKick: 7,
    // 出击 FOV 收紧角度（度）
    impactRise: 0.08,
    // 冲击缓入时长（秒）：镜头前推与 FOV 沿同一条包络平滑到位
    impactFall: 6
    // 冲击到位后的回落速率
  });
  const PLAYER_ATTACK_TIMING = Object.freeze({
    hookPunch: { windupEnd: 0.37, strikes: [0.45], tailStart: 0.53, chain: 0.58 },
    // 勾拳：右臂在 45% 处打出
    punchCombo: { windupEnd: 0.19, strikes: [0.27, 0.48, 0.58], tailStart: 0.62, chain: 0.66 },
    // 组合拳：三击在 27%/48%/58%，每一击都有镜头冲击
    roundhouseKick: { windupEnd: 0.3, strikes: [0.38], tailStart: 0.46, chain: 0.52 }
    // 回旋踢：右腿在 38% 处踢出
  });
  const CROSSFADE = Object.freeze({ attack: 0.12, hit: 0.08, locomotion: 0.15 });
  let attackTimer = 0, attackName = null, attackAction = null, attackDuration = 0, attackWindupAt = 0, attackTailAt = 0, attackChainAt = 0, attackStrikes = [], attackStrikeIndex = 0, lastAttackName = null;
  let impactFrom = 0, impactPeak = 0, impactTime = 0, impactValue = 0;
  function triggerImpact(amplitude) {
    impactFrom = impactValue;
    impactPeak = Math.max(amplitude, Math.min(1.25, impactValue + amplitude * 0.45));
    impactTime = 0;
  }
  function resetImpact() {
    impactFrom = 0;
    impactPeak = 0;
    impactTime = PLAYER_ATTACK.impactRise;
    impactValue = 0;
  }
  function updateImpact(dt) {
    if (impactTime < PLAYER_ATTACK.impactRise) {
      impactTime = Math.min(PLAYER_ATTACK.impactRise, impactTime + dt);
      const t = impactTime / PLAYER_ATTACK.impactRise;
      impactValue = impactFrom + (impactPeak - impactFrom) * t * t * (3 - 2 * t);
    } else if (impactValue > 0) {
      impactValue *= Math.exp(-PLAYER_ATTACK.impactFall * dt);
      if (impactValue < 1e-3) impactValue = 0;
    }
  }
  function applyPlayerHit(dirX, dirZ) {
    if (!player || gameOver) return false;
    const damage = Math.round(HEALTH_RULES.bossRamMin + Math.random() * (HEALTH_RULES.bossRamMax - HEALTH_RULES.bossRamMin));
    if (player.hasHair && !(hairProp && hairProp.visible)) dropPlayerHair(damage);
    health = Math.max(0, health - damage);
    updateStaminaUI();
    if (health <= 0) {
      triggerDeath();
      return true;
    }
    const length = Math.hypot(dirX, dirZ) || 1;
    knockback.set(dirX / length, 0, dirZ / length).multiplyScalar(PLAYER_HIT.knockbackSpeed);
    player.planarVelocity.copy(knockback);
    player.verticalVelocity = PLAYER_HIT.knockbackLift;
    player.grounded = false;
    player.jumpType = null;
    hitStunTimer = PLAYER_HIT.stunSeconds;
    attackTimer = 0;
    attackName = null;
    attackAction = null;
    attackStrikeIndex = attackStrikes.length;
    const next = player.actions.hit;
    if (next) {
      const previous = player.currentAction;
      next.setEffectiveTimeScale(PLAYER_HIT.timeScale);
      next.reset();
      next.setEffectiveWeight(1);
      next.play();
      if (previous && previous !== next) previous.crossFadeTo(next, CROSSFADE.hit, false);
      player.currentAction = next;
      player.currentAnimation = "hit";
      setMotionLabel("hit");
    }
    return true;
  }
  function startPlayerAttack() {
    if (!player || gameOver || hitStunTimer > 0) return false;
    if (attackTimer > 0 && attackDuration - attackTimer < attackChainAt) return false;
    const pool = PLAYER_ATTACK_ACTIONS.filter((name2) => name2 !== lastAttackName && player.actions[name2]);
    const candidates = pool.length ? pool : PLAYER_ATTACK_ACTIONS.filter((name2) => player.actions[name2]);
    if (!candidates.length) {
      console.warn("[attack] 没有可用的攻击动作");
      return false;
    }
    const name = candidates[Math.floor(Math.random() * candidates.length)], action = player.actions[name];
    const timing = PLAYER_ATTACK_TIMING[name] || { windupEnd: 0.25, strikes: [0.3], tailStart: 0.5, chain: 0.6 }, clipSeconds = action.getClip().duration;
    const segments = [[0, timing.windupEnd, PLAYER_ATTACK.windupTimeScale], [timing.windupEnd, timing.tailStart, PLAYER_ATTACK.strikeTimeScale], [timing.tailStart, 1, PLAYER_ATTACK.recoverTimeScale]];
    const timeAt = (progress2) => {
      let t = 0;
      for (const [from, to, scale] of segments) {
        if (progress2 <= from) break;
        t += clipSeconds * (Math.min(progress2, to) - from) / scale;
      }
      return t;
    };
    attackDuration = timeAt(1);
    attackTimer = attackDuration;
    attackWindupAt = timeAt(timing.windupEnd);
    attackTailAt = timeAt(timing.tailStart);
    attackChainAt = timeAt(timing.chain);
    attackStrikes = timing.strikes.map(timeAt);
    attackStrikeIndex = 0;
    attackName = name;
    attackAction = action;
    lastAttackName = name;
    action.setEffectiveTimeScale(PLAYER_ATTACK.windupTimeScale);
    const previous = player.currentAction;
    action.reset();
    action.setEffectiveWeight(1);
    action.play();
    if (previous && previous !== action) previous.crossFadeTo(action, CROSSFADE.attack, false);
    player.currentAction = action;
    player.currentAnimation = name;
    setMotionLabel(name);
    return true;
  }
  function setResultCard(eyebrowText, titleText, descriptionHtml) {
    const eyebrow = document.querySelector(".game-eyebrow"), title = document.getElementById("gameOverTitle"), description = document.querySelector(".game-description");
    if (eyebrow) eyebrow.textContent = eyebrowText;
    if (title) title.textContent = titleText;
    if (description) description.innerHTML = descriptionHtml;
  }
  function triggerDeath() {
    if (gameOver) return;
    stopBattleTimer();
    if (viewMode === "first") toggleView();
    controls.enabled = false;
    gameOver = true;
    health = 0;
    clearTimeout(lockHintTimer);
    lockHintTimer = 0;
    attackTimer = 0;
    resetImpact();
    hitStunTimer = 0;
    hitRecoverTimer = 0;
    knockback.set(0, 0, 0);
    Object.keys(keys).forEach((key) => keys[key] = false);
    player.speedTrail.group.visible = false;
    document.body.classList.add("is-dead");
    player.planarVelocity.set(0, 0, 0);
    player.verticalVelocity = 0;
    player.grounded = true;
    player.jumpType = null;
    updateAdrenaline(0, false);
    setBossGlow(0);
    setBossRing(1, 0, 16726824);
    shakeAmount = 0;
    playSfx("defeat");
    setResultCard("生命耗尽", "你被淘汰了！", "体力见底后生命会持续流失，被保安大叔冲撞也会受伤。<br>重新调整节奏，再来一次。");
    player.root.position.y = supportHeightAt(player.root.position.x, player.root.position.z, player.root.position.y);
    controls.unlock();
    setPlayerAnimation("fall");
    updateStaminaUI();
    const fallClip = player.actions.fall && player.actions.fall.getClip();
    const fallbackSeconds = Math.max(1.5, Math.min(8, (fallClip ? fallClip.duration : 2.6) + 0.8));
    clearTimeout(deathFallbackTimer);
    deathFallbackTimer = setTimeout(() => {
      if (gameOver) showGameOverPanel();
    }, fallbackSeconds * 1e3);
  }
  function resetGame() {
    if (!player) return;
    stamina = 100;
    health = HEALTH_RULES.max;
    gameOver = false;
    deathAnimationFinished = false;
    clearTimeout(deathFallbackTimer);
    deathFallbackTimer = 0;
    document.getElementById("gameOver").classList.remove("show");
    resetHair();
    player.invisible = false;
    attackTimer = 0;
    attackName = null;
    attackAction = null;
    attackDuration = 0;
    lastAttackName = null;
    resetImpact();
    hitStunTimer = 0;
    hitRecoverTimer = 0;
    knockback.set(0, 0, 0);
    shakeAmount = 0;
    updateAdrenaline(0, false);
    controls.enabled = true;
    lastMoveSpeed = 0;
    clearTimeout(lockHintTimer);
    lockHintTimer = 0;
    document.body.classList.remove("is-dead", "death-running");
    document.getElementById("lockHint").style.opacity = "";
    player.speedTrail.group.visible = false;
    scanProgress = 0;
    scanBlocked = false;
    staminaUICache.key = "";
    staminaUICache.healthKey = "";
    staminaUICache.warning = null;
    Object.values(player.actions).forEach((action) => action.stop());
    player.mixer.setTime(0);
    player.currentAction = player.actions.idle;
    player.currentAnimation = "idle";
    player.currentAction.reset().setEffectiveWeight(1).play();
    viewMode = "third";
    syncPlayerAppearance();
    viewModeLabel.textContent = "第三人称";
    resetPlayer();
    setMotionLabel("idle");
    updateStaminaUI();
    setState(STATE.ROAM);
    hideBoss();
    syncStateUI();
    resetBattleTimer();
    resetBattleScore();
  }
  function restartGame() {
    if (!player) return;
    resetGame();
  }
  function systemState() {
    return { state: gameState, scanProgress, stamina, health: +health.toFixed(2), attacking: +attackTimer.toFixed(3), attackName, hitStun: +hitStunTimer.toFixed(3), gameOver, deathAnimationFinished, stage: staminaStage(), currentAnimation: player.currentAnimation, boss: bossState() };
  }
  function debugSetStamina(value) {
    stamina = Math.max(0, Math.min(100, value));
    updateStaminaUI();
  }
  function debugSetHealth(value) {
    health = Math.max(0, Math.min(HEALTH_RULES.max, value));
    updateStaminaUI();
  }
  const STATE = Object.freeze({ ROAM: "STATE_ROAM", SCANNING: "STATE_SCANNING", STORY: "STATE_STORY", BATTLE: "STATE_BATTLE" });
  const SCAN_RULES = Object.freeze({ radius: 2, seconds: 2, stillSpeed: 0.25, sectorDegrees: 120 });
  const faceTerminals = [];
  const scanSectors = [];
  let gameState = STATE.ROAM, scanProgress = 0, scanBlocked = false;
  let battlePending = false;
  const roamHint = document.getElementById("roamHint"), scanPanel = document.getElementById("scanPanel"), scanFill = document.getElementById("scanFill"), scanSub = document.getElementById("scanSub"), storyOverlay = document.getElementById("storyOverlay"), storyHint = document.getElementById("storyHint");
  function syncStoryHint() {
    if (!storyHint) return;
    if (battlePending) storyHint.textContent = "对手正在入场…";
    else storyHint.textContent = isTouchDevice ? "点击屏幕开始游戏" : "按空格键开始游戏";
  }
  function requestBattle() {
    if (gameState !== STATE.STORY || battlePending) return;
    if (boss) {
      setState(STATE.BATTLE);
      return;
    }
    battlePending = true;
    syncStoryHint();
  }
  const battleTimer = document.getElementById("battleTimer"), battleTimerValue = document.getElementById("battleTimerValue"), battleScore = document.getElementById("battleScore"), battleScoreValue = document.getElementById("battleScoreValue"), battleScorePulse = document.getElementById("battleScorePulse"), finalScore = document.getElementById("finalScore");
  let battleStartedAt = 0, battleElapsedMs = 0, battleRunning = false, lastTimerText = "00:00", battleTimerInterval = 0;
  let score = 0, scoreIntervals = 0;
  function formatScore(value) {
    return String(Math.max(0, Math.floor(value))).padStart(3, "0");
  }
  function awardScore(amount) {
    if (!amount || gameOver) return;
    score += amount;
    if (battleScoreValue) battleScoreValue.textContent = formatScore(score);
    if (battleScorePulse) {
      battleScorePulse.textContent = "+" + amount;
      battleScorePulse.classList.remove("show");
      void battleScorePulse.offsetWidth;
      battleScorePulse.classList.add("show");
    }
  }
  function awardBattleTimeBonus() {
    const ms = battleRunning ? performance.now() - battleStartedAt : battleElapsedMs;
    const intervals = Math.floor(ms / SCORE_RULES.intervalMs);
    if (intervals > scoreIntervals) {
      const gained = intervals - scoreIntervals;
      scoreIntervals = intervals;
      awardScore(gained * SCORE_RULES.intervalPoints);
    }
  }
  function updateBattleTimer() {
    awardBattleTimeBonus();
    const ms = battleRunning ? performance.now() - battleStartedAt : battleElapsedMs;
    const total = Math.floor(ms / 1e3), minutes = Math.floor(total / 60), seconds = total % 60;
    const text = String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0");
    if (text !== lastTimerText) {
      lastTimerText = text;
      if (battleTimerValue) battleTimerValue.textContent = text;
    }
  }
  function startBattleTimer() {
    clearInterval(battleTimerInterval);
    battleTimerInterval = setInterval(updateBattleTimer, 100);
    battleElapsedMs = 0;
    battleStartedAt = performance.now();
    battleRunning = true;
    updateBattleTimer();
  }
  function stopBattleTimer() {
    clearInterval(battleTimerInterval);
    battleTimerInterval = 0;
    if (battleRunning) {
      battleElapsedMs = performance.now() - battleStartedAt;
      battleStartedAt = 0;
      battleRunning = false;
    }
    updateBattleTimer();
  }
  function resetBattleTimer() {
    clearInterval(battleTimerInterval);
    battleTimerInterval = 0;
    battleStartedAt = 0;
    battleElapsedMs = 0;
    battleRunning = false;
    lastTimerText = "00:00";
    if (battleTimerValue) battleTimerValue.textContent = "00:00";
  }
  function resetBattleScore() {
    score = 0;
    scoreIntervals = 0;
    if (battleScoreValue) battleScoreValue.textContent = formatScore(score);
    if (battleScorePulse) {
      battleScorePulse.textContent = "";
      battleScorePulse.classList.remove("show");
    }
    if (finalScore) finalScore.textContent = formatScore(score);
  }
  const LEADERBOARD = Object.freeze({ endpoint: "api/leaderboard", gameOverLimit: 5 });
  const leaderboardEl = document.getElementById("leaderboard"), leaderboardBody = document.getElementById("leaderboardBody");
  const gameRank = document.getElementById("gameRank"), gameRankStatus = document.getElementById("gameRankStatus"), gameRankList = document.getElementById("gameRankList");
  let leaderboardRequest = 0;
  function leaderboardDeviceId() {
    try {
      const KEY = "run.device.id";
      let id = localStorage.getItem(KEY);
      if (!id) {
        id = [...crypto.getRandomValues(new Uint8Array(12))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
        localStorage.setItem(KEY, id);
      }
      return id;
    } catch (error) {
      return "";
    }
  }
  function savedLeaderboardEntry() {
    try {
      const raw = localStorage.getItem("run.leaderboard.entry");
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }
  function rememberLeaderboardEntry(id, scoreValue, timeMs) {
    try {
      if (id) localStorage.setItem("run.leaderboard.entry", JSON.stringify({ id, score: scoreValue, timeMs }));
    } catch (error) {
    }
  }
  function formatDuration(ms) {
    const total = Math.max(0, Math.floor((ms || 0) / 1e3));
    return String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
  }
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  }
  function renderLeaderboardTable(entries, highlightId, gapLast) {
    if (!entries.length) return '<p class="lb-status">榜上还没有人。撑过第一次冲刺，你就是第一名。</p>';
    const rows = entries.map((entry, index) => {
      const rank = entry.rank || index + 1;
      const mine = !!(entry.mine || (highlightId && entry.id === highlightId));
      const tag = mine ? '<span class="lb-me">我</span>' : "";
      const gap = gapLast && index === entries.length - 1 && entries.length > 1 ? '<tr class="lb-gap"><td colspan="4">…</td></tr>' : "";
      return gap + "<tr" + (mine ? ' class="me"' : "") + '><td class="lb-rank' + (rank <= 3 ? " top" : "") + '">' + String(rank).padStart(2, "0") + "</td><td>" + tag + escapeHtml(entry.region || "未知地区") + '</td><td class="num lb-score">' + formatScore(entry.score) + '</td><td class="num lb-time">' + formatDuration(entry.timeMs) + "</td></tr>";
    }).join("");
    return '<table class="lb-table"><thead><tr><th>#</th><th>地区</th><th class="num">分数</th><th class="num">用时</th></tr></thead><tbody>' + rows + "</tbody></table>";
  }
  function renderSelfRank(data) {
    const self = data && data.self;
    if (!self) {
      return '<div class="lb-self off"><span class="lb-self-tag">我的排名</span><span class="lb-self-meta">尚未上榜 · 完成一局并进入前 100 名后，这里会显示你的名次</span></div>';
    }
    const total = data.total ? '共 ' + data.total + ' 人' : '';
    const meta = [total, '分数 ' + formatScore(self.score), '用时 ' + formatDuration(self.timeMs), escapeHtml(self.region || '')].filter(Boolean).join(' · ');
    return '<div class="lb-self"><span class="lb-self-tag">我的排名</span><strong class="lb-self-rank">第 ' + self.rank + ' 名</strong><span class="lb-self-meta">' + meta + '</span><span class="lb-self-hint">下方标有「我」的高亮行就是你的成绩</span></div>';
  }
  function leaderboardUrl(options) {
    const method = options && options.method ? String(options.method).toUpperCase() : 'GET';
    if (method !== 'GET') return LEADERBOARD.endpoint;
    const dev = leaderboardDeviceId();
    return dev ? LEADERBOARD.endpoint + '?dev=' + encodeURIComponent(dev) : LEADERBOARD.endpoint;
  }
  async function requestLeaderboard(options) {
    const response = await fetch(leaderboardUrl(options), options);
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  }
  async function loadLeaderboard() {
    const token = ++leaderboardRequest;
    leaderboardBody.innerHTML = '<p class="lb-status">正在拉取榜单…</p>';
    try {
      const data = await requestLeaderboard({ cache: "no-store" });
      if (token !== leaderboardRequest) return;
      const entries = data.entries || [];
      const saved = savedLeaderboardEntry();
      const self = data.self || entries.find((entry) => entry.mine) || (saved ? entries.find((entry) => entry.id === saved.id) : null) || null;
      const list = self && !entries.some((entry) => entry.id === self.id) ? entries.concat([self]) : entries;
      leaderboardBody.innerHTML = renderSelfRank({ self, total: data.total }) + renderLeaderboardTable(list, self && self.id);
    } catch (error) {
      if (token !== leaderboardRequest) return;
      console.warn("[leaderboard] 拉取失败", error);
      leaderboardBody.innerHTML = '<p class="lb-status">排行榜暂时无法连接。<br>本地预览或尚未部署榜单服务时不会保存成绩。</p>';
    }
  }
  function openLeaderboard() {
    if (!leaderboardEl) return;
    leaderboardEl.classList.add("show");
    Object.keys(keys).forEach((key) => keys[key] = false);
    if (controls.isLocked) controls.unlock();
    loadLeaderboard();
  }
  function closeLeaderboard() {
    if (leaderboardEl) leaderboardEl.classList.remove("show");
  }
  async function onRunFinished() {
    gameRank.hidden = true;
    gameRankList.innerHTML = "";
    if (!(score > 0)) return;
    gameRank.hidden = false;
    gameRankStatus.className = "game-rank-status";
    gameRankStatus.textContent = "正在提交成绩…";
    try {
      const runScore = Math.floor(score), runTimeMs = Math.round(battleElapsedMs);
      const result = await requestLeaderboard({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ score: runScore, timeMs: runTimeMs, dev: leaderboardDeviceId() }) });
      rememberLeaderboardEntry(result.id, runScore, runTimeMs);
      const total = result.total || 0;
      gameRankStatus.className = "game-rank-status ok";
      gameRankStatus.textContent = result.rank
        ? "成绩已提交 · 我的排名：全球第 " + result.rank + " 名" + (total ? "（共 " + total + " 人）" : "")
        : "成绩已提交 · 暂未进入前 " + (total || 100) + " 名";
      // 榜单刷新属于附加信息，失败时不影响已提交的名次提示
      try {
        const data = await requestLeaderboard({ cache: "no-store" });
        const entries = data.entries || [];
        const self = data.self || entries.find((entry) => entry.id === result.id) || null;
        const top = entries.slice(0, LEADERBOARD.gameOverLimit);
        const inTop = !!(self && top.some((entry) => entry.id === self.id));
        const cardEntries = self && !inTop ? top.concat([self]) : top;
        gameRankList.innerHTML = renderLeaderboardTable(cardEntries, (self && self.id) || result.id, !!(self && !inTop));
      } catch (refreshError) {
        console.warn("[leaderboard] 榜单刷新失败", refreshError);
      }
    } catch (error) {
      console.warn("[leaderboard] 提交失败", error);
      gameRankStatus.textContent = "成绩提交失败 · 排行榜暂不可用";
    }
  }
  function setState(next) {
    if (!Object.values(STATE).includes(next)) {
      console.warn("[state] 未知状态：" + next);
      return;
    }
    if (gameState === next) return;
    gameState = next;
    if (gameState !== STATE.SCANNING) {
      scanProgress = 0;
      scanBlocked = false;
    }
    battlePending = false;
    if (next === STATE.BATTLE) {
      startBattleTimer();
      showBoss();
    } else {
      stopBattleTimer();
      hideBoss();
    }
    syncStateUI();
  }
  function syncStateUI() {
    document.body.dataset.state = gameState;
    if (roamHint) roamHint.hidden = gameState !== STATE.ROAM;
    if (scanPanel) scanPanel.hidden = gameState !== STATE.SCANNING;
    if (storyOverlay) storyOverlay.hidden = gameState !== STATE.STORY;
    if (battleTimer) battleTimer.hidden = gameState !== STATE.BATTLE;
    if (battleScore) battleScore.hidden = gameState !== STATE.BATTLE;
    syncStoryHint();
    updateScanUI();
  }
  function updateScanUI() {
    if (scanFill) scanFill.style.transform = "scaleX(" + Math.min(1, scanProgress / SCAN_RULES.seconds).toFixed(4) + ")";
    if (scanSub) scanSub.textContent = scanBlocked ? "请保持静止" : "请正视摄像头";
  }
  function scanCandidate(position) {
    const cosLimit = Math.cos(SCAN_RULES.sectorDegrees * Math.PI / 360);
    let best = null, bestDistance = Infinity;
    for (const terminal of faceTerminals) {
      const dx = position.x - terminal.x, dz = position.z - terminal.z, distance = Math.hypot(dx, dz);
      if (distance > SCAN_RULES.radius || distance >= bestDistance) continue;
      if (distance > 1e-4 && (dx * terminal.fx + dz * terminal.fz) / distance < cosLimit) continue;
      best = terminal;
      bestDistance = distance;
    }
    return best ? { terminal: best, distance: bestDistance } : null;
  }
  function movementInput() {
    return !!(keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD || keys.ArrowUp || keys.ArrowDown || keys.ArrowLeft || keys.ArrowRight);
  }
  function updateFaceScan(dt) {
    if (gameOver || !player) return;
    if (gameState !== STATE.ROAM && gameState !== STATE.SCANNING) return;
    const candidate = scanCandidate(player.root.position);
    for (const sector of scanSectors) if (sector) sector.material.opacity = 0.22;
    if (!candidate) {
      scanProgress = 0;
      if (gameState === STATE.SCANNING) setState(STATE.ROAM);
      return;
    }
    if (candidate.terminal.sector) candidate.terminal.sector.material.opacity = 0.36;
    if (gameState === STATE.ROAM) setState(STATE.SCANNING);
    const still = !movementInput() && player.grounded && player.planarVelocity.length() < SCAN_RULES.stillSpeed;
    if (!still) {
      scanProgress = 0;
      scanBlocked = true;
    } else {
      scanBlocked = false;
      scanProgress = Math.min(SCAN_RULES.seconds, scanProgress + dt);
    }
    updateScanUI();
    if (scanProgress >= SCAN_RULES.seconds) setState(STATE.STORY);
  }
  function updatePlayer(dt, realDt = dt) {
    if (gameOver) {
      player.mixer.update(realDt);
      return;
    }
    if (attackTimer > 0) {
      const elapsed = attackDuration - attackTimer;
      if (attackAction) attackAction.setEffectiveTimeScale(elapsed < attackWindupAt ? PLAYER_ATTACK.windupTimeScale : elapsed < attackTailAt ? PLAYER_ATTACK.strikeTimeScale : PLAYER_ATTACK.recoverTimeScale);
      attackTimer = Math.max(0, attackTimer - dt);
      if (attackStrikeIndex < attackStrikes.length && elapsed >= attackStrikes[attackStrikeIndex]) {
        triggerImpact(attackStrikeIndex === 0 ? 1 : attackStrikeIndex === 1 ? 0.6 : 0.4);
        attackStrikeIndex++;
        playSfx("punch");
      }
      if (attackTimer <= 0) {
        attackName = null;
        attackAction = null;
        attackStrikeIndex = attackStrikes.length;
      }
    }
    const attacking = attackTimer > 0;
    if (hitStunTimer > 0) {
      hitStunTimer = Math.max(0, hitStunTimer - dt);
      knockback.multiplyScalar(Math.exp(-PLAYER_HIT.knockbackDecay * dt));
      if (hitStunTimer === 0) {
        knockback.set(0, 0, 0);
        hitRecoverTimer = PLAYER_HIT.recoverSeconds;
      }
    } else if (hitRecoverTimer > 0) hitRecoverTimer = Math.max(0, hitRecoverTimer - dt);
    const stunned = hitStunTimer > 0;
    const frozen = stunned;
    const f = frozen ? 0 : (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0), r = frozen ? 0 : (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), moving = f !== 0 || r !== 0, ninja = moving && shiftHeld(), running = ninja;
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    right.crossVectors(forward, camera.up).normalize();
    moveDirection.set(0, 0, 0).addScaledVector(forward, f).addScaledVector(right, r);
    if (moveDirection.lengthSq() > 1) moveDirection.normalize();
    const stage = staminaStage(), speed = running ? stage === "normal" ? PLAYER_CONFIG.ninjaSpeed : PLAYER_CONFIG.drunkSpeed : PLAYER_CONFIG.walkSpeed, response = moving ? 11 : 13, blend = 1 - Math.exp(-response * dt);
    playerSprinting = running && stage === "normal";
    const targetX = stunned ? knockback.x : moveDirection.x * (moving ? speed : 0), targetZ = stunned ? knockback.z : moveDirection.z * (moving ? speed : 0);
    player.planarVelocity.x += (targetX - player.planarVelocity.x) * blend;
    player.planarVelocity.z += (targetZ - player.planarVelocity.z) * blend;
    moveWithCollisions(player.planarVelocity.x * dt, player.planarVelocity.z * dt);
    if (boss && boss.root.visible && playerIsGrounded()) {
      const gapX = player.root.position.x - boss.root.position.x, gapZ = player.root.position.z - boss.root.position.z, gap = Math.hypot(gapX, gapZ);
      if (gap < BOSS_AI.minSeparation && gap > 1e-4) {
        const push = Math.min(BOSS_AI.minSeparation - gap, 0.15);
        player.root.position.x += gapX / gap * push;
        player.root.position.z += gapZ / gap * push;
      }
    }
    const wasGrounded = player.grounded;
    player.verticalVelocity -= PLAYER_CONFIG.gravity * dt;
    player.root.position.y += player.verticalVelocity * dt;
    const ground = supportHeightAt(player.root.position.x, player.root.position.z), drop = player.root.position.y - ground;
    if (player.verticalVelocity <= 0 && (drop <= 0 || wasGrounded && drop <= 0.04)) {
      player.root.position.y = ground;
      player.verticalVelocity = 0;
      player.grounded = true;
      if (!wasGrounded) player.jumpType = null;
    } else player.grounded = false;
    if (!Number.isFinite(player.root.position.y) || player.root.position.y < -0.5) resetPlayer();
    const actualSpeed = player.planarVelocity.length();
    lastMoveSpeed = actualSpeed;
    let turnDelta = 0;
    if (actualSpeed > 0.08 && !stunned) {
      const targetAngle = Math.atan2(player.planarVelocity.x, player.planarVelocity.z), current = player.visual.rotation.y;
      const delta = Math.atan2(Math.sin(targetAngle - current), Math.cos(targetAngle - current));
      turnDelta = delta;
      player.visual.rotation.y += delta * (1 - Math.exp(-(running ? 11 : 9) * dt));
    }
    const lean = Math.max(-0.055, Math.min(0.055, -turnDelta * actualSpeed * 0.022));
    player.visual.rotation.z += (lean - player.visual.rotation.z) * (1 - Math.exp(-8 * dt));
    const nextAnimation = stunned ? "hit" : attacking ? attackName : !player.grounded ? player.jumpType : moving ? running ? stage === "normal" ? "ninja" : "drunk" : "walk" : stage === "normal" ? "idle" : "orc";
    setPlayerAnimation(nextAnimation);
    updateStamina(realDt, moving, running, ninja);
    player.mixer.update(dt);
    player.root.updateMatrixWorld(true);
    updateFootLift(dt);
    player.footBones.forEach((bone, index) => {
      bone.getWorldPosition(footWorld);
      const footGround = supportHeightAt(footWorld.x, footWorld.z);
      const shadow = player.footShadows[index];
      shadow.position.set(footWorld.x, footGround + 0.014, footWorld.z);
      const clearance = Math.max(0, footWorld.y - footGround - 0.07);
      shadow.material.opacity = 0.45 * (1 - Math.min(0.78, clearance / 1.25));
    });
    updateSpeedTrail();
  }
  const FOOT_CLEARANCE = 0.01, FOOT_LIFT_MAX = 0.25;
  let footLift = 0;
  const toePosition = new THREE.Vector3();
  function updateFootLift(dt) {
    let depth = -Infinity;
    player.toeBones.forEach((bone) => {
      bone.getWorldPosition(toePosition);
      const ground = supportHeightAt(toePosition.x, toePosition.z);
      depth = Math.max(depth, ground + FOOT_CLEARANCE - toePosition.y);
    });
    if (!Number.isFinite(depth)) depth = 0;
    footLift = Math.max(0, Math.min(FOOT_LIFT_MAX, footLift + depth * (1 - Math.exp(-30 * dt))));
    if (!Number.isFinite(footLift)) footLift = 0;
    player.visual.position.y = footLift;
    player.root.updateMatrixWorld(true);
  }
  const LOBBY_CAMERA = Object.freeze({ distance: 4.4, height: 1.45, lookHeight: 1.02, sway: 0.42, swaySpeed: 0.16, fov: 42 });
  let lobbyActive = true, lobbyTime = 0, lobbyExitBlend = 0;
  function updateLobbyCamera(dt) {
    lobbyTime += dt;
    const focus = player.root.position;
    const angle = Math.sin(lobbyTime * LOBBY_CAMERA.swaySpeed) * LOBBY_CAMERA.sway;
    player.visual.rotation.y = angle;
    camera.position.set(focus.x + Math.sin(angle) * LOBBY_CAMERA.distance, focus.y + LOBBY_CAMERA.height, focus.z + Math.cos(angle) * LOBBY_CAMERA.distance);
    camera.lookAt(focus.x, focus.y + LOBBY_CAMERA.lookHeight, focus.z);
    baseFov = LOBBY_CAMERA.fov;
    if (Math.abs(camera.fov - LOBBY_CAMERA.fov) > 1e-3) {
      camera.fov = LOBBY_CAMERA.fov;
      camera.updateProjectionMatrix();
    }
  }
  function enterLobby() {
    if (!player) return;
    lobbyActive = true;
    lobbyTime = 0;
    lobbyExitBlend = 0;
    controls.enabled = false;
    if (controls.isLocked) controls.unlock();
    Object.keys(keys).forEach((key) => keys[key] = false);
    syncPlayerAppearance();
    document.body.classList.add("lobby-active");
    const lobby = document.getElementById("lobby");
    if (lobby) lobby.hidden = false;
  }
  function leaveLobby() {
    if (!lobbyActive) return;
    lobbyActive = false;
    lobbyExitBlend = 1;
    controls.enabled = true;
    document.body.classList.remove("lobby-active");
    const lobby = document.getElementById("lobby");
    if (lobby) lobby.hidden = true;
    const start = document.getElementById("startBtn");
    if (start) start.blur();
  }
  function updateFollowCamera(dt) {
    camera.position.sub(cameraKickOffset);
    cameraKickOffset.set(0, 0, 0);
    updateImpact(dt);
    camera.getWorldDirection(viewDirection);
    const speed = player.planarVelocity.length();
    if (viewMode === "first") {
      const active = player.grounded && speed > 0.18, targetIntensity = active ? Math.min(1, speed / PLAYER_CONFIG.walkSpeed) : 0;
      player.bobStrength += (targetIntensity - player.bobStrength) * (1 - Math.exp(-9 * dt));
      if (active) player.bobPhase += dt * (7.8 + speed * 0.95);
      headPosition.copy(player.root.position).add(new THREE.Vector3(0, 1.67, 0));
      headPosition.x += Math.sin(player.visual.rotation.y) * 0.065;
      headPosition.z += Math.cos(player.visual.rotation.y) * 0.065;
      right.crossVectors(viewDirection, camera.up).normalize();
      const bobY = Math.sin(player.bobPhase * 2) * 0.026 * player.bobStrength, bobX = Math.cos(player.bobPhase) * 0.014 * player.bobStrength;
      desiredCamera.copy(headPosition).addScaledVector(right, bobX);
      desiredCamera.y += bobY;
      camera.position.lerp(desiredCamera, 1 - Math.exp(-32 * dt));
    } else {
      followFocus.copy(player.root.position).add(new THREE.Vector3(0, 1.25, 0));
      desiredCamera.copy(followFocus).addScaledVector(viewDirection, -thirdDistance);
      desiredCamera.y = Math.max(desiredCamera.y, groundHeightAt(desiredCamera.x, desiredCamera.z) + 0.32);
      let safeRatio = 1;
      for (let i = 1; i <= 8; i++) {
        const ratio = i / 8;
        if (cameraBlocked(followFocus.x + (desiredCamera.x - followFocus.x) * ratio, followFocus.y + (desiredCamera.y - followFocus.y) * ratio, followFocus.z + (desiredCamera.z - followFocus.z) * ratio)) {
          safeRatio = (i - 1) / 8;
          break;
        }
      }
      if (safeRatio < 1) desiredCamera.lerpVectors(followFocus, desiredCamera, Math.max(0.15, safeRatio));
      const stiffness = lobbyExitBlend > 0 ? 6 + 34 * (1 - lobbyExitBlend) : 40;
      camera.position.lerp(desiredCamera, 1 - Math.exp(-stiffness * dt));
      if (lobbyExitBlend > 0) lobbyExitBlend = Math.max(0, lobbyExitBlend - dt / 0.7);
      if (impactValue > 0) {
        cameraKickOffset.copy(viewDirection).multiplyScalar(impactValue * PLAYER_ATTACK.cameraPush);
        const kx = camera.position.x + cameraKickOffset.x, ky = camera.position.y + cameraKickOffset.y, kz = camera.position.z + cameraKickOffset.z;
        if (cameraBlocked(kx, ky, kz)) cameraKickOffset.set(0, 0, 0);
        camera.position.add(cameraKickOffset);
      }
    }
    const targetFov = gameOver ? 60 : playerSprinting ? 85 : 60;
    baseFov += (targetFov - baseFov) * (1 - Math.exp(-5.5 * dt));
    const nextFov = baseFov - impactValue * PLAYER_ATTACK.fovKick;
    if (Math.abs(nextFov - camera.fov) > 1e-3) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
  }
  function setCameraPose(yaw = 0, polar = 1.25, distance = 6) {
    if (!player) return;
    viewMode = "third";
    syncPlayerAppearance();
    viewModeLabel.textContent = "第三人称";
    thirdDistance = distance;
    followFocus.copy(player.root.position).add(new THREE.Vector3(0, 1.25, 0));
    cameraOffset.setFromSpherical(new THREE.Spherical(distance, polar, yaw));
    camera.position.copy(followFocus).add(cameraOffset);
    camera.lookAt(followFocus);
  }
  function playerState() {
    return { position: player.root.position.toArray(), rotation: player.visual.rotation.y, animation: player.currentAnimation, speed: player.planarVelocity.length(), grounded: player.grounded, verticalVelocity: player.verticalVelocity, groundHeight: groundHeightAt(player.root.position.x, player.root.position.z), height: player.height, footOffset: player.footOffset, viewMode, pointerLocked: controls.isLocked, ninjaHeld: shiftHeld(), pixelRatio: renderer.getPixelRatio(), cameraDistance: viewMode === "third" ? camera.position.distanceTo(followFocus) : 0 };
  }
  function animate() {
    requestAnimationFrame(animate);
    const rawDt = Math.min(clock.getDelta(), 0.5), dt = Math.min(rawDt, 0.1);
    if (document.body.classList.contains("is-portrait")) {
      renderer.render(scene, camera);
      return;
    }
    beginFrameShake();
    if (player) {
      updatePlayer(dt, rawDt);
      updateFlashSkin(dt);
      if (lobbyActive) updateLobbyCamera(dt);
      else {
        updateFollowCamera(dt);
        updateFaceScan(dt);
      }
      updateSunShadow();
    }
    updateBoss(dt);
    updateHairPickup(dt);
    if (player && boss) updateAdrenaline(Math.hypot(player.root.position.x - boss.root.position.x, player.root.position.z - boss.root.position.z), gameState === STATE.BATTLE && !gameOver && boss.root.visible, bossAiState === BOSS_STATE.EXHAUSTED ? 0.25 : 1);
    endFrameShake(rawDt);
    renderer.render(scene, camera);
    if (!document.body.classList.contains("capture")) {
      if (perfWarmup > 0) perfWarmup--;
      else {
        perfElapsed += Math.min(rawDt, 0.1);
        perfFrames++;
        if (perfElapsed > 3) {
          const average = perfElapsed / perfFrames;
          let next = renderPixelRatio;
          if (average > 0.034) {
            next -= 0.1;
            pixelRatioCeiling = Math.max(0.95, next);
          } else if (average < 0.018 && renderPixelRatio < pixelRatioCeiling) next += 0.05;
          next = Math.max(0.95, Math.min(pixelRatioCeiling, next));
          if (Math.abs(next - renderPixelRatio) > 0.01) {
            renderPixelRatio = next;
            renderer.setPixelRatio(renderPixelRatio);
          } else if (average > 0.034 && renderPixelRatio <= 0.95) degradeShadowMap();
          perfElapsed = 0;
          perfFrames = 0;
        }
      }
    }
  }
  function warmUpBoss() {
    if (!boss) return;
    const visible = boss.root.visible;
    boss.root.visible = true;
    renderer.compile(scene, camera);
    renderer.render(scene, camera);
    boss.root.visible = visible;
  }
  let deferredAssetsReady = false, deferredLoadRetries = 0;
  async function loadDeferredAssets() {
    try {
      const assets = await loadAssetStage("deferred", "加载对手模型", createAssetProgressSet(0, 0, true));
      attachPlayerParts(assets);
      boss = createBoss(assets);
      assets.clear();
      deferredAssetsReady = true;
      // 着色器预热异常仅影响首帧编译，降级处理以避免阻断初始化
      try {
        warmUpBoss();
      } catch (warn) {
        console.warn("[assets] 对手着色器预热失败，已忽略", warn);
      }
      if (gameState === STATE.BATTLE) showBoss();
      else if (battlePending) {
        battlePending = false;
        if (gameState === STATE.STORY) setState(STATE.BATTLE);
      }
    } catch (error) {
      console.error(error);
      battlePending = false;
      syncStoryHint();
      // 延迟资源失败不得恢复全屏加载层，以免遮挡大厅与游戏内交互。
      // 先自动重试一次（仅重取失败资源），仍失败时仅给出非阻塞提示。
      if (deferredLoadRetries < 1) {
        deferredLoadRetries++;
        setTimeout(() => loadDeferredAssets(), 500);
        return;
      }
      try {
        showToast("对手模型加载失败，请重启游戏重试", 4200);
      } catch (_) {}
      if (loadDetail) loadDetail.textContent = error.message;
    }
  }
  async function build() {
    try {
      progress(4, "铺设场地与排水系统");
      await nextFrame();
      createEnvironment();
      progress(11, "生成蓝色跑道");
      await nextFrame();
      createTrack();
      progress(18, "绘制草坪、足球线与球网");
      await nextFrame();
      createFootballField();
      progress(24, "搭建主席台与深蓝色看台");
      await nextFrame();
      createGrandstand();
      progress(28, "安装体育场护栏");
      await nextFrame();
      createFence();
      progress(30, "布置四角照明与扫脸终端");
      await nextFrame();
      createFloodlights();
      createFaceRecognitionSystem();
      const assets = await loadAssetStage("core", "加载人物模型", assetProgress);
      player = createPlayer(assets);
      hairProp = createHairPickup(assets);
      assets.clear();
      progress(98, "校准正午色调与第三人称视角");
      await nextFrame();
      createSky();
      createLighting();
      enableShadows();
      resetPlayer();
      progress(100, "场景就绪");
      await nextFrame();
      animate();
      window.stadium = { ready: true, scene, camera, renderer, controls, components, config: CONFIG, colliders, collisionAt: collidesAt, player, playerState, systemState, debugSetStamina, debugSetHealth, healthRules: HEALTH_RULES, resetGame, resetPlayer, setCameraPose, toggleView, tryJump, boss: () => boss, bossState, states: STATE, state: () => gameState, setState, faceTerminals, scanRules: SCAN_RULES, assetReport, assetConfig: ASSET_CONFIG, bossAI: BOSS_AI, bossStates: BOSS_STATE, setBossState, placeBoss, playerAttack: PLAYER_ATTACK, playerHit: PLAYER_HIT, startPlayerAttack, applyPlayerHit, playSfx, sfxNames: Object.keys(SFX_SYNTH), addShake, resetBossAI, triggerDeath, scanCandidate, showBoss, hideBoss, updateAdrenaline, teleport: (x, z) => {
        player.root.position.set(x, groundHeightAt(x, z), z);
        player.planarVelocity.set(0, 0, 0);
        player.verticalVelocity = 0;
        player.grounded = true;
        player.jumpType = null;
        resetCamera();
      }, enterLobby, leaveLobby, lobbyActive: () => lobbyActive, hairState, debugDropHair: () => dropPlayerHair(Math.max(1, hairHealAmount || HEALTH_RULES.bossRamMin)), debugPickHair: pickupPlayerHair, hairRules: HAIR_RULES, playerAppearance, togglePlayerInvisible, togglePlayerSkin, deferredReady: () => deferredAssetsReady, leaderboard: { load: loadLeaderboard, submit: onRunFinished }, bossDifficulty, bossRamp: BOSS_RAMP, showToast, skinCycle: SKIN_CYCLE, version: "8.1" };
      syncStateUI();
      enterLobby();
      loading.classList.add("done");
      loadDeferredAssets();
    } catch (error) {
      console.error(error);
      loadLabel.textContent = "场景加载失败";
      loadLabel.classList.add("load-error");
      if (loadDetail) loadDetail.textContent = error.message;
      const foot = document.getElementById("loaderFoot");
      if (foot) {
        foot.textContent = location.protocol === "file:" ? "请改用本地静态服务器打开页面" : "加载失败，请重试";
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "loader-retry";
        retry.textContent = "重试";
        retry.addEventListener("click", () => location.reload());
        foot.appendChild(retry);
      }
    }
  }
  document.getElementById("resetBtn").addEventListener("click", restartGame);
  document.getElementById("rebirthBtn").addEventListener("click", resetGame);
  document.getElementById("startBtn").addEventListener("click", () => leaveLobby());
  document.getElementById("leaderboardBtn").addEventListener("click", openLeaderboard);
  document.getElementById("leaderboardClose").addEventListener("click", closeLeaderboard);
  leaderboardEl.addEventListener("click", (event) => {
    if (event.target === leaderboardEl) closeLeaderboard();
  });
  const installBtn = document.getElementById("installBtn"), INSTALL_KEY = "run.install.installed";
  let installPrompt = null;
  function isStandalone() {
    return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  }
  function isInstalled() {
    if (isStandalone()) return true;
    try {
      return localStorage.getItem(INSTALL_KEY) === "1";
    } catch (error) {
      return false;
    }
  }
  function syncInstallButton() {
    if (installBtn) installBtn.hidden = !(installPrompt && !isTouchDevice && !isInstalled());
  }
  addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    syncInstallButton();
  });
  if (installBtn) installBtn.addEventListener("click", async () => {
    if (!installPrompt) return;
    const prompt = installPrompt;
    installPrompt = null;
    prompt.prompt();
    try {
      await prompt.userChoice;
    } catch (error) {
    }
    syncInstallButton();
  });
  addEventListener("appinstalled", () => {
    try {
      localStorage.setItem(INSTALL_KEY, "1");
    } catch (error) {
    }
    installPrompt = null;
    syncInstallButton();
  });
  function toggleUI() {
    document.body.classList.toggle("ui-hidden");
  }
  document.getElementById("hideBtn").addEventListener("click", toggleUI);
  const controlledKeys = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight"];
  addEventListener("keydown", (event) => {
    if (!event.repeat && event.code === "KeyF" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      toggleFullscreen();
      return;
    }
    if (!event.repeat && event.code === "KeyL" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      leaderboardEl.classList.contains("show") ? closeLeaderboard() : openLeaderboard();
      return;
    }
    if (event.code === "Escape" && leaderboardEl.classList.contains("show")) {
      closeLeaderboard();
      return;
    }
    if (!event.repeat && !gameOver && !event.ctrlKey && !event.metaKey && !event.altKey && (event.code === "KeyY" || event.code === "KeyP")) {
      event.preventDefault();
      if (event.code === "KeyY") togglePlayerInvisible();
      else togglePlayerSkin();
      return;
    }
    if (lobbyActive) {
      if (!event.repeat && (event.code === "Enter" || event.code === "NumpadEnter" || event.code === "Space") && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        leaveLobby();
      }
      return;
    }
    if (!event.repeat && event.code === "KeyR" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      restartGame();
      return;
    }
    if (gameOver) {
      if (controlledKeys.includes(event.code) || event.code === "Space") event.preventDefault();
      return;
    }
    if (controlledKeys.includes(event.code)) {
      keys[event.code] = true;
      event.preventDefault();
    }
    if (!event.repeat && event.code === "Space") {
      event.preventDefault();
      if (gameState === STATE.STORY) requestBattle();
      else tryJump();
    }
    if (!event.repeat && event.code === "KeyV") toggleView();
    if (event.code === "Escape" && controls.isLocked) controls.unlock();
    if (!event.repeat && event.code === "KeyH") toggleUI();
  });
  addEventListener("keyup", (event) => {
    if (controlledKeys.includes(event.code)) {
      keys[event.code] = false;
      event.preventDefault();
    }
  });
  addEventListener("blur", () => {
    Object.keys(keys).forEach((key) => keys[key] = false);
  });
  renderer.domElement.addEventListener("pointerdown", (event) => {
    if (lobbyActive || isTouchDevice) return;
    if (event.button === 0 && (controls.isLocked || fallbackLook)) startPlayerAttack();
  });
  renderer.domElement.addEventListener("click", () => {
    if (lobbyActive || gameOver || controls.isLocked || fallbackLook || isTouchDevice) return;
    controls.lock();
  });
  controls.addEventListener("lock", () => {
    document.body.classList.add("pointer-locked");
    document.getElementById("mouseHint").innerHTML = "<b>ESC</b> 解除锁定";
  });
  controls.addEventListener("unlock", () => {
    Object.keys(keys).forEach((key) => keys[key] = false);
    document.body.classList.remove("pointer-locked");
    document.getElementById("mouseHint").innerHTML = fallbackLook ? "<b>滑动鼠标</b> 转向" : "<b>点击</b> 锁定鼠标";
  });
  controls.addEventListener("pointerlockerror", () => {
    if (fallbackLook) return;
    fallbackLook = true;
    controls.fallbackLook = true;
    const hint = document.getElementById("lockHint");
    hint.querySelector("strong").textContent = "指针锁定不可用，已切换滑动视角";
    hint.querySelector("span").textContent = "移动鼠标即可转向 · Shift 忍者跑 · V 切换视角";
    lockHintTimer = setTimeout(() => {
      hint.style.opacity = "0";
      lockHintTimer = 0;
    }, 4200);
    document.getElementById("mouseHint").innerHTML = "<b>滑动鼠标</b> 转向";
  });
  renderer.domElement.addEventListener("wheel", (event) => {
    if (lobbyActive || viewMode !== "third") return;
    event.preventDefault();
    thirdDistance = Math.max(3, Math.min(9.5, thirdDistance * (event.deltaY > 0 ? 1.08 : 0.92)));
  }, { passive: false });
  const touchStick = document.getElementById("touchStick");
  const touchKnob = document.getElementById("touchKnob");
  const touchLook = document.getElementById("touchLook");
  const touchState = { stickId: null, stickX: 0, stickY: 0, lookId: null, lookX: 0, lookY: 0 };
  const STICK_DEADZONE = 0.22, STICK_TRAVEL = 40, LOOK_GAIN = 1.7;
  function syncStickKeys() {
    if (lobbyActive) {
      keys.KeyW = keys.KeyS = keys.KeyA = keys.KeyD = false;
      return;
    }
    const x = touchState.stickX, y = touchState.stickY;
    keys.KeyW = y < -STICK_DEADZONE;
    keys.KeyS = y > STICK_DEADZONE;
    keys.KeyA = x < -STICK_DEADZONE;
    keys.KeyD = x > STICK_DEADZONE;
  }
  function resetTouchInput() {
    touchState.stickId = null;
    touchState.stickX = 0;
    touchState.stickY = 0;
    touchState.lookId = null;
    keys.KeyW = keys.KeyS = keys.KeyA = keys.KeyD = keys.ShiftLeft = false;
    touchStick.classList.remove("active");
    touchKnob.style.transform = "";
  }
  function updateStick(touch) {
    const rect = touchStick.getBoundingClientRect();
    let dx = touch.clientX - (rect.left + rect.width / 2), dy = touch.clientY - (rect.top + rect.height / 2);
    const max = rect.width / 2, len = Math.hypot(dx, dy);
    if (len > max) {
      dx = dx / len * max;
      dy = dy / len * max;
    }
    touchState.stickX = dx / max;
    touchState.stickY = dy / max;
    touchKnob.style.transform = "translate(" + (dx / max * STICK_TRAVEL).toFixed(1) + "px," + (dy / max * STICK_TRAVEL).toFixed(1) + "px)";
    syncStickKeys();
  }
  let touchControlsReady = false;
  function initTouchControls() {
    if (touchControlsReady) return;
    touchControlsReady = true;
    document.body.classList.add("touch");
    const hold = (el, onDown, onUp) => {
      el.addEventListener("touchstart", (event) => {
        event.preventDefault();
        el.classList.add("held");
        onDown && onDown(event);
      }, { passive: false });
      const release = (event) => {
        event.preventDefault();
        el.classList.remove("held");
        onUp && onUp(event);
      };
      el.addEventListener("touchend", release, { passive: false });
      el.addEventListener("touchcancel", release, { passive: false });
    };
    touchStick.addEventListener("touchstart", (event) => {
      event.preventDefault();
      const t = event.changedTouches[0];
      touchState.stickId = t.identifier;
      touchStick.classList.add("active");
      updateStick(t);
    }, { passive: false });
    touchStick.addEventListener("touchmove", (event) => {
      event.preventDefault();
      for (const t of event.changedTouches) if (t.identifier === touchState.stickId) updateStick(t);
    }, { passive: false });
    const stickEnd = (event) => {
      event.preventDefault();
      for (const t of event.changedTouches) {
        if (t.identifier !== touchState.stickId) continue;
        touchState.stickId = null;
        touchState.stickX = 0;
        touchState.stickY = 0;
        touchStick.classList.remove("active");
        touchKnob.style.transform = "";
        syncStickKeys();
      }
    };
    touchStick.addEventListener("touchend", stickEnd, { passive: false });
    touchStick.addEventListener("touchcancel", stickEnd, { passive: false });
    touchLook.addEventListener("touchstart", (event) => {
      event.preventDefault();
      const t = event.changedTouches[0];
      touchState.lookId = t.identifier;
      touchState.lookX = t.clientX;
      touchState.lookY = t.clientY;
    }, { passive: false });
    touchLook.addEventListener("touchmove", (event) => {
      event.preventDefault();
      for (const t of event.changedTouches) {
        if (t.identifier !== touchState.lookId) continue;
        controls.applyLook((t.clientX - touchState.lookX) * LOOK_GAIN, (t.clientY - touchState.lookY) * LOOK_GAIN);
        touchState.lookX = t.clientX;
        touchState.lookY = t.clientY;
      }
    }, { passive: false });
    const lookEnd = (event) => {
      event.preventDefault();
      for (const t of event.changedTouches) if (t.identifier === touchState.lookId) touchState.lookId = null;
    };
    touchLook.addEventListener("touchend", lookEnd, { passive: false });
    touchLook.addEventListener("touchcancel", lookEnd, { passive: false });
    hold(document.getElementById("touchJump"), () => {
      if (lobbyActive) return;
      if (gameState === STATE.STORY) requestBattle();
      else tryJump();
    });
    hold(document.getElementById("touchPunch"), () => {
      if (lobbyActive) return;
      startPlayerAttack();
    });
    hold(document.getElementById("touchView"), () => {
      if (lobbyActive) return;
      toggleView();
    });
    hold(document.getElementById("touchSprint"), () => {
      if (!lobbyActive) keys.ShiftLeft = true;
    }, () => {
      keys.ShiftLeft = false;
    });
    const touchSkin = document.getElementById("touchSkin"), touchCloak = document.getElementById("touchCloak");
    hold(touchCloak, () => togglePlayerInvisible());
    hold(touchSkin, () => togglePlayerSkin());
    touchAppearanceSync = () => {
      if (!player) return;
      touchCloak.classList.toggle("on", player.invisible);
      touchSkin.classList.toggle("on", player.skin !== PLAYER_SKIN.DEFAULT);
      touchSkin.classList.toggle("locked", !player.partsModel);
    };
    touchAppearanceSync();
    const lobbyKeys = document.querySelector(".lobby-keys");
    if (lobbyKeys) {
      lobbyKeys.innerHTML = "<div><dt>左摇杆</dt><dd>移动</dd></div><div><dt>右屏拖动</dt><dd>转向</dd></div><div><dt>加速</dt><dd>按住忍者跑</dd></div><div><dt>跳</dt><dd>跳跃</dd></div><div><dt>出拳</dt><dd>攻击</dd></div><div><dt>视角</dt><dd>切换</dd></div><div><dt>换肤</dt><dd>配色 / 闪烁</dd></div><div><dt>隐身</dt><dd>隐藏身体</dd></div>";
    }
    const lobbyMeta = document.querySelector(".lobby-meta");
    if (lobbyMeta) lobbyMeta.innerHTML = "<span>单人追逃</span><span>触屏端</span>";
    const lobbyHint = document.querySelector(".lobby-hint");
    if (lobbyHint) lobbyHint.textContent = "点击按钮开始";
    syncStoryHint();
    addEventListener("blur", resetTouchInput);
  }
  if (isTouchDevice) initTouchControls();
  addEventListener("touchstart", () => {
    if (!touchControlsReady) initTouchControls();
  }, { passive: true, once: true });
  document.getElementById("storyOverlay").addEventListener("click", () => {
    if (gameState === STATE.STORY) requestBattle();
  });
  const fullscreenToggle = document.getElementById("fullscreenToggle");
  const rotateEnterBtn = document.getElementById("rotateEnterBtn");
  function fullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }
  function syncFullscreenButton() {
    fullscreenToggle.classList.toggle("is-fullscreen", !!fullscreenElement());
  }
  function syncPortrait() {
    const touchMode = isTouchDevice || touchControlsReady;
    const portrait = touchMode && !fullscreenElement() && innerHeight > innerWidth * 1.05;
    document.body.classList.toggle("is-portrait", portrait);
  }
  async function enterFullscreen() {
    const root = document.documentElement;
    try {
      if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: "hide" });
      else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
      else return false;
    } catch (error) {
      console.warn("[fullscreen] 进入全屏失败", error);
      return false;
    }
    if (screen.orientation && screen.orientation.lock) {
      try {
        await screen.orientation.lock("landscape");
      } catch (error) {
      }
    }
    return true;
  }
  function exitFullscreen() {
    if (document.exitFullscreen) document.exitFullscreen();
    else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
  }
  function toggleFullscreen() {
    fullscreenElement() ? exitFullscreen() : enterFullscreen();
  }
  fullscreenToggle.addEventListener("click", (event) => {
    event.preventDefault();
    toggleFullscreen();
  });
  rotateEnterBtn.addEventListener("click", async (event) => {
    event.preventDefault();
    const entered = await enterFullscreen();
    if (!entered) {
      const hint = document.getElementById("rotateHintText");
      if (hint) hint.textContent = "当前浏览器不支持自动全屏，请手动把设备横过来";
    }
    syncPortrait();
  });
  ["fullscreenchange", "webkitfullscreenchange"].forEach((type) => {
    document.addEventListener(type, () => {
      syncFullscreenButton();
      syncPortrait();
    });
  });
  addEventListener("orientationchange", syncPortrait);
  addEventListener("resize", () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    pixelRatioCeiling = Math.min(devicePixelRatio, MAX_PIXEL_RATIO);
    renderPixelRatio = Math.min(pixelRatioCeiling, renderPixelRatio);
    renderer.setPixelRatio(renderPixelRatio);
    syncPortrait();
  });
  syncPortrait();
  if (new URLSearchParams(location.search).has("capture")) document.body.classList.add("capture");
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {
  });
  build();
})();
