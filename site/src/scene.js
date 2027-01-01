// Four voices as lengths of silk, in one Three.js scene that stays behind the whole page.
// Scrolling moves it between the poses below. One voice frays into dust and leaves its place empty.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, LinearFilter, Mesh,
  MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Points, Scene, ShaderMaterial, SRGBColorSpace,
  Vector2, Vector3, WebGLRenderer,
} from 'three';
import { RIBBON, SILK, SILK_VERTEX, DUST, DUST_VERTEX, WALL } from './shaders.js';

export const SILKS = ['#e9dfcf', '#7fa79b', '#2b7480', '#8fa3b8'];
const EMBER = '#ff8f5e';

// rope: twisted together. lanes: side by side. gap: how far the empty lane is pushed open.
// front: how far along the chosen voice survives, from 0 to 1. lean: 0 flows across, 1.57 falls down.
const POSES = {
  hero:  { rope: 0, lanes: 0, gap: 0,   front: .44,  grey: 0, dim: 0,   x: 0,   y: -.05, zoom: 1,    width: 1,   lift: 0, lean: .05 },
  rope:  { rope: 1, lanes: 0, gap: 0,   front: 1.4,  grey: 1, dim: 0,   x: 0,   y: .24,  zoom: 1.15, width: .8,  lift: 0, lean: .05 },
  lanes: { rope: 0, lanes: 1, gap: 0,   front: 1.4,  grey: 0, dim: 0,   x: 0,   y: .22,  zoom: 1,    width: .45, lift: 1, lean: 0 },
  mute:  { rope: 0, lanes: 1, gap: .05, front: -.25, grey: 0, dim: 0,   x: 0,   y: .22,  zoom: 1,    width: .45, lift: 0, lean: 0 },
  part:  { rope: 0, lanes: 1, gap: .62, front: -.25, grey: 0, dim: .75, x: 0,   y: 0,    zoom: 1,    width: .8,  lift: 0, lean: 0 },
  aside: { rope: 0, lanes: .55, gap: .1, front: -.25, grey: 0, dim: .3, x: .62, y: 0,    zoom: 1.1,  width: 1,   lift: 0, lean: 1.42 },
  rest:  { rope: 1, lanes: 0, gap: 0,   front: -.25, grey: 0, dim: .2,  x: 0,   y: .28,  zoom: .8,   width: .35, lift: 0, lean: .05 },
};
const KEYS = Object.keys(POSES.hero);
const ease = t => { const x = Math.min(1, Math.max(0, t)); return x * x * x * (x * (6 * x - 15) + 10); };

export function createScene(canvas, { onLanes } = {}) {
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  const scene = new Scene(), camera = new PerspectiveCamera(28, 1, .1, 40), group = new Group();
  const distance = 1 / Math.tan(14 * Math.PI / 180);      // the plane z = 0 is exactly 2 units high
  camera.position.z = distance;
  scene.add(group);

  const shared = {
    time: { value: 0 }, span: { value: 2 }, rope: { value: 0 }, lanes: { value: 0 }, width: { value: 1 },
    grey: { value: 0 }, dim: { value: 0 }, show: { value: 0 }, pixels: { value: 1 }, lane: { value: .3 },
    ember: { value: new Color(EMBER) }, size: { value: new Vector2(1, 1) }, steep: { value: 0 },
  };

  const wall = new Mesh(new PlaneGeometry(2, 2),
    new ShaderMaterial({ uniforms: shared, ...WALL, depthTest: false, depthWrite: false }));
  wall.frustumCulled = false;
  wall.renderOrder = -10;
  scene.add(wall);

  const sheet = new PlaneGeometry(1, 2, 360, 28).translate(.5, 0, 0);
  const grains = new BufferGeometry(), COUNT = 5200, seeds = new Float32Array(COUNT * 3);
  for (let i = 0, a = .5; i < seeds.length; i++) { a = (a * 9301.17 + .49297) % 1; seeds[i] = a; }
  grains.setAttribute('position', new BufferAttribute(seeds, 3));

  const voices = SILKS.map((hex, index) => {
    const uniforms = {
      ...shared, index: { value: index }, front: { value: 1.4 }, offset: { value: 0 }, lift: { value: 0 }, near: { value: 0 },
      silk: { value: new Color(hex) },
    };
    const silk = new ShaderMaterial({ uniforms, vertexShader: RIBBON + SILK_VERTEX, fragmentShader: SILK, side: DoubleSide });
    const ghost = new ShaderMaterial({ uniforms, vertexShader: RIBBON + SILK_VERTEX, fragmentShader: SILK, side: DoubleSide,
      defines: { GHOST: 1 }, transparent: true, depthWrite: false });
    const dust = new ShaderMaterial({ uniforms, vertexShader: RIBBON + DUST_VERTEX, fragmentShader: DUST,
      transparent: true, depthWrite: false });
    silk.alphaToCoverage = true;                          // smooth edges on the frayed threads
    const parts = [new Mesh(sheet, silk), new Mesh(sheet, ghost), new Points(grains, dust)];
    parts.forEach((part, order) => { part.frustumCulled = false; part.renderOrder = order; group.add(part); });
    return { uniforms, front: 1.4, speed: 0, ghost: parts[1], dust: parts[2] };
  });

  // The name hangs in the middle of the silk, exactly over its heading in the page
  const name = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
  name.renderOrder = 5;
  name.visible = false;
  scene.add(name);

  let W = 1, H = 1, heading = null, sections = [], chosen = 2, still = false, paused = false;
  let frame = 0, last = 0, started = 0, dirty = true;
  const now = { ...POSES.hero }, gaps = [0, 0, 0, 0], lifts = [0, 0, 0, 0], corner = new Vector3();

  function drawName() {
    if (!heading) return;
    const style = getComputedStyle(heading), box = heading.getBoundingClientRect();
    const scale = Math.min(devicePixelRatio || 1, 2), pad = parseFloat(style.fontSize) * .3;
    const c = document.createElement('canvas');
    c.width = Math.ceil((box.width + pad * 2) * scale);
    c.height = Math.ceil((box.height + pad * 2) * scale);
    const ctx = c.getContext('2d');
    ctx.scale(scale, scale);
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ctx.letterSpacing = style.letterSpacing;
    ctx.fillStyle = '#f2ebdf';
    ctx.textBaseline = 'alphabetic';
    for (const line of heading.querySelectorAll('span')) {
      const r = line.getBoundingClientRect(), m = ctx.measureText(line.textContent);
      const baseline = r.top - box.top + (r.height + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
      ctx.fillText(line.textContent, r.left - box.left + pad, baseline + pad);
    }
    name.material.map?.dispose();
    const map = new CanvasTexture(c);
    map.colorSpace = SRGBColorSpace;
    map.minFilter = LinearFilter;
    map.generateMipmaps = false;
    name.material.map = map;
    name.material.needsUpdate = true;
    name.userData = { w: box.width + pad * 2, h: box.height + pad * 2 };
    name.visible = true;
  }

  function measure() {
    const ratio = Math.min(devicePixelRatio || 1, 1.75);
    W = innerWidth; H = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(ratio);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    shared.size.value.set(W, H);
    shared.pixels.value = ratio * H / 900;
    sections = [...document.querySelectorAll('[data-pose]')].map(el => {
      const box = el.getBoundingClientRect();
      return { pose: POSES[el.dataset.pose], top: box.top + scrollY, height: box.height };
    });
    drawName();
    dirty = true;
    wake();
  }

  /** Blend the poses of the two sections around the middle of the window. */
  function target() {
    const middle = scrollY + H / 2;
    let i = sections.findLastIndex(s => s.top <= middle);
    if (i < 0) i = 0;
    const here = sections[i], next = sections[i + 1];
    if (!here) return POSES.hero;
    if (!next) return here.pose;
    // Hold each pose, then move during the half window before the next section
    const t = still ? 0 : ease((middle - (next.top - H * .55)) / (H * .62));
    return t ? Object.fromEntries(KEYS.map(k => [k, here.pose[k] + (next.pose[k] - here.pose[k]) * t])) : here.pose;
  }

  function step(at) {
    frame = 0;
    const dt = Math.min((at - last) / 1000, .05);
    last = at;
    started += dt;
    const goal = target(), follow = still ? 1 : 1 - Math.exp(-dt * 5);
    for (const key of KEYS) now[key] += (goal[key] - now[key]) * follow;

    const portrait = W / H < .8;
    shared.time.value += still || paused ? 0 : dt;
    shared.show.value = still ? 1.3 : Math.min(1.3, started / 2.6);
    for (const key of ['rope', 'lanes', 'width', 'grey', 'dim']) shared[key].value = now[key];
    if (portrait) shared.dim.value = Math.min(1, now.dim * 2.4);   // text has to cross the silk here
    shared.lane.value = portrait ? .28 : .31;
    // On a tall screen the silk hangs diagonally, except when the lanes have to frame the text
    // On a tall screen the silk falls down the page, except where the lanes frame the text
    const fall = portrait ? 1.02 * (1 - Math.min(1, now.gap * 3)) * (1 - now.lanes) : 0;
    group.rotation.z = -Math.min(1.5, now.lean + fall);
    shared.span.value = (portrait ? 1.75 : W / H) * 1.6;
    group.position.set(now.x * (portrait ? 1.16 : W / H), now.y * (portrait ? 1.25 : 1), 0);
    group.scale.setScalar(now.zoom * (portrait ? .86 : 1));

    let busy = false;
    voices.forEach((voice, i) => {
      const gone = i === chosen && (still || started > 2.1);
      const end = gone ? now.front : 1.4, pull = 2.1;
      if (still) voice.front = end;
      else {                                              // a heavy, critically damped spring
        voice.speed += (pull * pull * (end - voice.front) - 2 * pull * voice.speed) * dt;
        voice.front += voice.speed * dt;
      }
      if (Math.abs(end - voice.front) > .002) busy = true;
      voice.uniforms.front.value = voice.front;
      voice.ghost.visible = voice.dust.visible = voice.front < 1.25;
      const push = i === chosen ? 0 : Math.sign(chosen - i) || 0;
      gaps[i] += (push - gaps[i]) * (still ? 1 : follow * .6);
      lifts[i] += ((i === chosen ? 1 : 0) - lifts[i]) * (still ? 1 : follow * .6);
      // Open the empty lane, and bring it to the middle
      voice.uniforms.offset.value = gaps[i] * now.gap * (portrait ? 1.35 : 1) - (1.5 - chosen) * shared.lane.value * Math.min(1, now.gap / .62);
      voice.uniforms.lift.value = lifts[i] * now.lift;
      voice.uniforms.near.value = lifts[i];
    });

    if (heading && name.visible) {
      const box = heading.getBoundingClientRect(), { w, h } = name.userData, unit = 2 / H;
      name.visible = true;
      name.scale.set(w * unit, h * unit, 1);
      name.position.set((box.left + box.width / 2 - W / 2) * unit, (H / 2 - box.top - box.height / 2) * unit, 0);
    }

    if (onLanes) {
      group.updateMatrixWorld();
      const shown = Math.max(0, now.lanes * (1 - now.gap * 12) * 2 - 1);
      onLanes(SILKS.map((_, i) => {
        corner.set(0, (1.99 - i) * shared.lane.value, .1).applyMatrix4(group.matrixWorld).project(camera);
        return (.5 - corner.y * .5) * H;
      }), shown);
    }
    renderer.render(scene, camera);
    const moving = KEYS.some(k => Math.abs(goal[k] - now[k]) > .0005);
    if ((!still && (!paused || busy || moving || started < 3)) || dirty) { dirty = false; wake(); }
  }

  function wake() {
    if (frame || document.hidden) return;
    if (performance.now() - last > 100) last = performance.now();
    frame = requestAnimationFrame(step);
  }

  shared.time.value = 7;
  const resize = new ResizeObserver(measure);
  resize.observe(document.body);
  const nudge = () => { dirty = still; wake(); };
  addEventListener('scroll', nudge, { passive: true });
  addEventListener('resize', measure);
  document.addEventListener('visibilitychange', wake);

  return {
    setHeading(el) { heading = el; measure(); },
    choose(voice) { chosen = voice; dirty = true; wake(); },
    setStill(value) { still = value; dirty = true; wake(); },
    setPaused(value) { paused = value; wake(); },
    setTime(value) { shared.time.value = value; dirty = true; wake(); },
    destroy() {
      cancelAnimationFrame(frame);
      frame = -1;
      resize.disconnect();
      removeEventListener('scroll', nudge);
      removeEventListener('resize', measure);
      document.removeEventListener('visibilitychange', wake);
      renderer.dispose();
    },
  };
}
