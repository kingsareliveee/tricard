import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  ChevronDown,
  ChevronUp,
  Code2,
  Gauge,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CircuitComponent,
  ScopeCapture,
  ScopeChannel,
  ScopeSample,
  SimSnapshot,
} from '../types/circuit';
import { COMP_MAP } from '../data/components';
import { fmtI, fmtP, fmtV, uid } from '../utils/geometry';

const SCOPE_COLORS = ['#3b82f6', '#b78aff', '#22c55e', '#f59e0b', '#ef4444', '#06b6d4'];

interface AnalysisPanelProps {
  components: CircuitComponent[];
  simSnapshot: SimSnapshot | null;
  samples: ScopeSample[];
  channels: ScopeChannel[];
  onChangeChannels: (chs: ScopeChannel[]) => void;
  running: boolean;
  onToggleRun: () => void;
  showMeter: boolean;
  onToggleMeter: () => void;
  arduinoCode: string;
  onChangeCode: (code: string) => void;
  onCompileRunCode: () => void;
  serialLines: string[];
  compileErrors: string[];
  activeTopTab: 'analysis' | 'code' | 'assistant';
  onChangeTopTab: (t: 'analysis' | 'code' | 'assistant') => void;
}

export const AnalysisPanel: React.FC<AnalysisPanelProps> = ({
  components,
  simSnapshot,
  samples,
  channels,
  onChangeChannels,
  running,
  onToggleRun,
  showMeter,
  onToggleMeter,
  arduinoCode,
  onChangeCode,
  onCompileRunCode,
  serialLines,
  compileErrors,
  activeTopTab,
  onChangeTopTab,
}) => {
  const [subTab, setSubTab] = useState<'scope' | 'logic' | 'captures' | 'op' | 'sweeps'>('scope');
  const [timeDiv, setTimeDiv] = useState<number>(2); // seconds visible
  const [triggerMode, setTriggerMode] = useState<'off' | 'rising' | 'falling'>('off');
  const [collapsed, setCollapsed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [addingCh, setAddingCh] = useState(false);
  const [chSearch, setChSearch] = useState('');
  const [captures, setCaptures] = useState<ScopeCapture[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Draw live oscilloscope waveforms from actual MNA samples
  // Draw live oscilloscope waveforms with ZERO per-frame canvas backing-store reallocation
  const scopeSizeRef = useRef<{ w: number; h: number; dpr: number }>({ w: 0, h: 0, dpr: 1 });
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.round(canvas.clientWidth));
      const h = Math.max(1, Math.round(canvas.clientHeight));
      const tw = Math.round(w * dpr);
      const th = Math.round(h * dpr);
      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw;
        canvas.height = th;
      }
      scopeSizeRef.current = { w, h, dpr };
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [activeTopTab, subTab, collapsed, expanded]);

  useEffect(() => {
    if (activeTopTab !== 'analysis' || subTab !== 'scope' || collapsed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { w, h, dpr } = scopeSizeRef.current;
    if (w <= 0 || h <= 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Background
    ctx.fillStyle = '#07080B';
    ctx.fillRect(0, 0, w, h);

    const padL = 36, padR = 10, padT = 12, padB = 22;
    const gw = w - padL - padR;
    const gh = h - padT - padB;

    const vMax = 6.0, vMin = -0.5;
    const latestT = samples.length > 0 ? samples[samples.length - 1].time : 0;
    const minT = latestT - timeDiv;

    // Batch ALL gridlines into ONE single beginPath/stroke call!
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let v = 0; v <= 5; v += 1) {
      const y = Math.round(padT + gh - ((v - vMin) / (vMax - vMin)) * gh) + 0.5;
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
    }
    for (let i = 0; i <= 8; i++) {
      const x = Math.round(padL + (gw * i) / 8) + 0.5;
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + gh);
    }
    ctx.stroke();

    // Axis ticks (integer coords)
    ctx.fillStyle = '#686B78';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    for (let v = 0; v <= 5; v += 1) {
      if (v % 2 === 0 || v === 5) {
        const y = Math.round(padT + gh - ((v - vMin) / (vMax - vMin)) * gh);
        ctx.fillText(`${v}`, padL - 6, y + 3);
      }
    }
    ctx.font = '9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i <= 8; i++) {
      if (i === 4) continue;
      const tLbl = minT + (timeDiv * i) / 8;
      if (tLbl < -0.001) continue;
      const x = Math.round(padL + (gw * i) / 8);
      ctx.fillText(`${Math.max(0, tLbl).toFixed(1)}`, x, h - 7);
    }

    // Center crosshair
    ctx.strokeStyle = 'rgba(183,138,255,0.18)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(padL + gw / 2, padT);
    ctx.lineTo(padL + gw / 2, padT + gh);
    ctx.stroke();
    ctx.setLineDash([]);

    // Traces
    const visible = samples.filter((s) => s.time >= minT);
    for (const ch of channels) {
      if (!ch.enabled || visible.length < 2) continue;

      let avg = 0;
      if (ch.coupling === 'AC') {
        avg = visible.reduce((acc, s) => acc + (s.values[ch.id] ?? 0), 0) / visible.length;
      }

      ctx.beginPath();
      ctx.strokeStyle = ch.color;
      ctx.lineWidth = 1.65;
      visible.forEach((s, idx) => {
        const val = (s.values[ch.id] ?? 0) - avg + (ch.coupling === 'AC' ? 2.5 : 0);
        const x = padL + ((s.time - minT) / timeDiv) * gw;
        const y = padT + gh - ((Math.max(vMin, Math.min(vMax, val)) - vMin) / (vMax - vMin)) * gh;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    // Axis labels
    ctx.fillStyle = '#9699A5';
    ctx.font = '10px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('t (s)', padL + gw / 2, h - 1);
  }, [samples, channels, timeDiv, activeTopTab, subTab, collapsed, expanded]);

  const handleAddChannel = (compId: string, pinId: string, label: string) => {
    const ch: ScopeChannel = {
      id: uid('ch'),
      label,
      color: SCOPE_COLORS[channels.length % SCOPE_COLORS.length],
      enabled: true,
      coupling: 'DC',
      target: { compId, pinId },
    };
    onChangeChannels([...channels, ch]);
    setAddingCh(false);
  };

  const handleCapture = () => {
    setCaptures((prev) => [
      {
        id: uid('cap'),
        name: `Capture ${prev.length + 1} (t=${(simSnapshot?.time ?? 0).toFixed(2)}s)`,
        timestamp: Date.now(),
        samples: samples.slice(-200),
        channels: [...channels],
      },
      ...prev,
    ]);
    setSubTab('captures');
  };

  const availablePins = components.flatMap((c) => {
    if (c.type.startsWith('breadboard_')) return [];
    const def = COMP_MAP[c.type];
    if (!def) return [];
    return def.pins.map((p) => ({
      compId: c.id,
      pinId: p.id,
      label: `${c.label.slice(0, 12)}.${p.label}`,
    }));
  });

  const panelClass = `ide-bottom ${collapsed ? 'collapsed' : expanded ? 'expanded' : ''}`;

  return (
    <section className={panelClass}>
      {/* Top Header Strip */}
      <div className="bottom-header">
        <div className="tab-strip">
          <button
            className={`tab-btn ${activeTopTab === 'analysis' ? 'active' : ''}`}
            onClick={() => { onChangeTopTab('analysis'); setCollapsed(false); }}
          >
            <Activity size={13} color={activeTopTab === 'analysis' ? '#B78AFF' : undefined} />
            Analysis
          </button>
          <button
            className={`tab-btn ${activeTopTab === 'code' ? 'active' : ''}`}
            onClick={() => { onChangeTopTab('code'); setCollapsed(false); }}
          >
            <Code2 size={13} />
            Arduino Code
          </button>
          <button
            className={`tab-btn ${activeTopTab === 'assistant' ? 'active' : ''}`}
            onClick={() => { onChangeTopTab('assistant'); setCollapsed(false); }}
          >
            <Sparkles size={13} />
            Assistant
            <span className="pill-tag accent" style={{ fontSize: 9, padding: '0 5px' }}>LIVE</span>
          </button>
        </div>

        <div className="bottom-controls">
          <button className={`btn-top-ghost ${showMeter ? 'active' : ''}`} style={{ height: 24, fontSize: 11 }} onClick={onToggleMeter}>
            <Gauge size={12} /> Meter
          </button>
          <select
            className="speed-select"
            style={{ height: 24 }}
            value={triggerMode}
            onChange={(e) => setTriggerMode(e.target.value as 'off' | 'rising' | 'falling')}
          >
            <option value="off">TRIGGER Off</option>
            <option value="rising">TRIG Rising</option>
            <option value="falling">TRIG Falling</option>
          </select>
          <select
            className="speed-select"
            style={{ height: 24 }}
            value={timeDiv}
            onChange={(e) => setTimeDiv(Number(e.target.value))}
          >
            <option value={0.5}>TIME 0.5 s</option>
            <option value={1}>TIME 1 s</option>
            <option value={2}>TIME 2 s</option>
            <option value={5}>TIME 5 s</option>
          </select>
          <button className="btn-top-ghost" style={{ height: 24, padding: '0 7px' }} onClick={onToggleRun} title="Pause/Resume">
            {running ? <Pause size={11} /> : <Play size={11} />}
          </button>
          <button className="btn-top-ghost" style={{ height: 24, padding: '0 7px' }} onClick={handleCapture} title="Capture waveform snapshot">
            <Camera size={11} />
          </button>
          <button
            className="btn-top-ghost"
            style={{ height: 24, padding: '0 6px' }}
            onClick={() => { if (collapsed) setCollapsed(false); else setExpanded(!expanded); }}
            title="Expand/Collapse"
          >
            {collapsed || !expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        </div>
      </div>

      {/* Body */}
      {!collapsed && (
        <div className="bottom-body">
          {/* ==================== ANALYSIS ==================== */}
          {activeTopTab === 'analysis' && subTab === 'scope' && (
            <>
              <div className="scope-sidebar">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.07em', color: 'var(--muted)' }}>
                    CHANNELS <span className="mono">{channels.length}</span>
                  </span>
                  <button
                    className="pill-tag accent"
                    style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 2 }}
                    onClick={() => setAddingCh(!addingCh)}
                  >
                    <Plus size={10} /> Add
                  </button>
                </div>

                {addingCh && (
                  <div style={{ maxHeight: 110, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 5, background: '#0B0C10', padding: 4 }}>
                    {availablePins.map((p) => (
                      <button
                        key={`${p.compId}:${p.pinId}`}
                        onClick={() => handleAddChannel(p.compId, p.pinId, p.label)}
                        style={{ width: '100%', textAlign: 'left', fontSize: 10.5, padding: '3px 5px', borderRadius: 3, color: 'var(--text-2)' }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}

                {channels.length > 0 && (
                  <input
                    placeholder="Search..."
                    value={chSearch}
                    onChange={(e) => setChSearch(e.target.value)}
                    style={{ height: 22, background: '#0B0C10', border: '1px solid var(--border)', borderRadius: 4, padding: '0 6px', fontSize: 10.5, outline: 'none' }}
                  />
                )}

                {channels
                  .filter((c) => c.label.toLowerCase().includes(chSearch.toLowerCase()))
                  .map((ch) => {
                    const liveV = simSnapshot?.components?.[ch.target.compId]?.pins?.[ch.target.pinId]?.voltage ?? 0;
                    return (
                      <div key={ch.id} className="scope-ch-card">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 500, cursor: 'pointer', minWidth: 0 }}>
                            <input
                              type="checkbox"
                              checked={ch.enabled}
                              onChange={(e) => onChangeChannels(channels.map((x) => (x.id === ch.id ? { ...x, enabled: e.target.checked } : x)))}
                              style={{ accentColor: ch.color }}
                            />
                            <span style={{ width: 6, height: 6, borderRadius: '50%', background: ch.color, flex: 'none' }} />
                            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ch.label}</span>
                          </label>
                          <button onClick={() => onChangeChannels(channels.filter((x) => x.id !== ch.id))} style={{ color: 'var(--muted-2)' }}>
                            <Trash2 size={10} />
                          </button>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10 }}>
                          <button
                            className="pill-tag"
                            style={{ padding: '0 4px', fontSize: 9 }}
                            onClick={() => onChangeChannels(channels.map((x) => (x.id === ch.id ? { ...x, coupling: x.coupling === 'DC' ? 'AC' : 'DC' } : x)))}
                          >
                            {ch.coupling}
                          </button>
                          <span className="mono" style={{ color: 'var(--text)' }}>{fmtV(liveV)}</span>
                        </div>
                      </div>
                    );
                  })}
              </div>

              <div className="scope-canvas-wrap">
                {channels.length === 0 ? (
                  <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', gap: 4 }}>
                    <div className="mono" style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase' }}>No channels on the scope</div>
                    <div style={{ fontSize: 11.5, color: 'var(--muted-2)' }}>Add one with + Add on the left.</div>
                  </div>
                ) : (
                  <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
                )}
              </div>
            </>
          )}

          {activeTopTab === 'analysis' && subTab === 'logic' && (
            <div style={{ flex: 1, padding: 12, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>Digital logic timing states (threshold: 2.0 V)</div>
              {channels.map((ch) => {
                const v = simSnapshot?.components?.[ch.target.compId]?.pins?.[ch.target.pinId]?.voltage ?? 0;
                const hi = v >= 2.0;
                return (
                  <div key={ch.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="mono" style={{ width: 90, fontSize: 11, color: ch.color }}>{ch.label}</span>
                    <div style={{ flex: 1, height: 18, background: '#11131A', borderRadius: 4, border: '1px solid var(--border)', display: 'flex', alignItems: 'center', overflow: 'hidden' }}>
                      {samples.slice(-60).map((s, idx) => {
                        const sv = (s.values[ch.id] ?? 0) >= 2.0;
                        return <div key={idx} style={{ flex: 1, height: sv ? '100%' : '25%', alignSelf: 'flex-end', background: sv ? ch.color : 'rgba(255,255,255,0.08)' }} />;
                      })}
                    </div>
                    <span className={`pill-tag ${hi ? 'ok' : ''}`} style={{ width: 42, textAlign: 'center' }}>{hi ? 'HIGH' : 'LOW'}</span>
                  </div>
                );
              })}
            </div>
          )}

          {activeTopTab === 'analysis' && subTab === 'op' && (
            <div style={{ flex: 1, padding: 10, overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }} className="mono">
                <thead>
                  <tr style={{ color: 'var(--muted)', borderBottom: '1px solid var(--border)', textAlign: 'left' }}>
                    <th style={{ padding: '4px 8px' }}>Component</th>
                    <th style={{ padding: '4px 8px' }}>Voltage Δ</th>
                    <th style={{ padding: '4px 8px' }}>Current</th>
                    <th style={{ padding: '4px 8px' }}>Power</th>
                    <th style={{ padding: '4px 8px' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {components.filter((c) => !c.type.startsWith('breadboard_')).map((c) => {
                    const r = simSnapshot?.components?.[c.id];
                    return (
                      <tr key={c.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                        <td style={{ padding: '4px 8px', color: 'var(--text)' }}>{c.label}</td>
                        <td style={{ padding: '4px 8px' }}>{r?.voltageDrop !== undefined ? fmtV(r.voltageDrop) : '—'}</td>
                        <td style={{ padding: '4px 8px' }}>{r?.current !== undefined ? fmtI(r.current) : '—'}</td>
                        <td style={{ padding: '4px 8px' }}>{r?.power !== undefined ? fmtP(r.power) : '—'}</td>
                        <td style={{ padding: '4px 8px', color: r?.burned ? 'var(--err)' : 'var(--ok)' }}>{r?.burned ? 'OVERLOAD' : 'OK'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {activeTopTab === 'analysis' && subTab === 'captures' && (
            <div style={{ flex: 1, padding: 12, overflowY: 'auto' }}>
              {captures.length === 0 ? (
                <div style={{ color: 'var(--muted)', fontSize: 12 }}>No captures yet. Click the camera button in the toolbar to snapshot waveforms.</div>
              ) : (
                captures.map((cap) => (
                  <div key={cap.id} className="insp-section" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 12 }}>{cap.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>{cap.channels.length} channels · {cap.samples.length} samples</div>
                    </div>
                    <button className="btn-top-ghost" onClick={() => setCaptures(captures.filter((x) => x.id !== cap.id))}>Remove</button>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTopTab === 'analysis' && subTab === 'sweeps' && (
            <div style={{ flex: 1, padding: 16, color: 'var(--muted)', fontSize: 12 }}>
              DC Solver Nodes: <span className="mono" style={{ color: 'var(--text)' }}>{simSnapshot?.nodeCount ?? 0}</span> ·
              Iterations: <span className="mono" style={{ color: 'var(--text)' }}>{simSnapshot?.solverIterations ?? 0}</span> ·
              Total Power: <span className="mono" style={{ color: 'var(--accent)' }}>{fmtP(simSnapshot?.totalPowerW ?? 0)}</span>
              <p style={{ marginTop: 8, color: 'var(--muted-2)' }}>Use the Environment sliders or component Resistance/Voltage inputs in the Inspector to sweep operating points in real time.</p>
            </div>
          )}

          {/* ==================== ARDUINO CODE EDITOR ==================== */}
          {activeTopTab === 'code' && (
            <div className="code-pane">
              <div className="code-editor-wrap">
                <div style={{ padding: '4px 10px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#11131A' }}>
                  <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }}>sketch.ino · ATmega328P subset</span>
                  <button className="btn-lavender-pill" style={{ padding: '3px 12px', fontSize: 11 }} onClick={onCompileRunCode}>
                    <Play size={10} /> Compile & Run
                  </button>
                </div>
                <textarea
                  className="code-textarea"
                  value={arduinoCode}
                  onChange={(e) => onChangeCode(e.target.value)}
                  spellCheck={false}
                />
              </div>
              <div className="serial-pane">
                <div style={{ padding: '5px 10px', borderBottom: '1px solid var(--border)', fontSize: 10.5, color: 'var(--muted)', fontFamily: 'var(--mono)' }}>
                  SERIAL MONITOR (9600 baud)
                </div>
                <div className="serial-output">
                  {compileErrors.map((err, i) => (
                    <div key={`e${i}`} style={{ color: '#F87171' }}>[ERROR] {err}</div>
                  ))}
                  {serialLines.length === 0 ? (
                    <span style={{ color: '#4B5563' }}>Click "Compile & Run" to execute sketch...</span>
                  ) : (
                    serialLines.map((l, i) => <div key={i}>{l}</div>)
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ==================== ASSISTANT ==================== */}
          {activeTopTab === 'assistant' && (
            <div style={{ flex: 1, padding: 14, overflowY: 'auto' }}>
              <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 6, color: 'var(--accent)' }}>TRICARD Circuit Diagnostic Summary</div>
              <div style={{ fontSize: 12, color: 'var(--text-2)', lineHeight: 1.6 }}>
                Active nodes solved: <span className="mono">{simSnapshot?.nodeCount ?? 0}</span> · Total current: <span className="mono">{fmtI(simSnapshot?.totalCurrentA ?? 0)}</span> · Total power: <span className="mono">{fmtP(simSnapshot?.totalPowerW ?? 0)}</span>
              </div>
              <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(simSnapshot?.diagnostics ?? []).length === 0 ? (
                  <div style={{ color: 'var(--ok)', fontSize: 12 }}>All connected components are operating within safe electrical limits.</div>
                ) : (
                  simSnapshot!.diagnostics.map((d) => (
                    <div key={d.id} style={{ padding: '6px 10px', borderRadius: 6, background: '#14161E', border: '1px solid var(--border)', fontSize: 11.5 }}>
                      <b>{d.title}:</b> <span style={{ color: 'var(--muted)' }}>{d.message}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sub-tabs bar only when Analysis tab is active */}
      {activeTopTab === 'analysis' && (
        <div className="bottom-subtabs">
          {([
            ['scope', 'SCOPE'],
            ['logic', 'LOGIC'],
            ['captures', 'CAPTURES'],
            ['op', 'OPERATING POINT'],
            ['sweeps', 'SWEEPS'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              className={`subtab-btn ${subTab === id ? 'active' : ''}`}
              onClick={() => { setSubTab(id); setCollapsed(false); }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
