import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Box,
  Code2,
  Cpu,
  Layers,
  Linkedin,
  Mail,
  MessageSquare,
  Play,
  Radio,
  SlidersHorizontal,
  Waves,
  Zap,
} from 'lucide-react';
import { CircuitProject, ScopeSample, SimSnapshot } from '../types/circuit';
import { PROJECT_TEMPLATES, ProjectTemplate, create555CounterTemplate } from '../data/templates';
import { CATEGORIES, COMPONENTS } from '../data/components';
import { Viewport3D } from './Viewport3D';
import { Viewport2D } from './Viewport2D';
import { PartIcon } from './PartIcon';
import { createSimState, solveCircuitStep } from '../sim/mna';
import { useInView } from '../hooks/useInView';

interface HomePageProps {
  onOpenSimulator: (template?: ProjectTemplate, initialViewMode?: '2d' | '3d', focusCategory?: string) => void;
  onOpenLearn: () => void;
  onImportJson: (file: File) => void;
  onResumeProject?: () => void;
}

/** Isolated Hero wave SVG so rAF never re-renders React */
const HeroWave: React.FC<{ active: boolean }> = React.memo(({ active }) => {
  const pathRef = useRef<SVGPathElement | null>(null);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (document.hidden) return;
      const t = now * 0.0018;
      const w = 1120, mid = 62;
      let d = '';
      for (let x = 0; x <= w; x += 10) {
        const u = x / w;
        const env = Math.exp(-u * 3.1);
        const y = mid - Math.sin(u * Math.PI * 13 - t) * 52 * env;
        d += x === 0 ? `M 0 ${y.toFixed(1)}` : ` L ${x} ${y.toFixed(1)}`;
      }
      if (pathRef.current) pathRef.current.setAttribute('d', d);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [active]);

  return (
    <div className="hero-wave-wrap">
      <svg viewBox="0 0 1120 120" style={{ width: '100%', height: 92, display: 'block', overflow: 'visible' }}>
        <line x1="0" y1="62" x2="1120" y2="62" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
        <path ref={pathRef} fill="none" stroke="url(#heroWaveGrad)" strokeWidth="2" strokeLinecap="round" />
        <defs>
          <linearGradient id="heroWaveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#B78AFF" stopOpacity="1" />
            <stop offset="65%" stopColor="#8065D8" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#8065D8" stopOpacity="0.25" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
});

/** Isolated Live Demo section: only runs MNA simulation & mounts WebGL/SVG while visible in viewport! */
const LiveDemoSection: React.FC<{
  onOpenSimulator: (template?: ProjectTemplate, initialViewMode?: '2d' | '3d') => void;
}> = React.memo(({ onOpenSimulator }) => {
  const { ref, inView } = useInView<HTMLElement>('200px', false);
  const [demoViewMode, setDemoViewMode] = useState<'2d' | '3d'>('2d');
  const [demoProject, setDemoProject] = useState<CircuitProject>(() => create555CounterTemplate());
  const [demoSnap, setDemoSnap] = useState<SimSnapshot | null>(null);
  const [demoSamples, setDemoSamples] = useState<ScopeSample[]>([]);
  const simStateRef = useRef(createSimState());
  const demoProjRef = useRef(demoProject);
  const demoScopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  demoProjRef.current = demoProject;

  useEffect(() => {
    if (!inView) return;
    let tick = 0;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      const p = demoProjRef.current;
      let snap: SimSnapshot | null = null;
      for (let i = 0; i < 4; i++) {
        snap = solveCircuitStep(p.components, p.wires, p.environment, simStateRef.current, 0.014);
      }
      if (!snap) return;
      setDemoSnap(snap);
      tick++;
      if (tick % 1 === 0) {
        const vals: Record<string, number> = {};
        for (const ch of p.scopeChannels) {
          vals[ch.id] = snap.components[ch.target.compId]?.pins?.[ch.target.pinId]?.voltage ?? 0;
        }
        setDemoSamples((prev) => [...prev.slice(-140), { time: snap!.time, values: vals }]);
      }
    }, 90);
    return () => window.clearInterval(id);
  }, [inView]);

  useEffect(() => {
    if (!inView) return;
    const c = demoScopeCanvasRef.current;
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
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#07080B';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    for (let i = 1; i < 4; i++) {
      const y = Math.round((h * i) / 4) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
    const vis = demoSamples.slice(-140);
    if (vis.length < 2) return;
    for (const ch of demoProject.scopeChannels) {
      ctx.beginPath();
      ctx.strokeStyle = ch.color;
      ctx.lineWidth = 1.6;
      vis.forEach((s, i) => {
        const x = (i / (vis.length - 1)) * w;
        const v = s.values[ch.id] ?? 0;
        const y = h - 14 - (Math.max(-0.5, Math.min(5.5, v)) / 6) * (h - 24);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
  }, [demoSamples, demoProject.scopeChannels, inView]);

  const handleDemoInteract = (compId: string, pressed?: boolean) => {
    setDemoProject((prev) => ({
      ...prev,
      components: prev.components.map((c) => {
        if (c.id !== compId) return c;
        if (c.type === 'slide_switch') {
          return { ...c, props: { ...c.props, state: c.props.state === 'a' ? 'b' : 'a' } };
        }
        if (c.type === 'push_button') {
          const nextP = pressed !== undefined ? pressed : !(c.runtime?.pressed ?? c.props.pressed);
          return { ...c, runtime: { ...c.runtime, pressed: nextP } };
        }
        return c;
      }),
    }));
  };

  return (
    <section className="home-section" id="live-demo" ref={ref}>
      <h2 className="section-heading">This one is running.</h2>
      <p className="section-sub">
        A 555 clock stepping a binary counter. Flip the switch to manual and step it with the button — solved live via Modified Nodal Analysis.
      </p>

      <div className="live-demo-frame">
        <div className="live-demo-canvas">
          <div className="live-demo-toolbar">
            <div className="seg-toggle">
              <button className={demoViewMode === '2d' ? 'active' : ''} onClick={() => setDemoViewMode('2d')}>2D</button>
              <button className={demoViewMode === '3d' ? 'active' : ''} onClick={() => setDemoViewMode('3d')}>3D</button>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span className="health-pill">
                <Zap size={11} /> LIVE · t={(demoSnap?.time ?? 0).toFixed(1)}s
              </span>
              <button className="btn-white-pill" style={{ padding: '5px 14px', fontSize: 12 }} onClick={() => onOpenSimulator(create555CounterTemplate(), demoViewMode)}>
                Open in Editor <ArrowUpRight size={13} />
              </button>
            </div>
          </div>

          {!inView ? (
            <div style={{ color: 'var(--muted)', fontSize: 12, fontFamily: 'var(--mono)' }}>
              Scroll here to run live simulation...
            </div>
          ) : demoViewMode === '2d' ? (
            <Viewport2D
              components={demoProject.components}
              wires={demoProject.wires}
              simSnapshot={demoSnap}
              readOnly={false}
              fitView={true}
              onInteractComp={handleDemoInteract}
            />
          ) : (
            <Viewport3D
              components={demoProject.components}
              wires={demoProject.wires}
              simSnapshot={demoSnap}
              active={inView}
              onInteractComp={(id) => handleDemoInteract(id)}
            />
          )}
        </div>

        <div className="live-demo-analysis-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Waves size={14} color="#B78AFF" />
            <span style={{ fontWeight: 600 }}>Analysis</span>
            <span className="mono" style={{ color: 'var(--muted)', fontSize: 11 }}>
              4-channel live scope · 555 OUT / TRIG / QA / QB
            </span>
          </div>
          <div style={{ display: 'flex', gap: 12 }} className="mono">
            {demoProject.scopeChannels.map((ch) => {
              const v = demoSnap?.components?.[ch.target.compId]?.pins?.[ch.target.pinId]?.voltage ?? 0;
              return (
                <span key={ch.id} style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: ch.color }} />
                  {ch.label}: <b style={{ color: 'var(--text)' }}>{v.toFixed(2)}V</b>
                </span>
              );
            })}
          </div>
        </div>

        <div className="live-demo-scope">
          <canvas ref={demoScopeCanvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
        </div>
      </div>
    </section>
  );
});

/** Lazy-mounted Template preview card: SVG mounts only when scrolled into view! */
const TemplateCard: React.FC<{
  tpl: ProjectTemplate;
  onOpen: (tpl: ProjectTemplate) => void;
}> = React.memo(({ tpl, onOpen }) => {
  const { ref, inView } = useInView<HTMLButtonElement>('180px', false);
  return (
    <button ref={ref} className="eng-card" onClick={() => onOpen(tpl)}>
      <div className="eng-card-preview">
        {inView && (
          <Viewport2D
            components={tpl.components}
            wires={tpl.wires}
            simSnapshot={null}
            readOnly={true}
            fitView={true}
          />
        )}
      </div>
      <div className="eng-card-title">
        <span>{tpl.name}</span>
        <ArrowUpRight size={14} color="#9699A5" />
      </div>
      <div className="eng-card-desc">{tpl.description}</div>
      <div className="eng-card-meta">
        <span className={`pill-tag ${tpl.difficulty === 'Beginner' ? 'ok' : 'accent'}`}>{tpl.difficulty}</span>
        {tpl.tags.map((t) => (
          <span key={t} className="pill-tag">{t}</span>
        ))}
      </div>
    </button>
  );
});

export const HomePage: React.FC<HomePageProps> = ({ onOpenSimulator, onOpenLearn, onImportJson, onResumeProject }) => {
  const { ref: heroRef, inView: heroInView } = useInView<HTMLElement>('120px', true);
  const heroProject = useMemo(() => create555CounterTemplate(), []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const catCounts = useMemo(() => {
    const map: Record<string, { count: number; icon: string }> = {};
    for (const c of COMPONENTS) {
      if (!map[c.category]) map[c.category] = { count: 0, icon: c.icon };
      map[c.category].count++;
    }
    return map;
  }, []);

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="home-page">
      <input
        ref={fileInputRef}
        id="home-import-json"
        name="home-import-json"
        type="file"
        accept=".json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportJson(f);
        }}
      />

      {/* Sticky Minimal Floating Pill Navbar */}
      <div className="home-nav-wrap">
        <header className="home-nav">
          <button className="brand-mark" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <span className="brand-tri">tri</span>
            <span className="brand-colon">:</span>
            <span>card</span>
          </button>

          <nav className="home-nav-links">
            <button onClick={onOpenLearn} style={{ color: 'var(--accent)', fontWeight: 600 }}>Learn from Basic</button>
            <button onClick={() => scrollTo('live-demo')}>Live Demo</button>
            <button onClick={() => scrollTo('templates')}>Templates</button>
            <button onClick={() => scrollTo('categories')}>Components</button>
            <button onClick={() => scrollTo('features')}>Features</button>
          </nav>

          <div className="home-nav-actions">
            {onResumeProject && (
              <button className="btn-text-subtle" onClick={onResumeProject}>
                Resume Last
              </button>
            )}
            <button className="btn-text-subtle" onClick={() => fileInputRef.current?.click()}>
              Import JSON
            </button>
            <button className="btn-white-pill" onClick={() => onOpenSimulator(undefined, '2d')}>
              Open simulator <ArrowUpRight size={14} />
            </button>
          </div>
        </header>
      </div>

      {/* ==================== HERO SECTION ==================== */}
      <section className="hero-section" ref={heroRef}>
        <div className="hero-grid">
          <div className="hero-copy">
            <h1 className="hero-title">
              Design. Connect.
              <br />
              Simulate. <span className="accent">Innovate.</span>
            </h1>
            <p className="hero-sub">
              Build circuits, experiment with electronics and prototype robotics in a powerful interactive 3D environment.
            </p>
            <div className="hero-ctas">
              <button className="btn-lavender-pill" onClick={() => onOpenSimulator(undefined, '2d')}>
                Open simulator <ArrowUpRight size={15} />
              </button>
              <button className="btn-dark-pill" onClick={onOpenLearn}>
                Learn from Basic
              </button>
              <button className="btn-text-subtle" onClick={() => scrollTo('live-demo')}>
                See it run
              </button>
            </div>
          </div>

          {/* Interactive 3D Breadboard Hero — automatically pauses WebGL when scrolled away! */}
          <div className="hero-3d-stage">
            <Viewport3D
              components={heroProject.components}
              wires={heroProject.wires}
              simSnapshot={null}
              heroMode={true}
              active={heroInView}
            />
            <div className="hero-3d-hint">Interactive 3D · Drag to orbit</div>
          </div>
        </div>

        <HeroWave active={heroInView} />
      </section>

      {/* ==================== ISOLATED LIVE DEMO ==================== */}
      <LiveDemoSection onOpenSimulator={onOpenSimulator} />

      {/* ==================== FEATURED PROJECT TEMPLATES ==================== */}
      <section className="home-section" id="templates">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 26, flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 className="section-heading">Featured circuits & templates.</h2>
            <p className="section-sub" style={{ marginBottom: 0 }}>
              Launch pre-wired breadboard circuits directly into the 3D & 2D simulator.
            </p>
          </div>
          <button className="btn-dark-pill" onClick={() => onOpenSimulator(undefined, '3d')}>
            Start Blank Project <ArrowUpRight size={14} />
          </button>
        </div>

        <div className="card-grid-3">
          {PROJECT_TEMPLATES.map((tpl) => (
            <TemplateCard key={tpl.id} tpl={tpl} onOpen={(t) => onOpenSimulator(t, '2d')} />
          ))}
        </div>
      </section>

      {/* ==================== COMPONENT CATEGORIES (ZERO PHOTOS) ==================== */}
      <section className="home-section" id="categories">
        <h2 className="section-heading">Hardware library. Zero photos.</h2>
        <p className="section-sub">
          Every resistor, capacitor, DIP IC, breadboard, sensor, and robotics actuator is procedurally rendered with custom Three.js 3D models and crisp vector schematics.
        </p>
        <div className="card-grid-4">
          {CATEGORIES.filter((c) => c !== 'All').map((cat) => {
            const info = catCounts[cat];
            if (!info) return null;
            return (
              <button key={cat} className="cat-card" onClick={() => onOpenSimulator(undefined, '2d', cat)}>
                <div className="cat-icon-box">
                  <PartIcon icon={info.icon} size={17} />
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text)' }}>{cat}</div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{info.count} 3D models</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* ==================== PLATFORM FEATURES ==================== */}
      <section className="home-section" id="features">
        <h2 className="section-heading">Engineered for real prototyping.</h2>
        <p className="section-sub">
          Built with React, TypeScript, Three.js WebGL, and a real Modified Nodal Analysis solver running directly in your browser.
        </p>
        <div className="card-grid-4">
          {[
            { icon: <Box size={17} />, title: 'Genuine 3D WebGL', desc: 'True Three.js hardware models with 2.54 mm breadboard pitch, shadows, and orbit controls.' },
            { icon: <Zap size={17} />, title: 'MNA Circuit Solver', desc: 'Backward-Euler capacitors, Newton-Raphson diodes, NE555 latch core, and live pin voltages.' },
            { icon: <Waves size={17} />, title: '4-Channel Scope', desc: 'Plot real solved node waveforms with DC/AC coupling, logic analyzer, and captures.' },
            { icon: <Code2 size={17} />, title: 'Arduino Runtime', desc: 'Integrated editor with pinMode, digitalWrite, analogRead, delay, millis & Serial monitor.' },
            { icon: <Layers size={17} />, title: 'Dual 2D / 3D Sync', desc: 'Switch effortlessly between crisp vector breadboard schematics and full 3D WebGL.' },
            { icon: <SlidersHorizontal size={17} />, title: 'Environment Lab', desc: 'Adjust ambient temperature (°C) and light (lx) sliders to drive LDR and NTC circuits.' },
            { icon: <Radio size={17} />, title: 'Diagnostics Engine', desc: 'Instant LED overcurrent, resistor overpower, and unpowered supply rail warnings.' },
            { icon: <Cpu size={17} />, title: 'Full Export Suite', desc: 'Save/load local projects, undo/redo, JSON, SVG, PNG, Arduino .ino, and circuit print.' },
          ].map((f) => (
            <div key={f.title} className="eng-card" style={{ cursor: 'default' }}>
              <div className="cat-icon-box">{f.icon}</div>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>{f.title}</div>
              <div className="eng-card-desc">{f.desc}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ==================== FOOTER ==================== */}
      <footer className="home-footer">
        <div className="home-footer-grid">
          <div className="footer-brand-col">
            <span className="brand-mark" style={{ fontSize: 18 }}>
              <span className="brand-tri">tri</span>
              <span className="brand-colon">:</span>
              <span>card</span>
            </span>
            <span className="pill-tag accent" style={{ width: 'fit-content' }}>
              Zero raster component photos
            </span>
          </div>

          <div className="footer-col">
            <div className="footer-col-title">Platform</div>
            <button onClick={onOpenLearn}>Learn from Basic</button>
            <button onClick={() => scrollTo('live-demo')}>Live Demo</button>
            <button onClick={() => scrollTo('templates')}>Circuit Templates</button>
            <button onClick={() => scrollTo('categories')}>Hardware Library</button>
            <button onClick={() => scrollTo('features')}>Features</button>
            <button className="footer-launch-link" onClick={() => onOpenSimulator(undefined, '2d')}>
              Launch Simulator <Play size={10} />
            </button>
          </div>

          <div className="footer-col">
            <div className="footer-col-title">Connect & Reviews</div>
            <a
              className="footer-action-btn"
              href="https://www.linkedin.com/in/anuj-tripathi-7524913a5/"
              target="_blank"
              rel="noopener noreferrer"
            >
              <Linkedin size={14} color="#B78AFF" />
              <span>LinkedIn — Anuj Tripathi</span>
              <ArrowUpRight size={13} className="footer-arrow" />
            </a>
            <a
              className="footer-action-btn"
              href="https://mail.google.com/mail/?view=cm&fs=1&to=anujtripathi8155@gmail.com&su=TRICARD%20V4%20Review%20%26%20Feedback"
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageSquare size={14} color="#34D399" />
              <span>Send Review via Gmail</span>
              <ArrowUpRight size={13} className="footer-arrow" />
            </a>
            <a className="footer-email-link mono" href="mailto:anujtripathi8155@gmail.com">
              <Mail size={12} /> anujtripathi8155@gmail.com
            </a>
          </div>
        </div>

        <div className="home-footer-bottom">
          <div>
            Made by <span className="footer-author">Anuj Tripathi</span>
          </div>
          <div className="mono">© 2026 TRICARD V4 · Built for electronics makers</div>
        </div>
      </footer>
    </div>
  );
};
