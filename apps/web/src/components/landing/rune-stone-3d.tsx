"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

const GLYPHS = ["ᚱ", "ᚲ", "ᛁ", "ᛏ", "ᛞ", "ᛚ", "ᛟ"];

// Value noise for the stone's surface relief; deterministic so the stone looks the same every visit.
function noise2(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function fbm(x: number, y: number) {
  let v = 0;
  let a = 0.5;
  for (let o = 0; o < 5; o++) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
    const n = (1 - w) * ((1 - u) * noise2(xi, yi) + u * noise2(xi + 1, yi)) + w * ((1 - u) * noise2(xi, yi + 1) + u * noise2(xi + 1, yi + 1));
    v += a * n;
    x *= 2.03;
    y *= 2.03;
    a *= 0.5;
  }
  return v;
}

function surfaceTextures(size = 512) {
  const color = document.createElement("canvas");
  const bump = document.createElement("canvas");
  color.width = color.height = bump.width = bump.height = size;
  const cc = color.getContext("2d")!, bc = bump.getContext("2d")!;
  const ci = cc.createImageData(size, size), bi = bc.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(x / 64, y / 64);
      const crack = Math.abs(fbm(x / 22 + 9, y / 22 + 3) - 0.5) < 0.012 ? 1 : 0;
      const i = (y * size + x) * 4;
      const t = 0.82 + n * 0.3 - crack * 0.35;
      ci.data[i] = Math.min(255, 232 * t);
      ci.data[i + 1] = Math.min(255, 140 * t);
      ci.data[i + 2] = Math.min(255, 52 * t);
      ci.data[i + 3] = 255;
      const h = 255 * (n * 0.8 + 0.2) - crack * 160;
      bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = Math.max(0, h);
      bi.data[i + 3] = 255;
    }
  }
  cc.putImageData(ci, 0, 0);
  bc.putImageData(bi, 0, 0);
  const map = new THREE.CanvasTexture(color);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  const b = new THREE.CanvasTexture(bump);
  b.wrapS = b.wrapT = THREE.RepeatWrapping;
  return { map, bump: b };
}

function glyphTexture(glyph: string, size = 512) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `${size * 0.62}px "Noto Sans Runic", serif`;
  g.shadowColor = "#fff";
  g.shadowBlur = size * 0.04;
  g.fillText(glyph, size / 2, size * 0.53);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export default function RuneStone3D({ onGlyph }: { onGlyph?: (index: number) => void }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = false;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    camera.position.set(0, 0, 7.2);

    // Hexagonal slab with a bevel, matching the logo's cut.
    const shape = new THREE.Shape();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i + Math.PI / 2;
      const r = i % 3 === 0 ? 1.42 : 1.25;
      const x = Math.cos(a) * r * 0.86, y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.13, bevelSegments: 3, curveSegments: 1 });
    geo.center();
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const d = (fbm(x * 1.7 + 4, y * 1.7 + z) - 0.5) * 0.09;
      pos.setXYZ(i, x + d, y + d * 0.8, z + d * 0.5);
    }
    geo.computeVertexNormals();
    // Box-projected UVs: faces map x/y, sides map along z, so the bump map never sees a degenerate UV.
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const nrm = geo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (Math.abs(nrm.getZ(i)) > 0.6) uv.setXY(i, x / 2.6 + 0.5, y / 2.9 + 0.5);
      else if (Math.abs(nrm.getX(i)) > Math.abs(nrm.getY(i))) uv.setXY(i, y / 2.9 + 0.5, z / 2.6 + 0.5);
      else uv.setXY(i, x / 2.6 + 0.5, z / 2.6 + 0.5);
    }
    uv.needsUpdate = true;

    const { map, bump } = surfaceTextures();
    const stone = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 2.2, roughness: 0.86, metalness: 0.02 });
    const mesh = new THREE.Mesh(geo, stone);
    scene.add(mesh);

    let glyphIndex = 0;
    const glyphMat = new THREE.MeshBasicMaterial({ map: glyphTexture(GLYPHS[0]!), transparent: true, depthWrite: false, color: new THREE.Color("#ffd9a0") });
    const glyph = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), glyphMat);
    glyph.position.z = 0.42;
    mesh.add(glyph);

    scene.add(new THREE.HemisphereLight("#ffe1bd", "#2a120a", 0.55));
    const key = new THREE.DirectionalLight("#fff0dc", 2.2);
    key.position.set(-3, 4, 5);
    scene.add(key);
    const lava = new THREE.PointLight("#ff6a1f", 28, 9, 2);
    lava.position.set(0.6, -2.6, 1.8);
    scene.add(lava);
    const rim = new THREE.DirectionalLight("#ff9b4a", 1.4);
    rim.position.set(4, 1, -3);
    scene.add(rim);

    const target = { x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      target.y = ((e.clientX - r.left) / r.width - 0.5) * 0.9;
      target.x = ((e.clientY - r.top) / r.height - 0.5) * -0.6;
    };
    let flipUntil = 0;
    const onClick = () => {
      glyphIndex = (glyphIndex + 1) % GLYPHS.length;
      glyphMat.map?.dispose();
      glyphMat.map = glyphTexture(GLYPHS[glyphIndex]!);
      glyphMat.needsUpdate = true;
      flipUntil = performance.now() + 500;
      onGlyph?.(glyphIndex);
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("click", onClick);

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = Boolean(e?.isIntersecting)));
    io.observe(el);

    let raf = 0;
    const clock = new THREE.Clock();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!visible || document.hidden) return;
      const t = clock.getElapsedTime();
      const spin = flipUntil > performance.now() ? (1 - (flipUntil - performance.now()) / 500) * Math.PI * 2 : 0;
      mesh.rotation.y += (target.y + Math.sin(t * 0.35) * 0.18 + spin - mesh.rotation.y) * 0.06;
      mesh.rotation.x += (target.x + Math.cos(t * 0.3) * 0.06 - mesh.rotation.x) * 0.06;
      mesh.rotation.z = -0.12;
      lava.intensity = 26 + Math.sin(t * 1.7) * 3 + Math.sin(t * 4.1) * 1.2;
      glyphMat.opacity = 0.82 + Math.sin(t * 1.3) * 0.08;
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("click", onClick);
      geo.dispose();
      stone.dispose();
      map.dispose();
      bump.dispose();
      glyphMat.map?.dispose();
      glyphMat.dispose();
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, [onGlyph]);

  return <div ref={host} className="absolute inset-0 cursor-pointer" aria-label="Rune stone: click to carve the next lifecycle rune" role="img" />;
}
