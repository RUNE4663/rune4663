"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useDarkMode } from "@/components/providers";

// One mask drives both artworks (they share a composition): R = lava, G = smoke, B = crater plume.
const MASK = "/artwork-mask.webp";
const LOOP = 5; // seconds; every motion below repeats exactly on this beat
const EMBER_LOOP = 20; // embers drift up on their own slower cycle (a quarter screen per beat), so they stay in the background

const VERT = `#version 300 es
in vec2 a;
out vec2 vUv;
void main() { vUv = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uDay, uNight, uMask;
uniform vec2 uRes, uImg, uFocus, uMouse;
uniform float uLoop, uMix, uHeat, uErupt, uEmber;
uniform vec4 uRipple; // x, y, age, strength
in vec2 vUv;
out vec4 o;

const float TAU = 6.2831853;
const float W = TAU / 5.0;
const vec2 CRATER = vec2(0.81, 0.79);

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// Value noise that repeats every per cells along y. Scrolling it by whole periods per loop keeps the loop seamless.
float pnoise(vec2 p, float per) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  float y0 = mod(i.y, per), y1 = mod(i.y + 1.0, per);
  return mix(mix(hash(vec2(i.x, y0)), hash(vec2(i.x + 1.0, y0)), u.x), mix(hash(vec2(i.x, y1)), hash(vec2(i.x + 1.0, y1)), u.x), u.y);
}
float pfbm(vec2 p, float per) {
  float v = 0.0, a = 0.5;
  for (int k = 0; k < 4; k++) { v += a * pnoise(p, per); p = p * 2.0 + vec2(7.3, 0.0); per *= 2.0; a *= 0.5; }
  return v;
}
float fbm(vec2 p) { return pfbm(p, 4096.0); }

vec3 art(vec2 q) {
  if (uMix < 0.002) return texture(uDay, q).rgb;
  if (uMix > 0.998) return texture(uNight, q).rgb;
  return mix(texture(uDay, q).rgb, texture(uNight, q).rgb, uMix);
}

vec3 embers(vec2 uv, float ph, float aspect) {
  vec3 c = vec3(0.0);
  for (int l = 0; l < 3; l++) {
    float fl = float(l), sc = 14.0 + fl * 10.0;
    vec2 g = uv * vec2(sc * aspect, sc);
    g.y -= ph * sc;                                   // one screen height per loop
    g.x += sin(TAU * 3.0 * g.y / sc + fl * 2.0) * 0.35;           // whole turns per loop, so no seam
    vec2 id = vec2(floor(g.x), mod(floor(g.y), sc));
    vec2 f = fract(g) - 0.5;
    float h = hash(id + fl * 13.1);
    if (h > 0.84) {
      vec2 j = (vec2(hash(id + 1.7), hash(id + 3.1)) - 0.5) * 0.6;
      float tw = 0.6 + 0.4 * sin(ph * TAU * 4.0 + h * 40.0);
      c += mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.82, 0.45), hash(id + 9.0)) * smoothstep(0.07, 0.0, length(f - j)) * tw * (1.0 - fl * 0.2);
    }
  }
  return c * smoothstep(0.15, 0.7, uv.x);
}

void main() {
  float aspect = uRes.x / uRes.y, ia = uImg.x / uImg.y;
  vec2 focus = aspect < 1.0 ? vec2(max(uFocus.x, 0.86), uFocus.y) : uFocus; // portrait screens keep the crater in frame
  vec2 s = (aspect > ia ? vec2(1.0, ia / aspect) : vec2(aspect / ia, 1.0)) * 0.985;
  vec2 par = (uMouse - 0.5) * -0.012;
  vec2 p = (vUv + par * 0.5) * s + (1.0 - s) * focus;
  vec3 m = texture(uMask, p).rgb;
  float lava = m.r, smoke = m.g, plume = m.b;
  float ph = uLoop / 5.0;

  // Everything flows away from the crater: lava downhill, smoke skyward.
  vec2 d = (p - CRATER) * vec2(ia, 1.0);
  float r = length(d);
  vec2 away = (d / max(r, 1e-3)) / vec2(ia, 1.0);
  float ang = atan(-d.x, -d.y);            // seam points straight up, into the sky, away from the lava
  float arc = ang * (r + 0.1) * 30.0;       // across-stream coordinate with even spacing, no spokes at the vent
  float vent = smoothstep(0.015, 0.07, r);
  float h = p.y - CRATER.y;

  // Lava: molten crests roll down every channel.
  float crest = 0.0, stripe = 0.0, flowN = 0.5;
  if (lava > 0.02) {
    flowN = pfbm(vec2(arc, r * 9.0 - ph * 4.0), 4.0);
    crest = smoothstep(0.48, 0.74, flowN) * vent;
    stripe = pow(0.5 + 0.5 * sin(TAU * (r * 14.0 - ph * 6.0) + flowN * 6.0), 4.0) * vent;
  }

  // The painted lava and clouds slide along their flow; two staggered phases hide the reset.
  float core = smoothstep(0.45, 0.9, lava);
  // Clouds may drift; the mountain's outline may not. Above the summit line smoke moves freely, below it only a little.
  float sky = mix(0.25, 1.0, smoothstep(CRATER.y + 0.005, CRATER.y + 0.06, p.y));
  float air = (smoke + plume) * sky;
  vec2 flow = core * away * 0.014 + air * vec2((p.x - CRATER.x) * 0.35 - 0.05, 1.0) * 0.065;
  vec2 off = vec2(0.0);
  if (air > 0.02) {
    vec2 bq = vec2(p.x * 5.0, p.y * 5.0 - ph * 4.0);
    off += (vec2(pfbm(bq, 4.0), pfbm(bq + vec2(3.1, 0.0), 4.0)) - 0.5) * 0.022 * air;
  }
  if (lava > 0.02) off += away * (flowN - 0.5) * 0.006 * core;
  float hz = textureLod(uMask, p - vec2(0.0, 0.03), 4.0).r;
  off.x += (pnoise(vec2(p.x * 40.0, p.y * 40.0 - ph * 8.0), 8.0) - 0.5) * 0.005 * hz;

  vec2 md = vUv - uMouse; md.x *= aspect;
  float near = exp(-dot(md, md) * 16.0) * uHeat;
  off += normalize(md + 1e-5) * near * 0.006 * (smoke + lava + 0.25);
  vec2 rd = vUv - uRipple.xy; rd.x *= aspect;
  float ring = exp(-pow((length(rd) - uRipple.z * 0.55) * 13.0, 2.0)) * exp(-uRipple.z * 1.5) * uRipple.w;
  off += normalize(rd + 1e-5) * ring * 0.012;

  float stagger = fbm(p * 3.0) * 0.6;
  float a = fract(ph * 2.0 + stagger), b = fract(ph * 2.0 + stagger + 0.5);
  float wa = 1.0 - abs(2.0 * a - 1.0);
  vec2 pp = p + off;
  vec3 col = art(pp - flow * (a - 0.5)) * wa + art(pp - flow * (b - 0.5)) * (1.0 - wa);

  // Lava light: crests and bands that visibly travel downhill, with cooler crust between them.
  float wave = max(crest, stripe * 0.85);
  col = mix(col, col * vec3(0.78, 0.36, 0.2), core * 0.6 * (1.0 - wave) * vent); // crust cools toward deep red
  vec3 hot = mix(vec3(1.0, 0.36, 0.05), vec3(1.0, 0.88, 0.55), crest);
  float glow = lava * (0.06 + 0.85 * crest + 0.6 * stripe * (0.35 + crest));
  glow += lava * (near * 0.7 + ring * 1.6 + uErupt * 0.5);
  float flick = 0.5 + 0.5 * sin(ph * TAU * 3.0) * sin(ph * TAU * 7.0 + 1.3);
  glow += plume * (0.2 + 0.25 * flick + uErupt * 0.9);
  col += hot * glow * (0.6 + 0.4 * uMix);

  // Smoke column: puffs born at the vent, climbing and spreading out.
  if (h > -0.02) {
    float dx = (p.x - CRATER.x) * ia + sin(h * 10.0 - ph * TAU) * 0.03 * h * 4.0;
    float width = 0.05 + h * 0.9;
    float column = smoothstep(width, width * 0.2, abs(dx)) * smoothstep(-0.02, 0.03, h);
    vec2 pq = vec2(dx * 4.5 / (1.0 + h * 2.0), p.y * 8.0 - ph * 4.0);  // rises 0.1 of the picture a second
    float puff = pfbm(pq, 4.0);
    float dens = smoothstep(0.4, 0.66, puff) * column;
    // Light from the upper left: compare with a sample nudged toward it.
    float lit = clamp((puff - pfbm(pq + vec2(0.18, -0.22), 4.0)) * 4.0 + 0.5, 0.0, 1.0);
    vec3 night = mix(vec3(0.1, 0.07, 0.06), vec3(0.6, 0.42, 0.32), lit);
    vec3 day = mix(vec3(0.34, 0.11, 0.03), vec3(1.0, 0.74, 0.44), lit);
    vec3 sc = mix(day, night, uMix) + vec3(1.0, 0.45, 0.1) * exp(-max(h, 0.0) * 22.0) * (0.5 + 0.3 * flick);
    col = mix(col, sc, dens * 0.88);
  }

  col += embers(vUv, uEmber, aspect) * (0.2 + 0.2 * uMix) * (1.0 + uErupt * 2.0);
  o = vec4(col, 1.0);
}`;

const ready = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0;

/**
 * Animated artwork: lava rolling downhill, smoke climbing out of the crater, embers rising.
 * It paints from the backdrop's own <img> elements, so the artwork is never downloaded twice.
 */
export default function LavaArt({ focus, day, night }: { focus: [number, number]; day: RefObject<HTMLImageElement | null>; night: RefObject<HTMLImageElement | null> }) {
  const [fx, fy] = focus;
  const host = useRef<HTMLDivElement>(null);
  const dark = useDarkMode();
  const darkRef = useRef(dark);
  darkRef.current = dark;

  useEffect(() => {
    // A fresh canvas per run: its context is released on cleanup, so it must never be reused.
    const canvas = document.createElement("canvas");
    canvas.className = "absolute inset-0 size-full opacity-0 transition-opacity duration-700";
    const gl = canvas.getContext("webgl2", { antialias: false, premultipliedAlpha: false, powerPreference: "high-performance" });
    if (!gl || !host.current) return;
    host.current.appendChild(canvas);
    let raf = 0;

    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);

    const textures = [gl.createTexture(), gl.createTexture(), gl.createTexture()];
    const have = [false, false, false];
    const upload = (unit: number, img: HTMLImageElement, mips: boolean) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, textures[unit]!);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      if (mips) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (unit < 2) gl.uniform2f(u("uImg"), img.naturalWidth, img.naturalHeight);
      have[unit] = true;
    };
    gl.uniform1i(u("uDay"), 0);
    gl.uniform1i(u("uNight"), 1);
    gl.uniform1i(u("uMask"), 2);
    gl.uniform2f(u("uFocus"), fx, 1 - fy);

    // The backdrop's images load lazily (only the visible theme), and reload when srcset picks a new size.
    const offs: (() => void)[] = [];
    [day.current, night.current].forEach((img, i) => {
      if (!img) return;
      const go = () => ready(img) && upload(i, img, false);
      go();
      img.addEventListener("load", go);
      offs.push(() => img.removeEventListener("load", go));
    });
    const mask = new Image();
    mask.onload = () => upload(2, mask, true);
    mask.src = MASK;

    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, heat: 0, last: 0 };
    const ripple = { x: 0.5, y: 0.5, at: -1e9 };
    let erupt = 0;
    let mix = darkRef.current ? 1 : 0;
    const inside = (e: { clientX: number; clientY: number }) => {
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = 1 - (e.clientY - r.top) / r.height;
      return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? ([x, y] as const) : null;
    };
    const onMove = (e: PointerEvent) => {
      const p = inside(e);
      if (!p) return;
      [mouse.tx, mouse.ty] = p;
      mouse.last = performance.now();
    };
    const strike = (x: number, y: number) => {
      Object.assign(ripple, { x, y, at: performance.now() });
      erupt = 1;
    };
    const onDown = (e: PointerEvent) => {
      const p = inside(e);
      if (p) strike(p[0], p[1]);
    };
    const onErupt = () => strike(0.72, 0.62);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("rune:erupt", onErupt);

    const resize = () => {
      const scale = Math.min(window.devicePixelRatio, 1.25) * (canvas.clientWidth > 1800 ? 0.8 : 1);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = Boolean(e?.isIntersecting)));
    io.observe(canvas);

    const start = performance.now();
    let prev = start;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = Math.min((now - prev) / 1000, 0.05);
      prev = now;
      const want = darkRef.current ? 1 : 0;
      // Until the visible theme's picture is in, the plain <img> underneath shows instead.
      const live = have[want] && have[2];
      canvas.style.opacity = live ? "1" : "0";
      if (!live || !visible || document.hidden) return;
      if (have[0] && have[1]) mix += (want - mix) * Math.min(1, dt * 2.2);
      else mix = want;
      mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 3);
      mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 3);
      mouse.heat += ((now - mouse.last < 1200 ? 1 : 0) - mouse.heat) * Math.min(1, dt * 2);
      erupt *= 1 - Math.min(1, dt * 1.4);
      const age = (now - ripple.at) / 1000;
      gl.uniform2f(u("uRes"), canvas.width, canvas.height);
      gl.uniform2f(u("uMouse"), mouse.x, mouse.y);
      gl.uniform1f(u("uLoop"), (((now - start) / 1000) % LOOP));
      gl.uniform1f(u("uEmber"), (((now - start) / 1000) % EMBER_LOOP) / EMBER_LOOP);
      gl.uniform1f(u("uMix"), mix);
      gl.uniform1f(u("uHeat"), mouse.heat);
      gl.uniform1f(u("uErupt"), erupt);
      gl.uniform4f(u("uRipple"), ripple.x, ripple.y, Math.min(age, 10), age < 10 ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      offs.forEach((f) => f());
      mask.onload = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("rune:erupt", onErupt);
      textures.forEach((t) => gl.deleteTexture(t));
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      // Free the context now instead of waiting for GC; page changes would otherwise pile them up.
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    };
  }, [fx, fy, day, night]);

  return <div ref={host} aria-hidden className="absolute inset-0" />;
}
