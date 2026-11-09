// Die Linse als WebGL-Bild: gläserne Scheibe mit Spektrum-Rand und Kaustiken, Lichtteilchen fliegen hinein, ein Strahl tritt aus.
// Bewusst ohne Three.js (wenige KB statt rund 170 KB). Ein einziger Animations-Loop, pausiert ausserhalb des Bildes.
const QUAD_VS = `attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;

const QUAD_FS = `precision highp float;
uniform vec2 uRes, uTilt; uniform float uTime, uEnergy; uniform vec3 uAccent;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 spectrum(float t) { return .76 + .24 * cos(6.2831 * (t + vec3(.0, .33, .67))); }
const float R = .62;
const vec2 C = vec2(-.14, .02);
void main() {
  float px = 2. / min(uRes.x, uRes.y);
  vec2 p = (gl_FragCoord.xy - .5 * uRes) * px - C - uTilt * .04;
  float r = length(p);

  // Strahl: läuft hinter der Linse im Brennpunkt zusammen und wird danach weicher
  vec2 d = normalize(vec2(1., -.32));
  float s = dot(p, d), q = dot(p, vec2(-d.y, d.x));
  float width = .012 + .13 * abs(s - (R + .24)) * (1. - .55 * uEnergy);
  float beam = smoothstep(R * .7, R, s) * exp(-q * q / (width * width)) * smoothstep(1.02, .72, s) * (.28 + .72 * uEnergy);
  vec4 col = vec4(mix(uAccent, vec3(1.), beam * .35) * beam, beam);

  float inside = smoothstep(R + px, R - px, r);
  if (inside > 0.) {
    float h = clamp(r / R, 0., 1.);
    vec3 n = vec3(p / R, sqrt(max(1. - h * h, 0.)));
    float fresnel = pow(1. - n.z, 2.4);

    // Kaustiken: gekrümmte Lichtnetze, durch die Wölbung verzogen
    vec2 uv = p * 2.1 + n.xy * .9;
    float t = uTime * .14;
    float a = noise(uv + vec2(t, -t * .7)), b = noise(uv * 1.7 - vec2(t * .8, t));
    float caustic = pow(max(1. - abs(a - b) * 1.7, 0.), 4.) * (.05 + .16 * uEnergy) * (1. - fresnel) * smoothstep(.15, .75, h);

    vec3 light = normalize(vec3(-.45 + uTilt.x * .3, .55 + uTilt.y * .3, .7));
    float spec = pow(max(dot(n, light), 0.), 90.);
    float glass = .05 + fresnel * .34;
    float rim = smoothstep(.93, .992, h) * (1. - smoothstep(.992, 1., h));
    vec3 rainbow = spectrum(atan(p.y, p.x) / 6.2831 + uTime * .025 + h * .4);

    vec3 c = mix(uAccent, vec3(1.), .35) * (glass + caustic) + vec3(1.) * spec * .8 + rainbow * rim * .7;
    float alpha = clamp(glass + caustic + spec + rim * .65, 0., 1.);
    vec4 lens = vec4(c, alpha) * inside;
    col = lens + col * (1. - lens.a);
  }
  gl_FragColor = col;
}`;

const POINT_VS = `attribute float i;
uniform float uTime, uEnergy, uScale; uniform vec2 uView;
varying float vA;
float rnd(float s) { return fract(sin(i * s) * 43758.5453); }
void main() {
  float phase = fract(uTime * (.06 + .07 * rnd(12.9)) + rnd(78.2));
  float eased = phase * phase * (1. + 1.4 * uEnergy);
  float angle = 2.25 + 1.75 * (rnd(39.3) - .5) * (1. - .35 * uEnergy);
  vec2 start = vec2(cos(angle), sin(angle)) * (1.5 + rnd(11.7) * .5);
  vec2 lens = vec2(-.14 - .5, .02 + (rnd(5.1) - .5) * .7);
  float wobble = sin(uTime * (.6 + rnd(3.3)) + i) * .09 * (1. - min(eased, 1.));
  vec2 p = mix(start, lens, min(eased, 1.)) + vec2(-wobble, wobble);
  vA = smoothstep(0., .14, phase) * smoothstep(1., .72, eased) * (.35 + .65 * rnd(91.7));
  gl_Position = vec4(p * uView, 0., 1.);
  gl_PointSize = (1.4 + 2.4 * rnd(17.9)) * uScale;
}`;

const POINT_FS = `precision mediump float;
uniform vec3 uAccent; varying float vA;
void main() {
  float d = length(gl_PointCoord - .5);
  float a = smoothstep(.5, .1, d) * vA;
  gl_FragColor = vec4(mix(uAccent, vec3(1.), .25) * a, a);
}`;

function program(gl: WebGLRenderingContext, vs: string, fs: string) {
  const prog = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    gl.attachShader(prog, shader);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("Shader");
  return prog;
}

const ACCENT = { dark: [.851, .659, .4], light: [.541, .353, .078] };

/** Startet die Linse. Gibt eine Stopp-Funktion zurück, oder null, wenn WebGL fehlt. */
export function startLens(canvas: HTMLCanvasElement, energy: { current: number }, onReady: () => void): (() => void) | null {
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  let quad: WebGLProgram, points: WebGLProgram;
  try {
    quad = program(gl, QUAD_VS, QUAD_FS);
    points = program(gl, POINT_VS, POINT_FS);
  } catch { return null; }
  const count = innerWidth < 720 ? 48 : 110;
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const pointBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
  gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: count }, (_, i) => i + 1), gl.STATIC_DRAW);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  const u = (p: WebGLProgram, n: string) => gl.getUniformLocation(p, n);
  const uq = { res: u(quad, "uRes"), tilt: u(quad, "uTilt"), time: u(quad, "uTime"), energy: u(quad, "uEnergy"), accent: u(quad, "uAccent") };
  const up = { time: u(points, "uTime"), energy: u(points, "uEnergy"), accent: u(points, "uAccent"), scale: u(points, "uScale"), view: u(points, "uView") };

  let dpr = 1;
  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const target = { x: 0, y: 0 }, tilt = { x: 0, y: 0 };
  const onPointer = (e: PointerEvent) => { target.x = (e.clientX / innerWidth - .5) * 2; target.y = -(e.clientY / innerHeight - .5) * 2; };
  addEventListener("pointermove", onPointer, { passive: true });

  let frame = 0, visible = true, smooth = 0, ready = false;
  const started = performance.now();
  const draw = (now: number) => {
    frame = 0;
    if (!visible || document.hidden) return;
    frame = requestAnimationFrame(draw);
    const time = (now - started) / 1000;
    energy.current *= .985;
    smooth += (energy.current - smooth) * .08;
    tilt.x += (target.x - tilt.x) * .06;
    tilt.y += (target.y - Math.min(scrollY / 900, 1) - tilt.y) * .06;
    const accent = ACCENT[document.documentElement.dataset.theme === "light" ? "light" : "dark"] as [number, number, number];

    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    const pos = gl.getAttribLocation(quad, "a");
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(uq.res, canvas.width, canvas.height);
    gl.uniform2f(uq.tilt, tilt.x, tilt.y);
    gl.uniform1f(uq.time, time);
    gl.uniform1f(uq.energy, smooth);
    gl.uniform3fv(uq.accent, accent);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.useProgram(points);
    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
    const attr = gl.getAttribLocation(points, "i");
    gl.enableVertexAttribArray(attr);
    gl.vertexAttribPointer(attr, 1, gl.FLOAT, false, 0, 0);
    gl.uniform1f(up.time, time);
    gl.uniform1f(up.energy, smooth);
    gl.uniform1f(up.scale, dpr);
    gl.uniform2f(up.view, Math.min(canvas.width, canvas.height) / canvas.width, Math.min(canvas.width, canvas.height) / canvas.height);
    gl.uniform3fv(up.accent, accent);
    gl.drawArrays(gl.POINTS, 0, count);
    if (!ready) { ready = true; onReady(); }
  };
  const wake = () => { if (visible && !document.hidden && !frame) frame = requestAnimationFrame(draw); };
  const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); });
  io.observe(canvas);
  document.addEventListener("visibilitychange", wake);
  wake();

  return () => {
    cancelAnimationFrame(frame);
    io.disconnect();
    observer.disconnect();
    removeEventListener("pointermove", onPointer);
    document.removeEventListener("visibilitychange", wake);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}
