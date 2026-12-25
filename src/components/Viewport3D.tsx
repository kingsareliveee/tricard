import React, { useEffect, useRef } from 'react';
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
  onSelectComp?: (id: string | null) => void;
  onSelectWire?: (id: string | null) => void;
  onInteractComp?: (id: string) => void;
  heroMode?: boolean;
  active?: boolean;
  cameraResetTrigger?: number;
  className?: string;
}

const P = PITCH_3D;

const Viewport3DInner: React.FC<Viewport3DProps> = ({
  components,
  wires,
  simSnapshot,
  selectedId,
  selectedWireId,
  onSelectComp,
  onSelectWire,
  onInteractComp,
  heroMode = false,
  active = true,
  cameraResetTrigger = 0,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const modelsRef = useRef<Map<string, BuiltModel3D>>(new Map());
  const wiresGroupRef = useRef<THREE.Group | null>(null);
  const selectRingRef = useRef<THREE.Mesh | null>(null);
  const simRef = useRef<SimSnapshot | null>(null);
  const compsRef = useRef<CircuitComponent[]>(components);
  const selectedIdRef = useRef<string | null | undefined>(selectedId);
  const activeRef = useRef<boolean>(active);

  simRef.current = simSnapshot;
  compsRef.current = components;
  selectedIdRef.current = selectedId;
  activeRef.current = active;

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
    } else {
      camera.position.set(4.2, 8.8, 10.6);
    }
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: heroMode, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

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

    // Subtle engineering bench floor grid
    if (!heroMode) {
      const grid = new THREE.GridHelper(44, 44, 0x252834, 0x161822);
      grid.position.y = -0.29;
      scene.add(grid);
    }

    const wiresGroup = new THREE.Group();
    scene.add(wiresGroup);
    wiresGroupRef.current = wiresGroup;

    // Selection indicator ring
    const ringGeo = new THREE.RingGeometry(0.32, 0.38, 32);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xb78aff, side: THREE.DoubleSide, transparent: true, opacity: 0.88 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    scene.add(ring);
    selectRingRef.current = ring;

    // Raycaster picking
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0, downY = 0;

    // Cache canvas bounding rect on resize to avoid layout thrashing during pointer clicks
    let cachedRect = renderer.domElement.getBoundingClientRect();
    const handleDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };
    const handleUp = (ev: PointerEvent) => {
      if (heroMode) return;
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 6) return;
      const rect = cachedRect;
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const hits = raycaster.intersectObjects(scene.children, true);
      for (const h of hits) {
        if (h.object.userData.wireId) {
          onSelectWire?.(h.object.userData.wireId);
          return;
        }
        const cid = h.object.userData.compId;
        if (cid) {
          const found = compsRef.current.find((x) => x.id === cid);
          if (found && (found.type === 'push_button' || found.type === 'slide_switch')) {
            onInteractComp?.(cid);
          }
          onSelectComp?.(cid);
          return;
        }
      }
      onSelectComp?.(null);
      onSelectWire?.(null);
    };
    renderer.domElement.addEventListener('pointerdown', handleDown);
    renderer.domElement.addEventListener('pointerup', handleUp);

    // Resize observer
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

    let rafId = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      // Skip GPU draw completely when scrolled off-screen or tab hidden
      if (!activeRef.current || document.hidden) return;
      const t = clock.getElapsedTime();

      if (heroMode) {
        camera.position.x = 5.4 + Math.sin(t * 0.25) * 0.45;
        camera.position.y = 9.4 + Math.cos(t * 0.2) * 0.2;
      }

      // Live hardware animations (LED glow, Bench PSU LCD, motor shaft, servo horn)
      const snap = simRef.current;
      for (const c of compsRef.current) {
        const m = modelsRef.current.get(c.id);
        if (m?.update) {
          m.update(snap?.components?.[c.id], c, t);
        }
      }

      // Selection highlight ring
      const sid = selectedIdRef.current;
      const sModel = sid ? modelsRef.current.get(sid) : undefined;
      if (sModel) {
        ring.visible = true;
        const box = new THREE.Box3().setFromObject(sModel.group);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const rad = Math.max(0.45, Math.hypot(size.x, size.z) * 0.55);
        ring.position.set(center.x, 0.03, center.z);
        ring.scale.set(rad / 0.35, rad / 0.35, 1);
      } else {
        ring.visible = false;
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handleDown);
      renderer.domElement.removeEventListener('pointerup', handleUp);
      controls.dispose();
      renderer.dispose();
      modelsRef.current.clear();
    };
  }, [heroMode]);

  // Camera reset trigger
  useEffect(() => {
    if (!cameraResetTrigger || !cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.set(4.2, 8.8, 10.6);
    controlsRef.current.target.set(4.1, 0, 3.0);
    controlsRef.current.update();
  }, [cameraResetTrigger]);

  // Sync 3D component meshes with project state
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const currentIds = new Set(components.map((c) => c.id));
    // Remove deleted
    for (const [id, m] of modelsRef.current.entries()) {
      if (!currentIds.has(id)) {
        scene.remove(m.group);
        modelsRef.current.delete(id);
      }
    }

    // Add / update
    for (const c of components) {
      let existing = modelsRef.current.get(c.id);
      const sig = JSON.stringify({ t: c.type, r: c.props.resistance, col: c.props.color, code: c.props.code });
      if (!existing || existing.group.userData.sig !== sig) {
        if (existing) scene.remove(existing.group);
        existing = buildComponent3D(c);
        existing.group.userData.sig = sig;
        scene.add(existing.group);
        modelsRef.current.set(c.id, existing);
      }
      existing.group.position.set(c.x * P, 0, c.y * P);
      existing.group.rotation.y = -(c.rotation * Math.PI) / 180;
    }
  }, [components]);

  // Sync 3D TubeGeometry wires
  useEffect(() => {
    const wg = wiresGroupRef.current;
    if (!wg) return;

    while (wg.children.length > 0) {
      const ch = wg.children[0] as THREE.Mesh;
      if (ch.geometry) ch.geometry.dispose();
      wg.remove(ch);
    }

    for (const w of wires) {
      const pFrom = getPinWorldPos(
        components.find((c) => c.id === w.from.compId)!,
        w.from.pinId
      );
      const pTo = getPinWorldPos(
        components.find((c) => c.id === w.to.compId)!,
        w.to.pinId
      );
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
      const mat = new THREE.MeshStandardMaterial({
        color: w.color,
        emissive: w.id === selectedWireId ? 0xb78aff : 0x000000,
        emissiveIntensity: w.id === selectedWireId ? 0.65 : 0,
        roughness: 0.42,
        metalness: 0.08,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.userData.wireId = w.id;
      wg.add(mesh);
    }
  }, [wires, components, selectedWireId]);

  return (
    <div
      ref={containerRef}
      style={{ width: '100%', height: '100%', position: 'relative', cursor: heroMode ? 'grab' : 'default' }}
      aria-label="Interactive 3D WebGL Circuit Viewport"
    />
  );
};

export const Viewport3D = React.memo(Viewport3DInner);
