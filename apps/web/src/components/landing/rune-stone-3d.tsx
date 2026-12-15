"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { dotTexture } from "@/components/fx/stone-geo";

// The official logo artwork is the stone's face, so at rest it is the logo pixel for pixel.
const FACE_SRC = "/brand/rune-stone.webp";
const ASPECT = 568 / 720;
const FOV = 30, DIST = 8.4;
// Same share of the box as the poster <img> (h-[76%]), so the handover from poster to 3D is invisible.
const H = 0.76 * 2 * DIST * Math.tan(((FOV / 2) * Math.PI) / 180);
const LAYERS = 12, DEPTH = 0.34;

// Painted colors pass through untouched; light from the cursor rakes across the painted cracks,
// and the carved R (the brightest pixels) breathes and flares.
const faceShader = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D map;
    uniform vec2 texel;
    uniform vec3 light;
    uniform float glow;
    varying vec2 vUv;
    float lum(vec2 uv) { return dot(texture2D(map, uv).rgb, vec3(0.299, 0.587, 0.114)); }
    void main() {
      vec4 c = texture2D(map, vUv);
      if (c.a < 0.01) discard;
      vec3 n = normalize(vec3(
        (lum(vUv - vec2(texel.x, 0.0)) - lum(vUv + vec2(texel.x, 0.0))) * 2.4,
        (lum(vUv - vec2(0.0, texel.y)) - lum(vUv + vec2(0.0, texel.y))) * 2.4,
        1.0));
      float shade = 1.0 + (dot(n, light) - light.z) * 0.7;
      float carve = smoothstep(0.8, 0.95, dot(c.rgb, vec3(0.299, 0.587, 0.114)));
      gl_FragColor = vec4(c.rgb * shade + carve * glow * vec3(1.0, 0.8, 0.5), c.a);
    }`,
};

export default function RuneStone3D({ dark, onReady }: { dark: boolean; onReady?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const darkRef = useRef(dark);
  darkRef.current = dark;
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.opacity = "0";
    renderer.domElement.style.transition = "opacity 900ms cubic-bezier(0.22,1,0.36,1)";
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);
    camera.position.set(0, 0, DIST);

    // Face: the logo itself. Body: the logo's silhouette stacked backwards in darker stone, so turning it shows depth.
    // No color space on purpose: the shader reads and writes the logo's sRGB bytes as they are.
    let loaded = false;
    const map = new THREE.TextureLoader().load(FACE_SRC, () => (loaded = true));
    const plane = new THREE.PlaneGeometry(H * ASPECT, H);
    const faceMat = new THREE.ShaderMaterial({
      ...faceShader,
      uniforms: { map: { value: map }, texel: { value: new THREE.Vector2(1.5 / 568, 1.5 / 720) }, light: { value: new THREE.Vector3(0, 0, 1) }, glow: { value: 0 } },
      transparent: true,
    });
    const stone = new THREE.Group();
    stone.add(new THREE.Mesh(plane, faceMat));
    const front = new THREE.Color("#c9650e"), back = new THREE.Color("#4a1a03");
    const layerMats = Array.from({ length: LAYERS }, (_, i) => {
      const k = (i + 1) / LAYERS;
      const m = new THREE.MeshBasicMaterial({ map, color: front.clone().lerp(back, k), alphaTest: 0.5 });
      const mesh = new THREE.Mesh(plane, m);
      mesh.position.z = -k * DEPTH;
      stone.add(mesh);
      return m;
    });

    const dot = dotTexture();
    const haloMat = new THREE.MeshBasicMaterial({ map: dot, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(H * 1.15, H * 1.15), haloMat);
    halo.position.z = -DEPTH - 0.3;
    stone.add(halo);
    scene.add(stone);

    // Embers drifting slowly up past the stone, faint enough to stay behind the copy.
    const N = 70;
    const ep = new Float32Array(N * 3), speed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      ep.set([(Math.random() - 0.5) * 4.6, -2.6 + Math.random() * 5.2, (Math.random() - 0.5) * 2.4], i * 3);
      speed[i] = 0.05 + Math.random() * 0.12;
    }
    const emberGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(ep, 3));
    const emberMat = new THREE.PointsMaterial({ size: 0.05, map: dot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.3 });
    scene.add(new THREE.Points(emberGeo, emberMat));

    // Input: hover tilts and moves the light, horizontal drag turns (vertical stays scroll), a tap strikes the rune.
    const tilt = { x: 0, y: 0 }, cur = { x: 0, y: 0 };
    let drag: { x: number; yaw: number; moved: boolean } | null = null;
    let yaw = 0;
    let strikeAt = -1e9;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      if (drag) {
        if (Math.abs(e.clientX - drag.x) > 5) drag.moved = true;
        yaw = Math.max(-0.7, Math.min(0.7, drag.yaw + (e.clientX - drag.x) * 0.006));
        return;
      }
      if (e.pointerType !== "mouse") return;
      tilt.y = ((e.clientX - r.left) / r.width - 0.5) * 0.5;
      tilt.x = ((e.clientY - r.top) / r.height - 0.5) * 0.36;
    };
    const onDown = (e: PointerEvent) => {
      drag = { x: e.clientX, yaw, moved: false };
      el.setPointerCapture(e.pointerId);
    };
    const onUp = () => {
      if (drag && !drag.moved) {
        strikeAt = performance.now();
        window.dispatchEvent(new Event("rune:erupt"));
      }
      drag = null;
    };
    // A cancelled pointer is the browser taking over to scroll: no strike.
    const onCancel = () => {
      drag = null;
    };
    const onLeave = () => {
      tilt.x = tilt.y = 0;
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onCancel);
    el.addEventListener("pointerleave", onLeave);

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.position.z = DIST * Math.max(1, ASPECT / camera.aspect);
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = Boolean(e?.isIntersecting)));
    io.observe(el);

    const clock = new THREE.Clock();
    const light = faceMat.uniforms.light!.value as THREE.Vector3;
    let night = darkRef.current ? 1 : 0;
    let raf = 0, first = true;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 0.05);
      if (!loaded || !visible || document.hidden) return;
      const t = clock.elapsedTime, now = performance.now();
      night += ((darkRef.current ? 1 : 0) - night) * Math.min(1, dt * 2.5);

      const s = Math.min(1, (now - strikeAt) / 900);
      const flare = Math.exp(-(now - strikeAt) / 450);
      if (!drag) yaw *= 1 - Math.min(1, dt * 3);
      cur.x += (tilt.x - cur.x) * Math.min(1, dt * 4);
      cur.y += (tilt.y - cur.y) * Math.min(1, dt * 4);
      // A strike jolts the stone: a hop and a shudder, then it settles back to the logo pose.
      const jolt = s < 1 ? 1 - s : 0;
      stone.rotation.set(cur.x + Math.cos(t * 0.5) * 0.03, cur.y + yaw + Math.sin(t * 0.4) * 0.07, Math.sin(s * 28) * 0.07 * jolt);
      stone.position.y = Math.sin(t * 0.9) * 0.05 + Math.sin(s * Math.PI) * 0.22 * jolt;
      stone.scale.setScalar(1 + flare * 0.05);

      // The light follows the cursor; idle, it circles slowly so the cracks shimmer.
      light.set(cur.y * 1.6 + Math.sin(t * 0.6) * 0.25, -cur.x * 1.6 + 0.3 + Math.cos(t * 0.6) * 0.15, 1).normalize();
      const pulse = 0.5 + Math.sin(t * 1.6) * 0.5;
      faceMat.uniforms.glow!.value = pulse * 0.1 + night * 0.06 + flare * 0.9;
      haloMat.opacity = 0.16 + pulse * 0.08 + night * 0.18 + flare * 0.6;

      for (let i = 0; i < N; i++) {
        const k = i * 3;
        ep[k + 1]! += speed[i]! * dt * (1 + flare * 5);
        ep[k]! += Math.sin(t * 0.5 + i) * dt * 0.04;
        if (ep[k + 1]! > 2.7) {
          ep[k + 1] = -2.6;
          ep[k] = (Math.random() - 0.5) * 4.6;
        }
      }
      emberGeo.attributes.position!.needsUpdate = true;
      emberMat.opacity = 0.2 + night * 0.15 + flare * 0.4;

      renderer.render(scene, camera);
      if (first) {
        first = false;
        renderer.domElement.style.opacity = "1";
        readyRef.current?.();
      }
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onCancel);
      el.removeEventListener("pointerleave", onLeave);
      [plane, halo.geometry, emberGeo].forEach((g) => g.dispose());
      [faceMat, haloMat, emberMat, ...layerMats].forEach((m) => m.dispose());
      [map, dot].forEach((tx) => tx.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      el.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div
      ref={host}
      className="absolute inset-0 cursor-grab touch-pan-y active:cursor-grabbing [&>canvas]:size-full"
      role="img"
      aria-label="The RUNE4663 rune stone in 3D. Drag to turn it, tap to strike the rune."
    />
  );
}
