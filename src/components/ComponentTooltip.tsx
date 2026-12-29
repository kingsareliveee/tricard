import React, { useLayoutEffect, useRef, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Compass, X, Zap } from 'lucide-react';
import { CircuitComponent, SimCompReading } from '../types/circuit';
import { getComponentGuide } from '../data/componentGuides';
import { fmtI, fmtP, fmtV } from '../utils/geometry';

interface ComponentTooltipProps {
  id: string;
  comp: CircuitComponent;
  roleInLevel?: string;
  reading?: SimCompReading;
  pinned: boolean;
  /** Cursor coordinates in viewport pixels (used when floating on hover) */
  position?: { x: number; y: number } | null;
  onClose?: () => void;
}

export const ComponentTooltip: React.FC<ComponentTooltipProps> = ({
  id,
  comp,
  roleInLevel,
  reading,
  pinned,
  position,
  onClose,
}) => {
  const guide = getComponentGuide(comp.type);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [measuredH, setMeasuredH] = useState(pinned ? 210 : 68);

  // Collapse "More" when switching to a different component
  React.useEffect(() => {
    setExpanded(false);
  }, [comp.id]);

  useLayoutEffect(() => {
    if (!pinned && cardRef.current) {
      const h = cardRef.current.getBoundingClientRect().height;
      if (h > 20 && Math.abs(h - measuredH) > 4) setMeasuredH(h);
    }
  }, [pinned, comp.id, measuredH]);

  const badgeText = reading?.burned
    ? 'OVERLOAD'
    : reading?.current !== undefined && Number.isFinite(reading.current) && Math.abs(reading.current) > 0.0001
    ? fmtI(reading.current)
    : reading?.voltageDrop !== undefined && Number.isFinite(reading.voltageDrop)
    ? fmtV(reading.voltageDrop)
    : reading?.rpm !== undefined && Number.isFinite(reading.rpm)
    ? `${Math.round(reading.rpm)} RPM`
    : null;

  // Tier 2: Ultra-compact hover pill (<= 10 words, zero breadboard clutter)
  if (!pinned) {
    const cardW = 228;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    const margin = 14;
    const px = position?.x ?? vw / 2;
    const py = position?.y ?? vh / 2;
    const left = px + margin + cardW > vw - 10 ? Math.max(10, px - cardW - margin) : Math.max(10, px + margin);
    const top = py - measuredH - margin > 60 ? py - measuredH - margin : Math.min(vh - measuredH - 12, py + margin);

    return (
      <div
        ref={cardRef}
        id={id}
        className={`learn-pill-tip ${reading?.burned ? 'warn' : ''}`}
        style={{ position: 'fixed', left, top }}
        role="tooltip"
        aria-label={`${guide.title}: ${guide.shortTip ?? guide.whatIsIt}`}
      >
        <div className="learn-pill-tip-row">
          <span className="learn-pill-tip-title">{guide.title}</span>
          {badgeText && (
            <span className={`learn-pill-tip-val mono ${reading?.burned ? 'err' : ''}`}>
              {badgeText}
            </span>
          )}
        </div>
        <div className="learn-pill-tip-sub">{roleInLevel ?? guide.shortTip ?? guide.whatIsIt}</div>
      </div>
    );
  }

  // Tier 3: Pinned compact card with optional "More" progressive disclosure
  const liveMetrics: { label: string; value: string; warn?: boolean }[] = [];
  if (reading) {
    if (reading.voltageDrop !== undefined && Number.isFinite(reading.voltageDrop)) {
      liveMetrics.push({ label: 'ΔV', value: fmtV(reading.voltageDrop) });
    }
    if (reading.current !== undefined && Number.isFinite(reading.current)) {
      liveMetrics.push({ label: 'I', value: fmtI(reading.current), warn: Boolean(reading.burned) });
    }
    if (reading.power !== undefined && Number.isFinite(reading.power) && reading.power > 0.0001) {
      liveMetrics.push({ label: 'P', value: fmtP(reading.power), warn: Boolean(reading.burned) });
    }
    if (reading.rpm !== undefined && Number.isFinite(reading.rpm)) {
      liveMetrics.push({ label: 'RPM', value: String(Math.round(reading.rpm)) });
    }
    if (reading.extra) {
      for (const [k, v] of Object.entries(reading.extra)) {
        liveMetrics.push({ label: k.toUpperCase(), value: String(v) });
      }
    }
  }
  const topPins = reading ? Object.entries(reading.pins).slice(0, 4) : [];

  return (
    <div
      ref={cardRef}
      id={id}
      className="learn-tooltip pinned"
      role="region"
      aria-label={`${guide.title} details`}
      aria-live="polite"
    >
      <div className="learn-tooltip-head">
        <div>
          <span className="learn-tooltip-kicker mono">{comp.label}</span>
          <h3 className="learn-tooltip-title">{guide.title}</h3>
        </div>
        <button
          type="button"
          className="learn-tooltip-close"
          onClick={onClose}
          aria-label="Close component card"
          title="Close (Esc)"
        >
          <X size={13} />
        </button>
      </div>

      <p className="learn-tooltip-what">{roleInLevel ?? guide.whatIsIt}</p>

      {(guide.formula || guide.polarityTip) && (
        <div className="learn-tag-row">
          {guide.formula && (
            <span className="learn-mini-tag mono">
              <Zap size={10} aria-hidden="true" /> {guide.formula}
            </span>
          )}
          {guide.polarityTip && (
            <span className="learn-mini-tag sky">
              <Compass size={10} aria-hidden="true" /> {guide.polarityTip}
            </span>
          )}
        </div>
      )}

      {reading?.warning && (
        <div className="learn-tooltip-warn" role="alert">
          <AlertTriangle size={12} aria-hidden="true" /> {reading.warning}
        </div>
      )}

      {liveMetrics.length > 0 && (
        <div className="learn-live-strip mono">
          {liveMetrics.slice(0, 3).map((m) => (
            <span key={m.label} className={m.warn ? 'warn' : ''}>
              <em>{m.label}</em> {m.value}
            </span>
          ))}
        </div>
      )}

      <button
        type="button"
        className="learn-more-btn"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        {expanded ? 'Less' : 'More'}
        {expanded ? <ChevronUp size={12} aria-hidden="true" /> : <ChevronDown size={12} aria-hidden="true" />}
      </button>

      {expanded && (
        <div className="learn-more-body">
          <p>{guide.howItWorks}</p>
          {guide.watchOut && (
            <div className="learn-tooltip-tip">⚠ {guide.watchOut}</div>
          )}
          {topPins.length > 0 && (
            <div className="learn-pins-row mono">
              {topPins.map(([pid, pr]) => (
                <span key={pid} className="learn-pin-chip">
                  {pid}: {fmtV(pr.voltage)}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
