"use client";

import { useEffect, useRef } from "react";
import { useDarkMode } from "@/components/providers";

// The two artworks share one composition, so one mask drives both: R = lava, G = smoke, B = crater plume.
const VERT = `#version 300 es
in vec2 a;
out vec2 vUv;
void main() { vUv = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uDay, uNight, uMask;
uniform vec2 uRes, uImg, uFocus, uMouse;
uniform float uTime, uMix, uHeat, uErupt;
uniform vec4 uRipple;
in vec2 vUv;
out vec4 o;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}
vec3 embers(vec2 uv, float t, float aspect) {
  vec3 c = vec3(0.0);
  for (int l = 0; l < 3; l++) {
    float fl = float(l), sc = 16.0 + fl * 12.0;
    vec2 g = uv * vec2(sc * aspect, sc);
    g.y -= t * (0.9 + fl * 0.5);
    g.x += sin(g.y * 0.35 + fl * 2.0 + t * 0.4) * 0.45;
    vec2 id = floor(g), f = fract(g) - 0.5;
    float h = hash(id + fl * 13.1);
    if (h > 0.86) {
      vec2 j = (vec2(hash(id + 1.7), hash(id + 3.1)) - 0.5) * 0.6;
      float tw = 0.55 + 0.45 * sin(t * 5.0 + h * 40.0);
      c += mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.8, 0.4), hash(id + 9.0)) * smoothstep(0.08, 0.0, length(f - j)) * tw * (1.0 - fl * 0.22);
    }
  }
  return c * smoothstep(0.2, 0.75, uv.x) * (0.55 + 0.45 * smoothstep(0.9, 0.2, uv.y));
}

void main() {
  float aspect = uRes.x / uRes.y, ia = uImg.x / uImg.y;
  vec2 s = (aspect > ia ? vec2(1.0, ia / aspect) : vec2(aspect / ia, 1.0)) * 0.985;
  vec2 par = (uMouse - 0.5) * -0.012;
  vec2 p = (vUv + par * 0.5) * s + (1.0 - s) * uFocus;
  vec3 m = texture(uMask, p).rgb;
  float lava = m.r, smoke = m.g, plume = m.b, t = uTime;

  vec2 off = vec2(0.0);
  vec2 q = p * vec2(6.0, 3.0) + vec2(t * 0.012, -t * 0.028);
  off += (vec2(fbm(q), fbm(q + 5.2)) - 0.5) * 0.011 * smoke;
  vec2 q2 = p * vec2(14.0, 7.0) + vec2(0.0, -t * 0.32);
  off += (vec2(fbm(q2), fbm(q2 + 3.1)) - 0.5) * 0.014 * plume;
  vec2 q3 = p * vec2(42.0, 22.0) + vec2(t * 0.22, t * 0.08);
  off += (vec2(fbm(q3), fbm(q3 + 7.7)) - 0.5) * 0.0035 * lava;
  float haze = textureLod(uMask, p - vec2(0.0, 0.025), 4.0).r;
  off.x += (fbm(p * 34.0 + vec2(0.0, -t * 0.9)) - 0.5) * 0.004 * haze;

  vec2 d = vUv - uMouse; d.x *= aspect;
  float near = exp(-dot(d, d) * 16.0) * uHeat;
  off += normalize(d + 1e-5) * near * 0.005 * (smoke + lava + 0.25);
  float rt = t - uRipple.z;
  vec2 rd = vUv - uRipple.xy; rd.x *= aspect;
  float ring = exp(-pow((length(rd) - rt * 0.55) * 13.0, 2.0)) * exp(-rt * 1.5) * step(0.0, rt) * uRipple.w;
  off += normalize(rd + 1e-5) * ring * 0.012;

  vec2 pp = p + off;
  vec3 col = mix(texture(uDay, pp).rgb, texture(uNight, pp).rgb, uMix);

  float flow = fbm(p * vec2(55.0, 30.0) + vec2(-t * 0.55, t * 0.18));
  float glow = lava * (0.08 + 0.24 * smoothstep(0.45, 0.8, flow) + 0.05 * sin(t * 2.1 + p.x * 40.0));
  glow += lava * (near * 0.7 + ring * 1.6 + uErupt * 0.45);
  glow += plume * (0.12 + 0.12 * noise(vec2(t * 2.7, 0.0)) + uErupt * 0.9);
  vec3 hot = mix(vec3(1.0, 0.42, 0.08), vec3(1.0, 0.82, 0.45), smoothstep(0.5, 0.9, flow));
  col += hot * glow * (0.5 + 0.5 * uMix);
  col += embers(vUv, t, aspect) * (0.45 + 0.55 * uMix) * (1.0 + uErupt * 2.0);
  o = vec4(col, 1.0);
}`;

function load(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

/**
 * Animated artwork: flowing lava, billowing smoke, a flickering plume and rising embers.
 * The cursor heats what it passes over; a click sends a ripple and a small eruption.
 */
export default function LavaArt({ focus = [0.7, 0.5] }: { focus?: [number, number] }) {
  const [fx, fy] = focus;
  const ref = useRef<HTMLCanvasElement>(null);
  const dark = useDarkMode();
  const darkRef = useRef(dark);
  darkRef.current = dark;

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl2", { antialias: false, premultipliedAlpha: false, powerPreference: "high-performance" });
    if (!canvas || !gl) return;
    let raf = 0, dead = false;
    let cleanupTextures = () => {};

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

    const tex = (img: HTMLImageElement, unit: number, name: string, mips: boolean) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      if (mips) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(u(name), unit);
      return t;
    };

    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, heat: 0, last: 0 };
    const ripple = [0.5, 0.5, -10, 0];
    let erupt = 0, mix = darkRef.current ? 1 : 0;
    const inside = (e: { clientX: number; clientY: number }) => {
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = 1 - (e.clientY - r.top) / r.height;
      return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? [x, y] as const : null;
    };
    const onMove = (e: PointerEvent) => {
      const p = inside(e);
      if (!p) return;
      mouse.tx = p[0];
      mouse.ty = p[1];
      mouse.last = performance.now();
    };
    const start = performance.now();
    const strike = (x: number, y: number) => {
      ripple.splice(0, 4, x, y, (performance.now() - start) / 1000, 1);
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
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = Boolean(e?.isIntersecting)));
    io.observe(canvas);

    Promise.all([load("/artwork-light.jpg"), load("/artwork-dark.jpg"), load("/artwork-mask.png")])
      .then(([day, night, mask]) => {
        if (dead) return;
        const textures = [tex(day, 0, "uDay", false), tex(night, 1, "uNight", false), tex(mask, 2, "uMask", true)];
        gl.uniform2f(u("uImg"), day.naturalWidth, day.naturalHeight);
        gl.uniform2f(u("uFocus"), fx, 1 - fy);
        resize();
        let prev = performance.now(), shown = false;
        const tick = () => {
          raf = requestAnimationFrame(tick);
          const now = performance.now();
          const dt = Math.min((now - prev) / 1000, 0.05);
          prev = now;
          if (!visible || document.hidden) return;
          mix += ((darkRef.current ? 1 : 0) - mix) * Math.min(1, dt * 2.2);
          mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 3);
          mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 3);
          const target = now - mouse.last < 1200 ? 1 : 0;
          mouse.heat += (target - mouse.heat) * Math.min(1, dt * 2);
          erupt *= 1 - Math.min(1, dt * 1.4);
          gl.uniform2f(u("uRes"), canvas.width, canvas.height);
          gl.uniform2f(u("uMouse"), mouse.x, mouse.y);
          gl.uniform1f(u("uTime"), (now - start) / 1000);
          gl.uniform1f(u("uMix"), mix);
          gl.uniform1f(u("uHeat"), mouse.heat);
          gl.uniform1f(u("uErupt"), erupt);
          gl.uniform4f(u("uRipple"), ripple[0]!, ripple[1]!, ripple[2]!, ripple[3]!);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          if (!shown) {
            shown = true;
            canvas.style.opacity = "1";
          }
        };
        tick();
        cleanupTextures = () => textures.forEach((t) => gl.deleteTexture(t));
      })
      .catch(() => {});

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("rune:erupt", onErupt);
      cleanupTextures();
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    };
  }, [fx, fy]);

  return <canvas ref={ref} aria-hidden className="absolute inset-0 size-full opacity-0 transition-opacity duration-700" />;
}
