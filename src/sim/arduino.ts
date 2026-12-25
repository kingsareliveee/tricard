/**
 * Lightweight Arduino sketch interpreter supporting:
 * pinMode, digitalWrite, digitalRead, analogRead, analogWrite,
 * delay, millis, Serial.begin/print/println, variables, if/else, for loops.
 */

export interface ArduinoPinState {
  mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';
  value: number; // 0..1 (digital 0/1 or PWM duty cycle)
}

export interface ArduinoRuntimeState {
  compiled: boolean;
  errors: string[];
  pins: Record<string, ArduinoPinState>;
  serialLines: string[];
  millis: number;
  waitUntilMs: number;
  vars: Record<string, number>;
  loopStmts: string[];
  pc: number;
  initialized: boolean;
}

export function createArduinoState(): ArduinoRuntimeState {
  return {
    compiled: false,
    errors: [],
    pins: {},
    serialLines: [],
    millis: 0,
    waitUntilMs: 0,
    vars: { HIGH: 1, LOW: 0, LED_BUILTIN: 13, A0: 14, A1: 15, A2: 16, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2 },
    loopStmts: [],
    pc: 0,
    initialized: false,
  };
}

function stripComments(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
}

function extractBody(code: string, fnName: string): string | null {
  const re = new RegExp(`void\\s+${fnName}\\s*\\(\\s*\\)\\s*\\{`);
  const m = re.exec(code);
  if (!m) return null;
  let depth = 0;
  let start = m.index + m[0].length;
  for (let i = m.index + m[0].length - 1; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}') {
      depth--;
      if (depth === 0) return code.slice(start, i);
    }
  }
  return null;
}

function pinNameFromNum(n: number): string {
  const r = Math.round(n);
  if (r === 14) return 'A0';
  if (r === 15) return 'A1';
  if (r === 16) return 'A2';
  return `D${r}`;
}

export function compileArduino(rawCode: string): ArduinoRuntimeState {
  const st = createArduinoState();
  const clean = stripComments(rawCode);

  // Check balanced braces
  let depth = 0;
  for (const ch of clean) {
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    if (depth < 0) {
      st.errors.push('Syntax error: unmatched closing brace "}"');
      return st;
    }
  }
  if (depth !== 0) {
    st.errors.push('Syntax error: unclosed brace "{"');
    return st;
  }

  // Parse #define
  const defRe = /#define\s+([A-Za-z_]\w*)\s+([^\n]+)/g;
  let dm: RegExpExecArray | null;
  while ((dm = defRe.exec(clean))) {
    const num = Number(dm[2].trim());
    if (Number.isFinite(num)) st.vars[dm[1]] = num;
  }

  // Parse top-level int/const/float declarations outside functions
  const setupBody = extractBody(clean, 'setup');
  const loopBody = extractBody(clean, 'loop');

  if (setupBody === null && loopBody === null) {
    st.errors.push('Missing required void setup() and/or void loop() functions.');
    return st;
  }

  // Global vars before first void
  const firstFn = clean.search(/void\s+(setup|loop)\s*\(/);
  if (firstFn > 0) {
    const globals = clean.slice(0, firstFn);
    const gvRe = /(?:const\s+)?(?:int|long|float|double|unsigned\s+long|bool)\s+([A-Za-z_]\w*)\s*=\s*([^;]+);/g;
    let gm: RegExpExecArray | null;
    while ((gm = gvRe.exec(globals))) {
      const val = evalExpr(gm[2].trim(), st, {});
      st.vars[gm[1]] = val;
    }
  }

  // Execute setup() once right away
  if (setupBody) {
    execBlock(setupBody, st, {});
  }

  st.loopStmts = loopBody ? splitStatements(loopBody) : [];
  st.compiled = true;
  st.initialized = true;
  st.serialLines.push('[TRICARD] Compiled successfully (ATmega328P subset)');
  return st;
}

function splitStatements(body: string): string[] {
  const out: string[] = [];
  let cur = '';
  let depth = 0;
  let pDepth = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '(') pDepth++;
    if (ch === ')') pDepth--;
    if (ch === '{') depth++;
    if (ch === '}') {
      depth--;
      cur += ch;
      if (depth === 0 && cur.trim()) {
        // Check if followed by else
        const rest = body.slice(i + 1).trimStart();
        if (!rest.startsWith('else')) {
          out.push(cur.trim());
          cur = '';
        }
        continue;
      }
      continue;
    }
    if (ch === ';' && depth === 0 && pDepth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function evalExpr(expr: string, st: ArduinoRuntimeState, pinVoltages: Record<string, number>): number {
  const e = expr.trim();
  if (!e) return 0;
  if (e === 'true') return 1;
  if (e === 'false') return 0;
  if (e === 'millis()') return Math.floor(st.millis);

  const dr = /^digitalRead\s*\(([^)]+)\)$/.exec(e);
  if (dr) {
    const p = pinNameFromNum(evalExpr(dr[1], st, pinVoltages));
    return (pinVoltages[p] ?? 0) >= 2.2 ? 1 : 0;
  }
  const ar = /^analogRead\s*\(([^)]+)\)$/.exec(e);
  if (ar) {
    const p = pinNameFromNum(evalExpr(ar[1], st, pinVoltages));
    const v = Math.max(0, Math.min(5, pinVoltages[p] ?? 0));
    return Math.round((v / 5) * 1023);
  }

  // Substitute known variable names and evaluate safely
  const safe = e.replace(/\b([A-Za-z_]\w*)\b/g, (name) => {
    if (name === 'millis') return String(Math.floor(st.millis));
    if (name in st.vars) return String(st.vars[name]);
    return '0';
  });
  try {
    if (/^[0-9+\-*/%().<>=!&|?: \t]+$/.test(safe)) {
      // eslint-disable-next-line no-new-func
      const val = Function(`"use strict"; return Number(${safe});`)();
      return Number.isFinite(val) ? val : 0;
    }
  } catch {
    return 0;
  }
  return 0;
}

function formatSerialArg(arg: string, st: ArduinoRuntimeState, pinVoltages: Record<string, number>): string {
  const t = arg.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1);
  }
  return String(evalExpr(t, st, pinVoltages));
}

function execBlock(body: string, st: ArduinoRuntimeState, pinVoltages: Record<string, number>) {
  const stmts = splitStatements(body);
  for (const s of stmts) {
    execStmt(s, st, pinVoltages);
  }
}

function execStmt(stmt: string, st: ArduinoRuntimeState, pinVoltages: Record<string, number>): boolean {
  const s = stmt.trim();
  if (!s) return false;

  // Serial.begin
  if (/^Serial\.begin\s*\(/.test(s)) return false;

  // Serial.println / print
  const ser = /^Serial\.(println|print)\s*\(([\s\S]*)\)$/.exec(s);
  if (ser) {
    const txt = formatSerialArg(ser[2], st, pinVoltages);
    if (ser[1] === 'println') {
      st.serialLines.push(txt);
    } else {
      if (st.serialLines.length === 0) st.serialLines.push(txt);
      else st.serialLines[st.serialLines.length - 1] += txt;
    }
    if (st.serialLines.length > 120) st.serialLines.shift();
    return false;
  }

  // pinMode(pin, mode)
  const pm = /^pinMode\s*\(([^,]+),([^)]+)\)$/.exec(s);
  if (pm) {
    const p = pinNameFromNum(evalExpr(pm[1], st, pinVoltages));
    const m = pm[2].trim();
    st.pins[p] = {
      mode: m === 'OUTPUT' ? 'OUTPUT' : m === 'INPUT_PULLUP' ? 'INPUT_PULLUP' : 'INPUT',
      value: st.pins[p]?.value ?? 0,
    };
    return false;
  }

  // digitalWrite(pin, val)
  const dw = /^digitalWrite\s*\(([^,]+),([^)]+)\)$/.exec(s);
  if (dw) {
    const p = pinNameFromNum(evalExpr(dw[1], st, pinVoltages));
    const v = evalExpr(dw[2], st, pinVoltages) ? 1 : 0;
    st.pins[p] = { mode: 'OUTPUT', value: v };
    return false;
  }

  // analogWrite(pin, val)
  const aw = /^analogWrite\s*\(([^,]+),([^)]+)\)$/.exec(s);
  if (aw) {
    const p = pinNameFromNum(evalExpr(aw[1], st, pinVoltages));
    const v = Math.max(0, Math.min(255, evalExpr(aw[2], st, pinVoltages))) / 255;
    st.pins[p] = { mode: 'OUTPUT', value: v };
    return false;
  }

  // delay(ms)
  const dl = /^delay\s*\(([^)]+)\)$/.exec(s);
  if (dl) {
    const ms = Math.max(10, evalExpr(dl[1], st, pinVoltages));
    st.waitUntilMs = st.millis + ms;
    return true; // yield
  }

  // Variable declaration / assignment
  const vd = /^(?:const\s+)?(?:int|long|float|double|unsigned\s+long|bool)\s+([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(s);
  if (vd) {
    st.vars[vd[1]] = evalExpr(vd[2], st, pinVoltages);
    return false;
  }
  const inc = /^([A-Za-z_]\w*)\s*\+\+$/.exec(s);
  if (inc) {
    st.vars[inc[1]] = (st.vars[inc[1]] ?? 0) + 1;
    return false;
  }
  const dec = /^([A-Za-z_]\w*)\s*--$/.exec(s);
  if (dec) {
    st.vars[dec[1]] = (st.vars[dec[1]] ?? 0) - 1;
    return false;
  }
  const asg = /^([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(s);
  if (asg) {
    st.vars[asg[1]] = evalExpr(asg[2], st, pinVoltages);
    return false;
  }

  // if (...) { ... } else { ... }
  const ifm = /^if\s*\(([^)]+)\)\s*\{([\s\S]*)\}(?:\s*else\s*\{([\s\S]*)\})?$/.exec(s);
  if (ifm) {
    const cond = evalExpr(ifm[1], st, pinVoltages);
    if (cond) execBlock(ifm[2], st, pinVoltages);
    else if (ifm[3]) execBlock(ifm[3], st, pinVoltages);
    return false;
  }

  // Simple for (int i = 0; i < N; i++) { ... }
  const fm = /^for\s*\([^;]*=\s*([^;]+);\s*([A-Za-z_]\w*)\s*(<=|<|>=|>)\s*([^;]+);[^)]*\)\s*\{([\s\S]*)\}$/.exec(s);
  if (fm) {
    const vname = fm[2];
    const op = fm[3];
    const limit = evalExpr(fm[4], st, pinVoltages);
    st.vars[vname] = evalExpr(fm[1], st, pinVoltages);
    let guard = 0;
    while (guard++ < 64) {
      const cur = st.vars[vname];
      const ok = op === '<' ? cur < limit : op === '<=' ? cur <= limit : op === '>' ? cur > limit : cur >= limit;
      if (!ok) break;
      execBlock(fm[5], st, pinVoltages);
      st.vars[vname] = cur + (op.startsWith('<') ? 1 : -1);
    }
    return false;
  }

  return false;
}

export function stepArduino(st: ArduinoRuntimeState, dtSec: number, pinVoltages: Record<string, number>) {
  if (!st.compiled || st.loopStmts.length === 0) return;
  st.millis += dtSec * 1000;
  if (st.millis < st.waitUntilMs) return;

  let safety = 0;
  while (safety++ < 32) {
    if (st.pc >= st.loopStmts.length) st.pc = 0;
    const stmt = st.loopStmts[st.pc];
    st.pc++;
    const yielded = execStmt(stmt, st, pinVoltages);
    if (yielded || st.pc === 0) break;
  }
}

export const DEFAULT_ARDUINO_CODE = `// TRICARD V4 — Built-in Arduino Sketch Subset
// Supported: pinMode, digitalWrite, digitalRead,
// analogRead, analogWrite, delay, millis, Serial

const int LED_PIN = 13;

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("TRICARD V4 Arduino Ready");
}

void loop() {
  digitalWrite(LED_PIN, HIGH);
  Serial.println("D13 HIGH");
  delay(500);
  digitalWrite(LED_PIN, LOW);
  Serial.println("D13 LOW");
  delay(500);
}
`;
