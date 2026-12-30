import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Code2,
  FolderOpen,
  HelpCircle,
  Maximize2,
  MousePointer2,
  PanelLeftClose,
  Pause,
  Pencil,
  Play,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Save,
  Search,
  Spline,
  Trash2,
  Type,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  CircuitComponent,
  CircuitProject,
  CircuitWire,
  ScopeSample,
  SimSnapshot,
  WIRE_COLORS,
  WireEndpoint,
} from '../types/circuit';
import { CATEGORIES, COMPONENTS, COMP_MAP } from '../data/components';
import { PROJECT_TEMPLATES, createEmptyProject } from '../data/templates';
import { createSimState, solveCircuitStep } from '../sim/mna';
import { compileArduino, createArduinoState, stepArduino } from '../sim/arduino';
import { soundEngine } from '../sim/audio';
import { computeWirePath, fmtV, getPinWorldPos, uid } from '../utils/geometry';
import {
  deleteSavedProject,
  listSavedProjects,
  parseProjectJson,
  saveCurrentProject,
  saveProjectToLibrary,
} from '../utils/projectStorage';
import { Viewport2D } from './Viewport2D';
import { Viewport3D } from './Viewport3D';
import { InspectorPanel } from './InspectorPanel';
import { AnalysisPanel } from './AnalysisPanel';
import { PartIcon } from './PartIcon';

interface SimulatorIDEProps {
  project: CircuitProject;
  onChangeProject: (p: CircuitProject) => void;
  onGoHome: () => void;
  onOpenLearn?: () => void;
  initialViewMode?: '2d' | '3d';
  initialCategory?: string;
}

export const SimulatorIDE: React.FC<SimulatorIDEProps> = ({
  project,
  onChangeProject,
  onGoHome,
  onOpenLearn,
  initialViewMode = '2d',
  initialCategory = 'All',
}) => {
  const [viewMode, setViewMode] = useState<'2d' | '3d'>(initialViewMode);
  const [toolMode, setToolMode] = useState<'select' | 'wire' | 'annotate'>('select');
  const [wireColor, setWireColor] = useState<string>('#b78aff');
  const [wireThickness] = useState<number>(2);
  const [running, setRunning] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [search, setSearch] = useState('');
  const [activeCat, setActiveCat] = useState<string>(initialCategory);
  const [openMenu, setOpenMenu] = useState<'file' | 'edit' | 'view' | null>(null);
  const [showMeter, setShowMeter] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [showHelp, setShowHelp] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showSaved, setShowSaved] = useState(false);
  const [savedProjects, setSavedProjects] = useState<CircuitProject[]>(() => listSavedProjects());
  const [justSaved, setJustSaved] = useState(false);
  const savedTimerRef = useRef<number | null>(null);
  const [bottomTab, setBottomTab] = useState<'analysis' | 'code' | 'assistant'>('analysis');
  const [camReset, setCamReset] = useState(0);
  const [clipboard, setClipboard] = useState<CircuitComponent | null>(null);

  // Undo/Redo history
  const [undoStack, setUndoStack] = useState<CircuitProject[]>([]);
  const [redoStack, setRedoStack] = useState<CircuitProject[]>([]);

  // Simulation runtime refs
  const simStateRef = useRef(createSimState());
  const arduinoRef = useRef(createArduinoState());
  const projRef = useRef(project);
  projRef.current = project;

  const [simSnapshot, setSimSnapshot] = useState<SimSnapshot | null>(null);
  const [samples, setSamples] = useState<ScopeSample[]>([]);
  const [serialLines, setSerialLines] = useState<string[]>([]);
  const [compileErrors, setCompileErrors] = useState<string[]>([]);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);

  // Auto-save active draft to localStorage
  useEffect(() => {
    saveCurrentProject(project);
  }, [project]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  const flashSaved = useCallback(() => {
    setJustSaved(true);
    if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
    savedTimerRef.current = window.setTimeout(() => {
      setJustSaved(false);
      savedTimerRef.current = null;
    }, 1800);
  }, []);

  const handleSaveProject = useCallback(() => {
    const next = saveProjectToLibrary(projRef.current);
    setSavedProjects(next);
    flashSaved();
  }, [flashSaved]);

  const handleSaveAsCopy = useCallback(() => {
    const current = projRef.current;
    const rawName = window.prompt('Save project copy as:', `${current.name} Copy`);
    if (!rawName || !rawName.trim()) return;
    const copy: CircuitProject = {
      ...structuredClone(current),
      id: uid('proj'),
      name: rawName.trim(),
      updatedAt: Date.now(),
    };
    const next = saveProjectToLibrary(copy);
    setSavedProjects(next);
    onChangeProject(copy);
    flashSaved();
  }, [onChangeProject, flashSaved]);

  const handleDeleteSaved = useCallback((id: string) => {
    setSavedProjects(deleteSavedProject(id));
  }, []);

  // Compile Arduino sketch whenever project switches to one with Arduino Uno
  useEffect(() => {
    if (project.components.some((c) => c.type === 'arduino_uno') && !arduinoRef.current.compiled) {
      const st = compileArduino(project.arduinoCode);
      arduinoRef.current = st;
      setSerialLines([...st.serialLines]);
      setCompileErrors([...st.errors]);
    }
  }, [project.id]);

  // Sync Web Audio sound toggle
  useEffect(() => {
    soundEngine.setEnabled(soundOn);
  }, [soundOn]);

  useEffect(() => {
    return () => soundEngine.stopAll();
  }, []);

  // Main real-time MNA simulation loop: deltaTime physics accumulation + 12 Hz DOM throttling (~83ms)
  useEffect(() => {
    if (!running) {
      soundEngine.stopAll();
      return;
    }
    let lastPerf = performance.now();
    const id = window.setInterval(() => {
      if (document.hidden) {
        lastPerf = performance.now();
        return;
      }
      const now = performance.now();
      const elapsedSec = Math.min(0.08, Math.max(0.005, (now - lastPerf) / 1000));
      lastPerf = now;

      const p = projRef.current;
      const subSteps = 4;
      const dt = (elapsedSec * 0.32 * speed) / subSteps;

      let snap: SimSnapshot | null = null;
      for (let i = 0; i < subSteps; i++) {
        // Step Arduino runtime if present
        const uno = p.components.find((c) => c.type === 'arduino_uno');
        if (uno && arduinoRef.current.compiled) {
          const pinVs: Record<string, number> = {};
          const prevReading = simSnapshot?.components?.[uno.id];
          if (prevReading) {
            for (const [pk, pr] of Object.entries(prevReading.pins)) pinVs[pk] = pr.voltage;
          }
          stepArduino(arduinoRef.current, dt, pinVs);
        }
        snap = solveCircuitStep(p.components, p.wires, p.environment, simStateRef.current, dt, arduinoRef.current);
      }
      if (!snap) return;

      // Drive live Web Audio buzzer sound whenever energized
      soundEngine.sync(p.components, snap, true);
      setSimSnapshot(snap);

      const vals: Record<string, number> = {};
      for (const ch of p.scopeChannels) {
        vals[ch.id] = snap.components[ch.target.compId]?.pins?.[ch.target.pinId]?.voltage ?? 0;
      }
      setSamples((prev) => [...prev.slice(-260), { time: snap!.time, values: vals }]);
      if (arduinoRef.current.compiled) {
        setSerialLines([...arduinoRef.current.serialLines]);
      }
    }, 83);
    return () => {
      window.clearInterval(id);
      soundEngine.stopAll();
    };
  }, [running, speed]);

  const pushHistory = useCallback((prev: CircuitProject) => {
    setUndoStack((s) => [...s.slice(-29), prev]);
    setRedoStack([]);
  }, []);

  const commitChange = useCallback((updater: (p: CircuitProject) => CircuitProject) => {
    pushHistory(projRef.current);
    onChangeProject(updater(projRef.current));
  }, [onChangeProject, pushHistory]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, projRef.current]);
    onChangeProject(prev);
  }, [undoStack, onChangeProject]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, projRef.current]);
    onChangeProject(next);
  }, [redoStack, onChangeProject]);

  const handleResetSim = () => {
    simStateRef.current = createSimState();
    setSamples([]);
    if (project.components.some((c) => c.type === 'arduino_uno')) {
      const st = compileArduino(project.arduinoCode);
      arduinoRef.current = st;
      setSerialLines([...st.serialLines]);
      setCompileErrors([...st.errors]);
    }
  };

  const handleAddComponent = (type: string) => {
    const def = COMP_MAP[type];
    if (!def) return;
    // Always spawn inside the stable locked workspace view, gently staggered so parts never stack or jump canvas!
    const existing = project.components.filter((c) => c.type !== 'junction');
    const col = existing.length % 4;
    const row = Math.floor(existing.length / 4) % 4;
    const isBB = type.startsWith('breadboard_');
    const spawnX = isBB ? 4 : Math.round(8 + col * 8);
    const spawnY = isBB ? 6 : Math.round(4 + row * 6);
    const newComp: CircuitComponent = {
      id: uid(type.split('_')[0]),
      type,
      label: def.name,
      x: spawnX,
      y: spawnY,
      rotation: 0,
      props: { ...def.defaultProps },
    };
    commitChange((p) => ({ ...p, components: [...p.components, newComp] }));
    setSelectedId(newComp.id);
    setSelectedWireId(null);
  };

  const handleUpdateComp = (id: string, patch: Partial<CircuitComponent>) => {
    onChangeProject({
      ...project,
      components: project.components.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const handleUpdateCompProp = (id: string, key: string, value: string | number | boolean) => {
    commitChange((p) => ({
      ...p,
      components: p.components.map((c) =>
        c.id === id ? { ...c, props: { ...c.props, [key]: value } } : c
      ),
    }));
  };

  const handleRotateComp = (id: string) => {
    commitChange((p) => ({
      ...p,
      components: p.components.map((c) => (c.id === id ? { ...c, rotation: (c.rotation + 90) % 360 } : c)),
    }));
  };

  const handleDuplicateComp = (id: string) => {
    const src = project.components.find((c) => c.id === id);
    if (!src) return;
    const copy: CircuitComponent = { ...src, id: uid(src.type.split('_')[0]), x: src.x + 2, y: src.y + 2, props: { ...src.props } };
    commitChange((p) => ({ ...p, components: [...p.components, copy] }));
    setSelectedId(copy.id);
  };

  const handleDeleteComp = (id: string) => {
    commitChange((p) => ({
      ...p,
      components: p.components.filter((c) => c.id !== id),
      wires: p.wires.filter((w) => w.from.compId !== id && w.to.compId !== id),
    }));
    if (selectedId === id) setSelectedId(null);
  };

  const handleMoveComp = (id: string, x: number, y: number) => {
    onChangeProject({
      ...project,
      components: project.components.map((c) => (c.id === id && !c.locked ? { ...c, x, y } : c)),
    });
  };

  const wireColorIdxRef = useRef(0);
  const handleAddWire = (from: WireEndpoint, to: WireEndpoint, bends: [number, number][]) => {
    const isGndPin = (ep: WireEndpoint) => {
      const p = ep.pinId.toLowerCase();
      return p === 'gnd' || p === 'neg' || p.startsWith('tn_') || p.startsWith('bn_') || p === 'p1';
    };
    const AUTO_WIRE_PALETTE = [
      '#ef4444', '#f59e0b', '#eab308', '#22c55e', '#06b6d4',
      '#3b82f6', '#8b5cf6', '#b78aff', '#ec4899', '#f97316',
      '#14b8a6', '#84cc16', '#f43f5e', '#a855f7',
    ];
    let col: string;
    if (isGndPin(from) || isGndPin(to)) {
      col = '#1f2937'; // ground wires stay black
    } else {
      col = AUTO_WIRE_PALETTE[wireColorIdxRef.current % AUTO_WIRE_PALETTE.length];
      wireColorIdxRef.current++;
    }
    setWireColor(col);
    const w: CircuitWire = { id: uid('w'), from, to, color: col, thickness: wireThickness, bends };
    commitChange((p) => ({ ...p, wires: [...p.wires, w] }));
    setSelectedWireId(w.id);
  };

  const handleUpdateWire = (id: string, patch: Partial<CircuitWire>) => {
    commitChange((p) => ({ ...p, wires: p.wires.map((w) => (w.id === id ? { ...w, ...patch } : w)) }));
  };

  const handleDeleteWire = (id: string) => {
    commitChange((p) => {
      const nextWires = p.wires.filter((w) => w.id !== id);
      // Clean up any orphaned junction node that no longer has any connected wires
      const usedJunctions = new Set<string>();
      for (const w of nextWires) {
        usedJunctions.add(w.from.compId);
        usedJunctions.add(w.to.compId);
      }
      const nextComps = p.components.filter(
        (c) => c.type !== 'junction' || usedJunctions.has(c.id)
      );
      return { ...p, wires: nextWires, components: nextComps };
    });
    if (selectedWireId === id) setSelectedWireId(null);
  };

  const handleAddJunction = (wireId: string, clickX: number, clickY: number) => {
    commitChange((p) => {
      const w = p.wires.find((k) => k.id === wireId);
      if (!w) return p;
      const fromC = p.components.find((c) => c.id === w.from.compId);
      const toC = p.components.find((c) => c.id === w.to.compId);
      const p1 = fromC ? getPinWorldPos(fromC, w.from.pinId) : null;
      const p2 = toC ? getPinWorldPos(toC, w.to.pinId) : null;

      let jx = clickX;
      let jy = clickY;
      let bendsA: [number, number][] = [];
      let bendsB: [number, number][] = [];

      if (p1 && p2) {
        // Compute exact routed polyline and project click onto the closest segment!
        const path = computeWirePath(p1, p2, w.bends, { flipBend: w.flipBend, straight: w.straight });
        let bestSeg = 0;
        let bestD = Infinity;
        let bestX = clickX;
        let bestY = clickY;
        for (let i = 0; i < path.length - 1; i++) {
          const [ax, ay] = path[i];
          const [bx, by] = path[i + 1];
          const dx = bx - ax, dy = by - ay;
          const len2 = dx * dx + dy * dy;
          const t = len2 > 1e-6 ? Math.max(0.05, Math.min(0.95, ((clickX - ax) * dx + (clickY - ay) * dy) / len2)) : 0.5;
          const px = ax + t * dx;
          const py = ay + t * dy;
          const d = Math.hypot(clickX - px, clickY - py);
          if (d < bestD) {
            bestD = d;
            bestSeg = i;
            bestX = px;
            bestY = py;
          }
        }
        jx = Math.round(bestX * 4) / 4;
        jy = Math.round(bestY * 4) / 4;
        // Preserve exact existing bend vertices on BOTH sides of the split so wire never jumps!
        bendsA = path.slice(1, bestSeg + 1).filter((q) => Math.hypot(q[0] - jx, q[1] - jy) > 0.15);
        bendsB = path.slice(bestSeg + 1, path.length - 1).filter((q) => Math.hypot(q[0] - jx, q[1] - jy) > 0.15);
      }

      const jId = uid('junc');
      const jComp: CircuitComponent = {
        id: jId,
        type: 'junction',
        label: 'Junction',
        x: jx,
        y: jy,
        rotation: 0,
        props: { color: w.color },
      };
      const wA: CircuitWire = {
        id: uid('w'),
        from: w.from,
        to: { compId: jId, pinId: 'j' },
        color: w.color,
        thickness: w.thickness,
        bends: bendsA,
        reverseArrow: w.reverseArrow,
        straight: bendsA.length === 0,
      };
      const wB: CircuitWire = {
        id: uid('w'),
        from: { compId: jId, pinId: 'j' },
        to: w.to,
        color: w.color,
        thickness: w.thickness,
        bends: bendsB,
        reverseArrow: w.reverseArrow,
        straight: bendsB.length === 0,
      };
      return {
        ...p,
        components: [...p.components, jComp],
        wires: [...p.wires.filter((k) => k.id !== wireId), wA, wB],
      };
    });
  };

  const handleInteractComp = (id: string, pressed?: boolean) => {
    onChangeProject({
      ...project,
      components: project.components.map((c) => {
        if (c.id !== id) return c;
        if (c.type === 'slide_switch') return { ...c, props: { ...c.props, state: c.props.state === 'a' ? 'b' : 'a' } };
        if (c.type === 'push_button') return { ...c, runtime: { ...c.runtime, pressed: pressed !== undefined ? pressed : !(c.runtime?.pressed) } };
        return c;
      }),
    });
  };

  // Export helpers
  const downloadFile = (name: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    URL.revokeObjectURL(url);
  };

  const exportJson = () => downloadFile(`${project.name.replace(/\s+/g, '_')}.tricard.json`, JSON.stringify(project, null, 2), 'application/json');
  const exportIno = () => downloadFile(`${project.name.replace(/\s+/g, '_')}.ino`, project.arduinoCode, 'text/plain');
  const exportSvg = () => {
    if (!svgRef.current) return;
    const str = new XMLSerializer().serializeToString(svgRef.current);
    downloadFile(`${project.name.replace(/\s+/g, '_')}.svg`, str, 'image/svg+xml');
  };
  const exportPng = () => {
    if (!svgRef.current) {
      alert('Switch to 2D view to export PNG schematic.');
      return;
    }
    const str = new XMLSerializer().serializeToString(svgRef.current);
    const img = new Image();
    const blob = new Blob([str], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 1600; c.height = 1000;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#0A0B10';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((pb) => {
        if (!pb) return;
        const pu = URL.createObjectURL(pb);
        const a = document.createElement('a');
        a.href = pu; a.download = `${project.name.replace(/\s+/g, '_')}.png`; a.click();
        URL.revokeObjectURL(pu);
      });
    };
    img.src = url;
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveProject();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo(); else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault(); handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectedId) {
        const c = projRef.current.components.find((x) => x.id === selectedId);
        if (c) setClipboard(c);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && clipboard) {
        const copy = { ...clipboard, id: uid(clipboard.type.split('_')[0]), x: clipboard.x + 2, y: clipboard.y + 2 };
        commitChange((p) => ({ ...p, components: [...p.components, copy] }));
        setSelectedId(copy.id);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedId) handleDeleteComp(selectedId);
        else if (selectedWireId) handleDeleteWire(selectedWireId);
      } else if (e.key.toLowerCase() === 'r' && selectedId) {
        handleRotateComp(selectedId);
      } else if (e.key === ' ') {
        e.preventDefault();
        setRunning((r) => !r);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, selectedWireId, clipboard, handleUndo, handleRedo, handleSaveProject]);

  // Filtered component list grouped by category
  const groupedParts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = COMPONENTS.filter((c) => {
      if (activeCat !== 'All' && c.category !== activeCat) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.shortName.toLowerCase().includes(q) ||
        c.type.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
      );
    });
    const groups: { cat: string; items: typeof COMPONENTS }[] = [];
    for (const item of list) {
      let g = groups.find((x) => x.cat === item.category);
      if (!g) { g = { cat: item.category, items: [] }; groups.push(g); }
      g.items.push(item);
    }
    return groups;
  }, [search, activeCat]);

  const selectedComp = project.components.find((c) => c.id === selectedId) ?? null;
  const selectedWire = project.wires.find((w) => w.id === selectedWireId) ?? null;
  const diagErrors = simSnapshot?.diagnostics.filter((d) => d.severity === 'error').length ?? 0;
  const diagWarns = simSnapshot?.diagnostics.filter((d) => d.severity === 'warning').length ?? 0;

  return (
    <div className="ide-shell" ref={shellRef} onClick={() => setOpenMenu(null)}>
      <input
        ref={importRef}
        type="file"
        accept=".json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          f.text().then((txt) => {
            const parsed = parseProjectJson(txt);
            if (parsed) {
              onChangeProject(parsed);
              handleResetSim();
            } else {
              alert('Invalid TRICARD JSON project file.');
            }
          });
        }}
      />

      {/* ==================== TOP BAR (SCREENSHOT 3 & 4 EXACT MATCH) ==================== */}
      <header className="ide-topbar" onClick={(e) => e.stopPropagation()}>
        <div className="ide-top-left">
          <button className="ide-logo-btn" onClick={onGoHome} title="Back to TRICARD Homepage">
            <svg width="14" height="14" viewBox="0 0 16 16">
              <circle cx="8" cy="5" r="2.2" fill="#B78AFF" />
              <circle cx="8" cy="11" r="2.2" fill="#B78AFF" />
            </svg>
          </button>

          {/* File menu */}
          <div className="ide-menu-wrap">
            <button className={`ide-menu-btn ${openMenu === 'file' ? 'open' : ''}`} onClick={() => setOpenMenu(openMenu === 'file' ? null : 'file')}>
              File <ChevronDown size={12} />
            </button>
            {openMenu === 'file' && (
              <div className="ide-dropdown">
                <button onClick={() => { onChangeProject(createEmptyProject()); handleResetSim(); setOpenMenu(null); }}>New Blank Project</button>
                <button onClick={() => { handleSaveProject(); setOpenMenu(null); }}><span>Save Project</span><kbd>Ctrl+S</kbd></button>
                <button onClick={() => { handleSaveAsCopy(); setOpenMenu(null); }}>Save As Copy...</button>
                <button onClick={() => { setSavedProjects(listSavedProjects()); setShowSaved(true); setOpenMenu(null); }}><span>Saved Projects...</span><span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{savedProjects.length}</span></button>
                <button onClick={() => { setShowTemplates(true); setOpenMenu(null); }}>Load Template...</button>
                <button onClick={() => { importRef.current?.click(); setOpenMenu(null); }}>Import JSON...</button>
                <div className="dd-sep" />
                <button onClick={() => { exportJson(); setOpenMenu(null); }}>Export JSON</button>
                <button onClick={() => { exportSvg(); setOpenMenu(null); }}>Export SVG Schematic</button>
                <button onClick={() => { exportPng(); setOpenMenu(null); }}>Export PNG Image</button>
                <button onClick={() => { exportIno(); setOpenMenu(null); }}>Export Arduino (.ino)</button>
                <div className="dd-sep" />
                <button onClick={() => { window.print(); setOpenMenu(null); }}><span>Print Circuit</span><Printer size={12} /></button>
              </div>
            )}
          </div>

          {/* Edit menu */}
          <div className="ide-menu-wrap">
            <button className={`ide-menu-btn ${openMenu === 'edit' ? 'open' : ''}`} onClick={() => setOpenMenu(openMenu === 'edit' ? null : 'edit')}>
              Edit <ChevronDown size={12} />
            </button>
            {openMenu === 'edit' && (
              <div className="ide-dropdown">
                <button onClick={() => { handleUndo(); setOpenMenu(null); }} disabled={!undoStack.length}><span>Undo</span><kbd>Ctrl+Z</kbd></button>
                <button onClick={() => { handleRedo(); setOpenMenu(null); }} disabled={!redoStack.length}><span>Redo</span><kbd>Ctrl+Y</kbd></button>
                <div className="dd-sep" />
                <button onClick={() => { if (selectedId) handleRotateComp(selectedId); setOpenMenu(null); }}><span>Rotate Selected</span><kbd>R</kbd></button>
                <button onClick={() => { if (selectedId) handleDuplicateComp(selectedId); setOpenMenu(null); }}><span>Duplicate</span><kbd>Ctrl+C/V</kbd></button>
                <button onClick={() => { if (selectedId) handleDeleteComp(selectedId); else if (selectedWireId) handleDeleteWire(selectedWireId); setOpenMenu(null); }}><span>Delete Selected</span><kbd>Del</kbd></button>
              </div>
            )}
          </div>

          {/* View menu */}
          <div className="ide-menu-wrap">
            <button className={`ide-menu-btn ${openMenu === 'view' ? 'open' : ''}`} onClick={() => setOpenMenu(openMenu === 'view' ? null : 'view')}>
              View <ChevronDown size={12} />
            </button>
            {openMenu === 'view' && (
              <div className="ide-dropdown">
                <button onClick={() => { setViewMode('2d'); setOpenMenu(null); }}>2D Vector Schematic</button>
                <button onClick={() => { setViewMode('3d'); setOpenMenu(null); }}>3D WebGL Workspace</button>
                <div className="dd-sep" />
                <button onClick={() => { setCamReset((n) => n + 1); setOpenMenu(null); }}>Reset 3D Camera</button>
                <button onClick={() => { setShowMeter((m) => !m); setOpenMenu(null); }}>Toggle Multimeter</button>
                <button onClick={() => { if (!document.fullscreenElement) shellRef.current?.requestFullscreen(); else document.exitFullscreen(); setOpenMenu(null); }}>Toggle Fullscreen</button>
              </div>
            )}
          </div>
          {onOpenLearn && (
            <button
              className="ide-menu-btn"
              onClick={onOpenLearn}
              title="Open Learn from Basic guided course"
              style={{ color: 'var(--accent)' }}
            >
              Learn
            </button>
          )}
        </div>

        {/* Center Editable Title */}
        <div className="ide-top-center">
          <input
            className="ide-title-input"
            value={project.name}
            onChange={(e) => onChangeProject({ ...project, name: e.target.value })}
            aria-label="Project title"
          />
          <span className="local-badge">LOCAL</span>
          <Pencil size={11} color="var(--muted-2)" />
        </div>

        {/* Right Controls */}
        <div className="ide-top-right">
          <span className="sim-clock">t={(simSnapshot?.time ?? 0).toFixed(2)} s</span>
          <span className={`health-pill ${diagErrors > 0 ? 'err' : diagWarns > 0 ? 'warn' : ''}`}>
            <Zap size={11} />
            {diagErrors > 0 ? 'OVERLOAD' : diagWarns > 0 ? 'WARNING' : 'HEALTHY'}
          </span>
          <select className="speed-select" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            <option value={0.25}>SPEED x¼</option>
            <option value={0.5}>SPEED x½</option>
            <option value={1}>SPEED x1</option>
            <option value={2}>SPEED x2</option>
          </select>
          <button className={`btn-pause ${running ? '' : 'paused'}`} onClick={() => setRunning((r) => !r)}>
            {running ? <><Pause size={12} /> Pause</> : <><Play size={12} /> Run</>}
          </button>
          <button
            className={`btn-top-ghost ${justSaved ? 'active' : ''}`}
            onClick={handleSaveProject}
            title="Save project locally (Ctrl+S)"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            {justSaved ? <><Check size={12} /> Saved</> : <><Save size={12} /> Save</>}
          </button>
          <button className="btn-top-ghost" onClick={handleResetSim}>Reset</button>
          <button
            className={`btn-top-ghost ${soundOn ? 'active' : ''}`}
            style={{ padding: '0 8px' }}
            onClick={() => setSoundOn((s) => !s)}
            title={soundOn ? 'Mute buzzer sound' : 'Enable buzzer sound'}
          >
            {soundOn ? <Volume2 size={13} /> : <VolumeX size={13} />}
          </button>
          <button className={`btn-top-ghost ${bottomTab === 'code' ? 'active' : ''}`} onClick={() => setBottomTab('code')}>
            Code
          </button>
          <button className="btn-top-ghost" style={{ padding: '0 7px' }} onClick={() => setShowHelp(true)} title="Shortcuts & Guide">
            <HelpCircle size={13} />
          </button>
        </div>
      </header>

      {/* ==================== MAIN 3-COLUMN WORKSPACE ==================== */}
      <div className="ide-body">
        {/* LEFT SIDEBAR: COMPONENTS TRAY */}
        <aside className={`ide-left ${leftCollapsed ? 'collapsed' : ''}`}>
          {leftCollapsed ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 8 }}>
              <button className="vp-tool-btn" style={{ padding: '0 6px' }} onClick={() => setLeftCollapsed(false)} title="Expand Components">
                <PanelLeftClose size={14} style={{ transform: 'rotate(180deg)' }} />
              </button>
            </div>
          ) : (
            <>
              <div className="left-header">
                <h2>Components <span className="mono" style={{ fontSize: 10.5, color: 'var(--accent)', fontWeight: 500, marginLeft: 4 }}>{COMPONENTS.length}</span></h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    className={`vp-tool-btn ${toolMode === 'annotate' ? 'active' : ''}`}
                    style={{ height: 24, fontSize: 11, padding: '0 7px' }}
                    onClick={() => setToolMode(toolMode === 'annotate' ? 'select' : 'annotate')}
                  >
                    <Type size={11} /> Annotate
                  </button>
                  <button onClick={() => setLeftCollapsed(true)} style={{ color: 'var(--muted)', padding: 4 }} title="Collapse">
                    <PanelLeftClose size={14} />
                  </button>
                </div>
              </div>

              <div className="left-search-wrap">
                <Search size={13} className="left-search-icon" />
                <input
                  className="left-search"
                  placeholder="Search components..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <div className="cat-pills">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    className={`cat-pill ${activeCat === cat ? 'active' : ''}`}
                    onClick={() => setActiveCat(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="part-list">
                {groupedParts.map((g) => (
                  <div key={g.cat}>
                    <div className="part-group-title">{g.cat}</div>
                    {g.items.map((item) => (
                      <button
                        key={item.type}
                        className="part-row"
                        onClick={() => handleAddComponent(item.type)}
                        title={`Click to add ${item.name}`}
                      >
                        <div className="part-icon">
                          <PartIcon icon={item.icon} size={15} />
                        </div>
                        <div className="part-info">
                          <div className="part-name">{item.name}</div>
                          <div className="part-desc">{item.description}</div>
                        </div>
                        <Plus size={14} className="part-add-icon" />
                      </button>
                    ))}
                  </div>
                ))}
              </div>

              <div className="left-footer" style={{ display: 'flex', gap: 6 }}>
                <button className="left-footer-btn" onClick={() => { setSavedProjects(listSavedProjects()); setShowSaved(true); }}>
                  <Save size={13} /> Saved ({savedProjects.length})
                </button>
                <button className="left-footer-btn" onClick={() => setShowTemplates(true)}>
                  <FolderOpen size={13} /> Templates ({PROJECT_TEMPLATES.length})
                </button>
              </div>
            </>
          )}
        </aside>

        {/* CENTER COLUMN: VIEWPORT + BOTTOM ANALYSIS PANEL */}
        <main className="ide-center">
          <div className="ide-viewport">
            {/* Floating Top-Left: 2D / 3D Switch + Tool Mode */}
            <div className="vp-overlay-tl">
              <div className="seg-toggle">
                <button className={viewMode === '2d' ? 'active' : ''} onClick={() => setViewMode('2d')}>2D</button>
                <button className={viewMode === '3d' ? 'active' : ''} onClick={() => setViewMode('3d')}>3D</button>
              </div>
              {viewMode === '2d' && (
                <>
                  <button
                    className={`vp-tool-btn ${toolMode === 'select' ? 'active' : ''}`}
                    onClick={() => setToolMode('select')}
                    title="Select & Drag"
                  >
                    <MousePointer2 size={12} /> Select
                  </button>
                  <button
                    className={`vp-tool-btn ${toolMode === 'wire' ? 'active' : ''}`}
                    onClick={() => setToolMode('wire')}
                    title="Click any pin or hole to draw a wire"
                  >
                    <Spline size={12} /> Wire
                  </button>
                  <div className="wire-palette-bar" title="Active wire color">
                    {WIRE_COLORS.slice(0, 8).map((c) => (
                      <button
                        key={c}
                        className={`wire-swatch ${wireColor === c ? 'active' : ''}`}
                        style={{ background: c }}
                        onClick={() => setWireColor(c)}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Floating Top-Right: Camera & Fullscreen */}
            <div className="vp-overlay-tr">
              {viewMode === '3d' && (
                <button className="vp-tool-btn" onClick={() => setCamReset((n) => n + 1)} title="Reset 3D camera">
                  <RotateCcw size={12} /> Reset View
                </button>
              )}
              <button
                className="vp-tool-btn"
                onClick={() => { if (!document.fullscreenElement) shellRef.current?.requestFullscreen(); else document.exitFullscreen(); }}
                title="Fullscreen"
              >
                <Maximize2 size={12} />
              </button>
            </div>

            {/* Floating Digital Multimeter */}
            {showMeter && (
              <div className="floating-meter">
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--muted)' }}>
                  <span>TRICARD DMM</span>
                  <button onClick={() => setShowMeter(false)} style={{ color: 'var(--muted)' }}>×</button>
                </div>
                <div className="meter-lcd">
                  {selectedComp && simSnapshot?.components?.[selectedComp.id]?.voltageDrop !== undefined
                    ? fmtV(simSnapshot.components[selectedComp.id].voltageDrop!)
                    : fmtV(simSnapshot?.nets?.[1]?.voltage ?? 0)}
                </div>
                <div className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>
                  {selectedComp ? selectedComp.label : 'Primary Rail'}
                </div>
              </div>
            )}

            {/* ACTIVE 2D OR 3D CANVAS */}
            {viewMode === '2d' ? (
              <Viewport2D
                svgRef={svgRef}
                components={project.components}
                wires={project.wires}
                annotations={project.annotations}
                simSnapshot={simSnapshot}
                selectedId={selectedId}
                selectedWireId={selectedWireId}
                toolMode={toolMode}
                activeWireColor={wireColor}
                activeWireThickness={wireThickness}
                onSelectComp={(id) => { setSelectedId(id); if (id) setSelectedWireId(null); }}
                onSelectWire={(id) => { setSelectedWireId(id); if (id) setSelectedId(null); }}
                onMoveComp={handleMoveComp}
                onCommitMove={() => pushHistory(project)}
                onAddWire={handleAddWire}
                onUpdateWireBends={(id, bends) => onChangeProject({
                  ...project,
                  wires: project.wires.map((w) => (w.id === id ? { ...w, bends } : w)),
                })}
                onUpdateWire={handleUpdateWire}
                onDeleteWire={handleDeleteWire}
                onAddJunction={handleAddJunction}
                onAddAnnotation={(x, y, text) => commitChange((p) => ({ ...p, annotations: [...p.annotations, { id: uid('ann'), x, y, text }] }))}
                onInteractComp={handleInteractComp}
              />
            ) : (
              <Viewport3D
                components={project.components}
                wires={project.wires}
                simSnapshot={simSnapshot}
                selectedId={selectedId}
                selectedWireId={selectedWireId}
                cameraResetTrigger={camReset}
                onSelectComp={(id) => { setSelectedId(id); if (id) setSelectedWireId(null); }}
                onSelectWire={(id) => { setSelectedWireId(id); if (id) setSelectedId(null); }}
                onInteractComp={(id) => handleInteractComp(id)}
              />
            )}

            {viewMode === '3d' && (
              <div className="vp-overlay-bl">
                <span className="pill-tag" style={{ background: 'rgba(8,9,13,0.82)' }}>
                  Orbit: Drag · Pan: Right-drag · Zoom: Scroll · Click component to inspect
                </span>
              </div>
            )}
          </div>

          <AnalysisPanel
            components={project.components}
            simSnapshot={simSnapshot}
            samples={samples}
            channels={project.scopeChannels}
            onChangeChannels={(chs) => onChangeProject({ ...project, scopeChannels: chs })}
            running={running}
            onToggleRun={() => setRunning((r) => !r)}
            showMeter={showMeter}
            onToggleMeter={() => setShowMeter((m) => !m)}
            arduinoCode={project.arduinoCode}
            onChangeCode={(code) => onChangeProject({ ...project, arduinoCode: code })}
            onCompileRunCode={() => {
              const st = compileArduino(project.arduinoCode);
              arduinoRef.current = st;
              setSerialLines([...st.serialLines]);
              setCompileErrors([...st.errors]);
            }}
            serialLines={serialLines}
            compileErrors={compileErrors}
            activeTopTab={bottomTab}
            onChangeTopTab={setBottomTab}
          />
        </main>

        {/* RIGHT SIDEBAR: INSPECTOR */}
        <InspectorPanel
          collapsed={rightCollapsed}
          onToggleCollapse={() => setRightCollapsed(!rightCollapsed)}
          selectedComp={selectedComp}
          selectedWire={selectedWire}
          wires={project.wires}
          environment={project.environment}
          onChangeEnv={(env) => onChangeProject({ ...project, environment: env })}
          simSnapshot={simSnapshot}
          onUpdateComp={handleUpdateComp}
          onUpdateCompProp={handleUpdateCompProp}
          onRotateComp={handleRotateComp}
          onDuplicateComp={handleDuplicateComp}
          onDeleteComp={handleDeleteComp}
          onUpdateWire={handleUpdateWire}
          onDeleteWire={handleDeleteWire}
          onSelectComp={(id) => { setSelectedId(id); setSelectedWireId(null); }}
        />
      </div>

      {/* SAVED PROJECTS MODAL */}
      {showSaved && (
        <div className="modal-backdrop" onClick={() => setShowSaved(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ fontWeight: 600, fontSize: 15 }}>Saved Projects (Local Browser)</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  className="btn-top-ghost active"
                  onClick={handleSaveProject}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
                  <Save size={12} /> Save Current
                </button>
                <button onClick={() => setShowSaved(false)} style={{ color: 'var(--muted)', fontSize: 18 }}>×</button>
              </div>
            </div>
            <div className="modal-body">
              {savedProjects.length === 0 ? (
                <div style={{ color: 'var(--muted)', fontSize: 12.5, padding: '18px 0', textAlign: 'center' }}>
                  No saved projects yet. Click <b>Save Current</b> or press <kbd>Ctrl+S</kbd> to save this circuit in your browser.
                </div>
              ) : (
                <div className="card-grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
                  {savedProjects.map((sp) => (
                    <div key={sp.id} className="eng-card" style={{ display: 'flex', flexDirection: 'column', gap: 8, cursor: 'default' }}>
                      <button
                        type="button"
                        onClick={() => {
                          onChangeProject(structuredClone(sp));
                          simStateRef.current = createSimState();
                          setSamples([]);
                          setSelectedId(null);
                          setSelectedWireId(null);
                          setShowSaved(false);
                        }}
                        style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 4, width: '100%' }}
                      >
                        <div className="eng-card-title">{sp.name}</div>
                        <div className="eng-card-desc">
                          {sp.components.length} parts · {sp.wires.length} wires
                        </div>
                      </button>
                      <div className="eng-card-meta" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="pill-tag mono">
                          {new Date(sp.updatedAt).toLocaleString()}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteSaved(sp.id)}
                          title={`Delete ${sp.name}`}
                          style={{ color: 'var(--muted)', padding: 4 }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TEMPLATES MODAL */}
      {showTemplates && (
        <div className="modal-backdrop" onClick={() => setShowTemplates(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ fontWeight: 600, fontSize: 15 }}>Circuit Templates</div>
              <button onClick={() => setShowTemplates(false)} style={{ color: 'var(--muted)', fontSize: 18 }}>×</button>
            </div>
            <div className="modal-body">
              <div className="card-grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 12 }}>
                {PROJECT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    className="eng-card"
                    onClick={() => {
                      onChangeProject(structuredClone(tpl));
                      simStateRef.current = createSimState();
                      setSamples([]);
                      setSelectedId(null);
                      setShowTemplates(false);
                    }}
                  >
                    <div className="eng-card-title">{tpl.name}</div>
                    <div className="eng-card-desc">{tpl.description}</div>
                    <div className="eng-card-meta">
                      <span className="pill-tag accent">{tpl.difficulty}</span>
                      {tpl.tags.map((t) => <span key={t} className="pill-tag">{t}</span>)}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* HELP MODAL */}
      {showHelp && (
        <div className="modal-backdrop" onClick={() => setShowHelp(false)}>
          <div className="modal-box" style={{ width: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ fontWeight: 600, fontSize: 15 }}>TRICARD V4 Shortcuts & Simulation</div>
              <button onClick={() => setShowHelp(false)} style={{ color: 'var(--muted)', fontSize: 18 }}>×</button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12.5 }}>
              {[
                ['Ctrl+S', 'Save project locally'],
                ['Space', 'Pause / Resume simulation'],
                ['R', 'Rotate selected component 90°'],
                ['Del / Backspace', 'Delete selected component or wire'],
                ['Ctrl+Z / Ctrl+Y', 'Undo / Redo'],
                ['Ctrl+C / Ctrl+V', 'Copy / Paste component'],
                ['Click Pin → Pin', 'Start and complete a wire (click canvas to bend)'],
                ['2D | 3D Toggle', 'Switch between vector schematic & WebGL 3D'],
              ].map(([k, v]) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: 6 }}>
                  <span className="pill-tag accent">{k}</span>
                  <span style={{ color: 'var(--text-2)' }}>{v}</span>
                </div>
              ))}
              <div style={{ color: 'var(--muted)', fontSize: 11.5, marginTop: 6 }}>
                <Code2 size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                All hardware models are 100% procedural Three.js 3D & vector SVG — zero component photographs.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
