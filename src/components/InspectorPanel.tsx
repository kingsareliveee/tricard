import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Copy,
  Info,
  Lock,
  PanelRightClose,
  RotateCw,
  Sun,
  Thermometer,
  Trash2,
  Unlock,
  XCircle,
} from 'lucide-react';
import {
  CircuitComponent,
  CircuitWire,
  EnvironmentState,
  SimSnapshot,
  WIRE_COLORS,
} from '../types/circuit';
import { COMP_MAP } from '../data/components';
import { fmtI, fmtP, fmtV } from '../utils/geometry';

interface InspectorPanelProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  selectedComp: CircuitComponent | null;
  selectedWire: CircuitWire | null;
  wires: CircuitWire[];
  environment: EnvironmentState;
  onChangeEnv: (env: EnvironmentState) => void;
  simSnapshot: SimSnapshot | null;
  onUpdateComp: (id: string, patch: Partial<CircuitComponent>) => void;
  onUpdateCompProp: (id: string, key: string, value: string | number | boolean) => void;
  onRotateComp: (id: string) => void;
  onDuplicateComp: (id: string) => void;
  onDeleteComp: (id: string) => void;
  onUpdateWire: (id: string, patch: Partial<CircuitWire>) => void;
  onDeleteWire: (id: string) => void;
  onSelectComp: (id: string) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  collapsed,
  onToggleCollapse,
  selectedComp,
  selectedWire,
  wires,
  environment,
  onChangeEnv,
  simSnapshot,
  onUpdateComp,
  onUpdateCompProp,
  onRotateComp,
  onDuplicateComp,
  onDeleteComp,
  onUpdateWire,
  onDeleteWire,
  onSelectComp,
}) => {
  const [tab, setTab] = useState<'inspect' | 'diagnostics' | 'comments'>('inspect');
  const [subTab, setSubTab] = useState<'properties' | 'datasheet'>('properties');
  const [netsOpen, setNetsOpen] = useState(true);
  const [notes, setNotes] = useState('TRICARD V4 Lab Notes:\n- NE555 astable clock outputs ~1.5 Hz square wave\n- Toggle Mode SW to step SN74LS161 manually.');

  if (collapsed) {
    return (
      <aside className="ide-right collapsed" style={{ alignItems: 'center', paddingTop: 8 }}>
        <button className="vp-tool-btn" onClick={onToggleCollapse} title="Expand Inspector" style={{ padding: '0 6px' }}>
          <PanelRightClose size={14} style={{ transform: 'rotate(180deg)' }} />
        </button>
      </aside>
    );
  }

  const diags = simSnapshot?.diagnostics ?? [];
  const def = selectedComp ? COMP_MAP[selectedComp.type] : null;
  const reading = selectedComp ? simSnapshot?.components?.[selectedComp.id] : undefined;
  const connectedWires = selectedComp
    ? wires.filter((w) => w.from.compId === selectedComp.id || w.to.compId === selectedComp.id)
    : [];

  return (
    <aside className="ide-right">
      {/* Top Tabs */}
      <div className="right-tabs">
        <div className="tab-strip">
          <button className={`tab-btn ${tab === 'inspect' ? 'active' : ''}`} style={{ padding: '0 10px' }} onClick={() => setTab('inspect')}>
            Inspect
          </button>
          <button className={`tab-btn ${tab === 'diagnostics' ? 'active' : ''}`} style={{ padding: '0 10px' }} onClick={() => setTab('diagnostics')}>
            Diagnostics
            {diags.length > 0 && <span className="diag-count">{diags.length}</span>}
          </button>
          <button className={`tab-btn ${tab === 'comments' ? 'active' : ''}`} style={{ padding: '0 10px' }} onClick={() => setTab('comments')}>
            Notes
          </button>
        </div>
        <button onClick={onToggleCollapse} title="Collapse panel" style={{ color: 'var(--muted)', padding: '0 6px' }}>
          <PanelRightClose size={14} />
        </button>
      </div>

      <div className="right-scroll">
        {/* ==================== DIAGNOSTICS TAB ==================== */}
        {tab === 'diagnostics' && (
          <div>
            {diags.length === 0 ? (
              <div className="insp-section" style={{ textAlign: 'center', padding: 20 }}>
                <div style={{ color: 'var(--ok)', fontWeight: 600, marginBottom: 4 }}>Circuit Healthy</div>
                <div style={{ color: 'var(--muted)', fontSize: 11.5 }}>No overcurrent, overpower, or supply rail issues detected.</div>
              </div>
            ) : (
              diags.map((d) => (
                <div
                  key={d.id}
                  className="insp-section"
                  style={{
                    borderColor: d.severity === 'error' ? 'rgba(248,113,113,0.4)' : d.severity === 'warning' ? 'rgba(251,191,36,0.35)' : 'var(--border)',
                    cursor: d.compId ? 'pointer' : 'default',
                  }}
                  onClick={() => d.compId && onSelectComp(d.compId)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, fontWeight: 600, fontSize: 12 }}>
                    {d.severity === 'error' && <XCircle size={13} color="#F87171" />}
                    {d.severity === 'warning' && <AlertTriangle size={13} color="#FBBF24" />}
                    {d.severity === 'info' && <Info size={13} color="#B78AFF" />}
                    <span>{d.title}</span>
                  </div>
                  <div style={{ color: 'var(--muted)', fontSize: 11.5 }}>{d.message}</div>
                </div>
              ))
            )}
          </div>
        )}

        {/* ==================== NOTES TAB ==================== */}
        {tab === 'comments' && (
          <div className="insp-section" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)', fontSize: 11, color: 'var(--muted)' }}>
              Project Notes (saved locally)
            </div>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              style={{
                width: '100%',
                height: 220,
                background: '#0B0C10',
                border: 'none',
                outline: 'none',
                color: 'var(--text-2)',
                padding: 12,
                fontSize: 12,
                fontFamily: 'var(--mono)',
                resize: 'vertical',
              }}
            />
          </div>
        )}

        {/* ==================== INSPECT TAB ==================== */}
        {tab === 'inspect' && selectedWire && (
          <div>
            <div className="insp-section">
              <div className="insp-section-title">
                <span>Jumper Wire</span>
                <span className="mono">{selectedWire.id}</span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 10 }}>
                {selectedWire.from.compId}:{selectedWire.from.pinId} → {selectedWire.to.compId}:{selectedWire.to.pinId}
              </div>
              <div className="insp-field">
                <div className="insp-label"><span>Wire Color</span></div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {WIRE_COLORS.map((col) => (
                    <button
                      key={col}
                      onClick={() => onUpdateWire(selectedWire.id, { color: col })}
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: '50%',
                        background: col,
                        border: selectedWire.color === col ? '2px solid #fff' : '1px solid #3f4354',
                      }}
                    />
                  ))}
                </div>
              </div>
              <div className="insp-field">
                <div className="insp-label">
                  <span>Thickness</span>
                  <span className="mono">{selectedWire.thickness.toFixed(1)} px</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={0.2}
                  value={selectedWire.thickness}
                  className="insp-range"
                  onChange={(e) => onUpdateWire(selectedWire.id, { thickness: Number(e.target.value) })}
                />
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
                <button className="btn-top-ghost" style={{ flex: 1, justifyContent: 'center' }} onClick={() => onUpdateWire(selectedWire.id, { bends: [] })}>
                  Auto Route
                </button>
                <button className="btn-top-ghost" style={{ flex: 1, justifyContent: 'center', color: 'var(--err)', borderColor: 'rgba(248,113,113,0.3)' }} onClick={() => onDeleteWire(selectedWire.id)}>
                  <Trash2 size={13} /> Delete
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'inspect' && !selectedWire && selectedComp && def && (
          <div>
            {/* Properties / Datasheet subtabs */}
            <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--border)', marginBottom: 12 }}>
              <button
                className={`tab-btn ${subTab === 'properties' ? 'active' : ''}`}
                style={{ height: 30, padding: '0 10px', fontSize: 11.5 }}
                onClick={() => setSubTab('properties')}
              >
                Properties
              </button>
              <button
                className={`tab-btn ${subTab === 'datasheet' ? 'active' : ''}`}
                style={{ height: 30, padding: '0 10px', fontSize: 11.5 }}
                onClick={() => setSubTab('datasheet')}
              >
                Datasheet
              </button>
            </div>

            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text)' }}>{def.name}</div>
                <div className="mono" style={{ fontSize: 11, color: 'var(--muted-2)' }}>{selectedComp.id}</div>
              </div>
              <button
                onClick={() => onUpdateComp(selectedComp.id, { locked: !selectedComp.locked })}
                title={selectedComp.locked ? 'Unlock' : 'Lock'}
                style={{ color: 'var(--muted)', padding: 4 }}
              >
                {selectedComp.locked ? <Lock size={14} /> : <Unlock size={14} />}
              </button>
            </div>

            {subTab === 'properties' ? (
              <>
                <div className="insp-field">
                  <div className="insp-label"><span>Name</span></div>
                  <input
                    className="insp-input"
                    value={selectedComp.label}
                    onChange={(e) => onUpdateComp(selectedComp.id, { label: e.target.value })}
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '10px 0 12px' }}>
                  <span style={{ fontSize: 12, color: 'var(--text-2)' }}>Always show label</span>
                  <button
                    className={`toggle-switch ${selectedComp.showLabel ? 'on' : ''}`}
                    onClick={() => onUpdateComp(selectedComp.id, { showLabel: !selectedComp.showLabel })}
                    aria-label="Toggle always show label"
                  />
                </div>

                {/* Component-specific parameters */}
                {def.propsSchema.length > 0 && (
                  <div className="insp-section">
                    <div className="insp-section-title">Parameters</div>
                    {def.propsSchema.map((s) => {
                      const val = selectedComp.props[s.key] ?? def.defaultProps[s.key];
                      if (s.type === 'boolean') {
                        return (
                          <div key={s.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                            <span style={{ fontSize: 11.5, color: 'var(--text-2)' }}>{s.label}</span>
                            <button
                              className={`toggle-switch ${val ? 'on' : ''}`}
                              onClick={() => onUpdateCompProp(selectedComp.id, s.key, !val)}
                            />
                          </div>
                        );
                      }
                      if (s.type === 'select') {
                        return (
                          <div key={s.key} className="insp-field">
                            <div className="insp-label"><span>{s.label}</span></div>
                            <select
                              className="insp-select"
                              value={String(val)}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const num = Number(raw);
                                onUpdateCompProp(selectedComp.id, s.key, Number.isFinite(num) && raw !== '' && !raw.startsWith('#') && !['sine', 'square', 'triangle', 'a', 'b'].includes(raw) ? num : raw);
                              }}
                            >
                              {s.options?.map((o) => (
                                <option key={String(o.value)} value={String(o.value)}>{o.label}</option>
                              ))}
                            </select>
                          </div>
                        );
                      }
                      if (s.type === 'number') {
                        return (
                          <div key={s.key} className="insp-field">
                            <div className="insp-label">
                              <span>{s.label}</span>
                              {s.unit && <span className="mono">{s.unit}</span>}
                            </div>
                            <input
                              type="number"
                              className="insp-input mono"
                              min={s.min}
                              max={s.max}
                              step={s.step}
                              value={Number(val)}
                              onChange={(e) => onUpdateCompProp(selectedComp.id, s.key, Number(e.target.value))}
                            />
                          </div>
                        );
                      }
                      return (
                        <div key={s.key} className="insp-field">
                          <div className="insp-label"><span>{s.label}</span></div>
                          <input
                            type="text"
                            className="insp-input mono"
                            value={String(val)}
                            onChange={(e) => onUpdateCompProp(selectedComp.id, s.key, e.target.value)}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Quick Actions */}
                <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                  <button className="btn-top-ghost" style={{ flex: 1, justifyContent: 'center' }} onClick={() => onRotateComp(selectedComp.id)} title="Rotate 90° (R)">
                    <RotateCw size={12} /> Rotate
                  </button>
                  <button className="btn-top-ghost" style={{ flex: 1, justifyContent: 'center' }} onClick={() => onDuplicateComp(selectedComp.id)} title="Duplicate">
                    <Copy size={12} /> Copy
                  </button>
                  <button className="btn-top-ghost" style={{ color: 'var(--err)', borderColor: 'rgba(248,113,113,0.28)' }} onClick={() => onDeleteComp(selectedComp.id)} title="Delete (Del)">
                    <Trash2 size={12} />
                  </button>
                </div>

                {/* Live Readings matching Screenshot 4 */}
                <div className="insp-section">
                  <div className="insp-section-title">
                    <span>Live Readings</span>
                    <span className={`pill-tag ${def.simSupport === 'simulated' ? 'ok' : def.simSupport === 'behavioral' ? 'accent' : 'warn'}`}>
                      {def.simSupport}
                    </span>
                  </div>
                  <div style={{ fontSize: 10.5, color: 'var(--muted-2)', marginBottom: 8 }}>Showing current solved values.</div>

                  {def.pins.length > 0 && (
                    <>
                      <div style={{ fontSize: 9.5, fontWeight: 600, letterSpacing: '0.07em', color: 'var(--muted)', marginBottom: 4 }}>
                        PINS (LIVE)
                      </div>
                      {def.pins.map((p, idx) => {
                        const pr = reading?.pins?.[p.id];
                        const pNum = /^p(\d+)$/.exec(p.id)?.[1] ?? String(idx + 1);
                        return (
                          <div key={p.id} className="pin-reading-row">
                            <span className="pin-name">
                              Pin {pNum} {p.label} <span style={{ color: 'var(--muted-2)' }}>{pr?.netName ?? ''}</span>
                            </span>
                            <span className="pin-val">{pr ? fmtV(pr.voltage) : '0.000 V'}</span>
                          </div>
                        );
                      })}
                    </>
                  )}

                  {(reading?.current !== undefined || reading?.power !== undefined || reading?.voltageDrop !== undefined) && (
                    <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
                      <div style={{ fontSize: 9.5, fontWeight: 600, letterSpacing: '0.07em', color: 'var(--muted)', marginBottom: 4 }}>
                        LIVE METRICS
                      </div>
                      {reading.voltageDrop !== undefined && (
                        <div className="pin-reading-row">
                          <span className="pin-name">V (across)</span>
                          <span className="pin-val">{fmtV(reading.voltageDrop)}</span>
                        </div>
                      )}
                      {reading.current !== undefined && (
                        <div className="pin-reading-row">
                          <span className="pin-name">I (summary)</span>
                          <span className="pin-val">{fmtI(reading.current)}</span>
                        </div>
                      )}
                      {reading.power !== undefined && (
                        <div className="pin-reading-row">
                          <span className="pin-name">Power</span>
                          <span className="pin-val">{fmtP(reading.power)}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {reading?.warning && (
                    <div style={{ marginTop: 8, padding: '6px 8px', borderRadius: 5, background: 'var(--err-bg)', color: 'var(--err)', fontSize: 11 }}>
                      {reading.warning}
                    </div>
                  )}

                  {connectedWires.length > 0 && (
                    <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
                      <div style={{ fontSize: 9.5, fontWeight: 600, letterSpacing: '0.07em', color: 'var(--muted)', marginBottom: 4 }}>
                        CONNECTED WIRES ({connectedWires.length})
                      </div>
                      {connectedWires.slice(0, 6).map((w) => (
                        <div key={w.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10.5, padding: '2px 0', color: 'var(--muted)' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <span style={{ width: 7, height: 7, borderRadius: '50%', background: w.color }} />
                            {w.from.pinId} ↔ {w.to.pinId}
                          </span>
                          <button onClick={() => onDeleteWire(w.id)} style={{ color: 'var(--muted-2)', fontSize: 10 }}>×</button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div>
                <div className="insp-section">
                  <div className="insp-section-title">Summary</div>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--text-2)', lineHeight: 1.55 }}>{def.datasheet.summary}</p>
                </div>
                <div className="insp-section">
                  <div className="insp-section-title">Electrical Specs</div>
                  {def.datasheet.specs.map((sp) => (
                    <div key={sp.label} className="pin-reading-row">
                      <span className="pin-name">{sp.label}</span>
                      <span className="pin-val">{sp.value}</span>
                    </div>
                  ))}
                </div>
                {def.datasheet.notes && (
                  <div className="insp-section" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                    {def.datasheet.notes}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== EMPTY SELECTION (SCREENSHOT 3 EXACT MATCH) ==================== */}
        {tab === 'inspect' && !selectedComp && !selectedWire && (
          <div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 14 }}>
              Select a component to edit its parameters.
            </div>

            <div className="insp-section">
              <div className="insp-section-title">
                <span>Environment</span>
                <Info size={12} color="var(--muted-2)" />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <Thermometer size={14} color="var(--muted)" />
                <input
                  type="range"
                  min={-20}
                  max={85}
                  value={environment.temperatureC}
                  onChange={(e) => onChangeEnv({ ...environment, temperatureC: Number(e.target.value) })}
                  className="insp-range"
                />
                <span className="mono" style={{ width: 38, textAlign: 'right', fontSize: 11.5, background: '#0B0C10', border: '1px solid var(--border)', borderRadius: 4, padding: '2px 4px' }}>
                  {environment.temperatureC}
                </span>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>°C</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Sun size={14} color="var(--muted)" />
                <input
                  type="range"
                  min={1}
                  max={1000}
                  value={environment.lightLux}
                  onChange={(e) => onChangeEnv({ ...environment, lightLux: Number(e.target.value) })}
                  className="insp-range"
                />
                <span className="mono" style={{ width: 38, textAlign: 'right', fontSize: 11.5, background: '#0B0C10', border: '1px solid var(--border)', borderRadius: 4, padding: '2px 4px' }}>
                  {environment.lightLux}
                </span>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>lx</span>
              </div>
            </div>
          </div>
        )}

        {/* ==================== NET VOLTAGES (ALWAYS AVAILABLE) ==================== */}
        {tab === 'inspect' && (
          <div className="insp-section">
            <button
              onClick={() => setNetsOpen(!netsOpen)}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 5, fontSize: 10, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--muted)', padding: 0 }}
            >
              {netsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              Net Voltages
            </button>
            {netsOpen && (
              <div style={{ marginTop: 6 }}>
                <div style={{ fontSize: 10.5, color: 'var(--muted-2)', marginBottom: 6 }}>Showing current solved values.</div>
                {(simSnapshot?.nets ?? [{ id: 'gnd', name: 'Ground', voltage: 0, nodeCount: 1 }]).map((n) => (
                  <div key={n.id} className="pin-reading-row">
                    <span className="pin-name">{n.name}</span>
                    <span className="pin-val">{fmtV(n.voltage)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
