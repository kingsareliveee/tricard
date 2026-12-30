import { CircuitComponent, ComponentDef, PinDef } from '../types/circuit';
import { COMP_MAP } from '../data/components';

export interface BreadboardHole {
  pinId: string;
  label: string;
  dx: number;
  dy: number;
  /** Internal electrical strip ID (all holes sharing stripId are shorted together) */
  stripId: string;
  isPower?: 'pos' | 'neg';
}

export const BREADBOARD_ROW_Y: Record<string, number> = {
  'tp': 1,  // top +
  'tn': 2,  // top -
  'a': 4,
  'b': 5,
  'c': 6,
  'd': 7,
  'e': 8,
  // central IC ravine spanning 3 units (e=8 -> f=11)
  'f': 11,
  'g': 12,
  'h': 13,
  'i': 14,
  'j': 15,
  'bp': 17, // bottom +
  'bn': 18, // bottom -
};

export const BREADBOARD_ROWS_TOP = ['a', 'b', 'c', 'd', 'e'] as const;
export const BREADBOARD_ROWS_BOT = ['f', 'g', 'h', 'i', 'j'] as const;

export function isBreadboardType(type: string | undefined): boolean {
  return type === 'breadboard_170' || type === 'breadboard_400' || type === 'breadboard_830';
}

export function getBreadboardCols(type: string): number {
  if (type === 'breadboard_830') return 63;
  if (type === 'breadboard_170') return 17;
  return 30;
}

/**
 * Generates exact 2.54 mm pitch hole definitions for 400-pt or 830-pt breadboards.
 * Columns are 1..cols at dx = col + 1.
 */
export function getBreadboardHoles(type: string): BreadboardHole[] {
  const cols = getBreadboardCols(type);
  const holes: BreadboardHole[] = [];

  const isPowerCol = (c: number) => {
    // Realistic breadboard power rail spacing (cols 2..29 continuous on 400-pt so all jumper pins connect reliably)
    if (c === 1 || c === cols) return false;
    if (cols === 30) return true;
    if (c === 31 || c === 32 || c === 33) return false;
    return true;
  };

  for (let c = 1; c <= cols; c++) {
    const dx = c + 1;
    // Top & bottom power rails (170-pt mini breadboards have terminal strips only)
    if (type !== 'breadboard_170' && isPowerCol(c)) {
      const seg = cols === 63 && c > 32 ? 'R' : 'L';
      holes.push({ pinId: `tp_${c}`, label: `TOP+ ${c}`, dx, dy: BREADBOARD_ROW_Y.tp, stripId: `tp_${seg}`, isPower: 'pos' });
      holes.push({ pinId: `tn_${c}`, label: `TOP- ${c}`, dx, dy: BREADBOARD_ROW_Y.tn, stripId: `tn_${seg}`, isPower: 'neg' });
      holes.push({ pinId: `bp_${c}`, label: `BOT+ ${c}`, dx, dy: BREADBOARD_ROW_Y.bp, stripId: `bp_${seg}`, isPower: 'pos' });
      holes.push({ pinId: `bn_${c}`, label: `BOT- ${c}`, dx, dy: BREADBOARD_ROW_Y.bn, stripId: `bn_${seg}`, isPower: 'neg' });
    }
    // Terminal strip top (a-e shorted)
    for (const r of BREADBOARD_ROWS_TOP) {
      holes.push({ pinId: `${r}_${c}`, label: `${r.toUpperCase()}${c}`, dx, dy: BREADBOARD_ROW_Y[r], stripId: `top_${c}` });
    }
    // Terminal strip bottom (f-j shorted)
    for (const r of BREADBOARD_ROWS_BOT) {
      holes.push({ pinId: `${r}_${c}`, label: `${r.toUpperCase()}${c}`, dx, dy: BREADBOARD_ROW_Y[r], stripId: `bot_${c}` });
    }
  }
  return holes;
}

const bbCache = new Map<string, BreadboardHole[]>();
export function getCachedBreadboardHoles(type: string): BreadboardHole[] {
  let list = bbCache.get(type);
  if (!list) {
    list = getBreadboardHoles(type);
    bbCache.set(type, list);
  }
  return list;
}

/** Rotate local offset (dx, dy) around (0, 0) by degrees (0/90/180/270) */
export function rotateOffset(dx: number, dy: number, rotation: number): [number, number] {
  const r = ((rotation % 360) + 360) % 360;
  if (r === 90) return [-dy, dx];
  if (r === 180) return [-dx, -dy];
  if (r === 270) return [dy, -dx];
  return [dx, dy];
}

/** World position (in grid units) of a component pin */
export function getPinWorldPos(comp: CircuitComponent | null | undefined, pinId: string): [number, number] | null {
  if (!comp || !comp.type) return null;
  if (isBreadboardType(comp.type)) {
    const holes = getCachedBreadboardHoles(comp.type);
    const h = holes.find((x) => x.pinId === pinId);
    if (!h) return null;
    const [rx, ry] = rotateOffset(h.dx, h.dy, comp.rotation);
    return [comp.x + rx, comp.y + ry];
  }
  const def = COMP_MAP[comp.type];
  if (!def) return null;
  const pin = def.pins.find((p) => p.id === pinId);
  if (!pin) return null;
  const [rx, ry] = rotateOffset(pin.dx, pin.dy, comp.rotation);
  return [comp.x + rx, comp.y + ry];
}

export function getComponentPins(comp: CircuitComponent | null | undefined): { pin: PinDef; wx: number; wy: number }[] {
  if (!comp || !comp.type || isBreadboardType(comp.type)) {
    return [];
  }
  const def: ComponentDef | undefined = COMP_MAP[comp.type];
  if (!def) return [];
  return def.pins.map((pin) => {
    const [rx, ry] = rotateOffset(pin.dx, pin.dy, comp.rotation);
    return { pin, wx: comp.x + rx, wy: comp.y + ry };
  });
}

/** Find breadboard hole IDs whose internal strip shares a given hole coordinate */
export function getBreadboardStripAt(
  components: CircuitComponent[],
  wx: number,
  wy: number,
  eps = 0.25
): { compId: string; stripId: string; holeId: string } | null {
  for (const c of components) {
    if (!c || !isBreadboardType(c.type)) continue;
    const holes = getCachedBreadboardHoles(c.type);
    for (const h of holes) {
      const [rx, ry] = rotateOffset(h.dx, h.dy, c.rotation);
      if (Math.abs(c.x + rx - wx) <= eps && Math.abs(c.y + ry - wy) <= eps) {
        return { compId: c.id, stripId: `${c.id}::${h.stripId}`, holeId: h.pinId };
      }
    }
  }
  return null;
}

/** Format voltage/current/resistance cleanly for engineering readouts */
export function fmtV(v: number): string {
  if (!Number.isFinite(v)) return '0.000 V';
  if (Math.abs(v) < 0.0005) return '0.000 V';
  if (Math.abs(v) < 1) return `${(v * 1000).toFixed(1)} mV`;
  return `${v.toFixed(3)} V`;
}

export function fmtI(a: number): string {
  if (!Number.isFinite(a)) return '0.000 mA';
  const abs = Math.abs(a);
  if (abs === 0) return '0.000 A';
  if (abs < 1e-9) return `${(a * 1e12).toFixed(2)} pA`;
  if (abs < 1e-6) return `${(a * 1e9).toFixed(2)} nA`;
  if (abs < 1e-3) return `${(a * 1e6).toFixed(2)} µA`;
  if (abs < 1) return `${(a * 1e3).toFixed(2)} mA`;
  return `${a.toFixed(3)} A`;
}

export function fmtP(w: number): string {
  if (!Number.isFinite(w)) return '0.00 mW';
  const abs = Math.abs(w);
  if (abs < 1e-6) return `${(w * 1e9).toFixed(1)} nW`;
  if (abs < 1e-3) return `${(w * 1e6).toFixed(1)} µW`;
  if (abs < 1) return `${(w * 1e3).toFixed(2)} mW`;
  return `${w.toFixed(3)} W`;
}

export function fmtOhms(r: number): string {
  if (r >= 1e6) return `${(r / 1e6).toFixed(r % 1e6 === 0 ? 0 : 2)} MΩ`;
  if (r >= 1e3) return `${(r / 1e3).toFixed(r % 1e3 === 0 ? 0 : 1)} kΩ`;
  return `${r} Ω`;
}

export function fmtCap(uf: number): string {
  if (uf >= 1) return `${uf} µF`;
  if (uf >= 0.001) return `${Math.round(uf * 1000)} nF`;
  return `${Math.round(uf * 1e6)} pF`;
}

/** Compute 4-band resistor colors for a resistance in Ohms */
export function resistorBands(ohms: number): [string, string, string, string] {
  const colors = ['#1c1917', '#78350f', '#dc2626', '#ea580c', '#eab308', '#16a34a', '#2563eb', '#7c3aed', '#6b7280', '#f3f4f6'];
  const val = Math.max(1, ohms);
  const exp = Math.floor(Math.log10(val)) - 1;
  const sig = Math.round(val / Math.pow(10, exp));
  const d1 = Math.min(9, Math.max(0, Math.floor(sig / 10)));
  const d2 = Math.min(9, Math.max(0, sig % 10));
  const mul = Math.min(9, Math.max(0, exp));
  return [colors[d1], colors[d2], colors[mul], '#d4af37'];
}

/** Simple Manhattan orthogonal path between two grid points with optional bends, flip, or straight mode */
export function computeWirePath(
  from: [number, number],
  to: [number, number],
  bends: [number, number][] = [],
  opts?: { flipBend?: boolean; straight?: boolean }
): [number, number][] {
  if (bends.length > 0) {
    return [from, ...bends, to];
  }
  if (opts?.straight) {
    return [from, to];
  }
  const [x1, y1] = from;
  const [x2, y2] = to;
  if (Math.abs(x1 - x2) < 0.05 || Math.abs(y1 - y2) < 0.05) {
    return [from, to];
  }
  if (opts?.flipBend) {
    return [from, [x1, y2], to];
  }
  // Clean L or Z route favoring straight segments
  const midY = Math.round((y1 + y2) / 2);
  if (Math.abs(y1 - y2) > Math.abs(x1 - x2) * 0.4) {
    return [from, [x1, midY], [x2, midY], to];
  }
  return [from, [x2, y1], to];
}

export function uid(prefix = 'c'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}
