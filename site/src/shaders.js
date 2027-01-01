// Shared by the silk and the dust, so that dust starts exactly where the cloth frayed
export const RIBBON = /* glsl */`
uniform float time, span, rope, lanes, width, index, offset, lift, near, lane, front;
#define PI 3.14159265
float middle;                            // depth of the centre line, set by ribbon()
// Keep each silk shallow, so that two of them never cut through each other
vec3 flatten(vec3 p) { return vec3(p.xy, middle + (p.z - middle) * mix(.32, 1., rope)); }
float seed() { return index * 1.37 + .4; }
float loud(float x) {                    // phrases, with syllables inside them, moving along
  float s = seed();
  float phrase = .5 + .5 * sin(x * 1.9 + s * 6.1 - time * .32);
  float syllable = .5 + .5 * sin(x * 6.3 + s * 3.7 - time * .55);
  return .42 + .58 * phrase * (.62 + .38 * syllable);
}
vec3 ribbon(float u, float v) {
  float s = seed(), x = (u - .5) * 2. * span, t = time;
  vec3 loose = vec3(x,
    (1.5 - index) * .17 + .25 * sin(x * 1.25 + s * 2.1 - t * .14) + .10 * sin(x * 2.5 + s * 4.7 + t * .11),
    .07 * sin(x * 1.05 + s * 3.9 + t * .10) + mix(-.62 - index * .24, -.28, near));       // all behind the name, the chosen voice nearest
  vec3 side = vec3(x, (1.5 - index) * lane + offset + .035 * sin(x * 1.6 + s * 3. - t * .2),
    .10 * sin(x * 1.3 + s * 2. + t * .15) + lift * .38);
  float a = x * 2.7 + index * PI * .5 - t * .18;
  vec3 wound = vec3(x, .13 * sin(a) + .10 * sin(x * .9 + t * .12), .13 * cos(a));
  vec3 c = mix(mix(loose, side, lanes), wound, rope);

  middle = c.z;

  float loosely = x * .95 + s * 2.3 + .55 * sin(x * 1.3 + s + t * .13);
  float flat_ = .55 + .42 * sin(x * 1.5 + s * 2.6 + t * .16);
  float turn = mix(mix(loosely, flat_, lanes), a + PI * .5, rope);
  float h = width * .25 * loud(x) * (1. + lift * .25);
  vec3 across = vec3(0., cos(turn), sin(turn)), up = vec3(0., -sin(turn), cos(turn));
  float fold = .30 * sin(v * 3.4 + x * 1.7 + t * .31 + s * 5.)
             + .13 * sin(v * 8.1 - x * 3.1 + t * .22 + s * 2.)
             + .05 * sin(v * 15. + x * 4.3 - t * .18);
  return c + across * v * h + up * fold * h * .55 + vec3(.10 * h * sin(v * 4. + x * 2.), 0., 0.);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

export const SILK_VERTEX = /* glsl */`
varying vec2 at;
varying vec3 normal_, along_, eye_;
varying float depth_;
void main() {
  at = vec2(uv.x, position.y);
  vec3 p = ribbon(at.x, at.y), e = vec3(.0012, .02, 0.);
  vec3 du = ribbon(at.x + e.x, at.y) - p, dv = ribbon(at.x, at.y + e.y) - p;
  ribbon(at.x, at.y);
  vec4 world = modelMatrix * vec4(flatten(p), 1.);
  normal_ = mat3(modelMatrix) * normalize(cross(du, dv));
  along_ = mat3(modelMatrix) * normalize(du);
  eye_ = cameraPosition - world.xyz;
  depth_ = world.z;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const NOISE = /* glsl */`
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

export const SILK = /* glsl */`
precision highp float;
uniform vec3 silk, ember;
uniform float front, grey, dim, show, index, lift, time;
varying vec2 at;
varying vec3 normal_, along_, eye_;
varying float depth_;
${NOISE}
void main() {
  // The cloth frays thread by thread, not along a clean edge
  float thread = noise(vec2(at.x * 9., at.y * 42. + index * 9.));
  float patch_ = noise(vec2(at.x * 16. + index * 3., at.y * 3.));
  float beyond = at.x - front + (thread - .5) * .15 + (patch_ - .5) * .10;
  float arriving = at.x - show + (thread - .5) * .12;
  if (arriving > 0.) discard;

  vec3 N = normalize(normal_), T = normalize(along_), E = normalize(eye_);
  if (dot(N, E) < 0.) N = -N;
  float facing = clamp(dot(N, E), 0., 1.);
#ifdef GHOST
  // What is left of a silenced voice: the faintest outline of where it was
  if (beyond < 0.) discard;
  float rim = pow(1. - facing, 3.5) * .16 + smoothstep(.965, 1., abs(at.y)) * .10;
  gl_FragColor = vec4(silk, rim * smoothstep(0., .25, beyond) * smoothstep(1.25, 1., front) * (1. - dim));
#else
  float kept = clamp(.5 - beyond / max(fwidth(beyond), .0001), 0., 1.);
  if (kept <= 0.) discard;
  vec3 base = mix(silk, vec3(.62, .60, .55), grey * .88);

  vec3 key = normalize(vec3(-.45, .85, .62)), fill = normalize(vec3(.8, -.25, .5));
  float lit = dot(N, key), wrap = clamp(lit * .62 + .38, 0., 1.);
  // Satin: the highlight stretches across the threads that run along the cloth
  vec3 Hk = normalize(key + E), Hf = normalize(fill + E);
  float th = dot(T, Hk), tf = dot(T, Hf);
  float sheen = pow(max(0., 1. - th * th), 34.) * pow(clamp(dot(N, Hk), 0., 1.), 9.);
  float glow = pow(max(0., 1. - tf * tf), 12.) * pow(clamp(dot(N, Hf), 0., 1.), 5.);
  float edge = pow(1. - facing, 3.);

  float weave = noise(vec2(at.x * 60., at.y * 210.)) - .5;
  float fine = smoothstep(.02, .004, fwidth(at.y));
  vec3 c = base * base * .10 * (1. - wrap);
  c += base * (.07 + .62 * wrap * wrap) * (1. + weave * .16 * fine);
  c += mix(base, vec3(1., .97, .9), .55) * sheen * 1.05 * (1. + weave * .5 * fine);
  c += base * glow * vec3(.55, .75, .85) * .30;
  c += base * edge * .22;
  c *= mix(.34, 1.08, smoothstep(-1.9, .40, depth_));        // further back, less light
  c *= 1. + lift * .22;
  c = mix(c, vec3(.010, .030, .036), dim * .84);

  float burning = smoothstep(-.085, 0., beyond) * smoothstep(1.25, 1.1, front);
  c = mix(c, ember * (.55 + 1.1 * burning), burning * .85);
  c += ember * smoothstep(-.20, 0., beyond) * .10 * smoothstep(1.25, 1.1, front);
  c = c / (1. + c * .28);
  gl_FragColor = vec4(c, kept);
#endif
  #include <colorspace_fragment>
  gl_FragColor.rgb += (hash(gl_FragCoord.xy) - .5) / 255.;
}`;

export const DUST_VERTEX = /* glsl */`
uniform float pixels, dim;
varying float fade, heat;
void main() {
  vec3 r = position;                     // three random numbers, not a place
  float life = fract(r.z * 7.31 + r.x + time * (.035 + .03 * r.y));
  float birth = front - .07 + .15 * r.x;
  float reach = birth + life * (.16 + .30 * r.y);
  vec3 p = ribbon(reach, r.z * 2. - 1.);
  p = flatten(p);
  vec3 q = p * 2.3 + vec3(r.xy * 1.5, time * .09);
  vec3 drift = vec3(noise(q.yz + 4.) - .35, noise(q.zx + 9.) - .5, noise(q.xy + 2.) - .5);
  p += drift * life * (.10 + .55 * life) + vec3(0., .05 * life * life, 0.);
  float inside = step(-.02, birth) * step(birth, 1.02);
  fade = smoothstep(0., .07, life) * pow(1. - life, 1.7) * inside * (1. - dim) * smoothstep(1.2, 1., front);
  heat = pow(1. - life, 5.);
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = pixels * (1.2 + 2.6 * r.y * r.y) * (4.0 / -mv.z);
}`;

export const DUST = /* glsl */`
precision highp float;
uniform vec3 silk, ember;
varying float fade, heat;
void main() {
  float d = length(gl_PointCoord - .5);
  float a = smoothstep(.5, .12, d) * fade;
  if (a < .004) discard;
  gl_FragColor = vec4(mix(mix(silk, vec3(.95, .9, .82), .35), ember * 1.15, heat), a);
  #include <colorspace_fragment>
}`;

export const WALL = {
  vertexShader: /* glsl */`varying vec2 p; void main() { p = position.xy; gl_Position = vec4(position.xy, 1., 1.); }`,
  fragmentShader: /* glsl */`
precision highp float;
uniform vec2 size;
varying vec2 p;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 q = (p - vec2(-.22, .42)) * vec2(min(1.25, size.x / size.y * .8), 1.);
  float light = exp(-dot(q, q) * .95);
  vec3 c = mix(vec3(.0024, .0078, .0102), vec3(.0105, .0370, .0430), light);
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (hash(gl_FragCoord.xy) - .5) * 1.6 / 255.;
}`,
};
