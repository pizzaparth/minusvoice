// The four charms, one for each voice. The same outlines make the flat icons and the 3D shapes.
// An outline is a radius for every angle around the centre.
const heartTable = (() => {
  const points = [];
  for (let i = 0; i <= 720; i++) {
    const t = i / 720 * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3, y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 1.5;
    points.push([(Math.atan2(y, x) + Math.PI * 2) % (Math.PI * 2), Math.hypot(x, y) / 16.4]);
  }
  return points.sort((a, b) => a[0] - b[0]);
})();

const shapes = {
  heart(angle) {
    const a = (angle % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    let low = 0, high = heartTable.length - 1;
    while (high - low > 1) { const mid = low + high >> 1; heartTable[mid][0] <= a ? low = mid : high = mid; }
    const [a0, r0] = heartTable[low], [a1, r1] = heartTable[high];
    return a1 > a0 ? r0 + (r1 - r0) * Math.min(1, Math.max(0, (a - a0) / (a1 - a0))) : r0;
  },
  star: a => .6 + .42 * ((1 + Math.cos(5 * (a - Math.PI / 2))) / 2) ** 1.25,
  petals: a => .52 + .48 * Math.abs(Math.cos(2.5 * (a - Math.PI / 2))) ** .62,
  round: () => 1,
};

// Each charm is made of puffed-up parts: a shape, its size, turn, place and thickness
export const CHARMS = [
  { name: 'heart', color: '#d9002f', light: '#ff8fa6', top: .33,
    parts: [{ shape: 'heart', w: 1, h: 1, thick: .5 }] },
  { name: 'bow', color: '#ff4f93', light: '#ffc4dc', top: .2,
    parts: [
      { shape: 'round', w: .16, h: .5, turn: -.42, x: -.25, y: -.52, thick: .1, z: -.08 },
      { shape: 'round', w: .16, h: .5, turn: .42, x: .25, y: -.52, thick: .1, z: -.08 },
      { shape: 'heart', w: .6, h: .62, turn: Math.PI / 2, x: -.5, y: .06, thick: .3 },
      { shape: 'heart', w: .6, h: .62, turn: -Math.PI / 2, x: .5, y: .06, thick: .3 },
      { shape: 'round', w: .19, h: .23, y: .03, thick: .3, z: .06 },
    ] },
  { name: 'star', color: '#ffc81f', light: '#fff3b0', top: .96,
    parts: [{ shape: 'star', w: 1, h: 1, thick: .42 }] },
  { name: 'flower', color: '#6fb1ff', light: '#d3e8ff', top: .94,
    parts: [{ shape: 'petals', w: 1, h: 1, thick: .3 }, { shape: 'round', w: .3, h: .3, thick: .42, center: true }] },
];

/** A point on the edge of a part, at `angle`, `out` of the way from its centre. */
export function edge({ shape, w, h, turn = 0, x = 0, y = 0 }, angle, out = 1) {
  const r = shapes[shape](angle) * out, px = Math.cos(angle) * r * w, py = Math.sin(angle) * r * h;
  return [px * Math.cos(turn) - py * Math.sin(turn) + x, px * Math.sin(turn) + py * Math.cos(turn) + y];
}

/** The part's outline as an SVG path, in a box from -1 to 1. */
export const path = part => 'M' + Array.from({ length: 72 }, (_, i) =>
  edge(part, (i + .5) / 72 * Math.PI * 2).map((v, axis) => (axis ? -v : v).toFixed(3)).join(' ')).join('L') + 'Z';
