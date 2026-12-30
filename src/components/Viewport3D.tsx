import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  CircuitComponent,
  CircuitWire,
  PITCH_3D,
  SimSnapshot,
} from '../types/circuit';
import { buildComponent3D, BuiltModel3D } from '../three/models';
import { computeWirePath, getPinWorldPos } from '../utils/geometry';

interface Viewport3DProps {
  components: CircuitComponent[];
  wires: CircuitWire[];
  simSnapshot: SimSnapshot | null;
  selectedId?: string | null;
  selectedWireId?: string | null;
  hoveredId?: string | null;
  focusCompId?: string | null;
  showCurrentFlow?: boolean;
  showVoltageColors?: boolean;
  showPolarityBadges?: boolean;
  onSelectComp?: (id: string | null) => void;
  onSelectWire?: (id: string | null) => void;
  onHoverComp?: (id: string | null, clientPos?: { x: number; y: number }) => void;
  onInteractComp?: (id: string) => void;
  heroMode?: boolean;
  active?: boolean;
  cameraResetTrigger?: number;
  className?: string;
}

interface WireAnimTrack {
  curve: THREE.CatmullRomCurve3;
  fromCompId: string;
  fromPinId: string;
  toCompId: string;
  toPinId: string;
  material: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  dots: THREE.Mesh[];
}

const P = PITCH_3D;

function voltageToColor(v: number): THREE.Color {
  if (!Number.isFinite(v)) return new THREE.Color(0x64748b);
  if (v <= 0.4) return new THREE.Color(0x3b82f6); // GND / low (blue)
  if (v <= 2.1) return new THREE.Color(0x06b6d4); // low-mid (cyan)
  if (v <= 3.6) return new THREE.Color(0x34d399); // mid / 2.5–3.3V (emerald)
  if (v <= 5.4) return new THREE.Color(0xf59e0b); // ~5V rail (amber)
  return new THREE.Color(0xef4444); // >5.4V high (red)
}

function disposeObject3D(obj: THREE.Object3D) {
  obj.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = (mesh as THREE.Mesh | THREE.Sprite).material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => {
        if ('map' in m && m.map && !(m.map as THREE.Texture).userData?.shared) {
          (m.map as THREE.Texture).dispose();
        }
        if (!m.userData?.shared) m.dispose();
      });
    } else if (mat) {
      if ('map' in mat && mat.map && !(mat.map as THREE.Texture).userData?.shared) {
        (mat.map as THREE.Texture).dispose();
      }
      if (!mat.userData?.shared) mat.dispose();
    }
  });
}

function createBadgeSprite(text: string, color: string, cache: Map<string, THREE.CanvasTexture>): THREE.Sprite {
  const key = `${text}|${color}`;
  let tex = cache.get(key);
  if (!tex) {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(8, 9, 13, 0.88)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(6, 6, 148, 52, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f5f5f7';
    ctx.font = '700 28px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 80, 33);
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData = { shared: true };
    cache.set(key, tex);
  }
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.46, 0.18, 1);
  sprite.renderOrder = 20;
  return sprite;
}

function getPolarityBadges(comp: CircuitComponent): { pinId: string; text: string; color: string; y: number; dx?: number }[] {
  switch (comp.type) {
    case 'led':
      return [
        { pinId: 'a', text: 'A +', color: '#34d399', y: 0.78, dx: -0.18 },
        { pinId: 'k', text: 'K −', color: '#f87171', y: 0.78, dx: 0.18 },
      ];
    case 'diode':
      return [
        { pinId: 'a', text: 'A', color: '#34d399', y: 0.56, dx: -0.06 },
        { pinId: 'k', text: 'K |', color: '#f87171', y: 0.56, dx: 0.06 },
      ];
    case 'cap_electro':
      return [
        { pinId: 'pos', text: '+', color: '#34d399', y: 0.88, dx: -0.06 },
        { pinId: 'neg', text: '−', color: '#f87171', y: 0.88, dx: 0.06 },
      ];
    case 'bench_psu':
      return [
        { pinId: 'pos', text: '+V', color: '#ef4444', y: 1.24, dx: 0.16 },
        { pinId: 'neg', text: 'GND', color: '#3b82f6', y: 1.24, dx: -0.16 },
      ];
    case 'npn':
      return [
        { pinId: 'e', text: 'E', color: '#3b82f6', y: 0.68 },
        { pinId: 'b', text: 'B', color: '#b78aff', y: 0.92 },
        { pinId: 'c', text: 'C', color: '#34d399', y: 0.68 },
      ];
    case 'nmos':
      return [
        { pinId: 'g', text: 'G', color: '#b78aff', y: 0.88 },
        { pinId: 'd', text: 'D', color: '#34d399', y: 0.88 },
        { pinId: 's', text: 'S', color: '#3b82f6', y: 0.88 },
      ];
    case 'dc_motor':
      return [
        { pinId: 'a', text: 'M+', color: '#f59e0b', y: 0.95 },
        { pinId: 'b', text: 'M−', color: '#3b82f6', y: 0.95 },
      ];
    case 'lm358':
      return [
        { pinId: 'inp', text: 'IN+', color: '#34d399', y: 0.72 },
        { pinId: 'inn', text: 'IN−', color: '#f59e0b', y: 0.72 },
        { pinId: 'out', text: 'OUT', color: '#b78aff', y: 0.98 },
      ];
    case 'ne555':
      return [
        { pinId: 'p3', text: 'OUT', color: '#3b82f6', y: 0.76 },
        { pinId: 'p8', text: 'VCC', color: '#ef4444', y: 0.76 },
      ];
    case 'sn74ls161':
      return [
        { pinId: 'p2', text: 'CLK', color: '#f59e0b', y: 0.78 },
        { pinId: 'p14', text: 'QA', color: '#34d399', y: 0.78 },
      ];
    case 'inductor':
      return [{ pinId: 'a', text: 'L COIL', color: '#38bdf8', y: 0.68 }];
    default:
      return [];
  }
}

const Viewport3DInner: React.FC<Viewport3DProps> = ({
  components,
  wires,
  simSnapshot,
  selectedId,
  selectedWireId,
  hoveredId,
  focusCompId,
  showCurrentFlow = false,
  showVoltageColors = false,
  showPolarityBadges = false,
  onSelectComp,
  onSelectWire,
  onHoverComp,
  onInteractComp,
  heroMode = false,
  active = true,
  cameraResetTrigger = 0,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const modelsRef = useRef<Map<string, BuiltModel3D>>(new Map());
  const wiresGroupRef = useRef<THREE.Group | null>(null);
  const dotsGroupRef = useRef<THREE.Group | null>(null);
  const badgesGroupRef = useRef<THREE.Group | null>(null);
  const badgeTexCacheRef = useRef<Map<string, THREE.CanvasTexture>>(new Map());
  const dotGeoRef = useRef<THREE.SphereGeometry | null>(null);
  const dotMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const wireTracksRef = useRef<WireAnimTrack[]>([]);
  const selectRingRef = useRef<THREE.Mesh | null>(null);
  const hoverRingRef = useRef<THREE.Mesh | null>(null);
  const simRef = useRef<SimSnapshot | null>(null);
  const compsRef = useRef<CircuitComponent[]>(components);
  const selectedIdRef = useRef<string | null | undefined>(selectedId);
  const hoveredIdRef = useRef<string | null | undefined>(hoveredId);
  const activeRef = useRef<boolean>(active);
  const flowRef = useRef<boolean>(showCurrentFlow);
  const voltColRef = useRef<boolean>(showVoltageColors);
  const onHoverRef = useRef(onHoverComp);
  const onSelectCompRef = useRef(onSelectComp);
  const onSelectWireRef = useRef(onSelectWire);
  const onInteractRef = useRef(onInteractComp);
  const camGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  simRef.current = simSnapshot;
  compsRef.current = components;
  selectedIdRef.current = selectedId;
  hoveredIdRef.current = hoveredId;
  activeRef.current = active;
  flowRef.current = showCurrentFlow;
  voltColRef.current = showVoltageColors;
  onHoverRef.current = onHoverComp;
  onSelectCompRef.current = onSelectComp;
  onSelectWireRef.current = onSelectWire;
  onInteractRef.current = onInteractComp;

  // Initialize Three.js WebGL scene once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(heroMode ? 0x08090d : 0x0a0b10);
    if (!heroMode) {
      scene.fog = new THREE.Fog(0x0a0b10, 22, 48);
    }
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      heroMode ? 32 : 38,
      Math.max(1, el.clientWidth) / Math.max(1, el.clientHeight),
      0.1,
      100
    );
    if (heroMode) {
      camera.position.set(5.6, 9.6, 11.8);
    } else if (el.clientWidth < 520) {
      camera.position.set(4.2, 12.6, 15.8);
    } else {
      camera.position.set(4.2, 8.8, 10.6);
    }
    cameraRef.current = camera;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: heroMode, powerPreference: 'high-performance' });
    } catch {
      setWebglError('WebGL is unavailable in this browser or GPU context. Switch to 2D view to keep editing.');
      return;
    }
    setWebglError(null);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglError('3D WebGL context was lost. Switch back to 2D or reload to restore it.');
    };
    const onContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minDistance = 2.5;
    controls.maxDistance = 32;
    if (heroMode) {
      controls.enableZoom = false;
      controls.enablePan = false;
      controls.target.set(4.1, 0.0, 2.3);
    } else {
      controls.target.set(4.1, 0.0, 2.6);
    }
    const onControlStart = () => {
      camGoalRef.current = null;
    };
    controls.addEventListener('start', onControlStart);
    controls.update();
    controlsRef.current = controls;

    // Studio PBR Lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e1b2e, 0.72);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 1.35);
    key.position.set(9, 16, 10);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -14;
    key.shadow.camera.right = 14;
    key.shadow.camera.top = 14;
    key.shadow.camera.bottom = -14;
    key.shadow.bias = -0.0005;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xb78aff, 0.65);
    rim.position.set(-10, 6, -8);
    scene.add(rim);

    if (!heroMode) {
      const grid = new THREE.GridHelper(44, 44, 0x252834, 0x161822);
      grid.position.y = -0.29;
      scene.add(grid);
    }

    const wiresGroup = new THREE.Group();
    scene.add(wiresGroup);
    wiresGroupRef.current = wiresGroup;

    const dotsGroup = new THREE.Group();
    scene.add(dotsGroup);
    dotsGroupRef.current = dotsGroup;

    const badgesGroup = new THREE.Group();
    scene.add(badgesGroup);
    badgesGroupRef.current = badgesGroup;

    // Shared geometry/material pool for animated 3D current-flow pulses
    const dotGeo = new THREE.SphereGeometry(0.044, 10, 10);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    dotMat.userData = { shared: true };
    dotGeoRef.current = dotGeo;
    dotMatRef.current = dotMat;

    // Selection indicator ring (lavender)
    const ringGeo = new THREE.RingGeometry(0.32, 0.38, 32);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xb78aff, side: THREE.DoubleSide, transparent: true, opacity: 0.88 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    scene.add(ring);
    selectRingRef.current = ring;

    // Hover indicator ring (sky cyan)
    const hoverGeo = new THREE.RingGeometry(0.34, 0.42, 32);
    const hoverMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
    const hoverRing = new THREE.Mesh(hoverGeo, hoverMat);
    hoverRing.rotation.x = -Math.PI / 2;
    hoverRing.visible = false;
    scene.add(hoverRing);
    hoverRingRef.current = hoverRing;

    // Raycaster picking (click + throttled hover)
    // Source: https://threejs.org/docs/#api/en/core/Raycaster
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0, downY = 0;
    let isPointerDown = false;
    let lastHoverTs = 0;
    let lastHoveredId: string | null = null;
    let cachedRect = renderer.domElement.getBoundingClientRect();

    const pickComponentGroups = () => {
      const groups: THREE.Object3D[] = [];
      for (const m of modelsRef.current.values()) groups.push(m.group);
      return groups;
    };

    const handleDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
      isPointerDown = true;
    };
    const handleUp = (ev: PointerEvent) => {
      isPointerDown = false;
      if (heroMode) return;
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 6) return;
      const rect = cachedRect;
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const hits = raycaster.intersectObjects([...pickComponentGroups(), wiresGroup], true);
      for (const h of hits) {
        if (h.object.userData.wireId) {
          onSelectWireRef.current?.(h.object.userData.wireId);
          return;
        }
        const cid = h.object.userData.compId;
        if (cid) {
          const found = compsRef.current.find((x) => x.id === cid);
          if (found && (found.type === 'push_button' || found.type === 'slide_switch')) {
            onInteractRef.current?.(cid);
          }
          onSelectCompRef.current?.(cid);
          return;
        }
      }
      onSelectCompRef.current?.(null);
      onSelectWireRef.current?.(null);
    };

    const handleMove = (ev: PointerEvent) => {
      if (heroMode || !onHoverRef.current || isPointerDown) return;
      const now = performance.now();
      if (now - lastHoverTs < 36) return;
      lastHoverTs = now;
      const rect = cachedRect;
      if (rect.width <= 0 || rect.height <= 0) return;
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      // Prefer components sitting on top of the breadboard when ray passes through both
      const hits = raycaster.intersectObjects(pickComponentGroups(), true);
      let pickedId: string | null = null;
      let fallbackBoard: string | null = null;
      for (const h of hits) {
        const cid = h.object.userData.compId as string | undefined;
        if (!cid) continue;
        const found = compsRef.current.find((c) => c.id === cid);
        if (found?.type.startsWith('breadboard_')) {
          if (!fallbackBoard) fallbackBoard = cid;
        } else {
          pickedId = cid;
          break;
        }
      }
      const nextId = pickedId ?? fallbackBoard;
      renderer.domElement.style.cursor = nextId ? 'pointer' : 'grab';
      if (nextId !== lastHoveredId || nextId !== null) {
        lastHoveredId = nextId;
        onHoverRef.current(nextId, nextId ? { x: ev.clientX, y: ev.clientY } : undefined);
      }
    };

    const handleLeave = () => {
      isPointerDown = false;
      if (lastHoveredId !== null) {
        lastHoveredId = null;
        onHoverRef.current?.(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', handleDown);
    renderer.domElement.addEventListener('pointerup', handleUp);
    renderer.domElement.addEventListener('pointermove', handleMove);
    renderer.domElement.addEventListener('pointerleave', handleLeave);

    const ro = new ResizeObserver(() => {
      if (!el) return;
      const w = Math.max(1, el.clientWidth);
      const h = Math.max(1, el.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      cachedRect = renderer.domElement.getBoundingClientRect();
    });
    ro.observe(el);

    const fitRing = (mesh: THREE.Mesh, id: string | null | undefined, yOffset: number) => {
      const model = id ? modelsRef.current.get(id) : undefined;
      if (!model) {
        mesh.visible = false;
        return;
      }
      const comp = compsRef.current.find((c) => c.id === id);
      if (comp?.type.startsWith('breadboard_')) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      const box = new THREE.Box3().setFromObject(model.group);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const rad = Math.max(0.45, Math.hypot(size.x, size.z) * 0.56);
      mesh.position.set(center.x, yOffset, center.z);
      mesh.scale.set(rad / 0.35, rad / 0.35, 1);
    };

    const tmpPt = new THREE.Vector3();
    let rafId = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (!activeRef.current || document.hidden) return;
      const t = clock.getElapsedTime();

      if (heroMode) {
        camera.position.x = 5.4 + Math.sin(t * 0.25) * 0.45;
        camera.position.y = 9.4 + Math.cos(t * 0.2) * 0.2;
      } else if (camGoalRef.current) {
        camera.position.lerp(camGoalRef.current.pos, 0.08);
        controls.target.lerp(camGoalRef.current.target, 0.1);
        if (
          camera.position.distanceTo(camGoalRef.current.pos) < 0.04 &&
          controls.target.distanceTo(camGoalRef.current.target) < 0.04
        ) {
          camGoalRef.current = null;
        }
      }

      const snap = simRef.current;
      for (const c of compsRef.current) {
        const m = modelsRef.current.get(c.id);
        if (m?.update) {
          m.update(snap?.components?.[c.id], c, t);
        }
      }

      const showFlow = flowRef.current;
      const showVolt = voltColRef.current;
      const tracks = wireTracksRef.current;
      dotsGroup.visible = showFlow;
      if (tracks.length > 0) {
        const circuitActive = (snap?.totalCurrentA ?? 0) > 0.0005;
        for (const tr of tracks) {
          const fromR = snap?.components?.[tr.fromCompId];
          const toR = snap?.components?.[tr.toCompId];
          const fromPin = fromR?.pins?.[tr.fromPinId];
          const toPin = toR?.pins?.[tr.toPinId];
          const vAvg =
            fromPin && toPin
              ? (fromPin.voltage + toPin.voltage) * 0.5
              : fromPin
              ? fromPin.voltage
              : toPin
              ? toPin.voltage
              : 0;

          if (showVolt && snap) {
            const vc = voltageToColor(vAvg);
            tr.material.color.copy(vc);
            tr.material.emissive.copy(vc);
            tr.material.emissiveIntensity = 0.28;
          } else if (tr.material.userData.isSelected) {
            tr.material.color.copy(tr.baseColor);
            tr.material.emissive.setHex(0xb78aff);
            tr.material.emissiveIntensity = 0.65;
          } else {
            tr.material.color.copy(tr.baseColor);
            tr.material.emissive.setHex(0x000000);
            tr.material.emissiveIntensity = 0;
          }

          if (showFlow) {
            const endpointActive = Boolean(
              fromR?.active || toR?.active || Math.abs(fromR?.current ?? 0) > 0.0004 || Math.abs(toR?.current ?? 0) > 0.0004
            );
            const flowing = circuitActive && (endpointActive || Math.abs(vAvg) > 0.35);
            const speed = flowing ? 0.25 + Math.min(1.4, (snap?.totalCurrentA ?? 0) * 8) : 0;
            tr.dots.forEach((dot, idx) => {
              dot.visible = flowing;
              if (flowing) {
                const u = ((t * speed) + idx / tr.dots.length) % 1;
                tr.curve.getPointAt(u, tmpPt);
                dot.position.copy(tmpPt);
              }
            });
          }
        }
      }

      fitRing(ring, selectedIdRef.current, 0.03);
      fitRing(hoverRing, hoveredIdRef.current !== selectedIdRef.current ? hoveredIdRef.current : null, 0.045);

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointerdown', handleDown);
      renderer.domElement.removeEventListener('pointerup', handleUp);
      renderer.domElement.removeEventListener('pointermove', handleMove);
      renderer.domElement.removeEventListener('pointerleave', handleLeave);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      for (const m of modelsRef.current.values()) disposeObject3D(m.group);
      modelsRef.current.clear();
      disposeObject3D(wiresGroup);
      disposeObject3D(badgesGroup);
      for (const tex of badgeTexCacheRef.current.values()) tex.dispose();
      badgeTexCacheRef.current.clear();
      dotGeo.dispose();
      dotMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      hoverGeo.dispose();
      hoverMat.dispose();
      controls.dispose();
      renderer.dispose();
    };
  }, [heroMode]);

  // Camera reset trigger
  useEffect(() => {
    if (!cameraResetTrigger || !cameraRef.current || !controlsRef.current) return;
    camGoalRef.current = null;
    const isNarrow = containerRef.current ? containerRef.current.clientWidth < 520 : false;
    cameraRef.current.position.set(4.2, isNarrow ? 12.6 : 8.8, isNarrow ? 15.8 : 10.6);
    controlsRef.current.target.set(4.1, 0, 3.0);
    controlsRef.current.update();
  }, [cameraResetTrigger]);

  // Smooth camera focus when guided step highlights a component
  useEffect(() => {
    if (heroMode || !focusCompId) return;
    const model = modelsRef.current.get(focusCompId);
    if (!model) return;
    const box = new THREE.Box3().setFromObject(model.group);
    const center = box.getCenter(new THREE.Vector3());
    camGoalRef.current = {
      target: new THREE.Vector3(center.x, Math.max(0.1, center.y * 0.4), center.z),
      pos: new THREE.Vector3(center.x + 1.6, 5.4, center.z + 5.8),
    };
  }, [focusCompId, heroMode]);

  // Sync 3D component meshes with project state
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const currentIds = new Set(components.filter((c) => c && c.id).map((c) => c.id));
    for (const [id, m] of modelsRef.current.entries()) {
      if (!currentIds.has(id)) {
        scene.remove(m.group);
        disposeObject3D(m.group);
        modelsRef.current.delete(id);
      }
    }

    for (const c of components) {
      if (!c || !c.type) continue;
      let existing = modelsRef.current.get(c.id);
      const props = c.props ?? {};
      const sig = JSON.stringify({ t: c.type, r: props.resistance, col: props.color, code: props.code });
      if (!existing || existing.group.userData.sig !== sig) {
        if (existing) {
          scene.remove(existing.group);
          disposeObject3D(existing.group);
        }
        existing = buildComponent3D({ ...c, props });
        existing.group.userData.sig = sig;
        scene.add(existing.group);
        modelsRef.current.set(c.id, existing);
      }
      existing.group.position.set(c.x * P, 0, c.y * P);
      existing.group.rotation.y = -(c.rotation * Math.PI) / 180;
    }
  }, [components]);

  // Sync 3D polarity badges
  useEffect(() => {
    const bg = badgesGroupRef.current;
    if (!bg) return;
    while (bg.children.length > 0) {
      const ch = bg.children[0];
      disposeObject3D(ch);
      bg.remove(ch);
    }
    if (!showPolarityBadges) return;
    for (const c of components) {
      const defs = getPolarityBadges(c);
      for (const b of defs) {
        const pos = getPinWorldPos(c, b.pinId);
        if (!pos) continue;
        const sp = createBadgeSprite(b.text, b.color, badgeTexCacheRef.current);
        sp.position.set(pos[0] * P + (b.dx ?? 0), b.y, pos[1] * P);
        bg.add(sp);
      }
    }
  }, [components, showPolarityBadges]);

  // Sync 3D TubeGeometry wires + pooled current-flow dots
  // Source: https://threejs.org/docs/#api/en/geometries/TubeGeometry
  useEffect(() => {
    const wg = wiresGroupRef.current;
    const dg = dotsGroupRef.current;
    const dotGeo = dotGeoRef.current;
    const dotMat = dotMatRef.current;
    if (!wg || !dg || !dotGeo || !dotMat) return;

    while (wg.children.length > 0) {
      const ch = wg.children[0];
      disposeObject3D(ch);
      wg.remove(ch);
    }
    while (dg.children.length > 0) {
      dg.remove(dg.children[0]);
    }
    const nextTracks: WireAnimTrack[] = [];

    for (const w of wires) {
      if (!w?.from?.compId || !w?.to?.compId) continue;
      const cFrom = components.find((c) => c && c.id === w.from.compId);
      const cTo = components.find((c) => c && c.id === w.to.compId);
      if (!cFrom || !cTo) continue;
      const pFrom = getPinWorldPos(cFrom, w.from.pinId);
      const pTo = getPinWorldPos(cTo, w.to.pinId);
      if (!pFrom || !pTo) continue;

      const path2D = computeWirePath(pFrom, pTo, w.bends);
      const pts3D: THREE.Vector3[] = [];
      const lift = 0.14 + (Math.min(4, w.thickness) * 0.03);

      pts3D.push(new THREE.Vector3(path2D[0][0] * P, 0.02, path2D[0][1] * P));
      path2D.forEach((pt, idx) => {
        const arc = idx === 0 || idx === path2D.length - 1 ? 0.12 : lift + 0.06;
        pts3D.push(new THREE.Vector3(pt[0] * P, arc, pt[1] * P));
      });
      pts3D.push(new THREE.Vector3(path2D[path2D.length - 1][0] * P, 0.02, path2D[path2D.length - 1][1] * P));

      const curve = new THREE.CatmullRomCurve3(pts3D, false, 'catmullrom', 0.2);
      const radius = 0.022 + Math.min(2.5, w.thickness) * 0.006;
      const geo = new THREE.TubeGeometry(curve, 24, radius, 8, false);
      const isSel = w.id === selectedWireId;
      const baseColor = new THREE.Color(w.color);
      const mat = new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: isSel ? 0xb78aff : 0x000000,
        emissiveIntensity: isSel ? 0.65 : 0,
        roughness: 0.42,
        metalness: 0.08,
      });
      mat.userData.isSelected = isSel;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.userData.wireId = w.id;
      wg.add(mesh);

      const dots: THREE.Mesh[] = [];
      for (let i = 0; i < 2; i++) {
        const d = new THREE.Mesh(dotGeo, dotMat);
        d.visible = false;
        dg.add(d);
        dots.push(d);
      }

      nextTracks.push({
        curve,
        fromCompId: w.from.compId,
        fromPinId: w.from.pinId,
        toCompId: w.to.compId,
        toPinId: w.to.pinId,
        material: mat,
        baseColor,
        dots,
      });
    }
    wireTracksRef.current = nextTracks;
  }, [wires, components, selectedWireId]);

  return (
    <div
      style={{ width: '100%', height: '100%', position: 'relative', cursor: heroMode ? 'grab' : 'default' }}
      aria-label="Interactive 3D WebGL Circuit Viewport"
    >
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      {webglError && (
        <div
          role="alert"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            background: '#0a0b10',
            color: '#e5e7eb',
            textAlign: 'center',
            fontSize: 13,
          }}
        >
          {webglError}
        </div>
      )}
    </div>
  );
};

export const Viewport3D = React.memo(Viewport3DInner);
