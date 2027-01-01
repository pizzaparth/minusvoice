// The page is the front panel of a loudspeaker. Every [data-driver] element in the layout gets a
// real driver, and every [data-well] gets a hole. One fixed canvas draws whatever is on screen.
import {
  BoxGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Group,
  LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Path,
  PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial, Shape, ShapeGeometry,
  SphereGeometry, BackSide, Vector2, WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PAGE = '#d9dad6', PAPER = new Color('#1b1c1a'), ORANGE = new Color('#ff4a12');
const PX = 100;                          // layout pixels in one unit of the scene
const RIM = 1.09;                        // the metal ring is a little wider than the hole

const lathe = (points, around = 96) =>
  new LatheGeometry(points.map(([r, z]) => new Vector2(r, z)), around).rotateX(Math.PI / 2);
const arc = (steps, f) => Array.from({ length: steps + 1 }, (_, i) => f(i / steps));

/** One driver of radius 1, as a few merged parts that all drivers share. */
function shapes() {
  const ring = lathe([[.79, -.03], [.79, .03], [.815, .052], [1.05, .052], [1.075, .038], [RIM, .006], [RIM, -.01]]);
  const surround = lathe(arc(20, t => [.742 - .078 * Math.cos(t * Math.PI), .012 + .07 * Math.sin(t * Math.PI)]));
  const cone = lathe(arc(36, t => [.24 + .435 * t, -.30 + .305 * t ** .72]));
  const cap = lathe(arc(20, t => [.255 * Math.sin(t * Math.PI / 2), -.285 + .13 * Math.cos(t * Math.PI / 2)]));
  const screws = [], sockets = [], frame = [
    lathe([[0, -.74], [.31, -.74], [.35, -.71], [.35, -.49], [.45, -.47], [.45, -.44], [.25, -.44]]),
  ];
  for (let i = 0; i < 8; i++) {
    const a = (i + .5) / 8 * Math.PI * 2, x = Math.cos(a) * .935, y = Math.sin(a) * .935;
    screws.push(new CylinderGeometry(.026, .026, .022, 20).rotateX(Math.PI / 2).translate(x, y, .058));
    sockets.push(new CylinderGeometry(.013, .013, .004, 6).rotateX(Math.PI / 2).translate(x, y, .070));
    if (i % 2) continue;
    frame.push(new BoxGeometry(.09, .58, .03).applyMatrix4(new Matrix4().makeRotationX(.66))
      .translate(0, .60, -.25).rotateZ(a - Math.PI / 2));
  }
  return { ring, surround, cone, cap, screws: mergeGeometries(screws), sockets: mergeGeometries(sockets), frame: mergeGeometries(frame) };
}

function ribs() {                        // the pressed rings on a paper cone
  const c = document.createElement('canvas');
  c.width = 4; c.height = 512;
  const ctx = c.getContext('2d');
  for (let y = 0; y < 512; y++) {
    const v = 128 + 62 * Math.sin(y / 512 * Math.PI * 2 * 15) + (Math.sin(y * 91.7) * 9);
    ctx.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`;
    ctx.fillRect(0, y, 4, 1);
  }
  return new CanvasTexture(c);
}

function studio(renderer) {              // a grey room with a few soft lights, for the reflections
  const room = new Scene();
  room.add(new Mesh(new SphereGeometry(20, 32, 16), new MeshBasicMaterial({ color: '#4c4d4b', side: BackSide })));
  for (const [x, y, z, w, h, power] of [[-9, 9, 9, 9, 5, 7], [11, 3, 7, 3, 12, 3], [0, -11, 8, 14, 3, 1.4], [3, 13, 2, 8, 3, 4]]) {
    const light = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(power, power, power), side: DoubleSide }));
    light.position.set(x, y, z);
    light.lookAt(0, 0, 0);
    room.add(light);
  }
  const generator = new PMREMGenerator(renderer), map = generator.fromScene(room, .02).texture;
  generator.dispose();
  return map;
}

/** A conversation: voices mostly take turns, and now and then talk at once. */
function speaking(voice, time) {
  const at = ((time / 2.1 + [0, 1, 2, 3][voice]) % 4 + 4) % 4;
  const turn = Math.max(0, Math.sin(Math.PI * Math.min(1, at / 1.25))) * (at < 1.25 ? 1 : 0);
  return turn * (.55 + .45 * Math.sin(time * 9.3 + voice * 2)) + .04;
}
const buzz = (voice, time) => Math.sin(time * (38 + [0, 14, 24, 36][voice])) * .7 + Math.sin(time * 17.3 + voice) * .3;

// Setting up takes a while on a phone. Pausing between the parts keeps the page responsive.
const breath = () => new Promise(done => setTimeout(done));

export async function createScene(canvas) {
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  await breath();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene(), camera = new PerspectiveCamera(24, 1, 1, 200), page = new Group();
  scene.background = new Color(PAGE);
  scene.environment = studio(renderer);
  scene.environmentIntensity = .95;
  await breath();
  scene.add(page);

  const key = new DirectionalLight('#fff4e4', 2.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 5;
  key.shadow.bias = -.002;
  key.shadow.normalBias = .05;
  scene.add(key, key.target);

  const both = { side: DoubleSide };
  const metal = new MeshPhysicalMaterial({ ...both, color: '#d2d3cf', metalness: 1, roughness: .38, anisotropy: .75 });
  const steel = new MeshPhysicalMaterial({ ...both, color: '#8d8e8a', metalness: 1, roughness: .3 });
  const rubber = new MeshPhysicalMaterial({ ...both, color: '#0d0e0d', roughness: .46, clearcoat: .3, clearcoatRoughness: .5 });
  const iron = new MeshStandardMaterial({ ...both, color: '#242523', roughness: .55, metalness: .5 });
  const socket = new MeshBasicMaterial({ color: '#0b0b0a' });
  const wallInside = new MeshStandardMaterial({ ...both, color: '#a9aaa5', roughness: .8 });
  const floorInside = new MeshBasicMaterial({ color: '#131412' });
  const flat = new MeshBasicMaterial({ color: PAGE }), shade = new ShadowMaterial({ color: '#1c1e1a', opacity: .40 });
  const grooves = ribs(), parts = shapes();
  await breath();
  const tube = lathe([[1, 0], [.99, -.012], [.985, -.03], [.985, -.8]]), disc = new CircleGeometry(1.01, 128);
  const shallow = lathe([[1, 0], [.996, -.006], [.994, -.014], [.994, -.17]], 192);

  const panel = new Mesh(new PlaneGeometry(1, 1), flat), cast = new Mesh(panel.geometry, shade);
  panel.castShadow = true;
  cast.receiveShadow = true;
  cast.position.z = .004;
  page.add(panel, cast);

  let items = [], W = 1, H = 1, tall = 1, chosen = 1, still = false, paused = false;
  let frame = 0, last = 0, time = 3, began = 0, signature = '', ready = false;

  function makeDriver(el) {
    const group = new Group(), cone = new Group();
    const paper = new MeshStandardMaterial({ ...both, color: PAPER, roughness: .8, bumpMap: grooves, bumpScale: 1.6 });
    const dome = new MeshPhysicalMaterial({ ...both, color: PAPER, roughness: .4, clearcoat: .5, clearcoatRoughness: .35 });
    const add = (to, geometry, material, shadow = true) => {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = shadow;
      to.add(mesh);
    };
    add(group, parts.ring, metal); add(group, parts.surround, rubber); add(group, parts.frame, iron);
    add(group, parts.screws, steel, false); add(group, parts.sockets, socket, false);
    add(cone, parts.cone, paper); add(cone, parts.cap, dome);
    group.add(cone);
    page.add(group);
    return { el, group, cone, paper, dome, voice: +el.dataset.voice, role: el.dataset.driver, out: 0, speed: 0, warm: 0 };
  }

  function layout() {
    W = document.documentElement.clientWidth;
    H = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.position.z = H / 2 / PX / Math.tan(12 * Math.PI / 180);
    camera.updateProjectionMatrix();
    const half = Math.max(W, H) / 2 / PX * 1.25;
    key.position.set(-.55 * half * 2, .78 * half * 2, 1.15 * half * 2);
    Object.assign(key.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: .5, far: half * 7 });
    key.shadow.camera.updateProjectionMatrix();

    const old = new Map(items.map(item => [item.el, item]));
    const els = [...document.querySelectorAll('[data-driver], [data-well]')];
    for (const item of items) if (!els.includes(item.el)) page.remove(item.group, item.hole);
    tall = document.documentElement.scrollHeight;
    const outline = new Shape([[-8, 1], [W / PX + 8, 1], [W / PX + 8, -tall / PX - 1], [-8, -tall / PX - 1]].map(p => new Vector2(...p)));
    items = els.map(el => {
      const box = el.getBoundingClientRect(), well = 'well' in el.dataset;
      const item = old.get(el) ?? (well ? { el, well, group: new Group() } : makeDriver(el));
      if (!item.hole) {
        item.hole = new Group();
        const inside = new Mesh(well ? shallow : tube, wallInside), floor = new Mesh(disc, floorInside);
        inside.receiveShadow = true;
        floor.position.z = well ? -.165 : -.78;
        item.hole.add(inside, floor);
        page.add(item.hole);
      }
      item.x = (box.left + box.width / 2) / PX;
      item.y = -(box.top + scrollY + box.height / 2) / PX;
      item.r = box.width / 2 / PX / (well ? 1 : RIM);
      item.hole.position.set(item.x, item.y, 0);
      item.hole.scale.setScalar(item.r);
      const hole = new Path();
      hole.absarc(item.x, item.y, item.r, 0, Math.PI * 2, true);
      outline.holes.push(hole);
      return item;
    });
    const next = JSON.stringify([W, tall, items.map(i => [i.x, i.y, i.r])]);
    if (next !== signature) {
      signature = next;
      panel.geometry.dispose();
      panel.geometry = cast.geometry = new ShapeGeometry(outline, 72);
    }
    wake();
  }

  /** Where each driver should be: seated, or out of its hole. */
  function aim(item) {
    if (item.role === 'hero') return item.voice === chosen && (still || performance.now() - began > 1100);
    return item.role === 'muted' && item.voice === chosen;
  }

  function pose(item) {
    const { group, role, out, r } = item;
    if (role !== 'hero') {               // in the story the driver is simply gone
      group.visible = out < .98;
      group.position.set(item.x, item.y, out * 3);
      group.scale.setScalar(r * (1 - out * .15));
      group.rotation.set(-out * .5, out * .4, 0);
      return;
    }
    // Ease straight forward first, then tip over and come to rest at the parking spot
    const lift = Math.min(1, out * 2), go = Math.max(0, out * 1.35 - .35), swing = go * go * (3 - 2 * go);
    const spot = item.el.parentElement.querySelector('[data-park]').getBoundingClientRect();
    const size = Math.min(1, 1.5 / r);                   // the largest one would cover the rest
    const px = (spot.left + spot.width / 2) / PX, py = -(spot.top + scrollY + spot.height / 2) / PX;
    group.visible = true;
    group.position.set(item.x + (px - item.x) * swing, item.y + (py - item.y) * swing, r * (lift * .85 + swing * .3));
    group.rotation.set(-.42 * swing, .60 * swing, .2 * swing);
    group.scale.setScalar(r * (1 + (size - 1) * swing));
  }

  function step(now) {
    frame = 0;
    const dt = Math.min((now - last) / 1000, .05);
    last = now;
    if (!still && !paused) time += dt;
    page.position.set(-W / 2 / PX, (H / 2 + scrollY) / PX, 0);
    const top = -(scrollY - H * .25) / PX, bottom = -(scrollY + H * 1.25) / PX;
    let busy = false;
    for (const item of items) {
      const near = item.y - item.r * 1.2 < top && item.y + item.r * 1.2 > bottom;
      item.hole.visible = near;
      if (item.well) continue;
      const goal = aim(item) ? 1 : 0;
      if (still) item.out = goal;
      else {                             // critically damped, like something with weight
        const pull = item.role === 'hero' ? 3.4 : 6;
        item.speed += (pull * pull * (goal - item.out) - 2 * pull * item.speed) * dt;
        item.out += item.speed * dt;
      }
      if (Math.abs(goal - item.out) > .001) busy = true;
      if (!near && item.role !== 'hero') { item.group.visible = false; continue; }
      pose(item);
      const marked = item.voice === chosen && item.role !== 'all';
      item.warm += ((marked ? 1 : 0) - item.warm) * (still ? 1 : 1 - Math.exp(-dt * 7));
      item.paper.color.lerpColors(PAPER, ORANGE, item.warm);
      item.dome.color.copy(item.paper.color);
      const loud = still || goal ? 0 : item.role === 'chosen' ? (item.voice === chosen ? .8 : .0)
        : item.role === 'all' ? .55 + .3 * Math.sin(time * 5 + item.voice) : speaking(item.voice, time);
      item.cone.position.z = loud * buzz(item.voice, time) * .055;
    }
    renderer.render(scene, camera);
    if (!still && (!paused || busy)) wake();
  }
  function wake() {
    if (!ready || frame || document.hidden) return;
    if (performance.now() - last > 100) last = performance.now();
    frame = requestAnimationFrame(step);
  }

  const resize = new ResizeObserver(layout);
  resize.observe(document.body);
  addEventListener('resize', layout);
  addEventListener('scroll', wake, { passive: true });
  document.addEventListener('visibilitychange', wake);
  layout();
  await renderer.compileAsync(scene, camera);
  ready = true;
  began = performance.now();
  wake();

  return {
    choose(voice) { chosen = voice; wake(); },
    setStill(value) { still = value; wake(); },
    setPaused(value) { paused = value; wake(); },
    destroy() {
      cancelAnimationFrame(frame);
      frame = -1;
      resize.disconnect();
      removeEventListener('resize', layout);
      removeEventListener('scroll', wake);
      document.removeEventListener('visibilitychange', wake);
      renderer.dispose();
    },
  };
}
