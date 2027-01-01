// A friendship bracelet. Every [data-strand] element in the layout gets a string of beads, and
// every [data-charm] hangs from the first one. A see-through canvas, a little taller than the
// screen, draws what is near. It is part of the page, so it scrolls in step with the words.
import {
  BackSide, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DoubleSide,
  Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, Scene, ShadowMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry, WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { CHARMS, edge } from './charms.js';

const PX = 100;                          // layout pixels in one unit of the scene
const NAME = 'minusvoice';
const GRAVITY = 26;
// Who speaks, in order. Longer turns are more beads.
const TALK = [0, 0, 2, 1, 1, 3, 0, 2, 2, 1, 3, 3, 0, 1, 2, 0, 0, 3, 1, 1, 2, 3];

// Setting up takes a while on a phone. Pausing between the parts keeps the page responsive.
const breath = () => new Promise(done => setTimeout(done));

/** Puff up a flat outline, like a foil balloon. */
function puff(part, around, up) {
  const spots = [], faces = [];
  for (let j = 0; j <= up; j++) {
    const tilt = j / up * Math.PI;
    for (let i = 0; i < around; i++) {
      const [x, y] = edge(part, i / around * Math.PI * 2 + .0001, Math.sin(tilt) ** .92);
      spots.push(x, y, Math.cos(tilt) * part.thick + (part.z ?? 0));
      if (j === up) continue;
      const a = j * around + i, b = j * around + (i + 1) % around;
      faces.push(a, a + around, b, b, a + around, b + around);
    }
  }
  let geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(spots), 3));
  geometry.setIndex(faces);
  geometry = mergeVertices(geometry, 1e-4);
  geometry.computeVertexNormals();
  return geometry;
}

function studio(renderer) {              // a pink room with soft lights, for the shine
  const room = new Scene();
  room.add(new Mesh(new SphereGeometry(20, 32, 16), new MeshBasicMaterial({ color: '#d98ba8', side: BackSide })));
  for (const [x, y, z, w, h, power] of [[-8, 10, 9, 8, 5, 9], [11, 4, 8, 2.5, 11, 5], [0, -11, 7, 14, 3, 1.5], [2, 14, 1, 10, 4, 5]]) {
    const light = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(power, power, power), side: DoubleSide }));
    light.position.set(x, y, z);
    light.lookAt(0, 0, 0);
    room.add(light);
  }
  const generator = new PMREMGenerator(renderer), map = generator.fromScene(room, .015).texture;
  generator.dispose();
  return map;
}

/** One picture with every letter, and a cube for each that shows its own. One cell stays blank. */
function letterBeads() {
  const letters = [...new Set(NAME)], columns = 4, rows = 3, c = document.createElement('canvas');
  c.width = columns * 256;
  c.height = rows * 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fffaf5';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#9c0024';
  ctx.font = '190px "Bagel Fat One"';
  ctx.textAlign = 'center';
  const cubes = new Map(letters.map((letter, i) => {
    const column = i % columns, row = Math.floor(i / columns), m = ctx.measureText(letter);
    ctx.fillText(letter, column * 256 + 128, row * 256 + 128 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    const cube = new RoundedBoxGeometry(1, 1, 1, 4, .2), uv = cube.attributes.uv, front = cube.groups[4];
    for (let v = 0; v < uv.count; v++) {
      const shown = v >= front.start && v < front.start + front.count;
      uv.setXY(v, shown ? (column + uv.getX(v)) / columns : .99, shown ? 1 - (row + 1 - uv.getY(v)) / rows : .01);
    }
    cube.clearGroups();
    return [letter, cube];
  }));
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return { map, cubes };
}

/** A conversation: voices mostly take turns. */
function speaking(voice, time) {
  const at = ((time / 1.9 - voice) % 4 + 4) % 4;
  return at < 1.2 ? Math.sin(Math.PI * at / 1.2) * (.6 + .4 * Math.sin(time * 11 + voice)) : 0;
}

export async function createScene(canvas) {
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  await breath();
  const phone = matchMedia('(pointer: coarse)').matches;   // simpler materials and shadows
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene(), camera = new PerspectiveCamera(24, 1, 1, 200), page = new Group();
  scene.environment = studio(renderer);
  scene.environmentIntensity = .85;
  scene.add(page);
  await breath();

  const key = new DirectionalLight('#fff3ea', 2);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(phone ? 1024 : 2048);
  key.shadow.radius = phone ? 3.5 : 7;
  key.shadow.bias = -.001;
  key.shadow.normalBias = .03;
  scene.add(key, key.target);
  const paper = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ color: '#8a0f3c', opacity: .26 }));
  paper.receiveShadow = true;
  scene.add(paper);

  const gloss = (color, light, extra) => new MeshPhysicalMaterial({
    color, roughness: .22, clearcoat: 1, clearcoatRoughness: .06,
    ...(phone ? {} : { sheen: 1, sheenColor: light, sheenRoughness: .35 }), ...extra });
  const yolk = gloss('#ffd84a', '#fff6c8');
  const kinds = CHARMS.map(({ color, light, parts, name }) => {
    const material = gloss(color, light, name === 'bow' ? { roughness: .34 } : {});
    const body = (a, b) => mergeGeometries(parts.filter(p => !p.center).map(p => puff(p, a, b)));
    const center = parts.find(p => p.center);
    return { material, large: phone ? body(96, 36) : body(160, 56), small: phone ? body(40, 16) : body(64, 24), center: center && puff(center, 48, 24) };
  });
  await breath();
  const pearl = new MeshPhysicalMaterial({ color: '#fff4f0', roughness: .24, clearcoat: 1, clearcoatRoughness: .12,
    ...(phone ? {} : { iridescence: .7, iridescenceIOR: 1.5, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 420, sheen: .6, sheenColor: '#ffd5e4' }) });
  const seeds = [gloss('#d9002f', '#ff8fa6'), gloss('#ffc81f', '#fff3b0'), gloss('#ff6ba3', '#ffd0e2')];
  const cotton = new MeshPhysicalMaterial({ color: '#b3002c', roughness: .7 });
  const silver = new MeshPhysicalMaterial({ color: '#f2dfe2', metalness: 1, roughness: .16 });
  const ball = phone ? new SphereGeometry(1, 20, 14) : new SphereGeometry(1, 40, 24), hoop = new TorusGeometry(.13, .024, 14, 48);
  const line = new CylinderGeometry(.013, .013, 1, 8).translate(0, -.5, 0);
  const { map, cubes } = letterBeads(), plastic = new MeshPhysicalMaterial({ map, roughness: .25, clearcoat: 1, clearcoatRoughness: .08 });

  const solid = (geometry, material) => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;              // shadows fall on the page only, which keeps the edges clean
    return mesh;
  };
  const charm = (voice, size) => {
    const group = new Group(), kind = kinds[voice];
    group.add(solid(kind[size], kind.material));
    if (kind.center) group.add(solid(kind.center, yolk));
    return group;
  };

  // All beads of one sort are drawn together, in one go
  const pool = (geometry, material) => {
    const mesh = new InstancedMesh(geometry, material, 160);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    page.add(mesh);
    return mesh;
  };
  const pools = { pearl: [pool(ball, pearl)], voice: kinds.map(kind => pool(kind.small, kind.material)),
    seed: seeds.map(seed => pool(ball, seed)), yolk: pool(kinds[3].center, yolk) };
  const everyPool = [...pools.pearl, ...pools.voice, ...pools.seed, pools.yolk];
  const stamp = (mesh, object) => { if (mesh.count < 160) mesh.setMatrixAt(mesh.count++, object.matrix); };

  let strands = [], pendants = [], W = 1, H = 1, chosen = 1, still = false, paused = false, ready = false;
  let sharpness = 0, tall = 1, empty = false, odd = false, lastFrom = -1, pace = [], trial = null;
  let frame = 0, last = 0, time = 0, began = 0, signature = '', lastScroll = scrollY;

  /* Strings: a hanging curve, plus a few waves that ring like a plucked string. */
  const point = (s, u) => {
    let y = s.y0 + (s.y1 - s.y0) * u - s.sag * 4 * u * (1 - u);
    for (let k = 0; k < 4; k++) y += s.wave[k] * Math.sin((k + 1) * Math.PI * u);
    return [s.x0 + (s.x1 - s.x0) * u, y];
  };
  const pluck = (s, u, force) => { for (let k = 0; k < 4; k++) s.speed[k] += force * Math.sin((k + 1) * Math.PI * u) / (k + 1); };
  const THREAD = 120, SIDES = 7;

  function makeStrand(el) {
    const group = new Group(), geometry = new BufferGeometry(), faces = [];
    const normals = new Float32Array((THREAD + 1) * SIDES * 3);
    for (let i = 0; i <= THREAD; i++) for (let j = 0; j < SIDES; j++) {
      const a = j / SIDES * Math.PI * 2;
      normals.set([0, Math.cos(a), Math.sin(a)], (i * SIDES + j) * 3);
      if (i === THREAD) continue;
      const p = i * SIDES + j, q = i * SIDES + (j + 1) % SIDES;
      faces.push(p, q, p + SIDES, q, q + SIDES, p + SIDES);
    }
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(normals.length), 3));
    geometry.setAttribute('normal', new BufferAttribute(normals, 3));
    geometry.setIndex(faces);
    const thread = solid(geometry, cotton);
    thread.frustumCulled = false;
    group.add(thread);
    page.add(group);
    return { el, role: el.dataset.strand, group, geometry, beads: [], wave: [0, 0, 0, 0], speed: [0, 0, 0, 0], seen: false };
  }

  /** What goes on a string, from its middle outwards: [what, width, value]. */
  function recipe(role) {
    const rest = i => [['pearl', .46], ['seed', .26, i], ['pearl', .46], ['seed', .26, i + 1]][i % 4];
    if (role === 'name') {
      const side = Array.from({ length: 60 }, (_, i) => rest(i));
      return { middle: [...NAME].map(l => ['letter', 1, l]), left: side, right: side };
    }
    const talk = from => Array.from({ length: 50 }, (_, i) => TALK[(from + i) % TALK.length])
      .flatMap((voice, i) => [['voice', 1, voice], ['pearl', .34]]);
    return { middle: [['pearl', .34]], left: talk(5), right: talk(0) };
  }

  function fill(s) {
    for (const bead of s.beads) if (bead.what === 'letter') s.group.remove(bead.object);
    s.beads = [];
    // Measure along the curve, so beads touch each other however steep it is
    const table = [0];
    let [px, py] = point(s, 0);
    for (let i = 1; i <= 400; i++) {
      const [x, y] = point(s, i / 400);
      table.push(table[i - 1] + Math.hypot(x - px, y - py));
      [px, py] = [x, y];
    }
    const whole = table[400], at = d => {
      const i = Math.min(399, Math.max(0, table.findIndex(v => v > d) - 1));
      return (i + (d - table[i]) / (table[i + 1] - table[i])) / 400;
    };
    const put = ([what, width, value], d) => {
      if (d < 0 || d > whole) return;
      const n = s.beads.length, turn = [(n * 37 % 17 / 17 - .5) * .5, (n * 53 % 19 / 19 - .5) * .7];
      const object = what === 'letter' ? solid(cubes.get(value), plastic) : new Object3D();
      const scale = s.bead * (what === 'letter' ? .95 : what === 'voice' ? .56 : width / 2);
      if (what === 'letter') s.group.add(object);
      s.beads.push({ object, what, pool: what === 'letter' ? null : pools[what][what === 'pearl' ? 0 : what === 'seed' ? value % 3 : value], voice: what === 'voice' ? value : -1, u: at(d), scale, grow: 1, speed: 0, fallen: -1,
        turn: what === 'letter' ? turn.map(v => v * .32) : turn, drift: n * 29 % 11 / 11 - .5 });
    };
    const { middle, left, right } = recipe(s.role), gap = s.bead * .015;
    const length = middle.reduce((sum, b) => sum + b[1] * s.bead + gap, 0);
    let d = whole / 2 - length / 2;
    const start = d;
    for (const [list, sign] of [[middle, 1], [right, 1], [left, -1]]) {
      if (sign < 0) d = start;
      for (const b of list) { put(b, d + sign * b[1] * s.bead / 2); d += sign * (b[1] * s.bead + gap); }
    }
  }

  function layout() {
    W = document.documentElement.clientWidth;
    H = canvas.clientHeight;              // taller than the screen, so a fast scroll finds it drawn
    tall = document.documentElement.scrollHeight;
    const strandEls = [...document.querySelectorAll('[data-strand]')], charmEls = [...document.querySelectorAll('[data-charm]')];
    const boxes = [...strandEls, ...charmEls].map(el => {
      const b = el.getBoundingClientRect();
      return [b.left, b.top + scrollY, b.width, b.height].map(v => v / PX);
    });
    const next = JSON.stringify([W, H, boxes]);
    if (next === signature) return;
    signature = next;
    sharpness ||= Math.min(Math.max(devicePixelRatio || 1, 1.5), phone ? 1.75 : 2);
    renderer.setPixelRatio(sharpness);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.position.z = H / 2 / PX / Math.tan(12 * Math.PI / 180);
    camera.updateProjectionMatrix();
    paper.scale.set(W / PX + 2, H / PX + 2, 1);
    const half = Math.max(W, H) / 2 / PX * 1.3;
    key.position.set(-.5 * half * 2, .95 * half * 2, 1.5 * half * 2);
    Object.assign(key.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: .5, far: half * 7 });
    key.shadow.camera.updateProjectionMatrix();

    strandEls.forEach((el, i) => {
      const s = strands[i] ??= makeStrand(el), [x, y, w, h] = boxes[i], from = +el.dataset.from, to = +el.dataset.to;
      const waves = s.wave;
      s.wave = [0, 0, 0, 0];
      Object.assign(s, { x0: x - .6, x1: x + w + .6, y0: -(y + from * h), y1: -(y + to * h), top: -y, bottom: -(y + h) });
      s.sag = h - (from + to) / 2 * h;
      s.bead = parseFloat(getComputedStyle(el).getPropertyValue('--bead')) / PX;
      fill(s);
      s.wave = waves;
    });
    charmEls.forEach((el, i) => {
      const voice = +el.dataset.charm, [x, y, w, h] = boxes[strandEls.length + i];
      let p = pendants[i];
      if (!p) {
        p = pendants[i] = { voice, root: new Group(), body: charm(voice, 'large'), thread: solid(line, cotton), ring: solid(hoop, silver),
          angle: 0, spin: 0, tip: 0, tipSpin: 0, fallen: -1, grow: 1, speed: 0 };
        p.root.add(p.thread, p.ring, p.body);
        page.add(p.root);
      }
      p.r = w / 2;
      p.x = x + w / 2;
      p.u = (p.x - strands[0].x0) / (strands[0].x1 - strands[0].x0);
      const [, hang] = point({ ...strands[0], wave: [0, 0, 0, 0] }, p.u);
      const ring = Math.max(.55, Math.min(1, p.r));
      p.length = Math.max(.1, hang + y + h / 2 - p.r * CHARMS[voice].top - .1 * ring);
      p.ring.scale.setScalar(ring);
      p.ring.position.y = -p.length - .1 * ring;
      p.thread.scale.y = p.length;
      p.rest = -p.length - .1 * ring - p.r * CHARMS[voice].top;
    });
    wake();
  }

  const since = () => still ? 99 : (performance.now() - began) / 1000;

  /** Falling off, and popping back on again. Returns the drop, or null once out of sight. */
  function drop(item, gone, dt) {
    if (gone) {
      if (item.fallen < 0) item.fallen = still ? 9 : 0;
      else item.fallen += dt;
      return item.fallen > 1.6 ? null : GRAVITY / 2 * item.fallen ** 2;
    }
    if (item.fallen >= 0) { item.fallen = -1; item.grow = still ? 1 : 0; item.speed = 0; }
    item.speed += ((1 - item.grow) * 190 - item.speed * 15) * dt;
    item.grow += item.speed * dt;
    return 0;
  }

  function ring(s, dt) {                 // let the waves of a string swing and settle
    for (let k = 0; k < 4; k++) {
      const breeze = k < 2 ? Math.sin(time * (.7 + k * .35) + k + s.y0) * .03 * s.sag : 0;
      const pull = (4.2 * (k + 1)) ** 2;
      s.speed[k] += ((breeze - s.wave[k]) * pull - s.speed[k] * 2.1) * dt;
      s.wave[k] += s.speed[k] * dt;
    }
  }

  function drawStrand(s, dt) {
    const spots = s.geometry.attributes.position;
    for (let i = 0; i <= THREAD; i++) {
      const [x, y] = point(s, i / THREAD);
      for (let j = 0; j < SIDES; j++) {
        const a = j / SIDES * Math.PI * 2;
        spots.setXYZ(i * SIDES + j, x, y + Math.cos(a) * .014, s.depth + Math.sin(a) * .014);
      }
    }
    spots.needsUpdate = true;
    // A playhead runs along the string, and each bead speaks up as it passes
    const head = (time / 6.5 % 1.25 - .12);
    for (const bead of s.beads) {
      const { object, u } = bead, mine = bead.voice === chosen;
      const fall = drop(bead, mine && s.role === 'muted' && s.seen, dt);
      object.visible = fall !== null;
      if (fall === null) continue;
      const [x, y] = point(s, u), [x2, y2] = point(s, u + .002);
      const near = s.role === 'name' || still ? 0 : Math.exp(-((((u - head) * (s.x1 - s.x0)) / (s.bead * 1.1)) ** 2));
      bead.pick = (bead.pick ?? 0) + ((s.role === 'chosen' && bead.voice >= 0 ? (mine ? 1 : -1) : 0) - (bead.pick ?? 0)) * (still ? 1 : 1 - Math.exp(-dt * 8));
      const size = bead.scale * bead.grow * (1 + (bead.voice >= 0 ? near * .28 : 0) + (bead.pick > 0 ? bead.pick * .3 : bead.pick * .22));
      object.position.set(x + bead.drift * Math.max(0, bead.fallen), y - fall, s.depth + Math.max(0, bead.pick) * .25 + (fall ? .2 : 0));
      object.rotation.set(bead.turn[0] + fall * .25, bead.turn[1] + fall * .15,
        Math.atan2(y2 - y, x2 - x) + (mine && s.role === 'chosen' && !still ? Math.sin(time * 5 + u * 40) * .14 : 0) + bead.drift * fall * .6);
      object.scale.setScalar(Math.max(.001, size));
      if (!bead.pool) continue;
      object.updateMatrix();
      stamp(bead.pool, object);
      if (bead.voice === 3) stamp(pools.yolk, object);
    }
  }

  function drawPendant(p, dt, home) {
    const gone = p.voice === chosen && since() > 2.3;
    if (gone && p.fallen < 0 && !still) { p.spin += (p.voice % 2 ? -1 : 1) * 1.1; pluck(home, p.u, 1.1); }
    const fall = drop(p, gone, dt);
    const pull = GRAVITY * .55 / (p.length + p.r * (gone ? .1 : .7));
    p.spin += (-pull * p.angle - p.spin * .9 + Math.sin(time * .8 + p.voice * 1.7) * .05) * dt;
    p.angle += p.spin * dt;
    p.tipSpin += (-pull * p.tip - p.tipSpin * 1.1) * dt;
    p.tip += p.tipSpin * dt;
    const [x, y] = point(home, p.u);
    p.root.position.set(x, y, home.depth);
    p.root.rotation.set(p.tip, 0, p.angle);
    p.body.visible = fall !== null;
    if (fall === null) return;
    const loud = gone || still ? 0 : speaking(p.voice, time);
    p.body.position.set(0, p.rest - fall, .02 + fall * .1);
    p.body.rotation.set(fall * .22, still ? -.18 + p.voice * .1 : Math.sin(time * .55 + p.voice * 2.1) * .34, fall * .12 * (p.voice % 2 ? 1 : -1));
    p.body.scale.setScalar(Math.max(.001, p.r * p.grow * (1 + loud * .07)));
  }

  /** If frames come slowly, draw fewer pixels. Keep that only if it helps. */
  function adapt(gap) {
    if (trial === 'done' || since() < 3) return;
    pace.push(gap);
    if (pace.length < 45) return;
    const typical = pace.sort((a, b) => a - b)[22];
    pace = [];
    if (trial && typical > trial.typical * .9) { sharpness = trial.sharpness; trial = 'done'; }
    else if (typical > 21 && sharpness > 1) { trial = { typical, sharpness }; sharpness = Math.max(1, sharpness - .35); }
    else { trial = null; return; }
    renderer.setPixelRatio(sharpness);
    renderer.setSize(W, H, false);
  }

  function step(now) {
    frame = 0;
    if (now - last < 90) adapt(now - last);
    const real = Math.min((now - last) / 1000, .05), dt = still ? 0 : real;
    last = now;
    if (!still && !paused) time += dt;
    const from = Math.round(Math.max(0, Math.min(scrollY - (H - innerHeight) / 2, tall - H)));
    page.position.set(-W / 2 / PX, (H / 2 + from) / PX, 0);
    const moved = scrollY - lastScroll;
    lastScroll = scrollY;
    const top = -(from - 120) / PX, bottom = -(from + H + 120) / PX;
    for (const mesh of everyPool) mesh.count = 0;
    let busy = false, seen = false;
    strands.forEach((s, i) => {
      s.depth = .42;
      const near = s.bottom < top && s.top > bottom;
      s.group.visible = near;
      if (i === 0) for (const p of pendants) p.root.visible = near || s.bottom - p.length - p.r < top && s.top > bottom;
      if (i ? near : near || pendants[0]?.root.visible) seen = true;
      if (!near && i) return;
      const middle = -(s.top + s.bottom) / 2 * PX - scrollY;
      if (still || middle < H * .62) s.seen = true;
      if (!still) { s.speed[0] += moved * .0016; ring(s, real); }
      if (s.speed.some(v => Math.abs(v) > .004)) busy = true;
      drawStrand(s, dt);
    });
    if (pendants[0]?.root.visible) for (const p of pendants) {
      p.tipSpin += moved * .0009;
      drawPendant(p, dt, strands[0]);
      if (Math.abs(p.spin) > .01 || p.fallen >= 0 && p.fallen < 1.7) busy = true;
    }
    if (!seen && empty) return;          // nothing here: rest until the next scroll
    empty = !seen;
    for (const mesh of everyPool) { mesh.visible = mesh.count > 0; mesh.instanceMatrix.needsUpdate = mesh.visible; }
    canvas.style.transform = `translateY(${from}px)`;
    // Shadows are half the work, and nobody sees them skip a frame
    odd = !odd;
    renderer.shadowMap.autoUpdate = !phone || still || odd || from !== lastFrom;
    lastFrom = from;
    renderer.render(scene, camera);
    if (seen && !still && (!paused || busy || since() < 5)) wake();
  }
  function wake() {
    if (!ready || frame || document.hidden) return;
    if (performance.now() - last > 100) last = performance.now();
    frame = requestAnimationFrame(step);
  }

  let px = 0, py = 0;
  function touch(event) {                // brushing past a string or a charm sets it swinging
    const x = event.clientX / PX, y = -(event.clientY + scrollY) / PX, vx = x - px, vy = y - py;
    [px, py] = [x, y];
    if (still || paused || Math.hypot(vx, vy) > 2) return;
    for (const s of strands) {
      const u = (x - s.x0) / (s.x1 - s.x0);
      if (s.group.visible && u > 0 && u < 1 && Math.abs(point(s, u)[1] - y) < s.bead) pluck(s, u, vy * 2.2);
    }
    for (const p of pendants) {
      if (Math.hypot(x - p.x, y - (p.root.position.y + p.rest)) < p.r * 1.1) { p.spin += vx * 1.3; p.tipSpin -= vy * .8; }
    }
  }

  const resize = new ResizeObserver(layout);
  resize.observe(document.body);
  addEventListener('resize', layout);
  addEventListener('scroll', wake, { passive: true });
  addEventListener('pointermove', touch, { passive: true });
  document.addEventListener('visibilitychange', wake);
  layout();
  for (const s of strands) s.depth = .42;
  await breath();
  await renderer.compileAsync(scene, camera);
  ready = true;
  began = performance.now();
  // The opening: the bracelet drops into place and swings until it settles
  strands[0].wave[0] = strands[0].sag * 1.15;
  pendants.forEach((p, i) => { p.angle = (i % 2 ? -1 : 1) * (.32 - i * .04); });
  wake();

  return {
    choose(voice) { chosen = voice; wake(); },
    setStill(value) {
      still = value;
      if (still) {
        for (const s of strands) { s.wave.fill(0); s.speed.fill(0); }
        for (const p of pendants) p.angle = p.spin = p.tip = p.tipSpin = 0;
      }
      wake();
    },
    setPaused(value) { paused = value; wake(); },
    destroy() {
      cancelAnimationFrame(frame);
      frame = -1;
      resize.disconnect();
      removeEventListener('resize', layout);
      removeEventListener('scroll', wake);
      removeEventListener('pointermove', touch);
      document.removeEventListener('visibilitychange', wake);
      renderer.dispose();
    },
  };
}
