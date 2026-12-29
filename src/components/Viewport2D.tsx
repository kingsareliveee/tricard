import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Annotation,
  CircuitComponent,
  CircuitWire,
  PITCH_2D,
  SimSnapshot,
  WireEndpoint,
} from '../types/circuit';
import { COMP_MAP } from '../data/components';
import {
  BREADBOARD_ROW_Y,
  computeWirePath,
  fmtV,
  getBreadboardCols,
  getCachedBreadboardHoles,
  getPinWorldPos,
  resistorBands,
} from '../utils/geometry';

interface Viewport2DProps {
  components: CircuitComponent[];
  wires: CircuitWire[];
  annotations?: Annotation[];
  simSnapshot: SimSnapshot | null;
  selectedId?: string | null;
  selectedWireId?: string | null;
  hoveredId?: string | null;
  toolMode?: 'select' | 'wire' | 'annotate';
  activeWireColor?: string;
  activeWireThickness?: number;
  readOnly?: boolean;
  fitView?: boolean;
  onSelectComp?: (id: string | null) => void;
  onSelectWire?: (id: string | null) => void;
  onHoverComp?: (id: string | null, clientPos?: { x: number; y: number }) => void;
  onMoveComp?: (id: string, x: number, y: number) => void;
  onCommitMove?: () => void;
  onAddWire?: (from: WireEndpoint, to: WireEndpoint, bends: [number, number][]) => void;
  onUpdateWireBends?: (wireId: string, bends: [number, number][]) => void;
  onUpdateWire?: (wireId: string, patch: Partial<CircuitWire>) => void;
  onDeleteWire?: (wireId: string) => void;
  onAddJunction?: (wireId: string, x: number, y: number) => void;
  onAddAnnotation?: (x: number, y: number, text: string) => void;
  onInteractComp?: (id: string, pressed?: boolean) => void;
  svgRef?: React.RefObject<SVGSVGElement | null>;
}

const P = PITCH_2D;

// Cache combined SVG path for all breadboard holes (1 DOM node instead of 800–1,660!)
const holesPathCache = new Map<string, string>();
function getBreadboardHolesPath(type: string): string {
  let d = holesPathCache.get(type);
  if (!d) {
    const holes = getCachedBreadboardHoles(type);
    const parts: string[] = [];
    for (const h of holes) {
      const x = h.dx * P - 3.2;
      const y = h.dy * P - 3.2;
      parts.push(`M${x.toFixed(1)} ${y.toFixed(1)}h6.4v6.4h-6.4z`);
    }
    d = parts.join('');
    holesPathCache.set(type, d);
  }
  return d;
}

/** Snap segment from `anchor` to `target` to nearest 45° increment while preserving segment length */
function snapAngle45(anchor: [number, number], target: [number, number]): [number, number] {
  const dx = target[0] - anchor[0];
  const dy = target[1] - anchor[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return target;
  const ang = Math.atan2(dy, dx);
  const step = Math.PI / 4; // 45°
  const snapped = Math.round(ang / step) * step;
  return [anchor[0] + Math.cos(snapped) * len, anchor[1] + Math.sin(snapped) * len];
}

const Viewport2DInner: React.FC<Viewport2DProps> = ({
  components,
  wires,
  annotations = [],
  simSnapshot,
  selectedId,
  selectedWireId,
  hoveredId,
  toolMode = 'select',
  activeWireColor = '#b78aff',
  activeWireThickness = 2,
  readOnly = false,
  fitView = false,
  onSelectComp,
  onSelectWire,
  onHoverComp,
  onMoveComp,
  onCommitMove,
  onAddWire,
  onUpdateWireBends,
  onUpdateWire,
  onDeleteWire,
  onAddJunction,
  onAddAnnotation,
  onInteractComp,
  svgRef,
}) => {
  const internalRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const elRef = svgRef ?? internalRef;

  const [pan, setPan] = useState<[number, number]>([0, 0]);
  const [zoom, setZoom] = useState<number>(1);
  const [wireStart, setWireStart] = useState<WireEndpoint | null>(null);
  const [wireBends, setWireBends] = useState<[number, number][]>([]);
  const [cursorGrid, setCursorGrid] = useState<[number, number] | null>(null);
  const [cursorScreen, setCursorScreen] = useState<{ x: number; y: number; cw: number; ch: number } | null>(null);
  const [shiftHeld, setShiftHeld] = useState<boolean>(false);
  const [snapTarget, setSnapTarget] = useState<{ compId: string; pinId: string; label: string; v?: number; wx: number; wy: number } | null>(null);
  const [wireCtx, setWireCtx] = useState<{ wireId: string; gx: number; gy: number; sx: number; sy: number } | null>(null);

  const dragRef = useRef<
    | { kind: 'pan'; startX: number; startY: number; origPan: [number, number] }
    | { kind: 'comp'; compId: string; offsetX: number; offsetY: number; moved: boolean }
    | { kind: 'bend'; wireId: string; bendIdx: number; anchor: [number, number] }
    | null
  >(null);

  // Track Shift key globally so 45° SNAP updates immediately on hold/release
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Shift') setShiftHeld(true); };
    const onKeyUp = (e: KeyboardEvent) => { if (e.key === 'Shift') setShiftHeld(false); };
    const onBlur = () => setShiftHeld(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Fast mathematical nearest-terminal / nearest-breadboard-hole finder (generous 18px / 1.0-grid-unit snap radius!)
  const findNearestTerminal = (gx: number, gy: number): { compId: string; pinId: string; label: string; v?: number; wx: number; wy: number } | null => {
    const SNAP_RAD_PX = 18;
    const SNAP_RAD = SNAP_RAD_PX / P; // 1.0 grid unit in world space
    let best: { compId: string; pinId: string; label: string; v?: number; wx: number; wy: number; d: number } | null = null;

    // 1. Check all component pins (including wire junction nodes!) by true Euclidean distance
    for (const c of components) {
      if (c.type.startsWith('breadboard_')) continue;
      const def = COMP_MAP[c.type];
      if (!def) continue;
      const r = simSnapshot?.components?.[c.id];
      for (const p of def.pins) {
        const pos = getPinWorldPos(c, p.id);
        if (!pos) continue;
        const d = Math.hypot(gx - pos[0], gy - pos[1]);
        if (d <= SNAP_RAD && (!best || d < best.d)) {
          best = {
            compId: c.id,
            pinId: p.id,
            label: c.type === 'junction' ? 'Junction' : `${c.label}.${p.label}`,
            v: r?.pins?.[p.id]?.voltage,
            wx: pos[0],
            wy: pos[1],
            d: d - (c.type === 'junction' ? 0.14 : 0.08),
          };
        }
      }
    }

    // 2. Check all breadboard holes by true Euclidean distance (exact same pool!)
    for (const c of components) {
      if (!c.type.startsWith('breadboard_')) continue;
      const lx = gx - c.x;
      const ly = gy - c.y;
      const holes = getCachedBreadboardHoles(c.type);
      for (const h of holes) {
        const d = Math.hypot(lx - h.dx, ly - h.dy);
        if (d <= SNAP_RAD && (!best || d < best.d)) {
          best = {
            compId: c.id,
            pinId: h.pinId,
            label: h.label,
            wx: c.x + h.dx,
            wy: c.y + h.dy,
            d,
          };
        }
      }
    }
    return best;
  };

  // CRITICAL: Lock editor viewBox to a stable fixed workspace origin so adding/moving/wiring
  // components NEVER jumps, shrinks, or shifts the canvas! Only auto-fit thumbnails/demos (`fitView`).
  const FIXED_EDITOR_BOUNDS = { x: -4, y: -5, w: 48, h: 32 };
  const bounds = useMemo(() => {
    if (!fitView) return FIXED_EDITOR_BOUNDS;
    if (components.length === 0) return { x: -4, y: -4, w: 42, h: 28 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const c of components) {
      const def = COMP_MAP[c.type];
      const w = c.type === 'breadboard_830' ? 66 : c.type === 'breadboard_400' ? 33 : c.type === 'breadboard_170' ? 19 : (def?.width ?? 3);
      const h = c.type.startsWith('breadboard_') ? 20 : (def?.height ?? 3);
      minX = Math.min(minX, c.x);
      minY = Math.min(minY, c.y);
      maxX = Math.max(maxX, c.x + w);
      maxY = Math.max(maxY, c.y + h);
    }
    const padX = 3;
    const padY = 2.2;
    return {
      x: minX - padX,
      y: minY - padY,
      w: Math.max(24, maxX - minX + padX * 2),
      h: Math.max(18, maxY - minY + padY * 2),
    };
  }, [components, fitView]);

  const vbX = (bounds.x * P) - pan[0] / zoom;
  const vbY = (bounds.y * P) - pan[1] / zoom;
  const vbW = (bounds.w * P) / zoom;
  const vbH = (bounds.h * P) / zoom;

  /**
   * Exact screen-to-world coordinate conversion using cached SVG getScreenCTM().inverse().
   * Properly accounts for preserveAspectRatio="xMidYMid meet" letterboxing,
   * panX/panY, zoom level, element offsets, and DPR with ZERO layout thrashing or drift!
   */
  const clientToGrid = (clientX: number, clientY: number): [number, number] => {
    const svg = elRef.current;
    if (!svg) return [0, 0];
    let cache = rectCacheRef.current;
    if (!cache) {
      const rect = svg.getBoundingClientRect();
      const ctm = svg.getScreenCTM();
      cache = { rect, ctmInv: ctm ? ctm.inverse() : null };
      rectCacheRef.current = cache;
    }
    if (cache.ctmInv) {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const svgP = pt.matrixTransform(cache.ctmInv);
      return [svgP.x / P, svgP.y / P];
    }
    // Fallback if CTM unavailable
    const { rect } = cache;
    const scale = Math.min(rect.width / vbW, rect.height / vbH);
    const offsetX = (rect.width - vbW * scale) / 2;
    const offsetY = (rect.height - vbH * scale) / 2;
    const px = vbX + (clientX - rect.left - offsetX) / scale;
    const py = vbY + (clientY - rect.top - offsetY) / scale;
    return [px / P, py / P];
  };

  const snapGrid = (g: [number, number]): [number, number] => [Math.round(g[0]), Math.round(g[1])];

  // Compute active wire anchor point for angle/length math & 45° Shift snap
  const getActiveWireAnchor = (): [number, number] | null => {
    if (!wireStart) return null;
    if (wireBends.length > 0) return wireBends[wireBends.length - 1];
    const fc = components.find((c) => c.id === wireStart.compId);
    return fc ? getPinWorldPos(fc, wireStart.pinId) : null;
  };

  /** Apply Shift-key 45° snap with direct pin-snap override when within 10px of a valid terminal/hole */
  const resolveSnappedPoint = (
    rawGrid: [number, number],
    anchor: [number, number] | null,
    isShift: boolean
  ): [number, number] => {
    if (isShift && anchor) {
      const angled = snapAngle45(anchor, rawGrid);
      // Direct pin-snap override if the angled endpoint passes within 10px of a valid pin/hole
      const pinHit = findNearestTerminal(angled[0], angled[1]);
      if (pinHit && Math.hypot(pinHit.wx - angled[0], pinHit.wy - angled[1]) <= 10 / P) {
        return [pinHit.wx, pinHit.wy];
      }
      return angled;
    }
    const near = findNearestTerminal(rawGrid[0], rawGrid[1]);
    return near ? [near.wx, near.wy] : rawGrid;
  };

  const handleBgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (readOnly) return;
    const target = e.target as SVGElement;
    if (target.dataset.role === 'pin') return;

    const g = clientToGrid(e.clientX, e.clientY);

    if (toolMode === 'annotate' && onAddAnnotation) {
      const [gx, gy] = snapGrid(g);
      const text = window.prompt('Annotation label:', 'Signal node');
      if (text?.trim()) onAddAnnotation(gx, gy, text.trim());
      return;
    }

    // Forgiving magnetic snap-circle click: start or finish wire on ANY nearby terminal or breadboard hole
    const near = findNearestTerminal(g[0], g[1]);
    if (wireStart && e.shiftKey) {
      const anchor = getActiveWireAnchor();
      const pt = resolveSnappedPoint(g, anchor, true);
      const directPin = findNearestTerminal(pt[0], pt[1]);
      if (directPin && Math.hypot(directPin.wx - pt[0], directPin.wy - pt[1]) <= 10 / P) {
        handlePinClick(e as unknown as React.MouseEvent, { compId: directPin.compId, pinId: directPin.pinId });
        return;
      }
      setWireBends((prev) => [...prev, pt]);
      return;
    }

    if (near && (wireStart || toolMode === 'wire' || near.compId.startsWith('bb'))) {
      handlePinClick(e as unknown as React.MouseEvent, { compId: near.compId, pinId: near.pinId });
      return;
    }

    if (wireStart) {
      // Clicking empty canvas adds a nail bend
      const pt = snapGrid(g);
      setWireBends((prev) => [...prev, pt]);
      return;
    }

    onSelectComp?.(null);
    onSelectWire?.(null);
    dragRef.current = { kind: 'pan', startX: e.clientX, startY: e.clientY, origPan: pan };
  };

  // Coalesce pointermove via requestAnimationFrame & cache layout rect to eliminate thrashing
  const rafMoveRef = useRef<number | null>(null);
  const lastMoveRef = useRef<{ clientX: number; clientY: number; shiftKey: boolean } | null>(null);
  const rectCacheRef = useRef<{ rect: DOMRect; ctmInv: DOMMatrix | null } | null>(null);

  useEffect(() => {
    const svg = elRef.current;
    if (!svg) return;
    const invalidate = () => { rectCacheRef.current = null; };
    invalidate();
    const ro = new ResizeObserver(invalidate);
    ro.observe(svg);
    window.addEventListener('scroll', invalidate, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener('scroll', invalidate);
      if (rafMoveRef.current) cancelAnimationFrame(rafMoveRef.current);
    };
  }, [elRef, pan, zoom, vbW, vbH]);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    lastMoveRef.current = { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey };
    if (rafMoveRef.current !== null) return;
    rafMoveRef.current = requestAnimationFrame(() => {
      rafMoveRef.current = null;
      const ev = lastMoveRef.current;
      if (!ev) return;
      const g = clientToGrid(ev.clientX, ev.clientY);
      const container = containerRef.current;
      if (container && (wireStart || dragRef.current?.kind === 'bend')) {
        const cr = container.getBoundingClientRect();
        setCursorScreen({
          x: ev.clientX - cr.left,
          y: ev.clientY - cr.top,
          cw: cr.width,
          ch: cr.height,
        });
      }
      const dr = dragRef.current;
      if (!dr) {
        if (wireStart) setCursorGrid(g);
        if (!readOnly) {
          const nextSnap = findNearestTerminal(g[0], g[1]);
          setSnapTarget((prev) => {
            if (prev?.compId === nextSnap?.compId && prev?.pinId === nextSnap?.pinId) return prev;
            return nextSnap;
          });
        }
        return;
      }
      if (dr.kind === 'pan') {
        const svg = elRef.current;
        if (!svg) return;
        const w = rectCacheRef.current?.rect.width || svg.getBoundingClientRect().width;
        const scale = vbW / Math.max(1, w);
        setPan([
          dr.origPan[0] + (ev.clientX - dr.startX) * scale * zoom,
          dr.origPan[1] + (ev.clientY - dr.startY) * scale * zoom,
        ]);
      } else if (dr.kind === 'comp' && onMoveComp) {
        const nx = Math.round(g[0] - dr.offsetX);
        const ny = Math.round(g[1] - dr.offsetY);
        dr.moved = true;
        onMoveComp(dr.compId, nx, ny);
      } else if (dr.kind === 'bend' && onUpdateWireBends) {
        const wire = wires.find((w) => w.id === dr.wireId);
        if (wire) {
          const pt = resolveSnappedPoint(g, dr.anchor, ev.shiftKey);
          const nextBends = wire.bends.map((b, idx) => (idx === dr.bendIdx ? pt : b));
          onUpdateWireBends(wire.id, nextBends);
        }
      }
    });
  };

  const handlePointerUp = () => {
    if ((dragRef.current?.kind === 'comp' && dragRef.current.moved) || dragRef.current?.kind === 'bend') {
      onCommitMove?.();
    }
    dragRef.current = null;
  };

  // Attach non-passive wheel listener so preventDefault() never triggers Chrome passive listener error
  useEffect(() => {
    const svg = elRef.current;
    if (!svg || readOnly) return;
    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      setZoom((z) => Math.max(0.4, Math.min(3.5, z * factor)));
    };
    svg.addEventListener('wheel', onWheelNative, { passive: false });
    return () => svg.removeEventListener('wheel', onWheelNative);
  }, [elRef, readOnly]);

  const handlePinClick = (e: React.MouseEvent, ep: WireEndpoint) => {
    e.stopPropagation();
    if (readOnly) return;
    if (!wireStart) {
      setWireStart(ep);
      setWireBends([]);
    } else if (wireStart.compId === ep.compId && wireStart.pinId === ep.pinId) {
      setWireStart(null);
      setWireBends([]);
    } else {
      onAddWire?.(wireStart, ep, wireBends);
      setWireStart(null);
      setWireBends([]);
    }
  };

  // Sort layering strictly: Breadboards (0) -> Regular Components (1) -> Junction Nodes (rendered ON TOP of wires!)
  const sortedComps = useMemo(() => {
    return components
      .filter((c) => c.type !== 'junction')
      .sort((a, b) => {
        const ab = a.type.startsWith('breadboard_') ? 0 : 1;
        const bb = b.type.startsWith('breadboard_') ? 0 : 1;
        return ab - bb;
      });
  }, [components]);
  const junctionComps = useMemo(() => components.filter((c) => c.type === 'junction'), [components]);

  const renderComponent = (c: CircuitComponent) => {
    const reading = simSnapshot?.components?.[c.id];
    const isSel = c.id === selectedId;
    const tx = c.x * P;
    const ty = c.y * P;

    const startCompDrag = (e: React.PointerEvent) => {
      e.stopPropagation();
      if (readOnly) return;
      onSelectComp?.(c.id);
      if (wireStart) return;
      const g = clientToGrid(e.clientX, e.clientY);
      dragRef.current = {
        kind: 'comp',
        compId: c.id,
        offsetX: g[0] - c.x,
        offsetY: g[1] - c.y,
        moved: false,
      };
    };

    // ==================== BREADBOARD ====================
    if (c.type.startsWith('breadboard_')) {
      const cols = getBreadboardCols(c.type);
      const is170 = c.type === 'breadboard_170';
      const bodyW = (cols + 3) * P;
      const bodyH = is170 ? 18 * P : 20 * P;
      const holes = getCachedBreadboardHoles(c.type);
      const bg = String(c.props.color ?? '#f2f0ea');
      const isDark = bg === '#22252e';

      return (
        <g
          key={c.id}
          transform={`translate(${tx},${ty}) rotate(${c.rotation})`}
          onPointerEnter={(e) => onHoverComp?.(c.id, { x: e.clientX, y: e.clientY })}
          onPointerMove={(e) => onHoverComp?.(c.id, { x: e.clientX, y: e.clientY })}
          onPointerLeave={() => onHoverComp?.(null)}
        >
          <rect x={3} y={6} width={bodyW} height={bodyH} rx={10} fill="rgba(0,0,0,0.34)" pointerEvents="none" />
          <rect
            x={0}
            y={0}
            width={bodyW}
            height={bodyH}
            rx={10}
            fill={bg}
            stroke={isSel ? '#b78aff' : isDark ? '#3a3f4e' : '#d5d1c7'}
            strokeWidth={isSel ? 2.5 : 1.5}
            onPointerDown={startCompDrag}
            style={{ cursor: readOnly ? 'default' : 'grab' }}
          />
          {/* Central IC ravine */}
          <rect x={1.2 * P} y={8.7 * P} width={(cols + 0.6) * P} height={1.6 * P} rx={2} fill={isDark ? '#171920' : '#e3dfd6'} pointerEvents="none" />
          {/* Power rail stripes */}
          <line x1={2 * P} y1={0.45 * P} x2={(cols + 1) * P} y2={0.45 * P} stroke="#dc2626" strokeWidth={1.6} pointerEvents="none" />
          <line x1={2 * P} y1={2.6 * P} x2={(cols + 1) * P} y2={2.6 * P} stroke="#2563eb" strokeWidth={1.6} pointerEvents="none" />
          <line x1={2 * P} y1={16.45 * P} x2={(cols + 1) * P} y2={16.45 * P} stroke="#dc2626" strokeWidth={1.6} pointerEvents="none" />
          <line x1={2 * P} y1={18.6 * P} x2={(cols + 1) * P} y2={18.6 * P} stroke="#2563eb" strokeWidth={1.6} pointerEvents="none" />
          {/* +/- labels */}
          <text x={1.0 * P} y={1.0 * P + 4} fontSize={12} fontWeight={700} fill="#dc2626" textAnchor="middle" pointerEvents="none">+</text>
          <text x={1.0 * P} y={2.0 * P + 4} fontSize={12} fontWeight={700} fill="#2563eb" textAnchor="middle" pointerEvents="none">−</text>
          <text x={1.0 * P} y={17.0 * P + 4} fontSize={12} fontWeight={700} fill="#dc2626" textAnchor="middle" pointerEvents="none">+</text>
          <text x={1.0 * P} y={18.0 * P + 4} fontSize={12} fontWeight={700} fill="#2563eb" textAnchor="middle" pointerEvents="none">−</text>
          {/* Row letters */}
          {(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] as const).map((r) => (
            <text
              key={r}
              x={1.0 * P}
              y={BREADBOARD_ROW_Y[r] * P + 3.5}
              fontSize={9}
              fontFamily="JetBrains Mono, monospace"
              fill={isDark ? '#8b90a0' : '#4a4a52'}
              textAnchor="middle"
              pointerEvents="none"
            >
              {r}
            </text>
          ))}
          {/* Column numbers */}
          {Array.from({ length: cols }, (_, i) => i + 1)
            .filter((n) => n === 1 || (n - 1) % 5 === 0)
            .map((n) => (
              <text
                key={n}
                x={(n + 1) * P}
                y={3.38 * P}
                fontSize={8}
                fontFamily="JetBrains Mono, monospace"
                fill={isDark ? '#8b90a0' : '#555560'}
                textAnchor="middle"
                pointerEvents="none"
              >
                {n}
              </text>
            ))}
          {/* All 400 / 830 breadboard holes rendered as ONE single SVG path for 60 FPS */}
          <path
            d={getBreadboardHolesPath(c.type)}
            fill="#18181b"
            stroke="#78716c"
            strokeWidth={0.45}
            pointerEvents="none"
          />
          {/* Highlight active wire start hole if on this breadboard */}
          {wireStart?.compId === c.id && (() => {
            const wh = holes.find((h) => h.pinId === wireStart.pinId);
            if (!wh) return null;
            return (
              <rect
                x={wh.dx * P - 4}
                y={wh.dy * P - 4}
                width={8}
                height={8}
                rx={1.5}
                fill="#b78aff"
                stroke="#fff"
                strokeWidth={1.2}
                pointerEvents="none"
              />
            );
          })()}
          {/* Single lightweight magnetic hit-surface for breadboard holes (cursor switches default <-> crosshair!) */}
          {!readOnly && (
            <rect
              data-role="pin"
              x={0}
              y={0}
              width={bodyW}
              height={bodyH}
              fill="transparent"
              style={{ cursor: wireStart || toolMode === 'wire' || snapTarget ? 'crosshair' : 'default' }}
              onPointerDown={(ev) => {
                setWireCtx(null);
                const [gx, gy] = clientToGrid(ev.clientX, ev.clientY);
                const near = findNearestTerminal(gx, gy);
                if (near && (near.compId === c.id || wireStart || toolMode === 'wire')) {
                  ev.stopPropagation();
                  handlePinClick(ev as unknown as React.MouseEvent, { compId: near.compId, pinId: near.pinId });
                } else {
                  startCompDrag(ev);
                }
              }}
            />
          )}
        </g>
      );
    }

    // ==================== WIRE JUNCTION NODE (6px solid solder dot!) ====================
    if (c.type === 'junction') {
      const jColor = String(c.props.color ?? '#b78aff');
      const isStart = wireStart?.compId === c.id && wireStart?.pinId === 'j';
      return (
        <g key={c.id} transform={`translate(${tx},${ty})`}>
          {!readOnly && (
            <circle
              data-role="pin"
              cx={0}
              cy={0}
              r={9.5}
              fill="transparent"
              style={{ cursor: 'crosshair' }}
              onClick={(ev) => handlePinClick(ev, { compId: c.id, pinId: 'j' })}
            />
          )}
          <circle
            cx={0}
            cy={0}
            r={isStart ? 4.4 : 3.2}
            fill={jColor}
            stroke={isStart || isSel ? '#ffffff' : '#0b0c10'}
            strokeWidth={isStart ? 1.4 : 0.9}
            pointerEvents="none"
          />
        </g>
      );
    }

    const def = COMP_MAP[c.type];
    const renderPins = () =>
      (def?.pins ?? []).map((p) => {
        const px = p.dx * P;
        const py = p.dy * P;
        const isStart = wireStart?.compId === c.id && wireStart?.pinId === p.id;
        return (
          <g key={p.id}>
            {/* Generous invisible hit circle: cursor switches cleanly to crosshair */}
            {!readOnly && (
              <circle
                data-role="pin"
                cx={px}
                cy={py}
                r={9.5}
                fill="transparent"
                style={{ cursor: 'crosshair' }}
                onClick={(ev) => handlePinClick(ev, { compId: c.id, pinId: p.id })}
              />
            )}
            <circle
              cx={px}
              cy={py}
              r={isStart ? 4.8 : 3.6}
              fill={isStart ? '#b78aff' : '#e2e8f0'}
              stroke={isStart ? '#ffffff' : '#0f172a'}
              strokeWidth={1.2}
              pointerEvents="none"
            />
          </g>
        );
      });

    let body: React.ReactNode = null;

    if (c.type === 'bench_psu') {
      const on = c.props.enabled !== false;
      const v = on ? Number(c.props.voltage ?? 5) : 0;
      const ma = Math.round(Math.abs((reading?.current ?? 0) * 1000));
      body = (
        <g>
        <rect x={2} y={5} width={7 * P} height={5 * P} rx={8} fill="rgba(0,0,0,0.32)" pointerEvents="none" />
          <rect x={0} y={0} width={7 * P} height={5 * P} rx={8} fill="#252831" stroke="#3f4354" strokeWidth={1.5} />
          <rect x={9} y={10} width={52} height={22} rx={3} fill="#0c0e12" stroke="#323644" />
          <text x={56} y={25} fontSize={12} fontFamily="JetBrains Mono, monospace" fontWeight={700} fill={on ? '#ff4d5e' : '#4a2328'} textAnchor="end">{v.toFixed(1)}V</text>
          <rect x={9} y={36} width={52} height={20} rx={3} fill="#0c0e12" stroke="#323644" />
          <text x={56} y={50} fontSize={11} fontFamily="JetBrains Mono, monospace" fontWeight={700} fill={on ? '#4ade80' : '#1b3a28'} textAnchor="end">{ma}mA</text>
          <text x={94} y={29} fontSize={8} fontFamily="Inter, sans-serif" fontWeight={600} fill="#9ca3af" textAnchor="middle">BENCH PSU</text>
          <circle cx={82} cy={47} r={8.5} fill="#363a47" stroke="#52576a" />
          <line x1={82} y1={47} x2={82} y2={40} stroke="#c8cbd4" strokeWidth={1.5} />
          <circle cx={106} cy={47} r={8.5} fill="#363a47" stroke="#52576a" />
          <line x1={106} y1={47} x2={111} y2={42} stroke="#c8cbd4" strokeWidth={1.5} />
          <circle cx={18} cy={72} r={5} fill={on ? '#22c55e' : '#1f2937'} />
          <circle cx={2 * P} cy={5 * P} r={6} fill="#18181b" stroke="#9ca3af" strokeWidth={1.5} />
          <circle cx={4 * P} cy={5 * P} r={6} fill="#dc2626" stroke="#fca5a5" strokeWidth={1.2} />
        </g>
      );
    } else if (c.type === 'resistor') {
      const [b1, b2, b3, b4] = resistorBands(Number(c.props.resistance ?? 1000));
      body = (
        <g>
          <line x1={0} y1={0} x2={4 * P} y2={0} stroke="#9ca3af" strokeWidth={2.4} />
          <rect x={16} y={-7.5} width={4 * P - 32} height={15} rx={6} fill={reading?.burned ? '#3d332c' : '#e4c78d'} stroke="#a68a54" strokeWidth={1} />
          <rect x={23} y={-7} width={4.2} height={14} fill={b1} />
          <rect x={31} y={-7} width={4.2} height={14} fill={b2} />
          <rect x={39} y={-7} width={4.2} height={14} fill={b3} />
          <rect x={49} y={-7} width={3.6} height={14} fill={b4} />
        </g>
      );
    } else if (c.type === 'potentiometer') {
      const pos = Number(c.props.position ?? 0.5);
      const ang = (pos - 0.5) * 240;
      body = (
        <g>
          <rect x={-3} y={-2} width={2.3 * P} height={2.3 * P} rx={4} fill="#1d4ed8" stroke="#60a5fa" strokeWidth={1.2} />
          <circle cx={P} cy={P} r={13} fill="#e5e7eb" stroke="#9ca3af" />
          <g transform={`translate(${P},${P}) rotate(${ang})`}>
            <rect x={-2} y={-10} width={4} height={20} rx={1} fill="#1f2937" />
          </g>
        </g>
      );
    } else if (c.type === 'cap_ceramic') {
      body = (
        <g>
          <circle cx={P} cy={P} r={15} fill="#c26b17" stroke="#f59e0b" strokeWidth={1.2} />
          <text x={P} y={P + 3.5} fontSize={9} fontWeight={700} fill="#1f1407" textAnchor="middle">{String(c.props.code ?? '105')}</text>
        </g>
      );
    } else if (c.type === 'cap_electro') {
      body = (
        <g>
          <circle cx={P} cy={P} r={16} fill="#1e2436" stroke="#475569" strokeWidth={1.5} />
          <circle cx={P} cy={P} r={12.5} fill="#94a3b8" />
          <line x1={P - 8} y1={P} x2={P + 8} y2={P} stroke="#475569" strokeWidth={1.4} />
          <line x1={P} y1={P - 8} x2={P} y2={P + 8} stroke="#475569" strokeWidth={1.4} />
          <path d={`M ${P + 11} ${P - 9} A 15 15 0 0 1 ${P + 11} ${P + 9}`} fill="none" stroke="#e2e8f0" strokeWidth={4} />
        </g>
      );
    } else if (c.type === 'led') {
      const hex = String(c.props.color ?? '#22c55e');
      const br = reading?.brightness ?? 0;
      body = (
        <g>
          {br > 0.04 && !reading?.burned && (
            <circle cx={P * 0.5} cy={P} r={18 + br * 12} fill={hex} opacity={br * 0.35} pointerEvents="none" />
          )}
          <circle
            cx={P * 0.5}
            cy={P}
            r={11.5}
            fill={reading?.burned ? '#2b2424' : hex}
            opacity={0.35 + br * 0.65}
            stroke={reading?.burned ? '#ef4444' : hex}
            strokeWidth={1.8}
          />
          <circle cx={P * 0.5 - 3} cy={P - 3} r={3.2} fill="#fff" opacity={0.45} />
        </g>
      );
    } else if (c.type === 'diode') {
      body = (
        <g>
          <line x1={0} y1={0} x2={3 * P} y2={0} stroke="#9ca3af" strokeWidth={2.2} />
          <rect x={12} y={-6} width={3 * P - 24} height={12} rx={2} fill="#18181b" stroke="#52525b" />
          <rect x={3 * P - 20} y={-6} width={4} height={12} fill="#d4d4d8" />
        </g>
      );
    } else if (['ne555', 'sn74ls161', 'lm358', 'lm324', 'ua741', 'tl071', 'tl072', 'tl074', 'ne5532', 'op07', 'mcp6002', 'lm301', 'lm833', 'lm339', 'lm311', 'lm393', 'lm386', 'logic_nand', 'logic_not', 'l293d'].includes(c.type)) {
      const cols = Math.max(4, def?.width ?? 4);
      const w = (cols - 0.15) * P;
      const txt = def?.shortName ?? c.type.toUpperCase();
      body = (
        <g>
          {Array.from({ length: cols }, (_, i) => (
            <g key={i}>
              <rect x={i * P - 2} y={-2} width={4} height={7} fill="#cbd5e1" />
              <rect x={i * P - 2} y={3 * P - 5} width={4} height={7} fill="#cbd5e1" />
            </g>
          ))}
          <rect x={-4} y={4} width={w} height={3 * P - 8} rx={3} fill="#1c1d24" stroke="#474a59" strokeWidth={1.2} />
          <path d={`M -4 ${1.5 * P - 6} A 6 6 0 0 1 -4 ${1.5 * P + 6}`} fill="#323542" />
          <text x={(cols - 1) * P * 0.5} y={1.5 * P + 4} fontSize={cols >= 7 ? 11 : 10} fontFamily="JetBrains Mono, monospace" fontWeight={600} fill="#e5e7eb" textAnchor="middle">
            {txt}
          </text>
        </g>
      );
    } else if (c.type === 'push_button') {
      const pressed = Boolean(c.runtime?.pressed ?? c.props.pressed);
      body = (
        <g
          onPointerDown={(ev) => {
            ev.stopPropagation();
            if (!readOnly && ev.button === 0 && toolMode === 'select') {
              onInteractComp?.(c.id, true);
              onSelectComp?.(c.id);
            }
          }}
          onPointerUp={() => onInteractComp?.(c.id, false)}
          onPointerLeave={() => { if (pressed) onInteractComp?.(c.id, false); }}
          style={{ cursor: 'pointer' }}
        >
          <rect x={-2} y={-2} width={2 * P + 4} height={2 * P + 4} rx={4} fill="#cbd5e1" stroke="#475569" strokeWidth={1.4} />
          <circle cx={P} cy={P} r={pressed ? 11 : 12.5} fill={pressed ? '#b78aff' : '#1f2937'} stroke="#374151" strokeWidth={1.5} />
          <circle cx={3} cy={3} r={2} fill="#475569" />
          <circle cx={2 * P - 3} cy={3} r={2} fill="#475569" />
          <circle cx={3} cy={2 * P - 3} r={2} fill="#475569" />
          <circle cx={2 * P - 3} cy={2 * P - 3} r={2} fill="#475569" />
        </g>
      );
    } else if (c.type === 'slide_switch') {
      const isB = c.props.state === 'b';
      body = (
        <g
          onClick={(ev) => {
            ev.stopPropagation();
            onInteractComp?.(c.id);
            onSelectComp?.(c.id);
          }}
          style={{ cursor: 'pointer' }}
        >
          <rect x={-4} y={P - 11} width={2 * P + 8} height={22} rx={3} fill="#d4d4d8" stroke="#52525b" strokeWidth={1.2} />
          <rect x={2} y={P - 6} width={2 * P - 4} height={12} rx={2} fill="#18181b" />
          <rect x={isB ? P + 1 : 4} y={P - 7} width={P - 5} height={14} rx={1.5} fill="#52525b" stroke="#e5e7eb" strokeWidth={0.8} />
        </g>
      );
    } else if (c.type === 'arduino_uno') {
      const d13 = (reading?.pins?.D13?.voltage ?? 0) > 2.2;
      body = (
        <g>
        <rect x={2} y={5} width={12 * P} height={9 * P} rx={8} fill="rgba(0,0,0,0.32)" pointerEvents="none" />
          <rect x={0} y={0} width={12 * P} height={9 * P} rx={8} fill="#0d6e77" stroke="#1897a3" strokeWidth={1.8} />
          <rect x={-10} y={24} width={44} height={34} rx={3} fill="#cbd5e1" stroke="#64748b" />
          <rect x={-8} y={96} width={38} height={28} rx={3} fill="#18181b" stroke="#3f3f46" />
          <rect x={76} y={92} width={96} height={26} rx={2} fill="#14151a" stroke="#52525b" />
          <text x={124} y={109} fontSize={8} fontFamily="JetBrains Mono, monospace" fill="#a1a1aa" textAnchor="middle">ATMEGA328P</text>
          <text x={108} y={50} fontSize={14} fontWeight={800} fill="#f0fdfa" textAnchor="middle">UNO R3</text>
          <circle cx={68} cy={28} r={4.5} fill={d13 ? '#facc15' : '#422006'} stroke="#eab308" />
          <text x={80} y={31} fontSize={8} fill="#f0fdfa">L</text>
        </g>
      );
    } else if (c.type === 'dc_motor') {
      const active = reading?.active;
      body = (
        <g>
          <circle cx={1.5 * P} cy={2 * P} r={24} fill="#cbd5e1" stroke={active ? '#b78aff' : '#64748b'} strokeWidth={2} />
          <circle cx={1.5 * P} cy={2 * P} r={7} fill="#d97706" />
          <text x={1.5 * P} y={2 * P + 18} fontSize={8} fontFamily="JetBrains Mono, monospace" fill="#0f172a" textAnchor="middle" fontWeight={700}>
            {active ? `${Math.round(Math.abs(reading?.rpm ?? 0))} RPM` : 'MOTOR'}
          </text>
        </g>
      );
    } else {
      const w = Math.max(2, def?.width ?? 3) * P;
      const h = Math.max(1.6, def?.height ?? 3) * P;
      const cat = def?.category;
      const fill =
        cat === 'Microcontrollers'
          ? (c.type.startsWith('rpi') ? '#15803d' : c.type.startsWith('stm32') || c.type.startsWith('pico') ? '#1e3a8a' : c.type.startsWith('esp') || c.type === 'd1mini' ? '#181a24' : '#0e6b74')
          : cat === 'Displays'
            ? (c.type === 'lcd1602' ? '#14532d' : '#11141d')
            : cat === 'Drivers'
              ? (c.type === 'l298n' ? '#7f1d1d' : '#1e3a8a')
              : cat === 'Sensor' ? '#172554'
                : c.type === 'relay' ? '#1d4ed8'
                  : cat === 'Stimuli' ? '#312e81'
                    : cat === 'Electromechanical' ? (c.type === 'tt_motor' ? '#a16207' : '#33384a')
                      : '#1e212b';
      const stroke = cat === 'Microcontrollers' ? '#5eead4' : cat === 'Displays' ? '#38bdf8' : '#4b5563';
      const scrFill = c.type === 'oled_1306' ? '#0ea5e9' : c.type === 'matrix8x8' || c.type === 'seg7_4' ? '#dc2626' : '#4ade80';
      body = (
        <g>
          <rect x={2} y={4} width={w} height={h} rx={5} fill="rgba(0,0,0,0.32)" pointerEvents="none" />
          <rect x={0} y={0} width={w} height={h} rx={5} fill={fill} stroke={stroke} strokeWidth={1.3} />
          {cat === 'Microcontrollers' && (
            <>
              <rect x={-4} y={h * 0.22} width={22} height={Math.min(26, h * 0.28)} rx={2} fill="#cbd5e1" stroke="#64748b" />
              <rect x={w * 0.42} y={h * 0.36} width={Math.min(48, w * 0.36)} height={Math.min(28, h * 0.28)} rx={2} fill="#0f1117" stroke="#475569" />
              <circle cx={w * 0.24} cy={h * 0.78} r={3.5} fill="#22c55e" />
            </>
          )}
          {cat === 'Displays' && (
            <rect x={6} y={6} width={w - 12} height={h - 18} rx={3} fill={scrFill} fillOpacity={0.28} stroke={scrFill} strokeWidth={1} />
          )}
          <text x={w / 2} y={h / 2 + 3.5} fontSize={Math.max(8, Math.min(12, w / 6))} fontFamily="JetBrains Mono, monospace" fontWeight={700} fill="#f8fafc" textAnchor="middle">
            {def?.shortName ?? c.type}
          </text>
        </g>
      );
    }

    return (
      <g
        key={c.id}
        transform={`translate(${tx},${ty}) rotate(${c.rotation})`}
        onPointerDown={startCompDrag}
        onPointerEnter={(e) => onHoverComp?.(c.id, { x: e.clientX, y: e.clientY })}
        onPointerMove={(e) => onHoverComp?.(c.id, { x: e.clientX, y: e.clientY })}
        onPointerLeave={() => onHoverComp?.(null)}
        style={{ cursor: readOnly ? 'default' : 'grab' }}
      >
        {hoveredId === c.id && !isSel && (
          <rect
            x={-6}
            y={-6}
            width={Math.max(2, (def?.width ?? 3)) * P + 12}
            height={Math.max(1, (def?.height ?? 2)) * P + 12}
            rx={6}
            fill="rgba(56,189,248,0.09)"
            stroke="#38bdf8"
            strokeWidth={1.6}
            pointerEvents="none"
          />
        )}
        {isSel && (
          <rect
            x={-7}
            y={-7}
            width={Math.max(2, (def?.width ?? 3)) * P + 14}
            height={Math.max(1, (def?.height ?? 2)) * P + 14}
            rx={6}
            fill="rgba(183,138,255,0.08)"
            stroke="#b78aff"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            pointerEvents="none"
          />
        )}
        {body}
        {c.showLabel && (
          <g transform={`translate(${((def?.width ?? 3) * P) / 2}, ${(def?.height ?? 2) * P + 20})`} pointerEvents="none">
            <rect x={-52} y={-9} width={104} height={17} rx={4} fill="rgba(8,9,13,0.92)" stroke="#292b35" />
            <text x={0} y={3} fontSize={8.5} fontWeight={600} fill="#f5f5f7" textAnchor="middle">
              {c.label.slice(0, 20)}
            </text>
          </g>
        )}
        {renderPins()}
      </g>
    );
  };

  return (
    <div ref={containerRef} style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <svg
        ref={elRef}
        viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
        preserveAspectRatio="xMidYMid meet"
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          userSelect: 'none',
          cursor: dragRef.current?.kind === 'pan'
            ? 'grabbing'
            : wireStart || toolMode === 'wire' || snapTarget
              ? 'crosshair'
              : 'default',
        }}
        onPointerDown={(e) => { setWireCtx(null); handleBgPointerDown(e); }}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onKeyDown={(e) => { if (e.key === 'Escape') { setWireStart(null); setWireBends([]); setWireCtx(null); } }}
        tabIndex={0}
      >
        {/* No expensive SVG Gaussian blur filters — zero-cost solid layered shadows used instead */}

        {/* Components */}
        {sortedComps.map(renderComponent)}

        {/* Wires */}
        {wires.map((w) => {
          const fromC = components.find((c) => c.id === w.from.compId);
          const toC = components.find((c) => c.id === w.to.compId);
          if (!fromC || !toC) return null;
          const p1 = getPinWorldPos(fromC, w.from.pinId);
          const p2 = getPinWorldPos(toC, w.to.pinId);
          if (!p1 || !p2) return null;
          const path = computeWirePath(p1, p2, w.bends, { flipBend: w.flipBend, straight: w.straight });
          const d = path.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt[0] * P} ${pt[1] * P}`).join(' ');
          const isSel = w.id === selectedWireId;
          // Midpoint polarity / current direction arrow
          const midSegIdx = Math.floor((path.length - 1) / 2);
          const ma = path[midSegIdx];
          const mb = path[midSegIdx + 1] ?? ma;
          const mx = ((ma[0] + mb[0]) / 2) * P;
          const my = ((ma[1] + mb[1]) / 2) * P;
          const segLenPx = Math.hypot((mb[0] - ma[0]) * P, (mb[1] - ma[1]) * P);
          const arrowAng = (Math.atan2(mb[1] - ma[1], mb[0] - ma[0]) * 180) / Math.PI + (w.reverseArrow ? 180 : 0);
          return (
            <g
              key={w.id}
              onClick={(e) => {
                e.stopPropagation();
                setWireCtx(null);
                if (!readOnly) onSelectWire?.(w.id);
              }}
              onContextMenu={(e) => {
                if (readOnly) return;
                e.preventDefault();
                e.stopPropagation();
                onSelectWire?.(w.id);
                const [gx, gy] = clientToGrid(e.clientX, e.clientY);
                const cr = containerRef.current?.getBoundingClientRect();
                setWireCtx({
                  wireId: w.id,
                  gx,
                  gy,
                  sx: cr ? e.clientX - cr.left : e.clientX,
                  sy: cr ? e.clientY - cr.top : e.clientY,
                });
              }}
              style={{ cursor: readOnly ? 'default' : 'pointer' }}
            >
              <path d={d} fill="none" stroke="transparent" strokeWidth={11} strokeLinejoin="round" />
              <path
                d={d}
                fill="none"
                stroke="#000"
                strokeOpacity={0.5}
                strokeWidth={w.thickness + 1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={d}
                fill="none"
                stroke={isSel ? '#b78aff' : w.color}
                strokeWidth={isSel ? w.thickness + 1.5 : w.thickness + 0.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Subtle direction arrow chevron (only on segments long enough) */}
              {segLenPx > 26 && (
                <g transform={`translate(${mx},${my}) rotate(${arrowAng})`} pointerEvents="none">
                  <path d="M -2.5 -2.6 L 2.5 0 L -2.5 2.6" fill="none" stroke="#ffffff" strokeOpacity={0.68} strokeWidth={1.1} strokeLinecap="round" strokeLinejoin="round" />
                </g>
              )}
              <circle cx={p1[0] * P} cy={p1[1] * P} r={2.3} fill={w.color} stroke="#000" strokeWidth={0.6} />
              <circle cx={p2[0] * P} cy={p2[1] * P} r={2.3} fill={w.color} stroke="#000" strokeWidth={0.6} />
              {/* Draggable nail-bend handles when wire is selected */}
              {!readOnly && isSel && w.bends.map((b, bi) => {
                const prevAnchor = bi === 0 ? p1 : w.bends[bi - 1];
                return (
                  <circle
                    key={bi}
                    cx={b[0] * P}
                    cy={b[1] * P}
                    r={5.2}
                    fill="#111115"
                    stroke="#b78aff"
                    strokeWidth={1.6}
                    style={{ cursor: 'pointer' }}
                    onPointerDown={(ev) => {
                      ev.stopPropagation();
                      dragRef.current = { kind: 'bend', wireId: w.id, bendIdx: bi, anchor: prevAnchor };
                    }}
                  />
                );
              })}
            </g>
          );
        })}

        {/* Hover balls & purple snap rings removed — cursor cleanly switches default <-> crosshair */}

        {/* Active wire preview (supports Shift 45° snap + direct 10px pin-snap override!) */}
        {wireStart && (snapTarget || cursorGrid) && (() => {
          const fc = components.find((c) => c.id === wireStart.compId);
          const sp = fc ? getPinWorldPos(fc, wireStart.pinId) : null;
          if (!sp) return null;
          const anchor = wireBends.length > 0 ? wireBends[wireBends.length - 1] : sp;
          const rawEnd: [number, number] = cursorGrid ?? [snapTarget!.wx, snapTarget!.wy];
          const endPt: [number, number] = shiftHeld
            ? resolveSnappedPoint(rawEnd, anchor, true)
            : (snapTarget ? [snapTarget.wx, snapTarget.wy] : rawEnd);
          const pts = [sp, ...wireBends, endPt];
          const d = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt[0] * P} ${pt[1] * P}`).join(' ');
          return (
            <path
              d={d}
              fill="none"
              stroke={activeWireColor}
              strokeWidth={activeWireThickness + 0.5}
              strokeDasharray="5 4"
              strokeLinecap="round"
              pointerEvents="none"
            />
          );
        })()}

        {/* Annotations */}
        {annotations.map((a) => (
          <g key={a.id} transform={`translate(${a.x * P},${a.y * P})`}>
            <rect x={-4} y={-12} width={a.text.length * 6.8 + 12} height={19} rx={4} fill="rgba(17,19,24,0.9)" stroke="#b78aff" strokeWidth={0.9} />
            <text x={2} y={1} fontSize={10} fontFamily="Inter, sans-serif" fill="#f5f5f7">{a.text}</text>
          </g>
        ))}

        {/* Junction nodes rendered LAST so they always sit cleanly ON TOP of wires & breadboards for effortless clicking! */}
        {junctionComps.map(renderComponent)}
      </svg>

      {/* Live Pin Hover Readout */}
      {snapTarget && (
        <div
          style={{
            position: 'absolute',
            bottom: 12,
            right: 12,
            background: 'rgba(13,14,19,0.92)',
            border: '1px solid #292B35',
            borderRadius: 6,
            padding: '4px 10px',
            fontSize: 11,
            fontFamily: 'var(--mono)',
            color: '#F5F5F7',
            pointerEvents: 'none',
          }}
        >
          {snapTarget.label}
          {snapTarget.v !== undefined && (
            <span style={{ color: '#B78AFF', marginLeft: 8 }}>{fmtV(snapTarget.v)}</span>
          )}
        </div>
      )}

      {/* Viewport-Aware Floating Wire Telemetry HUD (auto-flips left near cols 28–30 & upward near bottom!) */}
      {!readOnly && (wireStart || dragRef.current?.kind === 'bend') && cursorScreen && (() => {
        const anchor = wireStart
          ? getActiveWireAnchor()
          : (dragRef.current?.kind === 'bend' ? dragRef.current.anchor : null);
        if (!anchor) return null;
        const rawEnd: [number, number] = cursorGrid ?? anchor;
        const endPt: [number, number] = shiftHeld
          ? resolveSnappedPoint(rawEnd, anchor, true)
          : (snapTarget ? [snapTarget.wx, snapTarget.wy] : rawEnd);
        const dx = endPt[0] - anchor[0];
        const dy = endPt[1] - anchor[1];
        const mm = Math.hypot(dx, dy) * 2.54;
        const deg = ((Math.round((Math.atan2(dy, dx) * 180) / Math.PI) % 360) + 360) % 360;

        const margin = 12;
        const flipLeft = cursorScreen.x > cursorScreen.cw - 150;
        const flipUp = cursorScreen.y > cursorScreen.ch - 48;
        const estHudW = shiftHeld ? 245 : 190;
        const estHudH = 28;
        const rawLeft = flipLeft ? cursorScreen.x - 14 : cursorScreen.x + 14;
        const rawTop = flipUp ? cursorScreen.y - 14 : cursorScreen.y + 14;
        const left = flipLeft
          ? Math.max(margin + estHudW, Math.min(cursorScreen.cw - margin, rawLeft))
          : Math.max(margin, Math.min(cursorScreen.cw - margin - estHudW, rawLeft));
        const top = flipUp
          ? Math.max(margin + estHudH, Math.min(cursorScreen.ch - margin, rawTop))
          : Math.max(margin, Math.min(cursorScreen.ch - margin - estHudH, rawTop));

        return (
          <div
            style={{
              position: 'absolute',
              left,
              top,
              transform: `translate(${flipLeft ? '-100%' : '0'}, ${flipUp ? '-100%' : '0'})`,
              background: '#111115',
              border: `1px solid ${shiftHeld ? '#B78AFF' : '#292B35'}`,
              borderRadius: 6,
              padding: '4px 9px',
              fontSize: 10.5,
              fontFamily: 'var(--mono)',
              color: '#F5F5F7',
              whiteSpace: 'nowrap',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: '0 8px 20px rgba(0,0,0,0.45)',
              pointerEvents: 'none',
              zIndex: 30,
            }}
          >
            <span style={{ color: '#B78AFF', fontWeight: 600 }}>{mm.toFixed(1)}mm</span>
            <span>{deg}°</span>
            {shiftHeld && (
              <span style={{ background: 'rgba(183,138,255,0.2)', color: '#B78AFF', border: '1px solid rgba(183,138,255,0.45)', borderRadius: 4, padding: '0 4px', fontSize: 9.5, fontWeight: 600 }}>
                45° SNAP
              </span>
            )}
            <span style={{ color: '#9699A5' }}>• click nail • Shift=45°</span>
          </div>
        );
      })()}
      {/* Wire Right-Click Context Menu */}
      {!readOnly && wireCtx && (() => {
        const w = wires.find((x) => x.id === wireCtx.wireId);
        if (!w) return null;
        const cr = containerRef.current?.getBoundingClientRect();
        const menuW = 212;
        const menuH = 210;
        const maxX = cr ? cr.width - menuW - 8 : wireCtx.sx;
        const maxY = cr ? cr.height - menuH - 8 : wireCtx.sy;
        const left = Math.max(8, Math.min(maxX, wireCtx.sx));
        const top = Math.max(8, Math.min(maxY, wireCtx.sy));
        const itemStyle: React.CSSProperties = {
          width: '100%',
          textAlign: 'left',
          padding: '7px 12px',
          fontSize: 12,
          color: '#E5E7F0',
          borderRadius: 5,
          display: 'block',
          background: 'transparent',
          cursor: 'pointer',
        };
        return (
          <div
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              position: 'absolute',
              left,
              top,
              width: menuW,
              background: '#15171F',
              border: '1px solid #292B35',
              borderRadius: 8,
              padding: 5,
              boxShadow: '0 16px 40px rgba(0,0,0,0.65)',
              zIndex: 60,
            }}
          >
            <button
              style={itemStyle}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(183,138,255,0.14)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              onClick={() => { onAddJunction?.(w.id, wireCtx.gx, wireCtx.gy); setWireCtx(null); }}
            >
              + Add junction (intersect)
            </button>
            <button
              style={itemStyle}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(183,138,255,0.14)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              onClick={() => {
                onUpdateWire?.(w.id, { bends: [...w.bends, [wireCtx.gx, wireCtx.gy]], straight: false });
                setWireCtx(null);
              }}
            >
              + Add nail bend
            </button>
            <button
              style={itemStyle}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(183,138,255,0.14)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              onClick={() => {
                onUpdateWire?.(w.id, { flipBend: !w.flipBend, bends: [], straight: false });
                setWireCtx(null);
              }}
            >
              Flip bend direction
            </button>
            <button
              style={itemStyle}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(183,138,255,0.14)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              onClick={() => {
                onUpdateWire?.(w.id, { reverseArrow: !w.reverseArrow });
                setWireCtx(null);
              }}
            >
              Reverse arrow dir
            </button>
            <button
              style={itemStyle}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(183,138,255,0.14)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              onClick={() => {
                onUpdateWire?.(w.id, { bends: [], straight: true });
                setWireCtx(null);
              }}
            >
              Straighten wire
            </button>
            <div style={{ height: 1, background: '#292B35', margin: '4px 6px' }} />
            <button
              style={{ ...itemStyle, color: '#F87171' }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(248,113,113,0.14)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              onClick={() => { onDeleteWire?.(w.id); setWireCtx(null); }}
            >
              Delete wire
            </button>
          </div>
        );
      })()}
    </div>
  );
};

export const Viewport2D = React.memo(Viewport2DInner);
