// The outline of a mouth. x runs from corner to corner, -1 to 1. Everything else, flat or 3D, follows from it.
/** `open` and `round` go from 0 to 1. `full` is how full the lips are. Returns the four edges at x. */
export function edges(x, { open = 0, round = 0, press = 0, full = 1 }) {
  const a = Math.min(1, Math.abs(x)), arch = Math.max(0, 1 - a ** 2.1), side = Math.max(0, 1 - a ** 1.45);
  const line = .035 * Math.cos(a * 5.2) * arch + .06 * a * a;
  const bow = .075 * Math.exp(-((x / .13) ** 2)) - .03 * Math.exp(-(((a - .24) / .14) ** 2));
  const thin = full * (1 - press * .42);
  const lift = open * .17 * arch ** .8, fall = open * .60 * arch ** .62;
  return {
    top: line + lift + thin * (.37 * side ** .82 - bow * side) * (1 - open * .12),
    upper: line + lift - .012 * arch,
    lower: line - fall + .012 * arch,
    bottom: line - fall - thin * .47 * arch ** .78 * (1 - open * .16),
    width: 1 - open * .10 - round * .30 + press * .05,
  };
}

/** The same mouth as two flat SVG shapes, for icons and for browsers without WebGL. */
export function flat(pose) {
  const xs = Array.from({ length: 49 }, (_, i) => -Math.cos(i / 48 * Math.PI));
  const trace = (one, two) => 'M' + [...xs.map(x => [x, one]), ...[...xs].reverse().map(x => [x, two])].map(([x, edge]) => {
    const e = edges(x, pose);
    return `${(x * e.width).toFixed(3)} ${(-e[edge]).toFixed(3)}`;
  }).join('L') + 'Z';
  return [trace('top', 'upper'), trace('lower', 'bottom'), trace('upper', 'lower')];
}
