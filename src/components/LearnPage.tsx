import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Lock,
  Palette,
  RotateCcw,
  Tag,
  Waves,
  Zap,
} from 'lucide-react';
import { CircuitProject, ScopeSample, SimSnapshot } from '../types/circuit';
import { LearnControl } from '../types/learn';
import { LEARN_LEVELS } from '../data/learnLevels';
import { createArduinoBlinkTemplate, ProjectTemplate } from '../data/templates';
import { createSimState, solveCircuitStep } from '../sim/mna';
import {
  createEmptyProgress,
  getHighestUnlockedIndex,
  isLevelUnlocked,
  loadLearnProgress,
  markLevelComplete,
  saveLearnProgress,
} from '../utils/learnProgress';
import { Viewport3D } from './Viewport3D';
import { Viewport2D } from './Viewport2D';
import { ComponentTooltip } from './ComponentTooltip';

interface LearnPageProps {
  onGoHome: () => void;
  onOpenSimulator: (template: ProjectTemplate, mode?: '2d' | '3d') => void;
}

const VALID_LEVEL_IDS = new Set(LEARN_LEVELS.map((l) => l.id));

const MiniScope: React.FC<{ samples: ScopeSample[]; project: CircuitProject }> = React.memo(({ samples, project }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, Math.round(c.clientWidth));
    const h = Math.max(1, Math.round(c.clientHeight));
    const tw = Math.round(w * dpr);
    const th = Math.round(h * dpr);
    if (c.width !== tw || c.height !== th) {
      c.width = tw;
      c.height = th;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#07080B';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    for (let i = 1; i < 4; i++) {
      const y = Math.round((h * i) / 4) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    const vis = samples.slice(-120);
    if (vis.length < 2) return;
    for (const ch of project.scopeChannels) {
      ctx.beginPath();
      ctx.strokeStyle = ch.color;
      ctx.lineWidth = 1.7;
      vis.forEach((s, i) => {
        const x = (i / (vis.length - 1)) * w;
        const v = s.values[ch.id] ?? 0;
        const y = h - 10 - (Math.max(-0.4, Math.min(5.6, v)) / 6.0) * (h - 20);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
  }, [samples, project.scopeChannels]);

  return (
    <div className="learn-scope-box">
      <div className="learn-scope-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <Waves size={12} color="#B78AFF" aria-hidden="true" /> Scope
        </span>
        <div className="learn-scope-legend mono">
          {project.scopeChannels.map((ch) => (
            <span key={ch.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: ch.color }} />
              {ch.label}
            </span>
          ))}
        </div>
      </div>
      <canvas ref={canvasRef} className="learn-scope-canvas" aria-label="Live oscilloscope plot" />
    </div>
  );
});

export const LearnPage: React.FC<LearnPageProps> = ({ onGoHome, onOpenSimulator }) => {
  const tooltipId = useId();
  const initialStateRef = useRef<{ progress: ReturnType<typeof loadLearnProgress>; index: number } | null>(null);
  if (!initialStateRef.current) {
    const loaded = loadLearnProgress(VALID_LEVEL_IDS);
    const highest = getHighestUnlockedIndex(loaded, LEARN_LEVELS);
    const lastIdx = loaded.lastLevelId ? LEARN_LEVELS.findIndex((l) => l.id === loaded.lastLevelId) : -1;
    initialStateRef.current = {
      progress: loaded,
      index: lastIdx >= 0 && lastIdx <= highest ? lastIdx : highest,
    };
  }
  const [progress, setProgress] = useState(initialStateRef.current.progress);
  const [activeIndex, setActiveIndex] = useState(initialStateRef.current.index);
  const focusTimerRef = useRef<number | null>(null);

  const level = LEARN_LEVELS[activeIndex] ?? LEARN_LEVELS[0];
  const [project, setProject] = useState<ProjectTemplate>(() => structuredClone(level.circuit));
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [showFlow, setShowFlow] = useState(true);
  const [showVoltageColors, setShowVoltageColors] = useState(false);
  const [showPolarityBadges, setShowPolarityBadges] = useState(false);
  const [camReset, setCamReset] = useState(0);

  const [hoveredCompId, setHoveredCompId] = useState<string | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [pinnedCompId, setPinnedCompId] = useState<string | null>(null);
  const [focusCompId, setFocusCompId] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);

  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [quizFeedback, setQuizFeedback] = useState<{ correct: boolean; message: string } | null>(null);
  const [announce, setAnnounce] = useState<string>('');

  const [simSnapshot, setSimSnapshot] = useState<SimSnapshot | null>(null);
  const [samples, setSamples] = useState<ScopeSample[]>([]);
  const simStateRef = useRef(createSimState());
  const projRef = useRef(project);
  projRef.current = project;

  const completedSet = useMemo(() => new Set(progress.completedIds), [progress.completedIds]);
  const completedCount = useMemo(
    () => LEARN_LEVELS.filter((l) => completedSet.has(l.id)).length,
    [completedSet]
  );

  useEffect(() => {
    return () => {
      if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    };
  }, []);

  const triggerFocusComp = useCallback((compId: string) => {
    if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    setFocusCompId(compId);
    focusTimerRef.current = window.setTimeout(() => {
      setFocusCompId(null);
      focusTimerRef.current = null;
    }, 50);
  }, []);

  useEffect(() => {
    saveLearnProgress(progress);
  }, [progress]);

  useEffect(() => {
    setProject(structuredClone(level.circuit));
    simStateRef.current = createSimState();
    setSimSnapshot(null);
    setSamples([]);
    setHoveredCompId(null);
    setHoverPos(null);
    setPinnedCompId(null);
    setFocusCompId(null);
    setNotesOpen(false);
    setSelectedOptionId(null);
    setQuizFeedback(null);
    setCamReset((n) => n + 1);
  }, [level.id]);

  useEffect(() => {
    let tick = 0;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      const p = projRef.current;
      let snap: SimSnapshot | null = null;
      const subSteps = level.showScope ? 4 : 2;
      for (let i = 0; i < subSteps; i++) {
        snap = solveCircuitStep(p.components, p.wires, p.environment, simStateRef.current, 0.014);
      }
      if (!snap) return;
      setSimSnapshot(snap);
      tick++;
      if (level.showScope && tick % 1 === 0) {
        const vals: Record<string, number> = {};
        for (const ch of p.scopeChannels) {
          vals[ch.id] = snap.components[ch.target.compId]?.pins?.[ch.target.pinId]?.voltage ?? 0;
        }
        setSamples((prev) => [...prev.slice(-120), { time: snap!.time, values: vals }]);
      }
    }, 90);
    return () => window.clearInterval(id);
  }, [level.id, level.showScope]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinnedCompId(null);
        setHoveredCompId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleSelectLevel = (idx: number) => {
    if (!isLevelUnlocked(idx, completedSet, LEARN_LEVELS)) return;
    setActiveIndex(idx);
    const chosen = LEARN_LEVELS[idx];
    setProgress((prev) => ({ ...prev, lastLevelId: chosen.id }));
    setAnnounce(`Level ${chosen.order}: ${chosen.title}`);
  };

  const handleHoverComp = useCallback((compId: string | null, pos?: { x: number; y: number }) => {
    setHoveredCompId(compId);
    if (pos) setHoverPos(pos);
  }, []);

  const handleSelectComp = useCallback((compId: string | null) => {
    if (!compId) {
      setPinnedCompId(null);
      return;
    }
    setPinnedCompId((prev) => (prev === compId ? null : compId));
  }, []);

  const handleInteractComp = useCallback((compId: string, pressed?: boolean) => {
    setProject((prev) => ({
      ...prev,
      components: prev.components.map((c) => {
        if (c.id !== compId) return c;
        if (c.type === 'slide_switch') {
          return { ...c, props: { ...c.props, state: c.props.state === 'a' ? 'b' : 'a' } };
        }
        if (c.type === 'push_button') {
          const nextPressed = pressed !== undefined ? pressed : !(c.runtime?.pressed ?? c.props.pressed);
          return { ...c, runtime: { ...c.runtime, pressed: nextPressed } };
        }
        return c;
      }),
    }));
  }, []);

  const handleResetCircuit = () => {
    setProject(structuredClone(level.circuit));
    simStateRef.current = createSimState();
    setSamples([]);
    setCamReset((n) => n + 1);
  };

  const handleCheckAnswer = (optId: string) => {
    setSelectedOptionId(optId);
    const isCorrect = optId === level.checkpoint.correctOptionId;
    if (isCorrect) {
      setProgress((prev) => markLevelComplete(prev, level.id));
      const nextLvl = LEARN_LEVELS[activeIndex + 1];
      setQuizFeedback({ correct: true, message: level.checkpoint.explanation });
      setAnnounce(nextLvl ? `Correct! Level ${nextLvl.order} unlocked.` : 'All 8 levels complete!');
    } else {
      setQuizFeedback({ correct: false, message: 'Try again — test the slider or switch.' });
      setAnnounce('Try again.');
    }
  };

  const handleResetProgress = () => {
    const empty = createEmptyProgress();
    setProgress(empty);
    saveLearnProgress(empty);
    setActiveIndex(0);
    setAnnounce('Progress reset.');
  };

  const renderControl = (ctrl: LearnControl) => {
    if (ctrl.kind === 'slider') {
      const target = ctrl.target;
      const val =
        target.scope === 'env'
          ? project.environment[target.envKey]
          : Number(
              project.components.find((c) => c.id === target.compId)?.props[target.propKey] ??
                ctrl.min
            );
      return (
        <div key={ctrl.id} className="learn-ctrl">
          <div className="learn-ctrl-row">
            <label htmlFor={ctrl.id}>{ctrl.label}</label>
            <span className="mono learn-ctrl-val">
              {val} {ctrl.unit}
            </span>
          </div>
          <input
            id={ctrl.id}
            type="range"
            min={ctrl.min}
            max={ctrl.max}
            step={ctrl.step}
            value={val}
            onChange={(e) => {
              const num = Number(e.target.value);
              if (target.scope === 'env') {
                const key = target.envKey;
                setProject((prev) => ({
                  ...prev,
                  environment: { ...prev.environment, [key]: num },
                }));
              } else {
                const { compId, propKey } = target;
                setProject((prev) => ({
                  ...prev,
                  components: prev.components.map((c) => {
                    if (c.id !== compId) return c;
                    const nextLabel =
                      c.type === 'resistor' && propKey === 'resistance' && /\(\d+.*Ω\)/.test(c.label)
                        ? `${c.label.split('(')[0].trim()} (${num}Ω)`
                        : c.type === 'cap_electro' && propKey === 'capacitance' && /\(\d+.*µF\)/.test(c.label)
                        ? `${c.label.split('(')[0].trim()} (${num}µF)`
                        : c.label;
                    return { ...c, label: nextLabel, props: { ...c.props, [propKey]: num } };
                  }),
                }));
              }
            }}
          />
        </div>
      );
    }

    if (ctrl.kind === 'toggle') {
      const comp = project.components.find((c) => c.id === ctrl.compId);
      const isOn = comp?.props.state === 'a';
      return (
        <div key={ctrl.id} className="learn-ctrl-row">
          <span>{ctrl.label}</span>
          <button
            type="button"
            className={`learn-toggle-btn ${isOn ? 'on' : ''}`}
            aria-pressed={isOn}
            onClick={() => handleInteractComp(ctrl.compId)}
          >
            {isOn ? ctrl.onLabel : ctrl.offLabel}
          </button>
        </div>
      );
    }

    return (
      <button
        key={ctrl.id}
        type="button"
        className="learn-momentary-btn"
        onPointerDown={() => handleInteractComp(ctrl.compId, true)}
        onPointerUp={() => handleInteractComp(ctrl.compId, false)}
        onPointerLeave={() => handleInteractComp(ctrl.compId, false)}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') handleInteractComp(ctrl.compId, true);
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' || e.key === 'Enter') handleInteractComp(ctrl.compId, false);
        }}
      >
        <Zap size={12} aria-hidden="true" /> {ctrl.label}
      </button>
    );
  };

  const tooltipCompId = pinnedCompId ?? hoveredCompId;
  const tooltipComp = tooltipCompId ? project.components.find((c) => c.id === tooltipCompId) ?? null : null;
  const isPinned = Boolean(pinnedCompId && tooltipComp);
  const diagErrors = simSnapshot?.diagnostics.filter((d) => d.severity === 'error').length ?? 0;
  const diagWarns = simSnapshot?.diagnostics.filter((d) => d.severity === 'warning').length ?? 0;
  const isCurrentDone = completedSet.has(level.id);
  const nextLevel = LEARN_LEVELS[activeIndex + 1];
  const canGoNext = Boolean(nextLevel && isLevelUnlocked(activeIndex + 1, completedSet, LEARN_LEVELS));

  return (
    <div className="learn-shell">
      <div className="sr-only" aria-live="polite">
        {announce}
      </div>

      {/* Slim Single-Row Header with Duolingo-style Numbered Progress Track */}
      <header className="learn-header">
        <button type="button" className="learn-back-btn" onClick={onGoHome} aria-label="Back to TRICARD Home">
          <ArrowLeft size={14} aria-hidden="true" />
          <span className="brand-mark" style={{ fontSize: 15 }}>
            <span className="brand-tri">tri</span>
            <span className="brand-colon">:</span>
            <span>card</span>
          </span>
        </button>

        <nav className="learn-dots" aria-label="Course levels">
          {LEARN_LEVELS.map((lvl, idx) => {
            const unlocked = isLevelUnlocked(idx, completedSet, LEARN_LEVELS);
            const done = completedSet.has(lvl.id);
            const active = idx === activeIndex;
            return (
              <button
                key={lvl.id}
                type="button"
                disabled={!unlocked}
                className={`learn-dot ${active ? 'active' : ''} ${done ? 'done' : ''} ${!unlocked ? 'locked' : ''}`}
                onClick={() => handleSelectLevel(idx)}
                aria-current={active ? 'step' : undefined}
                aria-label={
                  unlocked
                    ? `Level ${lvl.order}: ${lvl.title}${done ? ' (completed)' : ''}`
                    : `Level ${lvl.order}: ${lvl.title} — Locked`
                }
                title={unlocked ? `${lvl.order}. ${lvl.title}` : `Finish ${lvl.order - 1} to unlock`}
              >
                {done ? <Check size={12} aria-hidden="true" /> : !unlocked ? <Lock size={10} aria-hidden="true" /> : lvl.order}
              </button>
            );
          })}
        </nav>

        <div className="learn-header-right">
          <span className="learn-count mono" aria-label={`${completedCount} of ${LEARN_LEVELS.length} done`}>
            {completedCount}/{LEARN_LEVELS.length}
          </span>
          <button
            type="button"
            className="btn-white-pill"
            onClick={() => onOpenSimulator(structuredClone(project), viewMode)}
          >
            Open in Simulator <ArrowUpRight size={12} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main Canvas-First Workspace (~80% 3D Stage / Slim 296px Control Rail) */}
      <main className="learn-main">
        <section className="learn-stage" aria-label="Live circuit viewport">
          <div className="learn-stage-toolbar">
            <div className="seg-toggle" role="group" aria-label="View mode">
              <button type="button" className={viewMode === '3d' ? 'active' : ''} aria-pressed={viewMode === '3d'} onClick={() => setViewMode('3d')}>
                3D
              </button>
              <button type="button" className={viewMode === '2d' ? 'active' : ''} aria-pressed={viewMode === '2d'} onClick={() => setViewMode('2d')}>
                2D
              </button>
            </div>

            {viewMode === '3d' && (
              <div className="learn-overlay-toggles" role="group" aria-label="3D overlays">
                <button type="button" className={`learn-chip-btn ${showFlow ? 'active' : ''}`} aria-pressed={showFlow} onClick={() => setShowFlow((v) => !v)} title="Current flow dots">
                  <Activity size={12} aria-hidden="true" /> Flow
                </button>
                <button type="button" className={`learn-chip-btn ${showVoltageColors ? 'active' : ''}`} aria-pressed={showVoltageColors} onClick={() => setShowVoltageColors((v) => !v)} title="Wire voltage colors">
                  <Palette size={12} aria-hidden="true" /> Volts
                </button>
                <button type="button" className={`learn-chip-btn ${showPolarityBadges ? 'active' : ''}`} aria-pressed={showPolarityBadges} onClick={() => setShowPolarityBadges((v) => !v)} title="Pin polarity badges">
                  <Tag size={12} aria-hidden="true" /> Pins
                </button>
              </div>
            )}

            <div className="learn-stage-status">
              <span className={`health-pill ${diagErrors > 0 ? 'err' : diagWarns > 0 ? 'warn' : ''}`}>
                <Zap size={11} aria-hidden="true" />
                {diagErrors > 0 ? 'OVERLOAD' : diagWarns > 0 ? 'WARN' : 'LIVE'}
                {simSnapshot ? ` · ${(simSnapshot.totalCurrentA * 1000).toFixed(0)} mA` : ''}
              </span>
              <button type="button" className="learn-icon-btn" onClick={handleResetCircuit} aria-label="Reset circuit" title="Reset">
                <RotateCcw size={13} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="learn-canvas-wrap">
            {viewMode === '3d' ? (
              <Viewport3D
                components={project.components}
                wires={project.wires}
                simSnapshot={simSnapshot}
                selectedId={pinnedCompId}
                hoveredId={hoveredCompId}
                focusCompId={focusCompId}
                showCurrentFlow={showFlow}
                showVoltageColors={showVoltageColors}
                showPolarityBadges={showPolarityBadges}
                onSelectComp={handleSelectComp}
                onHoverComp={handleHoverComp}
                onInteractComp={(id) => handleInteractComp(id)}
                cameraResetTrigger={camReset}
              />
            ) : (
              <Viewport2D
                components={project.components}
                wires={project.wires}
                simSnapshot={simSnapshot}
                selectedId={pinnedCompId}
                hoveredId={hoveredCompId}
                readOnly={true}
                fitView={true}
                onSelectComp={handleSelectComp}
                onHoverComp={handleHoverComp}
                onInteractComp={handleInteractComp}
              />
            )}

            {showVoltageColors && viewMode === '3d' && (
              <div className="learn-volt-legend mono" aria-label="Voltage color scale">
                <span style={{ color: '#3b82f6' }}>● 0V</span>
                <span style={{ color: '#06b6d4' }}>● 1.5V</span>
                <span style={{ color: '#34d399' }}>● 3V</span>
                <span style={{ color: '#f59e0b' }}>● 5V</span>
                <span style={{ color: '#ef4444' }}>● 6V+</span>
              </div>
            )}

            <div className="learn-stage-hint">Hover · Click · Orbit</div>

            {tooltipComp && (
              <ComponentTooltip
                id={tooltipId}
                comp={tooltipComp}
                roleInLevel={level.componentRoles[tooltipComp.id]}
                reading={simSnapshot?.components?.[tooltipComp.id]}
                pinned={isPinned}
                position={hoverPos}
                onClose={() => setPinnedCompId(null)}
              />
            )}
          </div>

          {/* Keyboard & touch accessible part pills */}
          <div className="learn-parts-bar" aria-label="Components">
            {project.components.map((c) => {
              const active = pinnedCompId === c.id || hoveredCompId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`learn-part-chip ${active ? 'active' : ''}`}
                  aria-describedby={tooltipCompId === c.id ? tooltipId : undefined}
                  onMouseEnter={() => setHoveredCompId(c.id)}
                  onMouseLeave={() => setHoveredCompId(null)}
                  onFocus={() => setHoveredCompId(c.id)}
                  onBlur={() => setHoveredCompId(null)}
                  onClick={() => {
                    setPinnedCompId(c.id);
                    triggerFocusComp(c.id);
                  }}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Minimal Action-First Right Rail */}
        <aside className="learn-guide" aria-label="Level controls and check">
          <div className="learn-guide-scroll">
            <div>
              <div className="learn-meta-row">
                <span className={`pill-tag ${level.tier === 'Basics' ? 'ok' : level.tier === 'Intermediate' ? 'accent' : ''}`}>
                  L{level.order} · {level.tier}
                </span>
                {level.keyFormula && <span className="learn-formula-chip mono">{level.keyFormula}</span>}
              </div>
              <h1 className="learn-level-title">{level.title}</h1>
            </div>

            {/* Focus Jump Pills (show, don't tell!) */}
            <div className="learn-focus-row" role="group" aria-label="Focus camera on part">
              {level.steps.map((st, idx) => (
                <button
                  key={st.id}
                  type="button"
                  className={`learn-focus-pill ${pinnedCompId === st.focusCompId ? 'active' : ''}`}
                  title={st.instruction}
                  onClick={() => {
                    if (st.focusCompId) {
                      setPinnedCompId(st.focusCompId);
                      triggerFocusComp(st.focusCompId);
                    }
                  }}
                >
                  <span className="mono">{idx + 1}</span> {st.title}
                </button>
              ))}
            </div>

            {/* Direct Manipulation Controls Front & Center */}
            {level.controls.length > 0 && (
              <div className="learn-ctrls-wrap">{level.controls.map(renderControl)}</div>
            )}

            {/* Live Scope when waveforms teach visually */}
            {level.showScope && <MiniScope samples={samples} project={project} />}

            {/* Instant 1-Tap Checkpoint Quiz */}
            <div className="learn-quiz-box">
              <div className="learn-quiz-head">
                <span>{isCurrentDone ? 'Passed ✓' : 'Quick Check'}</span>
              </div>
              <p className="learn-quiz-q">{level.checkpoint.question}</p>
              <div className="learn-quiz-opts" role="radiogroup" aria-label={level.checkpoint.question}>
                {level.checkpoint.options.map((opt) => {
                  const chosen = selectedOptionId === opt.id;
                  const right = quizFeedback?.correct && chosen;
                  const wrong = quizFeedback && !quizFeedback.correct && chosen;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={chosen}
                      className={`learn-quiz-opt ${chosen ? 'selected' : ''} ${right ? 'ok' : ''} ${wrong ? 'err' : ''}`}
                      onClick={() => handleCheckAnswer(opt.id)}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {quizFeedback && (
                <div className={`learn-quiz-fb ${quizFeedback.correct ? 'ok' : 'err'}`} role="status" aria-live="polite">
                  {quizFeedback.message}
                </div>
              )}
            </div>

            {/* Next Level / Graduation Action */}
            {completedCount === LEARN_LEVELS.length && (
              <div className="learn-complete-banner">
                <Award size={16} color="#34D399" aria-hidden="true" />
                <strong>8 / 8 Complete!</strong>
              </div>
            )}

            {nextLevel && (
              <button
                type="button"
                className={canGoNext ? 'btn-white-pill learn-next-btn' : 'btn-dark-pill learn-next-btn'}
                disabled={!canGoNext}
                onClick={() => handleSelectLevel(activeIndex + 1)}
              >
                {canGoNext ? (
                  <>Next: {nextLevel.title} <ArrowRight size={13} aria-hidden="true" /></>
                ) : (
                  <><Lock size={12} aria-hidden="true" /> Pass check to unlock L{nextLevel.order}</>
                )}
              </button>
            )}

            {level.showCodePreview && (
              <button
                type="button"
                className="learn-code-link"
                onClick={() => onOpenSimulator(createArduinoBlinkTemplate(), '3d')}
              >
                <Code2 size={13} color="#B78AFF" aria-hidden="true" /> Try Arduino Blink <ArrowUpRight size={12} aria-hidden="true" />
              </button>
            )}

            {/* Progressive Disclosure: Extra Notes hidden by default */}
            <button
              type="button"
              className="learn-notes-toggle"
              aria-expanded={notesOpen}
              onClick={() => setNotesOpen((v) => !v)}
            >
              <span>{level.simulatorNote ? 'Notes (DC model)' : 'Notes'}</span>
              {notesOpen ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
            </button>

            {notesOpen && (
              <div className="learn-notes-body">
                <p>{level.summary}</p>
                <p className="muted">{level.theoryConcept}</p>
                {level.simulatorNote && <p className="sky">{level.simulatorNote}</p>}
                <button type="button" className="btn-text-subtle learn-reset-link" onClick={handleResetProgress}>
                  Reset progress
                </button>
              </div>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
};
