import {
  AmbientLight, Box3, Box3Helper, BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3,
  CircleGeometry, ConeGeometry, CylinderGeometry, DirectionalLight, DodecahedronGeometry, DoubleSide,
  ExtrudeGeometry, Float32BufferAttribute, Group, HemisphereLight, Line, LineBasicMaterial,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, OrthographicCamera, PlaneGeometry,
  PointLight, Quaternion, RepeatWrapping, RingGeometry, Scene, Shape, SphereGeometry, Spherical,
  SRGBColorSpace, TubeGeometry, Vector3, WebGLRenderer,
} from './vendor/three.module.min.js';

const views = {
  approach: { target: [0.4, 1.25, -0.4], yaw: -0.52, pitch: 1.16, width: 13.8, offset: 0 },
  aim: { target: [0.25, 2.05, 0.1], yaw: -0.42, pitch: 1.14, width: 12.6, offset: 0 },
  fire: { target: [-1.2, 2.45, 0.2], yaw: -0.34, pitch: 1.18, width: 15.2, offset: 0 },
  depart: { target: [-2.4, 1.35, -0.3], yaw: -0.26, pitch: 1.16, width: 16.4, offset: 0 },
  overview: { target: [0, 1.29, 0], yaw: -0.58, pitch: 1.07, width: 9.45 },
  side: { target: [0, 1.18, 0], yaw: 0, pitch: 1.34, width: 8.7 },
  cabin: { target: [-2.15, 1.22, 0.55], yaw: -0.72, pitch: 1.14, width: 8.7, mobileFraming: [1.32, 0.04, 0.025] },
  chassis: { target: [0, 1.02, 0], yaw: 0, pitch: 1.37, width: 8.8, mobileFraming: [1, 0, 0.065] },
  launcher: { target: [0.5, 2.28, 0], yaw: 0.36, pitch: 1.28, width: 12.2 },
  pod: { target: [2.42, 1.88, -0.95], yaw: 1.36, pitch: 1.26, width: 10.8 },
  // 3D relief firing map (sa bàn tầm bắn 3D): oblique aerial view showing both HIMARS & M777 clearly.
  range: { target: [3.65, 0.58, 0.25], yaw: -0.26, pitch: 0.99, width: 15.6 },
};

// Zoom, horizontal shift and vertical shift as fractions of the frame.
const defaultFraming = [1, 0, 0];

const RANGE_BOARD = { minX: -2.9, maxX: 10.1, minZ: -3.8, maxZ: 3.8 };
const UNITS_PER_KM = 0.094;
const MAP_VEHICLE_SCALE = 0.22;
const HIMARS_LANE_Z = -0.75;
const M777_LANE_Z = 1.15;

const paint = color => new MeshStandardMaterial({ color, roughness: 0.87 });
const ease = value => value * value * (3 - 2 * value);
const easeOut = value => 1 - (1 - value) ** 3;
const easeIn = value => value * value * value;
const clamp01 = value => Math.max(0, Math.min(1, value));
const mix = (from, to, amount) => from + (to - from) * amount;

function box(group, material, size, position) {
  const mesh = new Mesh(new BoxGeometry(...size), material);
  mesh.position.set(...position);
  group.add(mesh);
  return mesh;
}

function drawPodFace(group, x) {
  const surround = paint(0x7b8367);
  const cap = paint(0x454e3b);
  box(group, surround, [0.035, 0.62, 1.57], [x, 1.96, 0]);
  for (const y of [1.82, 2.10]) {
    for (const z of [-0.48, 0, 0.48]) {
      const mark = new Mesh(new CylinderGeometry(0.098, 0.098, 0.012, 24), cap);
      mark.rotation.z = Math.PI / 2;
      mark.position.set(x + 0.019, y, z);
      group.add(mark);
    }
  }
}

function profile(group, material, points, depth) {
  const outline = new Shape();
  outline.moveTo(...points[0]);
  points.slice(1).forEach(point => outline.lineTo(...point));
  outline.closePath();
  const mesh = new Mesh(new ExtrudeGeometry(outline, {
    depth, bevelEnabled: true, bevelThickness: 0.026, bevelSize: 0.026, bevelSegments: 1,
  }), material);
  mesh.position.z = -depth / 2;
  group.add(mesh);
}

function wheel(row, materials, x, side) {
  const group = new Group();
  for (const [radius, depth, offset, material] of [
    [0.49, 0.36, 0, materials.rubber],
    [0.34, 0.026, 0.184, materials.sidewall],
    [0.26, 0.035, 0.21, materials.hub],
    [0.12, 0.055, 0.237, materials.dark],
  ]) {
    const mesh = new Mesh(new CylinderGeometry(radius, radius, depth, 24), material);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.z = offset * side;
    group.add(mesh);
  }
  group.position.set(x, 0.49, 0.96 * side);
  row.add(group);
  return group;
}

function panel(group, material, a, b, c, d) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
  geometry.computeVertexNormals();
  group.add(new Mesh(geometry, material));
}

function drawExterior() {
  const truck = new Group();
  const frame = new Group();
  const cab = new Group();
  const rear = new Group();
  const turret = new Group();
  const launcherPivot = new Group();
  const cover = new Group();
  const wheels = [];

  turret.position.set(2.45, 1.32, 0);
  launcherPivot.position.set(0, 0.16, 0);
  cover.position.set(-2.45, -1.48, 0);
  launcherPivot.add(cover);
  turret.add(launcherPivot);
  truck.add(frame, cab, rear, turret);

  const materials = {
    olive: paint(0x788669), bright: paint(0xa5ac8d), dark: paint(0x485341),
    guard: paint(0x59664e), shade: paint(0x647359), glass: paint(0x314a48),
    rubber: paint(0x252e2c), sidewall: paint(0x343e39), hub: paint(0x86917d),
    headlights: paint(0xe7d8ae), tail: paint(0x874036),
  };
  const { olive, bright, dark, guard, shade, glass, headlights, tail } = materials;
  const platformPaint = shade.clone();
  const coverPaint = bright.clone();

  box(frame, dark, [6.32, 0.30, 1.53], [0, 0.85, 0]);
  box(frame, guard, [6.42, 0.11, 1.97], [0, 1.01, 0]);
  box(frame, dark, [0.25, 0.2, 2.13], [-3.31, 0.91, 0]);
  box(frame, dark, [0.24, 0.18, 2.05], [3.24, 0.9, 0]);
  for (const side of [-1, 1]) {
    for (const x of [-2.16, 1.00, 2.20]) wheels.push(wheel(frame, materials, x, side));
    box(frame, shade, [2.48, 0.13, 0.34], [1.54, 1.06, side * 0.96]);
    box(frame, guard, [0.69, 0.13, 0.38], [-1.62, 0.76, side * 1.03]);
    box(frame, tail, [0.07, 0.12, 0.23], [3.37, 0.94, side * 0.76]);
  }

  profile(cab, olive, [
    [-3.18, 1.03], [-3.18, 1.77], [-2.83, 2.36], [-1.32, 2.36],
    [-1.17, 2.19], [-1.17, 1.05],
  ], 1.96);
  box(cab, bright, [1.46, 0.08, 1.90], [-2.06, 2.39, 0]);
  box(cab, dark, [0.055, 0.21, 1.48], [-3.22, 1.44, 0]);
  box(cab, guard, [0.060, 0.09, 1.83], [-3.23, 1.14, 0]);
  for (const side of [-1, 1]) {
    box(cab, headlights, [0.055, 0.14, 0.24], [-3.23, 1.26, 0.75 * side]);
    box(cab, shade, [0.86, 0.49, 0.047], [-1.84, 1.44, 0.997 * side]);
    box(cab, dark, [0.20, 0.036, 0.070], [-1.66, 1.57, 1.025 * side]);
    box(cab, glass, [0.78, 0.39, 0.061], [-1.93, 1.98, 0.991 * side]);
    box(cab, dark, [0.06, 0.07, 0.31], [-2.83, 1.98, 1.05 * side]);
    box(cab, guard, [0.12, 0.23, 0.12], [-2.87, 1.98, 1.24 * side]);
  }
  for (const [left, right] of [[-0.84, -0.075], [0.075, 0.84]]) {
    panel(cab, glass, [-3.142, 1.91, left], [-3.142, 1.91, right],
      [-2.911, 2.29, right], [-2.911, 2.29, left]);
  }

  box(rear, guard, [3.89, 0.28, 1.86], [1.05, 1.15, 0]);
  box(rear, platformPaint, [3.43, 0.34, 1.96], [1.31, 1.41, 0]);
  box(rear, dark, [0.21, 0.71, 2.01], [-0.38, 1.67, 0]);
  box(cover, olive, [3.43, 0.79, 1.91], [1.29, 1.96, 0]);
  box(cover, coverPaint, [3.46, 0.085, 1.97], [1.30, 2.36, 0]);
  box(cover, shade, [0.077, 0.69, 1.92], [3.02, 1.93, 0]);
  for (const x of [-0.23, 0.46, 1.24, 2.02, 2.80]) {
    for (const side of [-1, 1]) {
      box(cover, guard, [0.055, 0.69, 0.058], [x, 1.93, 0.96 * side]);
    }
  }
  for (const side of [-1, 1]) {
    box(cover, shade, [3.33, 0.05, 0.075], [1.29, 2.43, 0.88 * side]);
  }
  drawPodFace(cover, 3.07);

  const muzzles = [];
  for (const y of [2.10, 1.82]) {
    for (const z of [-0.48, 0, 0.48]) {
      const m = new Group();
      m.position.set(-0.42, y, z);
      cover.add(m);
      muzzles.push(m);
    }
  }

  return { truck, platformPaint, coverPaint, rig: { wheels, turret, launcher: launcherPivot, muzzles, isGlb: false } };
}

function makeGroundShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(48, 48, 12, 48, 48, 48);
  gradient.addColorStop(0, '#2a3629cc');
  gradient.addColorStop(0.6, '#2a362958');
  gradient.addColorStop(1, '#2a362900');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 96, 96);
  const mesh = new Mesh(new PlaneGeometry(8.15, 3.83), new MeshBasicMaterial({
    map: new CanvasTexture(canvas), transparent: true, depthWrite: false, opacity: 0.52,
  }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.025;
  return mesh;
}

function makeTerrainTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Base Ukrainian summer steppe grass
  ctx.fillStyle = '#c9cfba';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle agricultural field strips
  for (let i = 0; i < 16; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(155, 166, 131, 0.22)' : 'rgba(196, 198, 168, 0.18)';
    ctx.fillRect(0, i * 32, 512, 22);
  }

  // Darker treeline verge along back edge (-Z -> top of texture)
  const verge = ctx.createLinearGradient(0, 0, 0, 210);
  verge.addColorStop(0, 'rgba(92, 108, 78, 0.45)');
  verge.addColorStop(0.65, 'rgba(116, 129, 96, 0.22)');
  verge.addColorStop(1, 'rgba(116, 129, 96, 0)');
  ctx.fillStyle = verge;
  ctx.fillRect(0, 0, 512, 210);

  // Dirt road running along X at center (y = 256)
  const roadGrad = ctx.createLinearGradient(0, 212, 0, 300);
  roadGrad.addColorStop(0, 'rgba(176, 166, 138, 0)');
  roadGrad.addColorStop(0.2, 'rgba(182, 170, 142, 0.82)');
  roadGrad.addColorStop(0.5, 'rgba(191, 179, 151, 0.92)');
  roadGrad.addColorStop(0.8, 'rgba(180, 168, 140, 0.82)');
  roadGrad.addColorStop(1, 'rgba(176, 166, 138, 0)');
  ctx.fillStyle = roadGrad;
  ctx.fillRect(0, 212, 512, 88);

  // Twin tire ruts along the dirt track
  ctx.fillStyle = 'rgba(128, 118, 96, 0.36)';
  ctx.fillRect(0, 238, 512, 9);
  ctx.fillRect(0, 266, 512, 9);

  // Subtle clearing pad at center firing position
  const pad = ctx.createRadialGradient(256, 256, 8, 256, 256, 68);
  pad.addColorStop(0, 'rgba(162, 151, 124, 0.45)');
  pad.addColorStop(1, 'rgba(162, 151, 124, 0)');
  ctx.fillStyle = pad;
  ctx.fillRect(180, 180, 152, 152);

  // Soft vignette fade at outer edges so plane blends seamlessly into background
  const fade = ctx.createRadialGradient(256, 256, 145, 256, 256, 256);
  fade.addColorStop(0, 'rgba(229, 234, 224, 0)');
  fade.addColorStop(0.75, 'rgba(229, 234, 224, 0.35)');
  fade.addColorStop(1, 'rgba(229, 234, 224, 1)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 512, 512);

  const texture = new CanvasTexture(canvas);
  return texture;
}

function makeTree(seed, scale = 1) {
  const tree = new Group();
  const trunkMat = new MeshStandardMaterial({ color: 0x615545, roughness: 0.95 });
  const greens = [0x5d724e, 0x6b8057, 0x4f6344, 0x768860];
  const crownMat = new MeshStandardMaterial({
    color: greens[seed % greens.length],
    roughness: 0.9,
    flatShading: true,
  });

  const trunk = new Mesh(new CylinderGeometry(0.11, 0.17, 1.35, 6), trunkMat);
  trunk.position.y = 0.67;
  tree.add(trunk);

  const c1 = new Mesh(new DodecahedronGeometry(0.95, 0), crownMat);
  c1.position.set(0, 1.85, 0);
  c1.scale.set(1.1, 0.95, 1.0);
  c1.rotation.set(seed * 0.7, seed * 1.1, 0);
  tree.add(c1);

  const c2 = new Mesh(new DodecahedronGeometry(0.68, 0), crownMat);
  c2.position.set((seed % 2 ? 0.38 : -0.35), 2.48, 0.14);
  c2.rotation.set(seed * 0.4, seed * 0.8, 0.2);
  tree.add(c2);

  const shadow = new Mesh(
    new RingGeometry(0.01, 1.15, 18),
    new MeshBasicMaterial({ color: 0x3b4836, transparent: true, opacity: 0.2, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  tree.add(shadow);

  tree.scale.setScalar(scale);
  return tree;
}

function makeBush(seed, scale = 1) {
  const bush = new Group();
  const mat = new MeshStandardMaterial({
    color: seed % 2 === 0 ? 0x697c56 : 0x566948,
    roughness: 0.92,
    flatShading: true,
  });
  const m1 = new Mesh(new DodecahedronGeometry(0.55, 0), mat);
  m1.scale.set(1.3, 0.72, 1.1);
  m1.position.y = 0.32;
  m1.rotation.y = seed * 0.9;
  bush.add(m1);
  bush.scale.setScalar(scale);
  return bush;
}

function buildFieldEnvironment({ sparseTrees = false } = {}) {
  const env = new Group();

  // Ground plane
  const ground = new Mesh(
    new PlaneGeometry(46, 36),
    new MeshBasicMaterial({ map: makeTerrainTexture(), transparent: true }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  env.add(ground);

  // Treeline along the back (-Z) providing concealment/cover, plus approach/escape verges
  const treeSpecs = [
    [-11.5, -4.6, 1.15], [-9.2, -5.8, 1.25], [-7.4, -4.4, 0.95],
    [-4.8, -5.2, 1.18], [-2.5, -4.8, 1.05], [0.2, -5.5, 1.22],
    [2.8, -4.9, 1.10], [5.4, -4.5, 1.25], [7.8, -4.1, 1.12],
    [10.2, -3.6, 1.05], [12.0, -5.0, 1.30], [8.6, 3.2, 0.92],
    [-10.8, 3.6, 1.0], [-13.2, -3.2, 1.15],
  ];
  treeSpecs.forEach(([x, z, s], i) => {
    if (sparseTrees && (i % 2 === 0 || z > 0)) return;
    const t = makeTree(i + 1, sparseTrees ? s * 0.82 : s);
    t.position.set(x, 0, z);
    env.add(t);
  });

  const bushSpecs = [
    [-8.2, -3.3, 0.95], [-5.8, -3.7, 0.85], [-1.2, -3.8, 0.9],
    [1.6, -3.6, 1.0], [4.2, -3.4, 0.95], [6.8, -2.9, 1.1],
    [9.2, -2.6, 0.85], [-9.6, 2.7, 0.8], [6.4, 2.8, 0.78],
  ];
  bushSpecs.forEach(([x, z, s], i) => {
    const b = makeBush(i + 1, s);
    b.position.set(x, 0, z);
    env.add(b);
  });

  return env;
}

function buildStoryEnvironment() {
  const env = buildFieldEnvironment();

  // 1) Recon firing-spot marker (Stage 0)
  const reconGroup = new Group();
  const reconOuter = new Mesh(
    new RingGeometry(2.35, 2.52, 48),
    new MeshBasicMaterial({ color: 0x3b6e52, transparent: true, opacity: 0.75, side: DoubleSide, depthWrite: false }),
  );
  reconOuter.rotation.x = -Math.PI / 2;
  reconOuter.position.y = 0.03;
  const reconPulse = new Mesh(
    new RingGeometry(1.5, 1.68, 48),
    new MeshBasicMaterial({ color: 0x3b6e52, transparent: true, opacity: 0.55, side: DoubleSide, depthWrite: false }),
  );
  reconPulse.rotation.x = -Math.PI / 2;
  reconPulse.position.y = 0.032;
  reconGroup.add(reconOuter, reconPulse);
  env.add(reconGroup);

  // 2) Fire-control azimuth & elevation guide (Stage 1)
  const aimGroup = new Group();
  const azRing = new Mesh(
    new RingGeometry(3.45, 3.60, 48, 1, Math.PI * 0.78, Math.PI * 0.36),
    new MeshBasicMaterial({ color: 0xb66a1d, transparent: true, opacity: 0.72, side: DoubleSide, depthWrite: false }),
  );
  azRing.rotation.x = -Math.PI / 2;
  azRing.position.set(1.6, 0.035, 0);
  const elevPts = [];
  for (let i = 0; i <= 24; i += 1) {
    const a = (i / 24) * 0.82;
    elevPts.push(new Vector3(1.8 - Math.cos(a) * 3.1, 1.35 + Math.sin(a) * 3.1, 1.15));
  }
  const elevArc = new Line(
    new BufferGeometry().setFromPoints(elevPts),
    new LineBasicMaterial({ color: 0xb66a1d, transparent: true, opacity: 0.8 }),
  );
  aimGroup.add(azRing, elevArc);
  aimGroup.visible = false;
  env.add(aimGroup);

  // 3) Counter-battery danger zone & incoming arc (Stage 3)
  const dangerGroup = new Group();
  const dangerRing = new Mesh(
    new RingGeometry(2.15, 2.42, 48),
    new MeshBasicMaterial({ color: 0xad2047, transparent: true, opacity: 0.85, side: DoubleSide, depthWrite: false }),
  );
  dangerRing.rotation.x = -Math.PI / 2;
  dangerRing.position.y = 0.04;
  const dangerFill = new Mesh(
    new RingGeometry(0.01, 2.15, 48),
    new MeshBasicMaterial({ color: 0xad2047, transparent: true, opacity: 0.16, side: DoubleSide, depthWrite: false }),
  );
  dangerFill.rotation.x = -Math.PI / 2;
  dangerFill.position.y = 0.035;
  const dangerPulse = new Mesh(
    new RingGeometry(2.4, 2.65, 48),
    new MeshBasicMaterial({ color: 0xad2047, transparent: true, opacity: 0.65, side: DoubleSide, depthWrite: false }),
  );
  dangerPulse.rotation.x = -Math.PI / 2;
  dangerPulse.position.y = 0.042;

  // Incoming counter-battery trajectory curve dropping onto vacated x = 0
  const incomingPts = [];
  for (let i = 0; i <= 28; i += 1) {
    const t = i / 28;
    const x = mix(-8.5, 0, t);
    const y = Math.sin(t * Math.PI * 0.82) * 5.6 + (1 - t) * 1.4;
    const z = mix(-2.2, 0, t);
    incomingPts.push(new Vector3(x, y, z));
  }
  const incomingLine = new Line(
    new BufferGeometry().setFromPoints(incomingPts),
    new LineBasicMaterial({ color: 0xad2047, transparent: true, opacity: 0.75 }),
  );
  const impactFlash = new Mesh(
    new SphereGeometry(0.85, 14, 12),
    new MeshBasicMaterial({ color: 0xd9483b, transparent: true, opacity: 0, depthWrite: false }),
  );
  impactFlash.position.set(0, 0.35, 0);
  dangerGroup.add(dangerRing, dangerFill, dangerPulse, incomingLine, impactFlash);
  dangerGroup.visible = false;
  env.add(dangerGroup);

  return { env, reconGroup, reconPulse, aimGroup, dangerGroup, dangerPulse, impactFlash };
}

function makeRocketMesh() {
  const rocket = new Group();
  const bodyMat = new MeshStandardMaterial({ color: 0x6f7568, roughness: 0.52, metalness: 0.15 });
  const bandMat = new MeshStandardMaterial({ color: 0x3a4036, roughness: 0.6 });
  const finMat = new MeshStandardMaterial({ color: 0x4c5247, roughness: 0.65 });
  const noseMat = new MeshStandardMaterial({ color: 0xd9d8cf, roughness: 0.45 });

  // Realistic slender M31 GMLRS proportions (~2.25 units long)
  const body = new Mesh(new CylinderGeometry(0.072, 0.074, 2.05, 10), bodyMat);
  body.rotation.z = -Math.PI / 2;
  const band = new Mesh(new CylinderGeometry(0.076, 0.076, 0.18, 10), bandMat);
  band.rotation.z = -Math.PI / 2;
  band.position.x = 0.45;
  const nose = new Mesh(new ConeGeometry(0.072, 0.44, 10), noseMat);
  nose.rotation.z = -Math.PI / 2;
  nose.position.x = 1.24;

  // 4 cruciform tail fins
  for (let i = 0; i < 4; i += 1) {
    const fin = new Mesh(new BoxGeometry(0.28, 0.19, 0.016), finMat);
    fin.position.set(-0.88, 0, 0);
    fin.rotation.x = (i * Math.PI) / 2;
    fin.position.y = Math.cos((i * Math.PI) / 2) * 0.095;
    fin.position.z = Math.sin((i * Math.PI) / 2) * 0.095;
    rocket.add(fin);
  }

  // Vivid multi-layer booster exhaust plume
  const flameOuter = new Mesh(
    new ConeGeometry(0.17, 1.35, 10),
    new MeshBasicMaterial({ color: 0xff8c24, transparent: true, opacity: 0.88 }),
  );
  flameOuter.rotation.z = Math.PI / 2;
  flameOuter.position.x = -1.68;
  const flameCore = new Mesh(
    new ConeGeometry(0.09, 0.78, 8),
    new MeshBasicMaterial({ color: 0xfff5c2 }),
  );
  flameCore.rotation.z = Math.PI / 2;
  flameCore.position.x = -1.40;

  const exhaust = new Group();
  exhaust.name = 'exhaust';
  exhaust.add(flameOuter, flameCore);
  rocket.add(body, band, nose, exhaust);
  rocket.visible = false;
  return rocket;
}

function normalizeExterior(exterior) {
  const group = new Group();
  // The uploaded asset faces +X. Match the existing camera presets (-X is forward).
  group.rotation.y = Math.PI;
  group.add(exterior);

  const materials = new Set();
  const wheels = [];
  const muzzles = [];
  let turret = null;
  let launcher = null;

  exterior.traverse(object => {
    if (object.isMesh) {
      for (const material of [object.material].flat()) materials.add(material);
    }
    const name = object.name || '';
    if (name.startsWith('Roue_')) wheels.push(object);
    else if (name === 'Tourelle_01') turret = object;
    else if (name === 'Axe_Canon_01') launcher = object;
    else if (/^Fx_Tourelle1_Tir_0[1-6]$/.test(name)) muzzles.push(object);
  });

  muzzles.sort((a, b) => a.name.localeCompare(b.name));

  for (const material of materials) {
    material.transparent = false;
    material.depthWrite = true;
    material.needsUpdate = true;
  }

  const bounds = new Box3().setFromObject(group);
  const size = bounds.getSize(new Vector3());
  if (!Number.isFinite(size.x) || size.x <= 0) throw new Error('Model has no visible exterior');
  const center = bounds.getCenter(new Vector3());
  const scale = 6.65 / size.x;
  group.scale.setScalar(scale);
  group.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);

  return { group, rig: { wheels, turret, launcher, muzzles, isGlb: true } };
}

const exteriorDownloads = new Map();

export async function loadExterior(url) {
  const source = new URL(url, document.baseURI);
  if (!exteriorDownloads.has(source.href)) {
    exteriorDownloads.set(source.href, fetch(source).then(response => {
      if (!response.ok) throw new Error('Could not load the configured 3D model');
      return response.arrayBuffer();
    }));
  }
  const [{ GLTFLoader }, data] = await Promise.all([
    import('./vendor/addons/loaders/GLTFLoader.js'),
    exteriorDownloads.get(source.href),
  ]);
  // Share the download while giving each scene its own poseable model.
  const { scene } = await new GLTFLoader().parseAsync(data, new URL('.', source).href);
  const { group, rig } = normalizeExterior(scene);
  return { truck: group, rig };
}

// Stylized crew figure with pivots for a short walk and a settled pose.
function makeSoldier(seed = 0) {
  const soldier = new Group();
  const legs = [];
  const arms = [];
  const uniformTone = [0x636d50, 0x596348, 0x6c7557][seed % 3];
  const uniform = new MeshStandardMaterial({ color: uniformTone, roughness: 0.86 });
  const vestMat = new MeshStandardMaterial({ color: 0x47503b, roughness: 0.82 });
  const pantsMat = new MeshStandardMaterial({ color: 0x4d5640, roughness: 0.88 });
  const bootMat = new MeshStandardMaterial({ color: 0x2c2b26, roughness: 0.78 });
  const beltMat = new MeshStandardMaterial({ color: 0x353930, roughness: 0.75 });
  const skinMat = new MeshStandardMaterial({ color: 0xd1a483, roughness: 0.72 });
  const helmetMat = new MeshStandardMaterial({ color: 0x505a42, roughness: 0.72 });
  const goggleMat = new MeshStandardMaterial({ color: 0x232a28, roughness: 0.35, metalness: 0.25 });

  // Ground contact shadow
  const shadow = new Mesh(
    new CircleGeometry(0.28, 18),
    new MeshBasicMaterial({ color: 0x263228, transparent: true, opacity: 0.26, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  soldier.add(shadow);

  // Legs (natural slight stance) & combat boots
  for (const side of [-1, 1]) {
    const hip = new Group();
    hip.position.set(0, 0.85, side * 0.095);
    const stanceX = side === 1 ? 0.03 : -0.02;
    const thigh = new Mesh(new CylinderGeometry(0.072, 0.062, 0.42, 12), pantsMat);
    thigh.position.set(stanceX * 0.5, -0.21, 0);
    thigh.rotation.z = side === 1 ? -0.04 : 0.04;
    const calf = new Mesh(new CylinderGeometry(0.058, 0.048, 0.38, 12), pantsMat);
    calf.position.set(stanceX, -0.58, 0);
    const bootShaft = new Mesh(new CylinderGeometry(0.052, 0.054, 0.14, 10), bootMat);
    bootShaft.position.set(stanceX, -0.77, 0);
    const bootFoot = new Mesh(new BoxGeometry(0.18, 0.075, 0.105), bootMat);
    bootFoot.position.set(stanceX + 0.035, -0.812, 0);
    hip.add(thigh, calf, bootShaft, bootFoot);
    soldier.add(hip);
    legs.push({ hip, side });
  }

  // Pelvis & tactical belt with pouches
  const pelvis = new Mesh(new CylinderGeometry(0.145, 0.155, 0.16, 14), pantsMat);
  pelvis.scale.set(0.75, 1, 1.12);
  pelvis.position.y = 0.86;
  const belt = new Mesh(new CylinderGeometry(0.156, 0.156, 0.055, 14), beltMat);
  belt.scale.set(0.78, 1, 1.14);
  belt.position.y = 0.92;
  soldier.add(pelvis, belt);

  // Tapered torso + tactical plate carrier vest
  const torso = new Mesh(new CylinderGeometry(0.175, 0.145, 0.46, 14), uniform);
  torso.scale.set(0.74, 1, 1.18);
  torso.position.y = 1.15;
  const vest = new Mesh(new BoxGeometry(0.24, 0.34, 0.30), vestMat);
  vest.position.set(0.01, 1.16, 0);
  const pouch = new Mesh(new BoxGeometry(0.04, 0.10, 0.22), beltMat);
  pouch.position.set(0.13, 1.06, 0);
  const pack = new Mesh(new BoxGeometry(0.10, 0.28, 0.22), beltMat);
  pack.position.set(-0.14, 1.17, 0);
  soldier.add(torso, vest, pouch, pack);

  // Articulated shoulders, arms & hands (slight pose variation per crew role)
  for (const side of [-1, 1]) {
    const armGroup = new Group();
    armGroup.position.set(0, 1.33, side * 0.225);
    const shoulder = new Mesh(new SphereGeometry(0.068, 10, 10), uniform);
    const upperArm = new Mesh(new CylinderGeometry(0.055, 0.047, 0.26, 10), uniform);
    upperArm.position.set(0, -0.13, 0);
    const elbow = new Mesh(new SphereGeometry(0.048, 8, 8), uniform);
    elbow.position.set(0, -0.26, 0);
    const forearm = new Mesh(new CylinderGeometry(0.045, 0.036, 0.24, 10), uniform);
    const hand = new Mesh(new SphereGeometry(0.038, 8, 8), skinMat);

    // Subtle natural pose per role (driver, gunner holding tablet, commander)
    if (seed === 1 && side === 1) {
      armGroup.rotation.z = 0.28;
      forearm.rotation.z = 1.05;
      forearm.position.set(0.10, -0.31, -0.02);
      hand.position.set(0.21, -0.35, -0.04);
      const tablet = new Mesh(new BoxGeometry(0.14, 0.015, 0.18), goggleMat);
      tablet.position.set(0.24, -0.32, -0.10);
      tablet.rotation.z = -0.35;
      armGroup.add(tablet);
    } else {
      armGroup.rotation.x = side * -0.08;
      armGroup.rotation.z = side === 1 ? 0.08 : -0.05;
      forearm.rotation.z = 0.22;
      forearm.position.set(0.03, -0.37, 0);
      hand.position.set(0.055, -0.49, 0);
    }
    armGroup.add(shoulder, upperArm, elbow, forearm, hand);
    soldier.add(armGroup);
    arms.push({ shoulder: armGroup, side, restAngle: armGroup.rotation.z });
  }

  // Neck, sculpted oval head, ballistic helmet & tactical goggles
  const neck = new Mesh(new CylinderGeometry(0.052, 0.06, 0.08, 10), skinMat);
  neck.position.y = 1.41;
  const headPivot = new Group();
  headPivot.position.y = neck.position.y;
  const head = new Mesh(new SphereGeometry(0.105, 14, 12), skinMat);
  head.scale.set(0.95, 1.12, 0.9);
  head.position.y = 0.11;
  const helmet = new Mesh(new SphereGeometry(0.128, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), helmetMat);
  helmet.scale.set(1.04, 0.96, 0.98);
  helmet.position.set(-0.008, 0.135, 0);
  const rim = new Mesh(new CylinderGeometry(0.125, 0.132, 0.024, 16), helmetMat);
  rim.position.set(-0.008, 0.125, 0);
  const goggles = new Mesh(new BoxGeometry(0.04, 0.045, 0.15), goggleMat);
  goggles.position.set(0.102, 0.155, 0);
  headPivot.add(head, helmet, rim, goggles);
  soldier.add(neck, headPivot);

  const height = new Box3().setFromObject(soldier).max.y;
  return { soldier, legs, arms, headPivot, height };
}

// Detailed M31 GMLRS rocket showcase (~3.8 units tall ≈ 3.94 m) with GPS nose, 90 kg warhead cutaway & fins.
function makeStandingRound() {
  const round = new Group();
  const motorMat = new MeshStandardMaterial({ color: 0x626c58, roughness: 0.48, metalness: 0.22 });
  const warheadMat = new MeshStandardMaterial({ color: 0xb82952, roughness: 0.42, metalness: 0.15 });
  const ringMat = new MeshStandardMaterial({ color: 0x2e352c, roughness: 0.55, metalness: 0.3 });
  const noseMat = new MeshStandardMaterial({ color: 0xdcd9ce, roughness: 0.4, metalness: 0.15 });
  const goldMat = new MeshStandardMaterial({ color: 0xe6a83a, roughness: 0.35, metalness: 0.35 });

  // Solid rocket motor section (lower 2.45 units)
  const motor = new Mesh(new CylinderGeometry(0.115, 0.115, 2.38, 24), motorMat);
  motor.position.y = 1.32;
  const nozzle = new Mesh(new CylinderGeometry(0.082, 0.108, 0.15, 20), ringMat);
  nozzle.position.y = 0.08;

  // 90 kg HE unitary warhead section (highlighted crimson-rose band for instant clarity)
  const warhead = new Mesh(new CylinderGeometry(0.118, 0.118, 0.62, 24), warheadMat);
  warhead.position.y = 2.82;
  for (const y of [2.50, 3.14]) {
    const seam = new Mesh(new CylinderGeometry(0.122, 0.122, 0.045, 24), ringMat);
    seam.position.y = y;
    round.add(seam);
  }
  const hazardBand = new Mesh(new CylinderGeometry(0.121, 0.121, 0.06, 24), goldMat);
  hazardBand.position.y = 2.82;

  // GPS/INS guidance section & ogive nosecone
  const guidance = new Mesh(new CylinderGeometry(0.102, 0.115, 0.26, 24), noseMat);
  guidance.position.y = 3.29;
  const cone = new Mesh(new ConeGeometry(0.102, 0.48, 24), noseMat);
  cone.position.y = 3.66;
  const gpsTip = new Mesh(new SphereGeometry(0.032, 12, 10), goldMat);
  gpsTip.position.y = 3.89;

  round.add(motor, nozzle, warhead, hazardBand, guidance, cone, gpsTip);

  // 4 cruciform rear stabilizing fins + 4 forward GPS steering canards
  for (let i = 0; i < 4; i += 1) {
    const angle = (i * Math.PI) / 2;
    const fin = new Mesh(new BoxGeometry(0.024, 0.44, 0.24), ringMat);
    fin.position.set(Math.cos(angle) * 0.21, 0.30, Math.sin(angle) * 0.21);
    fin.rotation.y = -angle;
    const canard = new Mesh(new BoxGeometry(0.018, 0.14, 0.13), goldMat);
    canard.position.set(Math.cos(angle) * 0.155, 3.28, Math.sin(angle) * 0.155);
    canard.rotation.y = -angle;
    round.add(fin, canard);
  }
  return round;
}

function makeRoad() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#a99f86';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#c4b99b';
  ctx.fillRect(0, 0, 256, 6);
  ctx.fillRect(0, 58, 256, 6);
  ctx.fillStyle = '#90836d';
  ctx.fillRect(0, 15, 256, 9);
  ctx.fillRect(0, 40, 256, 9);
  ctx.fillStyle = '#ded3b5';
  for (let x = 0; x < 256; x += 64) ctx.fillRect(x, 30, 29, 4);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.repeat.set(7, 1);
  texture.colorSpace = SRGBColorSpace;

  const road = new Group();
  const ground = new Mesh(new PlaneGeometry(40, 20), new MeshBasicMaterial({ map: makeTerrainTexture() }));
  ground.rotation.x = -Math.PI / 2;
  const track = new Mesh(new PlaneGeometry(28, 2.9), new MeshBasicMaterial({ map: texture }));
  track.rotation.x = -Math.PI / 2;
  track.position.y = 0.006;
  road.add(ground, track);

  const scenery = Array.from({ length: 14 }, (_, index) => {
    const near = index < 7;
    const item = near ? makeBush(index, 0.65 + (index % 3) * 0.15) : makeTree(index, 0.57 + (index % 3) * 0.12);
    const offset = (index % 7) * 3.4 + (near ? 0 : 1.4);
    item.position.set(offset - 11.9, 0, near ? -2.5 : -5.2 - index % 2);
    road.add(item);
    return { item, offset, pace: near ? 0.86 : 0.39 };
  });
  const gritGeo = new DodecahedronGeometry(0.044, 0);
  const dustGeo = new SphereGeometry(0.18, 7, 6);
  const kickup = [-2.34, 0.93, 2.16].flatMap((wheelX, wheelIndex) =>
    Array.from({ length: 7 }, (_, index) => {
      const dust = index < 3;
      const mesh = new Mesh(
        dust ? dustGeo : gritGeo,
        new MeshBasicMaterial({ color: dust ? 0xc0b092 : 0x706653, transparent: true, depthWrite: !dust }),
      );
      mesh.visible = false;
      road.add(mesh);
      return {
        mesh, wheelX, dust,
        delay: wheelIndex * 0.045 + index * 0.033,
        travel: dust ? 1.4 + index * 0.4 : 0.85 + index * 0.17,
        lift: dust ? 0.3 + index * 0.1 : 0.23 + (index % 3) * 0.15,
        duration: dust ? 0.88 : 0.31 + (index % 3) * 0.08,
      };
    }),
  );
  return { road, texture, scenery, kickup };
}

function poseWheelKickup(particles, time) {
  for (const { mesh, wheelX, dust, delay, travel, lift, duration } of particles) {
    const t = (time - delay) / duration;
    mesh.visible = t >= 0 && t < 1;
    if (!mesh.visible) continue;
    mesh.position.set(wheelX + 0.13 + t * travel, 0.05 + Math.sin(t * Math.PI) * lift, 1.04 + t * 0.64);
    mesh.scale.setScalar(dust ? mix(0.65, 2.25, t) : 1);
    mesh.rotation.z = dust ? 0 : t * 8;
    mesh.material.opacity = dust ? (1 - t) * 0.48 : Math.min(1, (1 - t) * 4);
  }
}

function makeHeightRuler() {
  const group = new Group();
  const mat = new LineBasicMaterial({ color: 0x872147, depthTest: false, transparent: true, opacity: 0.9 });
  const pts = [
    new Vector3(0, 0.008, 0), new Vector3(0, 1, 0),
    new Vector3(0, 1, 0), new Vector3(0.28, 1, 0),
    new Vector3(0, 1, 0), new Vector3(0, 0.5, 0),
    new Vector3(-0.22, 0.5, 0), new Vector3(0.22, 0.5, 0),
    new Vector3(0, 0.5, 0), new Vector3(0, 0.008, 0),
    new Vector3(-0.2, 0.008, 0), new Vector3(0.2, 0.008, 0),
  ];
  const line = new Line(new BufferGeometry().setFromPoints(pts), mat);
  line.renderOrder = 4;
  group.add(line);
  return group;
}

function reliefHeight(x, z) {
  const padDist = Math.hypot(x, (z - 0.2) * 0.65);
  const padMask = clamp01((padDist - 1.35) / 1.15);
  const riverCenter = 4.15 + 0.62 * Math.sin(z * 0.85);
  const riverDip = -0.10 * Math.exp(-((x - riverCenter) ** 2) / 0.18);
  const h1 = 0.44 * Math.exp(-(((x - 2.4) ** 2) / 3.0 + ((z + 2.55) ** 2) / 1.6));
  const h2 = 0.56 * Math.exp(-(((x - 6.6) ** 2) / 4.2 + ((z + 2.35) ** 2) / 1.9));
  const h3 = 0.38 * Math.exp(-(((x - 5.5) ** 2) / 3.5 + ((z - 2.65) ** 2) / 1.5));
  const h4 = 0.30 * Math.exp(-(((x + 1.55) ** 2) / 2.0 + ((z + 2.35) ** 2) / 1.5));
  const wave = 0.055 * (Math.sin(x * 0.75) * Math.cos(z * 0.95) + 1);
  return 0.02 + (h1 + h2 + h3 + h4 + wave) * padMask + riverDip * padMask;
}

function makeReliefTexture() {
  const w = 768;
  const h = 448;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const spanX = RANGE_BOARD.maxX - RANGE_BOARD.minX;
  const spanZ = RANGE_BOARD.maxZ - RANGE_BOARD.minZ;

  for (let py = 0; py < h; py += 1) {
    const z = RANGE_BOARD.minZ + (py / (h - 1)) * spanZ;
    const riverCenter = 4.15 + 0.62 * Math.sin(z * 0.85);
    for (let px = 0; px < w; px += 1) {
      const x = RANGE_BOARD.minX + (px / (w - 1)) * spanX;
      const elev = reliefHeight(x, z);
      const riverDist = Math.abs(x - riverCenter);
      const idx = (py * w + px) * 4;

      let r = 204;
      let g = 214;
      let b = 192;
      if (riverDist < 0.28) {
        const bank = clamp01(riverDist / 0.28);
        if (bank < 0.72) {
          const wMix = bank / 0.72;
          r = Math.round(mix(92, 134, wMix));
          g = Math.round(mix(148, 178, wMix));
          b = Math.round(mix(176, 198, wMix));
        } else {
          const bMix = (bank - 0.72) / 0.28;
          r = Math.round(mix(222, 202, bMix));
          g = Math.round(mix(226, 212, bMix));
          b = Math.round(mix(208, 190, bMix));
        }
      } else {
        const norm = clamp01((elev - 0.02) / 0.56);
        r = Math.round(mix(202, 232, norm));
        g = Math.round(mix(214, 223, norm));
        b = Math.round(mix(190, 196, norm));
        // Crisp fine topographic contour lines
        const contour = (elev * 22) % 1;
        if (elev > 0.06 && contour < 0.065) {
          r -= 15;
          g -= 14;
          b -= 13;
        }
      }
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle 10 km tactical grid lines + crisp front distance ruler ticks (0, 30, 60, 90 km)
  ctx.strokeStyle = 'rgba(56, 72, 60, 0.14)';
  ctx.lineWidth = 1;
  for (let km = -20; km <= 100; km += 10) {
    const gx = ((km * UNITS_PER_KM - RANGE_BOARD.minX) / spanX) * w;
    if (gx >= 0 && gx <= w) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
  }
  for (let gz = 1; gz < 7; gz += 1) {
    const gy = (gz / 7) * h;
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }
  // Distance ticks along the front border of the 3D map
  ctx.fillStyle = 'rgba(34, 46, 38, 0.72)';
  ctx.strokeStyle = 'rgba(34, 46, 38, 0.55)';
  ctx.lineWidth = 2;
  ctx.font = '400 14px Arial, sans-serif';
  ctx.textAlign = 'center';
  for (const km of [0, 30, 60, 90]) {
    const gx = ((km * UNITS_PER_KM - RANGE_BOARD.minX) / spanX) * w;
    ctx.beginPath();
    ctx.moveTo(gx, h - 22);
    ctx.lineTo(gx, h);
    ctx.stroke();
    ctx.fillText(`${km} km`, gx, h - 26);
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function makeTerrainRangeBand(rInner, rOuter, color, opacity, yOffset, originZ = 0) {
  const rSteps = Math.max(4, Math.ceil((rOuter - rInner) * 5));
  const aSteps = 84;
  const positions = [];
  const clampBoard = (x, z) => [
    Math.max(RANGE_BOARD.minX + 0.04, Math.min(RANGE_BOARD.maxX - 0.04, x)),
    Math.max(RANGE_BOARD.minZ + 0.04, Math.min(RANGE_BOARD.maxZ - 0.04, z)),
  ];
  const vert = (r, a) => {
    const [x, z] = clampBoard(Math.cos(a) * r, originZ + Math.sin(a) * r);
    return [x, reliefHeight(x, z) + yOffset, z];
  };
  for (let ir = 0; ir < rSteps; ir += 1) {
    const r0 = mix(rInner, rOuter, ir / rSteps);
    const r1 = mix(rInner, rOuter, (ir + 1) / rSteps);
    for (let ia = 0; ia < aSteps; ia += 1) {
      const a0 = -Math.PI + (ia / aSteps) * Math.PI * 2;
      const a1 = -Math.PI + ((ia + 1) / aSteps) * Math.PI * 2;
      const p00 = vert(r0, a0);
      const p10 = vert(r1, a0);
      const p11 = vert(r1, a1);
      const p01 = vert(r0, a1);
      positions.push(...p00, ...p10, ...p11, ...p00, ...p11, ...p01);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  const mat = new MeshBasicMaterial({
    color, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide,
  });
  const mesh = new Mesh(geo, mat);
  mesh.userData.opacity = opacity;
  return mesh;
}

function buildRangeMap3D() {
  const group = new Group();
  const { minX, maxX, minZ, maxZ } = RANGE_BOARD;
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const segX = 56;
  const segZ = 34;

  // 1) Sculpted 3D terrain surface
  const topGeo = new PlaneGeometry(spanX, spanZ, segX, segZ);
  topGeo.rotateX(-Math.PI / 2);
  topGeo.translate((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  const posAttr = topGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i += 1) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    posAttr.setY(i, reliefHeight(x, z));
  }
  topGeo.computeVertexNormals();
  const topMat = new MeshStandardMaterial({
    map: makeReliefTexture(), roughness: 0.9, metalness: 0.02, transparent: true, opacity: 0,
  });
  topMat.userData.opacity = 1;
  const terrainMesh = new Mesh(topGeo, topMat);
  group.add(terrainMesh);

  // 2) Solid 3D cutaway relief pedestal sides + dark base slab
  const baseY = -0.44;
  const skirtVerts = [];
  const addWall = (pts, flip = false) => {
    for (let i = 0; i < pts.length - 1; i += 1) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[i + 1];
      const y0 = reliefHeight(x0, z0);
      const y1 = reliefHeight(x1, z1);
      if (flip) {
        skirtVerts.push(
          x0, y0, z0, x1, y1, z1, x1, baseY, z1,
          x0, y0, z0, x1, baseY, z1, x0, baseY, z0,
        );
      } else {
        skirtVerts.push(
          x0, y0, z0, x1, baseY, z1, x1, y1, z1,
          x0, y0, z0, x0, baseY, z0, x1, baseY, z1,
        );
      }
    }
  };
  const edgeX = Array.from({ length: segX + 1 }, (_, i) => minX + (i / segX) * spanX);
  const edgeZ = Array.from({ length: segZ + 1 }, (_, i) => minZ + (i / segZ) * spanZ);
  addWall(edgeX.map(x => [x, maxZ]), false);
  addWall(edgeX.map(x => [x, minZ]), true);
  addWall(edgeZ.map(z => [minX, z]), false);
  addWall(edgeZ.map(z => [maxX, z]), true);

  const skirtGeo = new BufferGeometry();
  skirtGeo.setAttribute('position', new Float32BufferAttribute(skirtVerts, 3));
  skirtGeo.computeVertexNormals();
  const skirtMat = new MeshStandardMaterial({
    color: 0x2c3830, roughness: 0.88, transparent: true, opacity: 0, side: DoubleSide,
  });
  skirtMat.userData.opacity = 1;
  const skirtMesh = new Mesh(skirtGeo, skirtMat);
  group.add(skirtMesh);

  // Soft floating plinth shadow beneath the 3D map slab
  const plinthShadow = new Mesh(
    new PlaneGeometry(spanX + 0.9, spanZ + 0.9),
    new MeshBasicMaterial({ color: 0x253028, transparent: true, opacity: 0, depthWrite: false }),
  );
  plinthShadow.rotation.x = -Math.PI / 2;
  plinthShadow.position.set((minX + maxX) / 2 + 0.18, baseY - 0.08, (minZ + maxZ) / 2 + 0.22);
  plinthShadow.material.userData.opacity = 0.16;
  group.add(plinthShadow);

  // Miniature 3D treeline clusters & target depot structures on the relief board
  const propsGroup = new Group();
  const treeSpots = [
    [-1.4, -2.1, 0.22], [1.9, -2.4, 0.24], [2.4, -1.9, 0.2],
    [5.8, -2.3, 0.25], [6.6, -1.8, 0.22], [5.2, 2.4, 0.23],
    [7.2, 2.2, 0.2], [9.1, -1.6, 0.22], [-1.8, 1.9, 0.21],
  ];
  treeSpots.forEach(([tx, tz, ts], idx) => {
    const miniTree = makeTree(idx + 2, ts);
    miniTree.position.set(tx, reliefHeight(tx, tz), tz);
    propsGroup.add(miniTree);
  });

  // Detailed 3D M777 towed howitzer (split trails, twin wheels, elevated 155mm barrel + muzzle brake)
  const miniGun = new Group();
  const steel = paint(0x556348);
  const darkMetal = paint(0x2f362c);
  const tireMat = paint(0x222624);
  const gunRod = (aArr, bArr, r0, r1, mat = steel) => {
    const a = new Vector3(...aArr);
    const b = new Vector3(...bArr);
    const axis = b.clone().sub(a);
    const m = new Mesh(new CylinderGeometry(r1, r0, axis.length(), 14), mat);
    m.position.copy(a).lerp(b, 0.5);
    m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize());
    miniGun.add(m);
  };
  box(miniGun, steel, [1.45, 0.46, 0.92], [0, 0.62, 0]);
  for (const side of [-1, 1]) {
    const z = side * 0.84;
    // Split trails dug into the ground behind the breech
    gunRod([-0.45, 0.68, z * 0.45], [-2.15, 0.1, z * 1.45], 0.16, 0.11);
    box(miniGun, darkMetal, [0.46, 0.18, 0.38], [-2.15, 0.09, z * 1.45]);
    // Rubber wheels + hubs
    gunRod([0.2, 0.60, z - 0.17], [0.2, 0.60, z + 0.17], 0.58, 0.58, tireMat);
    gunRod([0.2, 0.60, z - 0.19], [0.2, 0.60, z + 0.19], 0.31, 0.31, steel);
    // Stabilizer spades
    gunRod([-0.15, 0.72, side * 0.45], [0.95, 0.12, side * 1.05], 0.1, 0.08, darkMetal);
  }
  // Recoil cradle & long 155mm barrel elevated at ~36 deg toward +X
  gunRod([-0.75, 0.95, 0], [0.75, 1.95, 0], 0.28, 0.22);
  gunRod([0.65, 1.88, 0], [3.45, 3.74, 0], 0.15, 0.115);
  const gunTip = [3.68, 3.89, 0];
  gunRod([3.28, 3.63, 0], gunTip, 0.20, 0.20, darkMetal); // Muzzle brake
  miniGun.scale.setScalar(0.18);
  miniGun.position.set(0.0, reliefHeight(0.0, M777_LANE_Z), M777_LANE_Z);
  propsGroup.add(miniGun);

  // Subtle color-coded firing pads under HIMARS and M777 so both positions read instantly
  const makePad = (zPos, colorHex) => {
    const pad = new Mesh(
      new RingGeometry(0.55, 0.66, 36),
      new MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9, side: DoubleSide, depthWrite: false }),
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(0, reliefHeight(0, zPos) + 0.028, zPos);
    pad.userData.opacity = 0.9;
    return pad;
  };
  propsGroup.add(makePad(HIMARS_LANE_Z, 0xb8144a), makePad(M777_LANE_Z, 0x0d6b4f));

  // Target structures at 30 km (M777 lane) and 85 km (HIMARS rear depot + comms mast)
  const rKm = km => km * UNITS_PER_KM;
  const m777End = new Vector3(rKm(30), reliefHeight(rKm(30), M777_LANE_Z), M777_LANE_Z);
  const himarsEnd = new Vector3(rKm(85), reliefHeight(rKm(85), HIMARS_LANE_Z), HIMARS_LANE_Z);

  const depotMat = paint(0x75423d);
  const roofMat = paint(0x4c2b29);
  box(propsGroup, depotMat, [0.32, 0.16, 0.22], [himarsEnd.x, himarsEnd.y + 0.08, himarsEnd.z]);
  box(propsGroup, roofMat, [0.34, 0.03, 0.24], [himarsEnd.x, himarsEnd.y + 0.17, himarsEnd.z]);
  box(propsGroup, depotMat, [0.22, 0.13, 0.17], [himarsEnd.x + 0.34, himarsEnd.y + 0.065, himarsEnd.z + 0.22]);
  const mast = new Mesh(new CylinderGeometry(0.012, 0.018, 0.42, 8), darkMetal);
  mast.position.set(himarsEnd.x - 0.22, himarsEnd.y + 0.21, himarsEnd.z - 0.18);
  propsGroup.add(mast);

  const m777TargetMat = paint(0x2f5e48);
  box(propsGroup, m777TargetMat, [0.24, 0.13, 0.18], [m777End.x, m777End.y + 0.065, m777End.z]);
  group.add(propsGroup);

  // Subtle terrain-following ground shadow lines beneath both flight paths
  const addGroundTrack = (x0, x1, zLine, colorHex) => {
    const pts = [];
    for (let i = 0; i <= 24; i += 1) {
      const x = mix(x0, x1, i / 24);
      pts.push(new Vector3(x, reliefHeight(x, zLine) + 0.028, zLine));
    }
    const mat = new LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0 });
    mat.userData.opacity = 0.42;
    const line = new Line(new BufferGeometry().setFromPoints(pts), mat);
    group.add(line);
    return mat;
  };
  const m777TrackMat = addGroundTrack(0.5, m777End.x, M777_LANE_Z, 0x0b5941);
  const himarsTrackMat = addGroundTrack(0.3, himarsEnd.x, HIMARS_LANE_Z, 0x9e0e3e);

  // 3) Terrain-draped 3D coverage zones (M777 30 km vs HIMARS 80–90 km, ~8× area)
  const m777Zone = new Group();
  m777Zone.add(
    makeTerrainRangeBand(0.12, rKm(30), 0x126e52, 0.24, 0.018, M777_LANE_Z),
    makeTerrainRangeBand(rKm(30) - 0.08, rKm(30) + 0.08, 0x0b5941, 0.95, 0.024, M777_LANE_Z),
  );
  const himarsZone = new Group();
  himarsZone.add(
    makeTerrainRangeBand(0.15, rKm(80), 0xb8144a, 0.11, 0.012, HIMARS_LANE_Z),
    makeTerrainRangeBand(rKm(80), rKm(90), 0xb8144a, 0.36, 0.015, HIMARS_LANE_Z),
    makeTerrainRangeBand(rKm(90) - 0.1, rKm(90) + 0.1, 0x9e0e3e, 0.96, 0.022, HIMARS_LANE_Z),
    makeTerrainRangeBand(rKm(80) - 0.045, rKm(80) + 0.045, 0x9e0e3e, 0.65, 0.019, HIMARS_LANE_Z),
  );
  group.add(himarsZone, m777Zone);

  // 4) True ballistic parabolic trajectories matching weapon muzzle positions & launch elevation angles
  function makeProjectileHead(isRocket, colorHex, glowHex) {
    const proj = new Group();
    if (isRocket) {
      const body = new Mesh(new CylinderGeometry(0.042, 0.044, 0.42, 10), new MeshStandardMaterial({ color: 0xe2e0d8, roughness: 0.4 }));
      body.rotation.z = -Math.PI / 2;
      const tip = new Mesh(new ConeGeometry(0.042, 0.14, 10), new MeshBasicMaterial({ color: colorHex }));
      tip.rotation.z = -Math.PI / 2;
      tip.position.x = 0.28;
      const flame = new Mesh(new ConeGeometry(0.072, 0.46, 10), new MeshBasicMaterial({ color: glowHex }));
      flame.rotation.z = Math.PI / 2;
      flame.position.x = -0.42;
      proj.add(body, tip, flame);
    } else {
      const shell = new Mesh(new CylinderGeometry(0.036, 0.038, 0.22, 10), new MeshStandardMaterial({ color: 0x2f5e48, roughness: 0.4 }));
      shell.rotation.z = -Math.PI / 2;
      const tip = new Mesh(new ConeGeometry(0.036, 0.12, 10), new MeshBasicMaterial({ color: glowHex }));
      tip.rotation.z = -Math.PI / 2;
      tip.position.x = 0.17;
      proj.add(shell, tip);
    }
    proj.visible = false;
    return proj;
  }

  function buildBallisticArc(startPos, endPos, launchTan, radius, colorHex, glowHex, isRocket, displayLift = 0) {
    // The optional display lift preserves the endpoints and the starting tangent.
    const dxTotal = endPos.x - startPos.x;
    const dyTotal = endPos.y - startPos.y;
    const gTerm = (dxTotal * launchTan - dyTotal) / (dxTotal * dxTotal);
    const curvePts = [];
    for (let i = 0; i <= 40; i += 1) {
      const f = i / 40;
      const dx = dxTotal * f;
      const x = startPos.x + dx;
      const z = mix(startPos.z, endPos.z, f);
      const y = startPos.y + dx * launchTan - gTerm * dx * dx + displayLift * Math.sin(Math.PI * f) ** 2;
      curvePts.push(new Vector3(x, y, z));
    }
    const curve = new CatmullRomCurve3(curvePts);
    const tubeGeo = new TubeGeometry(curve, 72, radius, 8, false);
    const totalIndices = tubeGeo.index ? tubeGeo.index.count : tubeGeo.attributes.position.count;
    const tubeMat = new MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.92 });
    const tube = new Mesh(tubeGeo, tubeMat);

    const head = makeProjectileHead(isRocket, colorHex, glowHex);
    const flash = new Mesh(
      new SphereGeometry(isRocket ? 0.19 : 0.13, 10, 8),
      new MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0, depthWrite: false }),
    );
    flash.position.copy(startPos);

    const ring = new Mesh(
      new RingGeometry(0.16, 0.28, 32),
      new MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0, side: DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(endPos.x, endPos.y + 0.035, endPos.z);

    group.add(tube, head, flash, ring);
    return { curve, tubeGeo, tubeMat, totalIndices, head, flash, ring, endPos };
  }

  // Anchor the illustrated arc to the same barrel tip used by the scaled model.
  const m777Muzzle = miniGun.localToWorld(new Vector3(...gunTip));
  // HIMARS elevated pod muzzle tip: vehicle at (0, h, HIMARS_LANE_Z), scale 0.22, facing +X, pod raised 46°
  const himarsMuzzle = new Vector3(0.06, reliefHeight(0, HIMARS_LANE_Z) + 0.88, HIMARS_LANE_Z);

  const m777Arc = buildBallisticArc(
    m777Muzzle,
    m777End,
    Math.tan(0.64), // Existing direction of the barrel in the illustration.
    0.044,
    0x0d6b4f,
    0x9ef0cf,
    false,
    0.48, // Make the short arc readable without moving either end on the scale.
  );
  const himarsArc = buildBallisticArc(
    himarsMuzzle,
    himarsEnd,
    Math.tan(0.82), // ~47° matches HIMARS elevated pod
    0.048,
    0xb8144a,
    0xffb84d,
    true,
  );

  const fadeMats = [topMat, skirtMat, plinthShadow.material, m777TrackMat, himarsTrackMat];
  propsGroup.traverse(obj => {
    if (obj.isMesh) {
      for (const m of [obj.material].flat()) {
        m.transparent = true;
        if (m.userData.opacity === undefined) m.userData.opacity = m.opacity ?? 1;
        fadeMats.push(m);
      }
    }
  });

  group.visible = false;
  return {
    group, fadeMats, m777Zone, himarsZone, m777Arc, himarsArc, m777End, himarsEnd,
  };
}

export function mountScene(stage, canvas, onLost, options = {}) {
  const isStory = options.mode === 'story';
  const onHudUpdate = options.onHudUpdate || (() => {});
  const onExploreUpdate = options.onExploreUpdate || (() => {});
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 90);
  const target = new Vector3();
  const spherical = new Spherical();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(max-width: 800px)');
  let frame = 0;
  let aspect = 1;
  let pixelRatioLimit = 1.25;
  let slowFrames = 0;
  let alive = true;
  let visible = true;
  let state = isStory ? views.approach : views.overview;
  let tween = null;
  let namedView = isStory ? 'approach' : 'overview';

  const key = new DirectionalLight(0xfff0d9, 2.30);
  key.position.set(-5, 9, 6);
  const fill = new DirectionalLight(0xdfe8db, 0.90);
  fill.position.set(5, 7, -5);
  scene.add(key, fill, new HemisphereLight(0xf0f1e8, 0x65745b, 2.0), new AmbientLight(0x778671, 0.28));

  const { truck, platformPaint, coverPaint, rig: activeRig } = options.exterior ?? drawExterior();

  const vehicle = new Group();
  const vehicleBody = new Group();
  vehicleBody.add(truck);
  vehicle.add(makeGroundShadow(), vehicleBody);
  scene.add(vehicle);

  // Story-mode environment & dynamic FX
  let storyEnv = null;
  let storyStage = 0;
  let stageStart = performance.now();
  let lastNow = performance.now();
  let lastHudKey = '';
  let wheelAngle = 0;
  let prevVehicleX = 0;
  let turretYaw = 0;
  let launcherPitch = 0;
  let recoilAmount = 0;

  const fxGroup = new Group();
  const muzzleLight = new PointLight(0xff9c33, 0, 12);
  const rockets = [];
  const smokePool = [];
  const dustPool = [];
  let dustTimer = 0;

  if (isStory) {
    storyEnv = buildStoryEnvironment();
    scene.add(storyEnv.env, fxGroup, muzzleLight);

    for (let i = 0; i < 6; i += 1) {
      const mesh = makeRocketMesh();
      fxGroup.add(mesh);
      rockets.push({
        mesh,
        active: false,
        age: 0,
        origin: new Vector3(),
        dir: new Vector3(-1, 1, 0),
        smokeCooldown: 0,
      });
    }

    const smokeGeo = new SphereGeometry(0.24, 8, 8);
    for (let i = 0; i < 42; i += 1) {
      const mesh = new Mesh(
        smokeGeo,
        new MeshBasicMaterial({ color: 0xe9e6dc, transparent: true, opacity: 0, depthWrite: false }),
      );
      mesh.visible = false;
      fxGroup.add(mesh);
      smokePool.push({ mesh, active: false, age: 0, life: 1.2, vel: new Vector3() });
    }

    const dustGeo = new SphereGeometry(0.20, 7, 7);
    for (let i = 0; i < 16; i += 1) {
      const mesh = new Mesh(
        dustGeo,
        new MeshBasicMaterial({ color: 0xc2b698, transparent: true, opacity: 0, depthWrite: false }),
      );
      mesh.visible = false;
      fxGroup.add(mesh);
      dustPool.push({ mesh, active: false, age: 0, life: 0.9, vel: new Vector3() });
    }
  }

  function spawnParticle(pool, pos, vel, life, colorHex) {
    const slot = pool.find(item => !item.active);
    if (!slot) return;
    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.vel.copy(vel);
    slot.mesh.position.copy(pos);
    slot.mesh.scale.setScalar(0.55);
    slot.mesh.material.color.setHex(colorHex);
    slot.mesh.material.opacity = 0.68;
    slot.mesh.visible = true;
  }

  function updateParticles(pool, dt, growth = 2.1) {
    for (const p of pool) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const frac = p.age / p.life;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(0.55 + frac * growth);
      p.mesh.material.opacity = (1 - frac) * 0.58;
    }
  }

  function clearFx() {
    for (const r of rockets) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const p of smokePool) {
      p.active = false;
      p.mesh.visible = false;
    }
    for (const p of dustPool) {
      p.active = false;
      p.mesh.visible = false;
    }
    muzzleLight.intensity = 0;
    recoilAmount = 0;
  }

  const tmpPos = new Vector3();
  const tmpDir = new Vector3();
  const tmpQuat = new Quaternion();
  const xAxis = new Vector3(1, 0, 0);

  function getMuzzleWorld(index) {
    vehicle.updateMatrixWorld(true);
    if (activeRig.muzzles.length > 0) {
      const m = activeRig.muzzles[index % activeRig.muzzles.length];
      m.getWorldPosition(tmpPos);
      if (activeRig.launcher) {
        activeRig.launcher.getWorldQuaternion(tmpQuat);
        tmpDir.set(activeRig.isGlb ? 1 : -1, 0, 0).applyQuaternion(tmpQuat).normalize();
      } else {
        tmpDir.set(-0.7, 0.7, 0.2).normalize();
      }
      return { pos: tmpPos.clone(), dir: tmpDir.clone() };
    }
    return {
      pos: new Vector3(vehicle.position.x + 0.6, 2.8, (index % 3 - 1) * 0.35),
      dir: new Vector3(-0.72, 0.68, 0.14).normalize(),
    };
  }

  function launchRocket(index) {
    const slot = rockets[index % rockets.length];
    const { pos, dir } = getMuzzleWorld(index);
    slot.active = true;
    slot.age = 0;
    slot.origin.copy(pos);
    slot.dir.copy(dir);
    slot.smokeCooldown = 0;
    slot.mesh.position.copy(pos);
    slot.mesh.quaternion.setFromUnitVectors(xAxis, dir);
    slot.mesh.visible = true;

    // Muzzle flash & backblast smoke
    muzzleLight.position.copy(pos);
    muzzleLight.intensity = 7.5;
    recoilAmount = 1;
    for (let k = 0; k < 4; k += 1) {
      const back = dir.clone().multiplyScalar(-1.4 - k * 0.4);
      back.y += 0.35;
      back.z += (k - 1.5) * 0.25;
      spawnParticle(smokePool, pos.clone().addScaledVector(dir, -0.35), back, 1.35, k < 2 ? 0xf2d9b1 : 0xdedad0);
    }
  }

  function applyRigPose(yaw, pitch, vehicleX) {
    const dx = vehicleX - prevVehicleX;
    prevVehicleX = vehicleX;
    const forwardDist = -dx; // Vehicle faces -X in world space
    if (Math.abs(forwardDist) > 0.0001) {
      wheelAngle += forwardDist / 0.50;
    }

    vehicle.position.x = vehicleX;
    vehicleBody.position.y = -recoilAmount * 0.065;
    vehicleBody.rotation.z = -recoilAmount * 0.018;

    for (const w of activeRig.wheels) {
      w.rotation.z = activeRig.isGlb ? -wheelAngle : wheelAngle;
    }
    if (activeRig.turret) {
      activeRig.turret.rotation.y = yaw;
    }
    if (activeRig.launcher) {
      activeRig.launcher.rotation.z = activeRig.isGlb ? pitch : -pitch;
    }
  }

  let firedCount = 0;

  function emitHud(stageIdx, badge, metric) {
    const keyStr = `${stageIdx}|${badge}|${metric}`;
    if (keyStr === lastHudKey) return;
    lastHudKey = keyStr;
    onHudUpdate({ stage: stageIdx, badge, metric });
  }

  function updateStory(now, dt) {
    const elapsed = (now - stageStart) / 1000;
    const reduced = motion.matches;
    const targetYaw = 0.36; // ~21 deg off-axis away from cab/treeline
    const targetPitch = 0.80; // ~46 deg launch elevation

    storyEnv.reconGroup.visible = storyStage === 0;
    storyEnv.aimGroup.visible = storyStage === 1;
    storyEnv.dangerGroup.visible = storyStage === 3;

    let desiredX = 0;
    let desiredYaw = 0;
    let desiredPitch = 0;

    if (storyStage === 0) {
      // Stage 0: Recon & deploy — drive along dirt track from cover into firing spot
      const t = reduced ? 1 : clamp01(elapsed / 2.2);
      desiredX = mix(7.6, 0, easeOut(t));
      desiredYaw = 0;
      desiredPitch = 0;
      const pulse = (elapsed % 1.8) / 1.8;
      storyEnv.reconPulse.scale.setScalar(0.75 + pulse * 0.72);
      storyEnv.reconPulse.material.opacity = (1 - pulse) * 0.65;

      if (!reduced && t < 0.92) {
        dustTimer += dt;
        if (dustTimer > 0.08) {
          dustTimer = 0;
          spawnParticle(
            dustPool,
            new Vector3(desiredX + 2.4, 0.25, (Math.random() - 0.5) * 1.4),
            new Vector3(1.1, 0.45, (Math.random() - 0.5) * 0.4),
            0.85,
            0xc7ba9b,
          );
        }
      }
      emitHud(0, 'Trinh sát & triển khai', t < 0.98 ? 'Tiến vào trận địa…' : 'Đã vào vị trí ẩn nấp');
    } else if (storyStage === 1) {
      // Stage 1: Aiming — auto fire control computes angle in 16 seconds
      const t = reduced ? 1 : clamp01(elapsed / 2.2);
      const eased = ease(t);
      desiredX = 0;
      desiredYaw = targetYaw * eased;
      desiredPitch = targetPitch * eased;
      const sec = Math.round(eased * 16);
      const deg = Math.round(eased * 46);
      emitHud(1, 'Tự động ngắm bắn', `${sec}s / 16s · Góc nâng ${deg}°`);
    } else if (storyStage === 2) {
      // Stage 2: Firing — launch 6 GMLRS rockets sequentially
      desiredX = 0;
      desiredYaw = targetYaw;
      desiredPitch = targetPitch;

      // IMPORTANT: Apply elevated launcher pose BEFORE computing muzzle world vectors
      // so rocket #1 never fires horizontally when jumping directly into Stage 2.
      applyRigPose(desiredYaw, desiredPitch, desiredX);

      if (reduced) {
        // Static mid-flight illustration for reduced-motion
        for (let i = 0; i < 2; i += 1) {
          const { pos, dir } = getMuzzleWorld(i * 2);
          const r = rockets[i];
          r.mesh.position.copy(pos).addScaledVector(dir, 2.2 + i * 2.8);
          r.mesh.quaternion.setFromUnitVectors(xAxis, dir);
          r.mesh.visible = true;
        }
        emitHud(2, 'Khai hỏa', 'Minh họa loạt phóng');
      } else {
        const shouldHaveFired = elapsed < 0.16 ? 0 : Math.min(6, Math.floor((elapsed - 0.16) / 0.55) + 1);
        while (firedCount < shouldHaveFired) {
          launchRocket(firedCount);
          firedCount += 1;
        }
        const complete = firedCount === 6 && !rockets.some(rocket => rocket.active);
        emitHud(2, 'Khai hỏa', complete ? 'Kết thúc loạt phóng' : 'Minh họa loạt phóng');
      }
    } else if (storyStage === 3) {
      // Stage 3: Scoot — briskly stow launcher, speed away, counter-battery strikes empty spot
      const stowT = reduced ? 1 : clamp01(elapsed / 0.65);
      const driveT = reduced ? 1 : clamp01((elapsed - 0.52) / 1.45);
      const dangerT = reduced ? 1 : clamp01((elapsed - 1.05) / 0.85);

      desiredYaw = targetYaw * (1 - ease(stowT));
      desiredPitch = targetPitch * (1 - ease(stowT));
      // Leave enough room for the rear of the model and its shadow to clear the camera edge.
      desiredX = mix(0, -16.5, driveT * driveT);

      if (!reduced && driveT > 0.02 && driveT < 0.96) {
        dustTimer += dt;
        if (dustTimer > 0.045) {
          dustTimer = 0;
          spawnParticle(
            dustPool,
            new Vector3(desiredX + 2.5, 0.25, (Math.random() - 0.5) * 1.4),
            new Vector3(2.4, 0.65, (Math.random() - 0.5) * 0.5),
            0.85,
            0xc7ba9b,
          );
        }
      }

      storyEnv.dangerGroup.visible = dangerT > 0.01;
      const pulse = (elapsed % 1.1) / 1.1;
      storyEnv.dangerPulse.scale.setScalar(0.85 + pulse * 0.6);
      storyEnv.dangerPulse.material.opacity = (1 - pulse) * 0.78 * dangerT;
      const impact = reduced ? 0 : Math.max(0, Math.sin(clamp01((elapsed - 1.75) / 0.55) * Math.PI));
      storyEnv.impactFlash.scale.setScalar(0.5 + impact * 1.5);
      storyEnv.impactFlash.material.opacity = impact * 0.6;

      if (stowT < 0.96) emitHud(3, 'Rời vị trí', 'Kết thúc cảnh khai hỏa');
      else if (driveT < 1) emitHud(3, 'Rời vị trí', 'Xe đang rời khung hình');
      else emitHud(3, 'Rời vị trí', 'Xe đã ra khỏi khung hình');
    }

    // Smoothly decay recoil & muzzle flash
    recoilAmount = Math.max(0, recoilAmount - dt * 5.2);
    muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 28);

    // Apply vehicle & turret rig pose
    turretYaw = desiredYaw;
    launcherPitch = desiredPitch;
    applyRigPose(turretYaw, launcherPitch, desiredX);

    // Advance active rockets & smoke/dust particles
    if (!reduced) {
      for (const r of rockets) {
        if (!r.active) continue;
        r.age += dt;
        if (r.age > 1.75) {
          r.active = false;
          r.mesh.visible = false;
          continue;
        }
        const dist = r.age * 13.5 + 0.5 * 5.5 * r.age * r.age;
        r.mesh.position.copy(r.origin).addScaledVector(r.dir, dist);
        r.mesh.position.y += r.age * r.age * 0.6;
        r.smokeCooldown += dt;
        if (r.smokeCooldown > 0.045) {
          r.smokeCooldown = 0;
          spawnParticle(
            smokePool,
            r.mesh.position.clone().addScaledVector(r.dir, -0.9),
            new Vector3(0.15, 0.55, 0.08),
            1.15,
            0xebe8de,
          );
        }
      }
      updateParticles(smokePool, dt, 2.3);
      updateParticles(dustPool, dt, 1.8);
    }
  }

  const detailRegions = {
    cabin: [[-3.25,1.03,-1.0],[-1.15,2.47,1.0]],
    chassis: [[-3.18,.62,-1.0],[3.2,1.12,1.0]],
    launcher: [[-.42,1.12,-1.01],[3.12,1.62,1.01]],
    pod: [[-.43,1.55,-1.02],[3.14,2.52,1.02]],
  };
  const selection = isStory ? null : new Box3Helper(new Box3(), 0xffc571);
  const projected = new Vector3();
  let selectionStart = 0;
  let selectionTimer = 0;
  const chassisHighlightDuration = 3000;

  // Explore mode: each step turns one figure from the article into something to compare against.
  let explore = null;
  let stepStart = performance.now();
  let wheelSpin = 0;
  let roadTravel = 0;
  let pitchNow = 0;
  let rangeBlend = 0;
  let lastExploreKey = '';
  const launcherBurst = stage.querySelector('[data-launcher-burst]');
  const burstGround = launcherBurst?.querySelector('.hm-burst-ground');
  const burstGroundAnchor = new Vector3(2.55, 0.34, 1.05);
  const burstGap = 0.13;
  const exhaustDelay = 0.15;
  const groundDelay = 0.18;
  const groundTime = 2.35;
  const burstShots = [];
  let burstStart = null;
  let launcherField = null;
  if (launcherBurst) {
    const illustration = makeRocketMesh();
    illustration.scale.setScalar(0.83);
    for (const effect of launcherBurst.querySelectorAll('.hm-burst-shot')) {
      const mesh = illustration.clone();
      scene.add(mesh);
      burstShots.push({ mesh, effect, exhaust: mesh.getObjectByName('exhaust'), anchor: new Vector3() });
    }
    launcherBurst.style.setProperty('--hm-burst-gap', burstGap + 's');
    launcherBurst.style.setProperty('--hm-ground-delay', groundDelay + 's');
    launcherBurst.style.setProperty('--hm-ground-time', groundTime + 's');
  }
  const burstEnd = groundDelay + groundTime;
  if (!isStory) {
    const crew = new Group();
    const crewMembers = [[-2.9, 1.65], [-2.24, 1.75], [-1.58, 1.65]].map(([x, z], index) => {
      const member = makeSoldier(index);
      const yaw = -2.29 + (index - 1) * 0.18;
      member.soldier.rotation.y = yaw;
      crew.add(member.soldier);
      return {
        ...member,
        destination: new Vector3(x, 0, z),
        approach: new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(0.44),
      };
    });
    const ruler = makeHeightRuler();
    ruler.position.set(-3.32, 0, 1.38);
    const { road, texture: roadTexture, scenery, kickup } = makeRoad();
    const arc = new Line(
      new BufferGeometry().setFromPoints(Array.from({ length: 28 }, () => new Vector3())),
      new LineBasicMaterial({ color: 0xb66a1d, depthTest: false, transparent: true }),
    );
    arc.renderOrder = 3;
    // Six rear tube-cap highlights positioned flush on the rear pod face (2 rows × 3 tubes).
    const rearPodSlots = [];
    for (const y of [2.11, 1.81]) {
      for (const z of [-0.46, 0, 0.46]) rearPodSlots.push(new Vector3(3.09, y, z));
    }
    const glowGeometry = new CircleGeometry(0.115, 22);
    const glows = rearPodSlots.map(pos => {
      const glow = new Mesh(glowGeometry, new MeshBasicMaterial({
        color: 0xffc44d, depthTest: false, transparent: true, opacity: 0.92, side: DoubleSide,
      }));
      glow.position.copy(pos);
      glow.rotation.y = Math.PI / 2;
      glow.renderOrder = 4;
      return glow;
    });
    const round = makeStandingRound();
    round.position.set(3.45, 0, -2.05);
    const rangeMap = buildRangeMap3D();
    crew.visible = ruler.visible = road.visible = arc.visible = round.visible = false;
    glows.forEach(glow => { glow.visible = false; });
    scene.add(crew, ruler, road, arc, round, rangeMap.group, ...glows);
    explore = { crew, crewMembers, ruler, road, roadTexture, scenery, kickup, arc, glows, round, rangeMap, labels: [] };

    const layer = stage.querySelector('[data-scene-labels]');
    const label = (text, view, position, delay, align = 'side') => {
      if (!layer) return;
      const el = document.createElement('span');
      el.className = 'hm-scene-label';
      el.dataset.align = align;
      el.textContent = text;
      el.hidden = true;
      layer.append(el);
      const item = { el, view, position: new Vector3(...position), delay, show: false };
      explore.labels.push(item);
      return item;
    };
    explore.vehicleHeightLabel = label('Xe cao ~3,2 m', 'cabin', [-3.32, 0, 1.38], 0.45, 'right');
    explore.crewHeightLabel = label('Kíp 3 người', 'cabin', [-2.24, 0, 1.75], 0.65, 'center');
    fitCabinScale(truck);
    label('Góc nâng 46°', 'launcher', [1.55, 2.85, 1.15], 0.75, 'center');
    label('Định vị vệ tinh (GPS/INS)', 'pod', [3.45, 3.55, -2.05], 1.15);
    label('Đầu nổ mạnh 90 kg', 'pod', [3.45, 2.82, -2.05], 1.45);
    label('Cỡ 227 mm · Dài ~3,94 m', 'pod', [3.45, 1.35, -2.05], 1.75);
    label('HIMARS', 'range', [-1.25, 0.55, HIMARS_LANE_Z - 0.25], 1.05, 'center');
    label('M777', 'range', [-1.15, 0.45, M777_LANE_Z + 0.35], 1.05, 'center');
    label('30 km', 'range', [rangeMap.m777End.x + 0.15, rangeMap.m777End.y + 0.58, rangeMap.m777End.z + 0.35], 1.45, 'center');
    label('80–90 km', 'range', [rangeMap.himarsEnd.x, rangeMap.himarsEnd.y + 0.68, rangeMap.himarsEnd.z - 0.35], 1.85, 'center');
  }

  function fitCabinScale(model) {
    // Compare the standing figures against the loaded model in its neutral pose.
    const bounds = new Box3().setFromObject(model);
    const vehicleHeight = bounds.max.y - bounds.min.y;
    const personHeight = vehicleHeight / 2;
    for (const member of explore.crewMembers) {
      member.soldier.scale.setScalar(personHeight / member.height);
    }
    explore.ruler.scale.y = vehicleHeight;
    if (explore.vehicleHeightLabel) explore.vehicleHeightLabel.position.y = vehicleHeight;
    if (explore.crewHeightLabel) explore.crewHeightLabel.position.y = personHeight + 0.48;
  }

  function poseCrew(elapsed, reduced) {
    let count = 0;
    explore.crewMembers.forEach(({ soldier, legs, arms, headPivot, destination, approach }, index) => {
      const time = elapsed - 0.12 - 0.16 * index;
      const walk = reduced ? 1 : clamp01(time / 0.76);
      const settle = reduced ? 1 : ease(clamp01((time - 0.76) / 0.35));
      const stride = walk < 1 ? Math.sin(walk * Math.PI * 2) * Math.sin(walk * Math.PI) : 0;

      soldier.visible = reduced || time >= 0;
      soldier.position.copy(destination).addScaledVector(approach, ease(walk) - 1);
      soldier.position.y = Math.abs(stride) * 0.02;
      for (const { hip, side } of legs) hip.rotation.z = side * stride * 0.34;
      for (const { shoulder, side, restAngle } of arms) {
        shoulder.rotation.z = restAngle - side * stride * 0.24;
      }
      headPivot.rotation.y = [0.32, 0, -0.28][index] * settle;
      headPivot.rotation.z = index === 1 ? -0.22 * settle : 0;
      count += Number(soldier.visible);
    });
    return count;
  }

  function updateBurstIllustration(age, playing) {
    if (!playing) {
      for (const { mesh, effect } of burstShots) {
        mesh.visible = false;
        effect.removeAttribute('data-puff');
      }
      return;
    }

    const { pos, dir } = getMuzzleWorld(0);
    const puffIndex = Math.floor((age - exhaustDelay) / burstGap);
    burstShots.forEach(({ mesh, effect, exhaust, anchor }, index) => {
      const modelMarker = activeRig.muzzles[index];
      if (modelMarker) modelMarker.getWorldPosition(anchor);
      else anchor.copy(pos).add(new Vector3(0, -Math.floor(index / 3) * 0.22, (index % 3 - 1) * 0.34));
      // Screen illustration: sink the departure point just below the raised lip.
      anchor.y -= 0.14;
      const shotAge = age - index * burstGap;
      const progress = shotAge / 0.42;
      exhaust.visible = shotAge >= exhaustDelay;
      effect.toggleAttribute('data-puff', puffIndex === index);
      mesh.visible = progress >= 0 && progress < 1;
      if (!mesh.visible) return;
      const travel = mix(-0.92, 8, progress * (0.55 + 0.45 * progress));
      mesh.position.copy(anchor).addScaledVector(dir, travel);
      mesh.quaternion.setFromUnitVectors(xAxis, dir);
    });
  }

  function updateExploreProps(now, dt) {
    const t = (now - stepStart) / 1000;
    const reduced = motion.matches;
    const step = value => (reduced ? 1 : clamp01(value));
    const view = namedView;
    const { crew, ruler, road, roadTexture, scenery, kickup, arc, glows, round, rangeMap } = explore;

    crew.visible = ruler.visible = view === 'cabin';
    const crewCount = crew.visible ? poseCrew(t, reduced) : 0;

    // Chassis: the road scrolls under spinning wheels while speed/range/weight counters climb.
    road.visible = view === 'chassis';
    let speedKmh = 0;
    let distKm = 0;
    if (road.visible) {
      const surgeAt = 0.72;
      const crawl = 0.13 * ease(step(t / surgeAt));
      const gauge = mix(crawl, 1, easeOut(step((t - surgeAt) / 0.64)));
      poseWheelKickup(kickup, reduced ? -1 : t - surgeAt);
      speedKmh = Math.round(gauge * 85);
      distKm = Math.round(easeOut(step((t - 0.2) / 1.7)) * 500);
      if (!reduced) {
        roadTravel += dt * gauge * 8.5;
        roadTexture.offset.x = -(roadTravel / 4) % 1;
        for (const { item, offset, pace } of scenery) {
          item.position.x = (offset + roadTravel * pace) % 23.8 - 11.9;
        }
        wheelSpin += dt * gauge * 12;
        vehicleBody.position.y = Math.sin(roadTravel * 2.7) * 0.023 * gauge;
      } else {
        vehicleBody.position.y = 0;
      }
    } else {
      vehicleBody.position.y = 0;
    }

    // Launcher: the module rises smoothly to 46 deg on 'launcher' (and aims elevated on 3D 'range' map).
    const targetPitch = (view === 'launcher' || view === 'range') ? 0.8 : 0;
    pitchNow = reduced ? targetPitch : pitchNow + (targetPitch - pitchNow) * Math.min(1, dt * 2.8);
    for (const w of activeRig.wheels) w.rotation.z = activeRig.isGlb ? -wheelSpin : wheelSpin;
    if (activeRig.launcher) activeRig.launcher.rotation.z = activeRig.isGlb ? pitchNow : -pitchNow;
    // The visual burst starts once, when the camera and raised pod have settled.
    if (launcherBurst) {
      if (view === 'launcher' && !reduced && !tween && activeRig.launcher &&
          targetPitch - pitchNow <= 0.004 && burstStart === null) {
        burstStart = now;
      }
      const age = burstStart === null ? Infinity : (now - burstStart) / 1000;
      const playing = view === 'launcher' && !reduced && age >= 0 && age < burstEnd;
      launcherBurst.toggleAttribute('hidden', !playing);

      // A short visual bounce accompanies each departure. Timing is for the illustration.
      const phase = age % burstGap / burstGap;
      const jolt = playing && age < burstShots.length * burstGap ? Math.sin(phase * Math.PI * 2) * (1 - phase) : 0;
      vehicleBody.position.y -= jolt * 0.09;
      vehicleBody.rotation.z = -jolt * 0.021;
      updateBurstIllustration(age, playing);
    }
    vehicle.updateMatrixWorld(true);

    arc.visible = view === 'launcher' && pitchNow > 0.03 && Boolean(activeRig.launcher);
    if (arc.visible) {
      activeRig.launcher.getWorldPosition(tmpPos);
      activeRig.launcher.getWorldQuaternion(tmpQuat);
      tmpDir.set(activeRig.isGlb ? 1 : -1, 0, 0).applyQuaternion(tmpQuat);
      const horizontal = new Vector3(tmpDir.x, 0, tmpDir.z).normalize();
      const pivot = tmpPos.clone();
      pivot.z += 1.15;
      const point = angle => pivot.clone()
        .addScaledVector(horizontal, Math.cos(angle) * 2.1)
        .add(new Vector3(0, Math.sin(angle) * 2.1, 0));
      const positions = arc.geometry.attributes.position;
      for (let i = 0; i < 25; i += 1) {
        const p = point((pitchNow * i) / 24);
        positions.setXYZ(i, p.x, p.y, p.z);
      }
      const start = point(0);
      positions.setXYZ(25, pivot.x, pivot.y, pivot.z);
      positions.setXYZ(26, start.x, start.y, start.z);
      positions.setXYZ(27, start.x, start.y, start.z);
      positions.needsUpdate = true;
    }

    // Pod: six rear tube faces light up 1..6, then a rotating M31 GMLRS cutaway showcases its anatomy.
    const podStep = view === 'pod';
    let litTubes = 0;
    glows.forEach((glow, i) => {
      const age = reduced ? 1 : t - 0.22 - 0.15 * i;
      glow.visible = podStep && age > 0;
      if (!glow.visible) return;
      litTubes += 1;
      glow.scale.setScalar(age < 0.22 ? 1 + (0.22 - age) * 3.5 : 1);
    });
    round.visible = podStep;
    round.scale.set(1, Math.max(0.001, ease(step((t - 0.65) / 0.65))), 1);
    if (podStep && !reduced) {
      round.rotation.y += dt * 0.55;
    }

    // Range: 3D sculpted relief firing map with terrain-draped range sectors & realistic ballistic trajectories.
    rangeMap.group.visible = rangeBlend > 0.002;
    for (const mat of rangeMap.fadeMats) {
      mat.opacity = (mat.userData.opacity ?? 1) * rangeBlend;
    }
    vehicle.scale.setScalar(mix(1, MAP_VEHICLE_SCALE, rangeBlend));
    vehicle.rotation.y = Math.PI * rangeBlend;
    vehicle.position.y = reliefHeight(0, HIMARS_LANE_Z) * rangeBlend;
    vehicle.position.z = HIMARS_LANE_Z * rangeBlend;

    const fadeZone = (zone, from) => {
      const k = view === 'range' ? ease(step((t - from) / 0.85)) : 0;
      zone.children.forEach(mesh => { mesh.material.opacity = mesh.userData.opacity * k * rangeBlend; });
      return k;
    };
    const m777Ready = fadeZone(rangeMap.m777Zone, 0.85);
    const himarsReady = fadeZone(rangeMap.himarsZone, 1.2);
    const areaRatio = Math.max(1, Math.round(1 + himarsReady * 7));

    const updateFlightArc = (arcObj, delay, flightDur) => {
      if (view !== 'range' || rangeBlend < 0.5) {
        arcObj.tubeGeo.setDrawRange(0, 0);
        arcObj.head.visible = false;
        arcObj.flash.material.opacity = 0;
        arcObj.ring.material.opacity = 0;
        return;
      }
      if (reduced) {
        arcObj.tubeGeo.setDrawRange(0, arcObj.totalIndices);
        arcObj.tubeMat.opacity = 0.92 * rangeBlend;
        arcObj.head.visible = false;
        arcObj.flash.material.opacity = 0;
        arcObj.ring.scale.setScalar(1.25);
        arcObj.ring.material.opacity = 0.85 * rangeBlend;
        return;
      }
      const cycle = Math.max(0, t - delay) % 4.3;
      const flight = clamp01(cycle / flightDur);
      const count = Math.floor((flight * arcObj.totalIndices) / 3) * 3;
      arcObj.tubeGeo.setDrawRange(0, count);
      const fadeOut = cycle > flightDur + 1.4 ? 1 - clamp01((cycle - flightDur - 1.4) / 0.7) : 1;
      arcObj.tubeMat.opacity = 0.92 * rangeBlend * fadeOut;

      // Muzzle flash at ignition
      const flashFade = cycle < 0.32 ? 1 - cycle / 0.32 : 0;
      arcObj.flash.material.opacity = flashFade * 0.9 * rangeBlend;
      arcObj.flash.scale.setScalar(0.6 + (1 - flashFade) * 1.1);

      // Projectile oriented strictly along the ballistic velocity tangent
      arcObj.head.visible = flight > 0.01 && flight < 0.995;
      if (arcObj.head.visible) {
        arcObj.curve.getPointAt(flight, arcObj.head.position);
        arcObj.curve.getTangentAt(flight, tmpDir).normalize();
        arcObj.head.quaternion.setFromUnitVectors(xAxis, tmpDir);
      }

      const impactAge = cycle - flightDur;
      if (impactAge > 0 && impactAge < 1.35) {
        const p = impactAge / 1.35;
        arcObj.ring.scale.setScalar(0.7 + p * 2.4);
        arcObj.ring.material.opacity = (1 - p) * 0.9 * rangeBlend;
      } else {
        arcObj.ring.material.opacity = 0;
      }
    };

    updateFlightArc(rangeMap.m777Arc, 1.0, 1.31);
    updateFlightArc(rangeMap.himarsArc, 1.25, 1.75);

    for (const item of explore.labels) {
      item.show = view === item.view && (reduced || t > item.delay) && (item.view !== 'range' || rangeBlend > 0.94);
    }

    const pitchDeg = Math.round((pitchNow * 180) / Math.PI);
    const hudKey = `${view}|${crewCount}|${speedKmh}|${distKm}|${pitchDeg}|${litTubes}|${areaRatio}|${m777Ready > 0.5 ? 1 : 0}`;
    if (hudKey !== lastExploreKey) {
      lastExploreKey = hudKey;
      onExploreUpdate({
        view, crewCount, speedKmh, distKm, pitchDeg, litTubes, areaRatio,
        rangePhase: himarsReady > 0.8 ? 2 : m777Ready > 0.3 ? 1 : 0,
      });
    }
  }

  function exploreAnimating(now) {
    if (!explore || motion.matches) return false;
    const desiredPitch = (namedView === 'launcher' || namedView === 'range') ? 0.8 : 0;
    const settling = Math.abs(desiredPitch - pitchNow) > 0.002;
    const bursting = launcherBurst && !launcherBurst.hasAttribute('hidden');
    return bursting || namedView === 'chassis' || namedView === 'pod' || namedView === 'range' || settling || now - stepStart < 3800;
  }
  if (selection) {
    selection.material.depthTest = false;
    selection.material.transparent = true;
    selection.renderOrder = 3;
    selection.visible = false;
    scene.add(selection);
  }
  function placeBurstEffect(element, anchor) {
    projected.copy(anchor).project(camera);
    element.style.left = (50 + projected.x * 50) + '%';
    element.style.top = (50 - projected.y * 50) + '%';
  }

  function render() {
    const [zoom, shiftX, shiftY] = mobile.matches ? state.mobileFraming ?? defaultFraming : defaultFraming;
    const half = state.width / (2 * zoom);
    const halfHeight = half / aspect;
    const centerX = -shiftX * 2 * half;
    const centerY = shiftY * 2 * halfHeight;
    camera.left = centerX - half;
    camera.right = centerX + half;
    camera.top = centerY + halfHeight;
    camera.bottom = centerY - halfHeight;
    camera.updateProjectionMatrix();
    target.fromArray(state.target);
    spherical.set(16, state.pitch, state.yaw);
    camera.position.setFromSpherical(spherical).add(target);
    camera.lookAt(target);
    if (!isStory) vehicle.position.x = state.offset ?? 0;
    if (explore) {
      camera.updateMatrixWorld();
      if (launcherBurst && !launcherBurst.hasAttribute('hidden')) {
        for (const { anchor, effect } of burstShots) placeBurstEffect(effect, anchor);
        placeBurstEffect(burstGround, burstGroundAnchor);
      }
      for (const item of explore.labels) {
        if (item.el.hidden === item.show) item.el.hidden = !item.show;
        if (!item.show) continue;
        projected.copy(item.position).project(camera);
        item.el.style.left = (50 + projected.x * 50) + '%';
        item.el.style.top = (50 - projected.y * 50) + '%';
      }
    }
    renderer.render(scene, camera);
  }

  function schedule() {
    if (alive && visible && !document.hidden && !frame) frame = requestAnimationFrame(advance);
  }

  function advance(now) {
    frame = 0;
    const frameMs = now - lastNow;
    const dt = Math.min(0.05, Math.max(0.001, frameMs / 1000));
    lastNow = now;

    if (pixelRatioLimit > 0.9) {
      slowFrames = frameMs >= 30 && frameMs < 180 ? slowFrames + 1 : 0;
      if (slowFrames === 8) {
        pixelRatioLimit = 0.9;
        resize();
      }
    }

    if (tween) {
      const { from, to, start } = tween;
      const fraction = Math.min(1, (now - start) / (tween.duration ?? 520));
      const amount = motion.matches ? 1 : ease(Math.max(0, fraction));
      const fromFraming = from.mobileFraming ?? defaultFraming;
      const toFraming = to.mobileFraming ?? defaultFraming;
      state = {
        target: from.target.map((item, index) => mix(item, to.target[index], amount)),
        yaw: mix(from.yaw, to.yaw, amount),
        pitch: mix(from.pitch, to.pitch, amount),
        width: mix(from.width, to.width, amount),
        offset: mix(from.offset ?? 0, to.offset ?? 0, amount),
        mobileFraming: fromFraming.map((value, index) => mix(value, toFraming[index], amount)),
      };
      if (tween.blend) rangeBlend = mix(tween.blend[0], tween.blend[1], amount);
      if (amount === 1) tween = null;
    }

    if (isStory) {
      updateStory(now, dt);
    } else {
      updateExploreProps(now, dt);
    }

    const elapsed = now - selectionStart;
    if (selection) {
      const withinHighlight = namedView !== 'chassis' || elapsed < chassisHighlightDuration;
      selection.visible = Boolean(detailRegions[namedView]) && withinHighlight &&
        rangeBlend < 0.02 && !(namedView === 'launcher' && pitchNow > 0.06);
    }
    const pulse = selection?.visible && !motion.matches && elapsed < 1800;
    if (selection) selection.material.opacity = pulse ? .73 + .27 * Math.cos(elapsed * Math.PI / 450) : .95;
    render();

    if (pulse || tween || (isStory && !motion.matches) || exploreAnimating(now)) {
      schedule();
    }
  }

  function resize() {
    const { width, height } = stage.getBoundingClientRect();
    if (!width || !height) return;
    aspect = width / height;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioLimit));
    renderer.setSize(Math.round(width), Math.round(height), false);
    schedule();
  }

  function setView(name, animate = true) {
    const desired = views[name];
    if (!desired) return;
    if (selection) {
      const bounds = detailRegions[name];
      selection.visible = Boolean(bounds);
      if (bounds) {
        selection.box.min.fromArray(bounds[0]);
        selection.box.max.fromArray(bounds[1]);
      }
      if (namedView !== name) {
        selectionStart = performance.now();
        clearTimeout(selectionTimer);
        if (name === 'chassis') selectionTimer = setTimeout(schedule, chassisHighlightDuration);
      }
    }
    const crossesRange = name === 'range' || namedView === 'range';
    if (namedView !== name) {
      stepStart = performance.now();
      burstStart = null;
      launcherBurst?.setAttribute('hidden', '');
    }
    namedView = name;
    if (explore && name === 'launcher' && !launcherField) {
      launcherField = buildFieldEnvironment({ sparseTrees: true });
      scene.add(launcherField);
    }
    if (launcherField) launcherField.visible = name === 'launcher';
    platformPaint?.color.setHex(name === 'launcher' ? 0x8a774b : 0x647359);
    coverPaint?.color.setHex(name === 'pod' ? 0xb2b58e : 0xa5ac8d);
    const delta = Math.atan2(Math.sin(desired.yaw - state.yaw), Math.cos(desired.yaw - state.yaw));
    const to = { ...desired, yaw: state.yaw + delta };
    const blendTo = !isStory && name === 'range' ? 1 : 0;
    if (!animate || motion.matches) {
      tween = null;
      state = to;
      rangeBlend = blendTo;
    } else {
      tween = {
        from: state, to, start: performance.now(),
        duration: crossesRange ? 1300 : 520,
        blend: [rangeBlend, blendTo],
      };
    }
    schedule();
  }

  const storyViewNames = ['approach', 'aim', 'fire', 'depart'];
  function setStoryStage(index, animate = true) {
    if (!isStory) return;
    storyStage = Math.max(0, Math.min(3, index));
    stageStart = performance.now();
    lastNow = stageStart;
    firedCount = 0;
    clearFx();
    setView(storyViewNames[storyStage], animate);
    if (motion.matches) {
      updateStory(stageStart, 0.016);
      render();
    } else {
      schedule();
    }
  }

  function rotate(pixels) {
    if (namedView === 'launcher') {
      burstStart = Infinity;
      launcherBurst?.setAttribute('hidden', '');
    }
    if (tween?.blend) rangeBlend = tween.blend[1];
    tween = null;
    state = { ...state, yaw: state.yaw - (pixels / Math.max(stage.clientWidth, 1)) * 3.8 };
    schedule();
  }

  function syncVisibility() {
    if (visible && !document.hidden) {
      lastNow = performance.now();
      slowFrames = 0;
      schedule();
    } else if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }

  const observer = new ResizeObserver(resize);
  const visObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio >= 0.08;
    syncVisibility();
  }, { threshold: [0, 0.08] });
  document.addEventListener('visibilitychange', syncVisibility);

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    alive = false;
    observer.disconnect();
    visObserver.disconnect();
    document.removeEventListener('visibilitychange', syncVisibility);
    clearTimeout(selectionTimer);
    cancelAnimationFrame(frame);
    renderer.dispose();
    onLost();
  }, { once: true });

  observer.observe(stage);
  visObserver.observe(stage);
  resize();
  if (isStory) updateStory(performance.now(), 0.016);
  else updateExploreProps(performance.now(), 0.016);
  render();
  if (isStory && !motion.matches) schedule();

  return { setView, setStoryStage, rotate };
}
