// Three mouths in one canvas, over the three tiles of the demo. They move with the real loudness of each voice.
import {
  BackSide, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, EqualStencilFunc, Group,
  Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator, RepeatWrapping,
  ReplaceStencilOp, Scene,
  SphereGeometry, WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { LOUDNESS, RATE } from './demo.js';
import { edges } from './mouth.js';

const ACROSS = 112, AROUND = 36;
const breath = () => new Promise(done => setTimeout(done));

/** One lip: a soft roll between its two edges, thick in the middle and gone at the corners. */
function roll(lip, pose) {
  const spots = new Float32Array((ACROSS + 1) * AROUND * 3);
  for (let i = 0; i <= ACROSS; i++) {
    const x = -Math.cos(i / ACROSS * Math.PI), a = Math.abs(x), e = edges(x, pose);
    const [high, low] = lip === 'upper' ? [e.top, e.upper] : [e.lower, e.bottom];
    const half = Math.max(.0005, (high - low) / 2), middle = (high + low) / 2;
    const deep = (lip === 'upper' ? .21 : .27) * pose.full ** .5 * Math.max(0, 1 - a ** 2.4) ** .62 * (1 + (pose.round ?? 0) * .35) + .002;
    const back = -.42 * a * a * e.width + (lip === 'upper' ? .035 : 0) * (1 - a) + (pose.round ?? 0) * .16 * (1 - a * a);
    for (let j = 0; j < AROUND; j++) {
      const turn = j / AROUND * Math.PI * 2, c = Math.cos(turn), s = Math.sin(turn);
      // The fullest part of each lip sits nearer the opening
      const sag = lip === 'upper' ? -.16 : .12;
      spots.set([x * e.width, middle + half * (Math.sign(c) * Math.abs(c) ** .9 + sag * Math.max(0, s) * (1 - Math.abs(c))), back + deep * (s > 0 ? s ** .85 : s * .7)],
        (i * AROUND + j) * 3);
    }
  }
  return spots;
}

function lips(lip, full) {
  const build = pose => {
    const g = new BufferGeometry(), faces = [];
    g.setAttribute('position', new BufferAttribute(roll(lip, { full, ...pose }), 3));
    for (let i = 0; i < ACROSS; i++) for (let j = 0; j < AROUND; j++) {
      const p = i * AROUND + j, q = i * AROUND + (j + 1) % AROUND;
      faces.push(p, q, p + AROUND, q, q + AROUND, p + AROUND);
    }
    g.setIndex(faces);
    g.computeVertexNormals();
    return g;
  };
  const rest = build({}), uv = new Float32Array((ACROSS + 1) * AROUND * 2);
  for (let i = 0; i <= ACROSS; i++) for (let j = 0; j < AROUND; j++) uv.set([i / ACROSS, j / AROUND], (i * AROUND + j) * 2);
  rest.setAttribute('uv', new BufferAttribute(uv, 2));
  const change = name => [{ open: 1 }, { round: 1 }, { press: 1 }].map(pose => {
    const other = build(pose).attributes[name].array, same = rest.attributes[name].array;
    return new BufferAttribute(other.map((v, i) => v - same[i]), 3);
  });
  rest.morphTargetsRelative = true;
  rest.morphAttributes.position = change('position');
  rest.morphAttributes.normal = change('normal');
  return rest;
}

/** The dark inside of the mouth, which follows the opening. Teeth and tongue only show within it. */
function inside() {
  const build = pose => {
    const spots = [];
    for (let i = 0; i <= 48; i++) {
      const x = -Math.cos(i / 48 * Math.PI) * .995, e = edges(x, pose), z = -.42 * x * x * e.width;
      spots.push(x * e.width, e.upper + .03 * (1 - x * x), z, x * e.width, e.lower - .03 * (1 - x * x), z);
    }
    return new Float32Array(spots);
  };
  const g = new BufferGeometry(), rest = build({}), faces = [];
  for (let i = 0; i < 48; i++) faces.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  g.setAttribute('position', new BufferAttribute(rest, 3));
  g.setIndex(faces);
  g.morphTargetsRelative = true;
  g.morphAttributes.position = [{ open: 1 }, { round: 1 }, { press: 1 }].map(pose => new BufferAttribute(build(pose).map((v, i) => v - rest[i]), 3));
  return g;
}

function creases() {                     // the fine lines across a lip
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 1024, 64);
  for (let i = 0; i < 260; i++) {
    const x = (i * 397.3) % 1024, dark = i % 3;
    ctx.strokeStyle = dark ? 'rgba(20,20,20,.28)' : 'rgba(235,235,235,.25)';
    ctx.lineWidth = 1 + (i * 7 % 5) * .7;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.quadraticCurveTo(x + (i * 13 % 9) - 4, 32, x + (i * 5 % 7) - 3, 64);
    ctx.stroke();
  }
  const map = new CanvasTexture(c);
  map.wrapS = map.wrapT = RepeatWrapping;
  return map;
}

function studio(renderer) {              // a photo studio: one hard flash, two long soft lights
  const room = new Scene();
  room.add(new Mesh(new SphereGeometry(20, 32, 16), new MeshBasicMaterial({ color: '#4b1a20', side: BackSide })));
  for (const [x, y, z, w, h, power] of [[-3, 9, 10, 7, 2.2, 16], [10, 2, 8, 1.6, 10, 6], [-12, 0, 6, 2, 9, 3], [0, -10, 8, 9, 1.4, 3]]) {
    const light = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(power, power, power), side: DoubleSide }));
    light.position.set(x, y, z);
    light.lookAt(0, 0, 0);
    room.add(light);
  }
  const generator = new PMREMGenerator(renderer), map = generator.fromScene(room, .008).texture;
  generator.dispose();
  return map;
}

/** `looks` has a lip colour, a tile colour and a fullness for each person. */
export async function createScene(canvas, looks, player) {
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  await breath();
  const scene = new Scene(), camera = new PerspectiveCamera(20, 1, 1, 200);
  scene.environment = studio(renderer);
  scene.environmentIntensity = .8;
  const flash = new DirectionalLight('#ffffff', 2.1);
  flash.position.set(-1.5, 4, 8);
  scene.add(flash);
  await breath();

  const dark = new MeshBasicMaterial({ color: '#1c0207', side: DoubleSide,
    depthTest: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilZPass: ReplaceStencilOp }), hollow = inside(), bumpMap = creases();
  const within = { stencilWrite: true, stencilRef: 1, stencilFunc: EqualStencilFunc };
  const enamel = new MeshPhysicalMaterial({ color: '#fffaf3', emissive: '#4a4340', roughness: .25, clearcoat: 1, clearcoatRoughness: .1, ...within });
  const flesh = new MeshPhysicalMaterial({ color: '#b53a47', roughness: .42, clearcoat: .7, clearcoatRoughness: .3, ...within });
  const ball = new SphereGeometry(1, 40, 24), tooth = new RoundedBoxGeometry(1, 1, 1, 4, .28);
  const mouths = [];
  for (const look of looks) {
    const group = new Group(), color = new Color(look.lips);
    const skin = new MeshPhysicalMaterial({ color, roughness: look.gloss ? .3 : .5, clearcoat: look.gloss ? 1 : .35, clearcoatRoughness: look.gloss ? .07 : .35, bumpMap, bumpScale: look.gloss ? 1.1 : 1.8 });
    const parts = [new Mesh(lips('upper', look.full), skin), new Mesh(lips('lower', look.full), skin), new Mesh(hollow, dark)];
    parts[2].renderOrder = -1;
    const teeth = new Group(), tongue = new Mesh(ball, flesh);
    for (const side of [-1, 1]) {
      let x = 0;
      for (const [w, h] of [[.15, .25], [.125, .225], [.125, .235], [.11, .2], [.1, .18]]) {
        const t = new Mesh(tooth, enamel), at = (x + w / 2) * side;
        t.scale.set(w * 1.02, h, .09);
        t.position.set(at, .17 - h / 2, -.13 - .42 * at * at);
        t.rotation.y = at * .75;
        teeth.add(t);
        x += w;
      }
    }
    group.add(...parts, teeth, tongue);
    scene.add(group);
    mouths.push({ group, parts, teeth, tongue, skin, color, gone: new Color(look.gone), open: 0, round: 0, hush: 0, shown: 0 });
    await breath();
  }

  let W = 1, H = 1, muted = null, still = false, visible = true, ready = false, frame = 0, last = 0;

  function layout() {
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    if (!W || !H) return;
    renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio || 1, 1.5), 2));
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.position.z = H / 200 / Math.tan(10 * Math.PI / 180);
    camera.updateProjectionMatrix();
    const box = canvas.getBoundingClientRect();
    document.querySelectorAll('[data-mouth]').forEach((el, i) => {
      const b = el.getBoundingClientRect(), { group } = mouths[i];
      group.position.set((b.left - box.left + b.width / 2 - W / 2) / 100, (H / 2 - (b.top - box.top + b.height / 2)) / 100, 0);
      mouths[i].size = Math.min(b.width / 2, b.height / 1.5) / 100;
    });
    wake();
  }

  const loud = (person, t) => {
    const at = Math.max(0, t * RATE), i = Math.floor(at), row = LOUDNESS[person];
    const a = +(row[i] ?? 0), b = +(row[i + 1] ?? 0);
    return (a + (b - a) * (at - i)) / 9;
  };

  function step(now) {
    frame = 0;
    const dt = Math.min((now - last) / 1000, .05), t = player.time(), ease = rate => still ? 1 : 1 - Math.exp(-dt * rate);
    last = now;
    mouths.forEach((m, i) => {
      const off = muted === i, level = off ? 0 : loud(i, t), talking = level > .05;
      m.open += ((talking ? .14 + level * .74 : off ? 0 : .07) - m.open) * ease(off ? 11 : 26);
      m.round += ((talking ? Math.max(0, Math.sin(t * 7.3 + i * 2) * .5 + Math.sin(t * 11.9 + i) * .4) : 0) - m.round) * ease(12);
      m.hush += ((off ? 1 : 0) - m.hush) * ease(5);
      for (const part of m.parts) {
        part.morphTargetInfluences[0] = m.open;
        part.morphTargetInfluences[1] = m.round;
        part.morphTargetInfluences[2] = m.hush;
      }
      m.teeth.visible = m.tongue.visible = m.parts[2].visible = m.open > .02;
      m.teeth.position.y = m.open * .1;
      m.teeth.scale.x = 1 - m.round * .2;
      m.tongue.position.set(0, -.08 - m.open * .46, -.2);
      m.tongue.scale.set(.4 * (1 - m.round * .25), .05 + m.open * .13, .2);
      m.skin.color.lerpColors(m.color, m.gone, m.hush);
      const sway = still ? 0 : 1;
      m.group.rotation.set(-.04 + sway * Math.sin(t * .9 + i * 2) * .035, (i - 1) * -.05 + sway * Math.sin(t * .6 + i) * .09, sway * Math.sin(t * .7 + i * 1.4) * .03);
      m.group.scale.setScalar(m.size * (1 - m.hush * .06 + (talking ? level * .03 : 0)));
    });
    renderer.render(scene, camera);
    if (!still) wake();
  }
  function wake() {
    if (!ready || frame || document.hidden || !visible) return;
    if (performance.now() - last > 100) last = performance.now();
    frame = requestAnimationFrame(step);
  }

  const resize = new ResizeObserver(layout), watch = new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); });
  resize.observe(canvas);
  watch.observe(canvas);
  document.addEventListener('visibilitychange', wake);
  layout();
  await renderer.compileAsync(scene, camera);
  ready = true;
  wake();
  return {
    mute(person) { muted = person; wake(); },
    setStill(value) { still = value; wake(); },
    destroy() {
      cancelAnimationFrame(frame);
      ready = false;
      resize.disconnect();
      watch.disconnect();
      document.removeEventListener('visibilitychange', wake);
      renderer.dispose();
    },
  };
}
