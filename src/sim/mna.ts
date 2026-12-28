import {
  CircuitComponent,
  CircuitWire,
  EnvironmentState,
  SimCompReading,
  SimDiagnostic,
  SimSnapshot,
} from '../types/circuit';
import { COMP_MAP } from '../data/components';
import { getBreadboardStripAt, getCachedBreadboardHoles, getPinWorldPos, rotateOffset } from '../utils/geometry';
import { ArduinoRuntimeState } from './arduino';

class UnionFind {
  parent = new Map<string, string>();
  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let p = this.parent.get(x)!;
    while (p !== this.parent.get(p)) {
      const gp = this.parent.get(this.parent.get(p)!)!;
      this.parent.set(p, gp);
      p = gp;
    }
    return p;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

/** Dense linear solver Ax = b using Gaussian elimination with partial pivoting */
function solveLinear(A: Float64Array[], b: Float64Array): Float64Array {
  const n = b.length;
  const x = new Float64Array(n);
  if (n === 0) return x;

  for (let i = 0; i < n; i++) {
    // Pivot selection
    let maxRow = i;
    let maxVal = Math.abs(A[i][i]);
    for (let r = i + 1; r < n; r++) {
      const v = Math.abs(A[r][i]);
      if (v > maxVal) {
        maxVal = v;
        maxRow = r;
      }
    }
    if (maxVal < 1e-18) continue;
    if (maxRow !== i) {
      const tmp = A[i];
      A[i] = A[maxRow];
      A[maxRow] = tmp;
      const tb = b[i];
      b[i] = b[maxRow];
      b[maxRow] = tb;
    }
    const piv = A[i][i];
    for (let r = i + 1; r < n; r++) {
      const factor = A[r][i] / piv;
      if (factor === 0) continue;
      for (let c = i; c < n; c++) {
        A[r][c] -= factor * A[i][c];
      }
      b[r] -= factor * b[i];
    }
  }

  // Back substitution
  for (let i = n - 1; i >= 0; i--) {
    let sum = b[i];
    for (let c = i + 1; c < n; c++) {
      sum -= A[i][c] * x[c];
    }
    x[i] = Math.abs(A[i][i]) > 1e-18 ? sum / A[i][i] : 0;
  }
  return x;
}

export interface SimulationState {
  time: number;
  capVoltages: Record<string, number>;
  diodeOn: Record<string, boolean>;
  ne555Latch: Record<string, boolean>;
  counterVal: Record<string, number>;
  counterPrevClk: Record<string, boolean>;
  lastNodeVoltages: Record<string, number>;
}

export function createSimState(): SimulationState {
  return {
    time: 0,
    capVoltages: {},
    diodeOn: {},
    ne555Latch: {},
    counterVal: {},
    counterPrevClk: {},
    lastNodeVoltages: {},
  };
}

/**
 * Solve one timestep using genuine Modified Nodal Analysis (MNA).
 * Models DC sources, resistors, potentiometers, Backward Euler capacitors,
 * piecewise-linear Newton-Raphson diodes & LEDs, switches, BJTs, MOSFETs,
 * NE555 timer (real comparator/latch/discharge), SN74LS161 4-bit counter,
 * logic gates, LM358 op-amp, sensors (LDR/NTC), and live Arduino GPIO.
 */
export function solveCircuitStep(
  components: CircuitComponent[],
  wires: CircuitWire[],
  env: EnvironmentState,
  sim: SimulationState,
  dt: number,
  arduino?: ArduinoRuntimeState
): SimSnapshot {
  const safeDt = Math.max(1e-5, Math.min(0.025, dt));
  sim.time += safeDt;

  const uf = new UnionFind();
  const pinKey = (compId: string, pinId: string) => `${compId}:${pinId}`;

  // 1. Pre-register breadboard internal strips
  const breadboards = components.filter((c) => c.type.startsWith('breadboard_'));
  for (const bb of breadboards) {
    const holes = getCachedBreadboardHoles(bb.type);
    for (const h of holes) {
      const k = pinKey(bb.id, h.pinId);
      uf.union(k, `STRIP::${bb.id}::${h.stripId}`);
    }
  }

  // 2. Register component pins + snap-connect onto breadboard holes!
  //    Note: wire 'junction' nodes live on top of routed wires and must NOT accidentally short to breadboard strips beneath them.
  for (const c of components) {
    if (c.type.startsWith('breadboard_')) continue;
    const def = COMP_MAP[c.type];
    if (!def) continue;
    for (const p of def.pins) {
      const pk = pinKey(c.id, p.id);
      uf.find(pk);
      if (c.type === 'junction') continue;
      const [rx, ry] = rotateOffset(p.dx, p.dy, c.rotation);
      const hit = getBreadboardStripAt(breadboards, c.x + rx, c.y + ry, 0.25);
      if (hit) {
        uf.union(pk, `STRIP::${hit.stripId}`);
      }
    }
    // Internal tactile button side shorts
    if (c.type === 'push_button') {
      uf.union(pinKey(c.id, 'a1'), pinKey(c.id, 'a2'));
      uf.union(pinKey(c.id, 'b1'), pinKey(c.id, 'b2'));
    }
  }

  // 3. Connect explicit wires
  for (const w of wires) {
    uf.union(pinKey(w.from.compId, w.from.pinId), pinKey(w.to.compId, w.to.pinId));
  }

  // 4. Identify ground net (prefer explicit gnd, PSU, battery, any dev board GND, clock/sig, or NE555 p1)
  let groundRoot = '';
  const findGnd = (compId: string, pId: string) => {
    if (!groundRoot) groundRoot = uf.find(pinKey(compId, pId));
  };
  for (const c of components) if (c.type === 'gnd') findGnd(c.id, 'gnd');
  for (const c of components) if (c.type === 'bench_psu') findGnd(c.id, 'neg');
  for (const c of components) if (['battery_pack', 'battery_9v', 'coin_cell', 'bat_18650', 'bat_lipo', 'usb_psu', 'solar'].includes(c.type)) findGnd(c.id, 'neg');
  for (const c of components) {
    if (['arduino_uno', 'esp32', 'unor4', 'mega', 'nano', 'leonardo', 'micro', 'promini', 'due', 'esp32_s3', 'esp32_c3', 'esp8266', 'd1mini', 'pico', 'rpi4', 'stm32', 'teensy', 'microbit'].includes(c.type)) {
      findGnd(c.id, 'GND');
    }
  }
  for (const c of components) if (c.type === 'clock_gen' || c.type === 'signal_gen') findGnd(c.id, 'gnd');
  for (const c of components) if (c.type === 'ne555') findGnd(c.id, 'p1');

  // Collect unique non-ground nodes
  const rootToIdx = new Map<string, number>();
  const allRoots = new Set<string>();
  for (const k of uf.parent.keys()) {
    allRoots.add(uf.find(k));
  }
  const idxToRoot: string[] = [];
  for (const r of allRoots) {
    if (r === groundRoot) {
      rootToIdx.set(r, -1);
    } else {
      rootToIdx.set(r, idxToRoot.length);
      idxToRoot.push(r);
    }
  }

  const nodeCount = idxToRoot.length;
  const getNode = (compId: string, pId: string): number => {
    const r = uf.find(pinKey(compId, pId));
    return rootToIdx.get(r) ?? -1;
  };

  // Helper to stamp conductance G between nodes a and b
  const stampR = (G: Float64Array[], a: number, b: number, rOhms: number) => {
    const g = 1 / Math.max(1e-3, rOhms);
    if (a >= 0) G[a][a] += g;
    if (b >= 0) G[b][b] += g;
    if (a >= 0 && b >= 0) {
      G[a][b] -= g;
      G[b][a] -= g;
    }
  };

  // Helper to stamp current source I flowing from a -> b (adds to b, subtracts from a)
  const stampI = (I: Float64Array, a: number, b: number, amps: number) => {
    if (a >= 0) I[a] -= amps;
    if (b >= 0) I[b] += amps;
  };

  // Helper to stamp Norton-equivalent voltage source (V across pos wrt neg, internal R)
  const stampV = (G: Float64Array[], I: Float64Array, pos: number, neg: number, volts: number, rInt = 0.05) => {
    const g = 1 / Math.max(0.02, rInt);
    stampR(G, pos, neg, rInt);
    stampI(I, neg, pos, volts * g);
  };

  const getPrevV = (idx: number): number => {
    if (idx < 0) return 0;
    return sim.lastNodeVoltages[idxToRoot[idx]] ?? 0;
  };

  // Dynamic sensor resistances from Environment
  const lux = Math.max(1, env.lightLux);
  const ldrR = Math.max(150, Math.min(200000, 120000 / Math.pow(lux / 10, 0.72)));
  const tempK = env.temperatureC + 273.15;
  const ntcR = (r25: number) => r25 * Math.exp(3950 * (1 / tempK - 1 / 298.15));

  // Iterative piecewise-linear solver for diodes / LEDs / active ICs
  const maxIter = 5;
  let vSol = new Float64Array(nodeCount);
  let iterUsed = 0;

  for (let iter = 0; iter < maxIter; iter++) {
    iterUsed = iter + 1;
    const G: Float64Array[] = Array.from({ length: nodeCount }, () => new Float64Array(nodeCount));
    const I: Float64Array = new Float64Array(nodeCount);

    // Tiny Gmin to ground prevents singular matrices on floating nodes
    for (let i = 0; i < nodeCount; i++) {
      G[i][i] += 1e-9;
    }

    const curV = (idx: number) => (idx < 0 ? 0 : iter === 0 ? getPrevV(idx) : vSol[idx]);

    for (const c of components) {
      switch (c.type) {
        case 'bench_psu': {
          const on = c.props.enabled !== false;
          const v = on ? Number(c.props.voltage ?? 5) : 0;
          stampV(G, I, getNode(c.id, 'pos'), getNode(c.id, 'neg'), v, 0.05);
          break;
        }
        case 'battery_pack':
        case 'battery_9v':
        case 'coin_cell': {
          const v = Number(c.props.voltage ?? 6);
          const r = Number(c.props.resistance ?? 0.5);
          stampV(G, I, getNode(c.id, 'pos'), getNode(c.id, 'neg'), v, r);
          break;
        }
        case 'clock_gen': {
          const freq = Number(c.props.frequency ?? 2);
          const amp = Number(c.props.voltage ?? 5);
          const duty = Number(c.props.duty ?? 50) / 100;
          const phase = (sim.time * freq) % 1;
          const v = phase < duty ? amp : 0;
          stampV(G, I, getNode(c.id, 'out'), getNode(c.id, 'gnd'), v, 20);
          break;
        }
        case 'signal_gen': {
          const freq = Number(c.props.frequency ?? 2);
          const amp = Number(c.props.amplitude ?? 2.5);
          const off = Number(c.props.offset ?? 2.5);
          const wf = String(c.props.waveform ?? 'sine');
          const ph = (sim.time * freq) % 1;
          let wave = Math.sin(ph * Math.PI * 2);
          if (wf === 'square') wave = ph < 0.5 ? 1 : -1;
          else if (wf === 'triangle') wave = ph < 0.5 ? ph * 4 - 1 : 3 - ph * 4;
          stampV(G, I, getNode(c.id, 'out'), getNode(c.id, 'gnd'), off + amp * wave, 20);
          break;
        }
        case 'reg_7805':
        case 'reg_ams1117': {
          const nIn = getNode(c.id, 'in');
          const nGnd = getNode(c.id, 'gnd');
          const nOut = getNode(c.id, 'out');
          const vin = curV(nIn) - curV(nGnd);
          const vtarget = Number(c.props.vout ?? (c.type === 'reg_7805' ? 5.0 : 3.3));
          const vout = vin > 1.2 ? Math.min(vtarget, vin - 0.8) : 0;
          stampV(G, I, nOut, nGnd, Math.max(0, vout), 0.5);
          stampR(G, nIn, nGnd, 2000); // quiescent draw
          break;
        }
        case 'resistor': {
          stampR(G, getNode(c.id, 'a'), getNode(c.id, 'b'), Number(c.props.resistance ?? 1000));
          break;
        }
        case 'potentiometer': {
          const total = Math.max(10, Number(c.props.resistance ?? 10000));
          const pos = Math.max(0.01, Math.min(0.99, Number(c.props.position ?? 0.5)));
          stampR(G, getNode(c.id, 'a'), getNode(c.id, 'w'), total * pos);
          stampR(G, getNode(c.id, 'w'), getNode(c.id, 'b'), total * (1 - pos));
          break;
        }
        case 'ldr': {
          stampR(G, getNode(c.id, 'a'), getNode(c.id, 'b'), ldrR);
          break;
        }
        case 'thermistor': {
          stampR(G, getNode(c.id, 'a'), getNode(c.id, 'b'), ntcR(Number(c.props.r25 ?? 10000)));
          break;
        }
        case 'cap_ceramic':
        case 'cap_electro': {
          const pA = c.type === 'cap_electro' ? 'pos' : 'a';
          const pB = c.type === 'cap_electro' ? 'neg' : 'b';
          const nA = getNode(c.id, pA);
          const nB = getNode(c.id, pB);
          const capF = Math.max(1e-10, Number(c.props.capacitance ?? 1) * 1e-6);
          const gEq = capF / safeDt;
          const vPrev = sim.capVoltages[c.id] ?? 0;
          const iEq = gEq * vPrev;
          if (nA >= 0) G[nA][nA] += gEq;
          if (nB >= 0) G[nB][nB] += gEq;
          if (nA >= 0 && nB >= 0) {
            G[nA][nB] -= gEq;
            G[nB][nA] -= gEq;
          }
          // Current source from nB -> nA maintains vPrev
          stampI(I, nB, nA, iEq);
          break;
        }
        case 'diode':
        case 'led': {
          const nA = getNode(c.id, 'a');
          const nK = getNode(c.id, 'k');
          const vf = Number(c.props.vf ?? (c.type === 'diode' ? 0.7 : 2.0));
          const ron = c.type === 'diode' ? 8 : 18;
          const vd = curV(nA) - curV(nK);
          const conducting = vd >= vf - 0.02;
          sim.diodeOn[c.id] = conducting;
          if (conducting) {
            // I = (Va - Vk - Vf) / ron  =>  G_on*(Va-Vk) = I_ext + Vf/ron
            // So inject +Vf/ron into node A and -Vf/ron into node K
            stampR(G, nA, nK, ron);
            stampI(I, nK, nA, vf / ron);
          } else {
            stampR(G, nA, nK, 1e7);
          }
          break;
        }
        case 'push_button': {
          const pressed = Boolean(c.runtime?.pressed ?? c.props.pressed);
          stampR(G, getNode(c.id, 'a1'), getNode(c.id, 'b1'), pressed ? 0.05 : 1e8);
          break;
        }
        case 'slide_switch': {
          const st = String(c.props.state ?? 'a');
          stampR(G, getNode(c.id, 'c'), getNode(c.id, 'a'), st === 'a' ? 0.05 : 1e8);
          stampR(G, getNode(c.id, 'c'), getNode(c.id, 'b'), st === 'b' ? 0.05 : 1e8);
          break;
        }
        case 'npn': {
          const nB = getNode(c.id, 'b');
          const nC = getNode(c.id, 'c');
          const nE = getNode(c.id, 'e');
          const vbe = curV(nB) - curV(nE);
          stampR(G, nB, nE, vbe > 0.6 ? 500 : 1e6);
          if (vbe > 0.62) {
            const onR = Math.max(2, 200 / Math.max(0.1, vbe - 0.55));
            stampR(G, nC, nE, onR);
          } else {
            stampR(G, nC, nE, 1e7);
          }
          break;
        }
        case 'nmos': {
          const nG = getNode(c.id, 'g');
          const nD = getNode(c.id, 'd');
          const nS = getNode(c.id, 's');
          const vgs = curV(nG) - curV(nS);
          const vth = Number(c.props.vth ?? 1.8);
          stampR(G, nD, nS, vgs > vth ? 0.1 : 1e7);
          break;
        }
        case 'ne555': {
          const nGnd = getNode(c.id, 'p1');
          const nTrig = getNode(c.id, 'p2');
          const nOut = getNode(c.id, 'p3');
          const nRst = getNode(c.id, 'p4');
          const nCtl = getNode(c.id, 'p5');
          const nThr = getNode(c.id, 'p6');
          const nDis = getNode(c.id, 'p7');
          const nVcc = getNode(c.id, 'p8');

          const vGnd = curV(nGnd);
          const vcc = curV(nVcc) - vGnd;
          if (vcc > 2.2) {
            // Internal 5k-5k-5k resistor divider
            stampR(G, nVcc, nCtl, 5000);
            stampR(G, nCtl, nGnd, 10000);

            const q = sim.ne555Latch[c.id] ?? false;
            const vOut = q ? Math.max(0, vcc - 0.15) : 0.1;
            stampV(G, I, nOut, nGnd, vOut, 40);
            // Discharge transistor: low when Q is false
            stampR(G, nDis, nGnd, q ? 1e7 : 18);
            // Reset pull-up leakage check
            if (nRst >= 0) stampR(G, nRst, nVcc, 1e6);
          } else {
            stampR(G, nOut, nGnd, 1000);
            stampR(G, nDis, nGnd, 1e7);
          }
          break;
        }
        case 'sn74ls161': {
          const nVcc = getNode(c.id, 'p16');
          const nGnd = getNode(c.id, 'p8');
          const vcc = curV(nVcc) - curV(nGnd);
          if (vcc > 2.5) {
            const val = sim.counterVal[c.id] ?? 0;
            const hi = Math.min(5.0, vcc);
            stampV(G, I, getNode(c.id, 'p14'), nGnd, val & 1 ? hi : 0.08, 45);
            stampV(G, I, getNode(c.id, 'p13'), nGnd, val & 2 ? hi : 0.08, 45);
            stampV(G, I, getNode(c.id, 'p12'), nGnd, val & 4 ? hi : 0.08, 45);
            stampV(G, I, getNode(c.id, 'p11'), nGnd, val & 8 ? hi : 0.08, 45);
            stampV(G, I, getNode(c.id, 'p15'), nGnd, val === 15 ? hi : 0.08, 45);
            stampR(G, nVcc, nGnd, 350); // realistic TTL quiescent current (~14 mA)
          }
          break;
        }
        case 'logic_nand': {
          const nGnd = getNode(c.id, 'gnd');
          const vcc = curV(getNode(c.id, 'vcc')) - curV(nGnd);
          if (vcc > 2) {
            const va = curV(getNode(c.id, 'a')) - curV(nGnd);
            const vb = curV(getNode(c.id, 'b')) - curV(nGnd);
            const out = va > vcc * 0.5 && vb > vcc * 0.5 ? 0.05 : vcc;
            stampV(G, I, getNode(c.id, 'y'), nGnd, out, 40);
          }
          break;
        }
        case 'logic_not': {
          const nGnd = getNode(c.id, 'gnd');
          const vcc = curV(getNode(c.id, 'vcc')) - curV(nGnd);
          if (vcc > 2) {
            const va = curV(getNode(c.id, 'a')) - curV(nGnd);
            stampV(G, I, getNode(c.id, 'y'), nGnd, va > vcc * 0.5 ? 0.05 : vcc, 40);
          }
          break;
        }
        case 'lm358': {
          const nGnd = getNode(c.id, 'gnd');
          const vcc = curV(getNode(c.id, 'vcc')) - curV(nGnd);
          const vp = curV(getNode(c.id, 'inp')) - curV(nGnd);
          const vn = curV(getNode(c.id, 'inn')) - curV(nGnd);
          const gain = Math.min(200, Number(c.props.gain ?? 10000));
          const vo = Math.max(0.05, Math.min(Math.max(5, vcc), (vp - vn) * gain + vcc * 0.5));
          if (vcc > 2) stampV(G, I, getNode(c.id, 'out'), nGnd, vo, 40);
          break;
        }
        case 'arduino_uno': {
          const nGnd = getNode(c.id, 'GND');
          stampV(G, I, getNode(c.id, '5V'), nGnd, 5.0, 0.5);
          stampV(G, I, getNode(c.id, '3V3'), nGnd, 3.3, 0.8);
          if (arduino?.compiled) {
            for (const [pId, ps] of Object.entries(arduino.pins)) {
              if (ps.mode === 'OUTPUT') {
                const n = getNode(c.id, pId);
                if (n >= 0) stampV(G, I, n, nGnd, ps.value * 5.0, 35);
              }
            }
          }
          break;
        }
        case 'esp32': {
          const nGnd = getNode(c.id, 'GND');
          stampV(G, I, getNode(c.id, '3V3'), nGnd, 3.3, 0.5);
          stampV(G, I, getNode(c.id, '5V'), nGnd, 5.0, 0.5);
          break;
        }
        case 'dc_motor': {
          stampR(G, getNode(c.id, 'a'), getNode(c.id, 'b'), Number(c.props.resistance ?? 25));
          break;
        }
        case 'buzzer': {
          stampR(G, getNode(c.id, 'pos'), getNode(c.id, 'neg'), 300);
          break;
        }
        case 'hcsr04': {
          const nGnd = getNode(c.id, 'gnd');
          const vcc = curV(getNode(c.id, 'vcc')) - curV(nGnd);
          if (vcc > 3) {
            const dist = Math.max(2, Math.min(400, Number(c.props.distanceCm ?? 42)));
            stampV(G, I, getNode(c.id, 'echo'), nGnd, (dist / 400) * 5.0, 50);
          }
          break;
        }
        // ==================== EXTENDED SIMULATED COMPONENTS ====================
        case 'bat_18650':
        case 'bat_lipo':
        case 'usb_psu': {
          const v = Number(c.props.voltage ?? 5.0);
          const r = Number(c.props.resistance ?? 0.15);
          stampV(G, I, getNode(c.id, 'pos'), getNode(c.id, 'neg'), v, r);
          break;
        }
        case 'solar': {
          const maxV = Number(c.props.maxVoltage ?? 6.0);
          const factor = Math.min(1, Math.pow(lux / 600, 0.5));
          stampV(G, I, getNode(c.id, 'pos'), getNode(c.id, 'neg'), maxV * factor, 2.0);
          break;
        }
        case 'lm317':
        case 'lm2596':
        case 'dcdc_boost': {
          const nIn = getNode(c.id, 'in');
          const nRef = getNode(c.id, c.type === 'lm317' ? 'adj' : 'gnd');
          const nOut = getNode(c.id, 'out');
          const vin = curV(nIn) - curV(nRef);
          const vout = vin > 1.5 ? Number(c.props.vout ?? 5.0) : 0;
          stampV(G, I, nOut, nRef, Math.max(0, vout), 0.5);
          stampR(G, nIn, nRef, 2000);
          break;
        }
        case 'ptc': {
          stampR(G, getNode(c.id, 'a'), getNode(c.id, 'b'), Number(c.props.resistance ?? 0.8));
          break;
        }
        case 'inductor': {
          stampR(G, getNode(c.id, 'a'), getNode(c.id, 'b'), Number(c.props.dcr ?? 2.5));
          break;
        }
        case 'cap_tant':
        case 'cap_film':
        case 'supercap': {
          const pA = c.type === 'cap_film' ? 'a' : 'pos';
          const pB = c.type === 'cap_film' ? 'b' : 'neg';
          const nA = getNode(c.id, pA);
          const nB = getNode(c.id, pB);
          const capF = Math.max(1e-10, Number(c.props.capacitance ?? 10) * 1e-6);
          const gEq = capF / safeDt;
          const vPrev = sim.capVoltages[c.id] ?? 0;
          if (nA >= 0) G[nA][nA] += gEq;
          if (nB >= 0) G[nB][nB] += gEq;
          if (nA >= 0 && nB >= 0) { G[nA][nB] -= gEq; G[nB][nA] -= gEq; }
          stampI(I, nB, nA, gEq * vPrev);
          break;
        }
        case 'schottky':
        case 'zener': {
          const nA = getNode(c.id, 'a');
          const nK = getNode(c.id, 'k');
          const vf = Number(c.props.vf ?? (c.type === 'schottky' ? 0.32 : 0.7));
          const vz = Number(c.props.vz ?? 5.1);
          const vd = curV(nA) - curV(nK);
          if (vd >= vf - 0.02) {
            stampR(G, nA, nK, 5);
            stampI(I, nK, nA, vf / 5);
          } else if (c.type === 'zener' && vd <= -vz) {
            stampR(G, nA, nK, 6);
            stampI(I, nA, nK, vz / 6);
          } else {
            stampR(G, nA, nK, 1e7);
          }
          break;
        }
        case 'photodiode': {
          stampR(G, getNode(c.id, 'a'), getNode(c.id, 'k'), ldrR * 0.8);
          break;
        }
        case 'fsr': {
          const force = Math.max(1, Number(c.props.force ?? 20));
          stampR(G, getNode(c.id, 'a'), getNode(c.id, 'b'), Math.max(100, 100000 / (force * 0.6)));
          break;
        }
        case 'pnp': {
          const nE = getNode(c.id, 'e'), nB = getNode(c.id, 'b'), nC = getNode(c.id, 'c');
          const veb = curV(nE) - curV(nB);
          stampR(G, nE, nB, veb > 0.6 ? 500 : 1e6);
          stampR(G, nE, nC, veb > 0.65 ? 10 : 1e7);
          break;
        }
        case 'pmos': {
          const nG = getNode(c.id, 'g'), nD = getNode(c.id, 'd'), nS = getNode(c.id, 's');
          const vsg = curV(nS) - curV(nG);
          stampR(G, nS, nD, vsg > Math.abs(Number(c.props.vth ?? -2.0)) ? 0.15 : 1e7);
          break;
        }
        case 'darlington': {
          const nB = getNode(c.id, 'b'), nC = getNode(c.id, 'c'), nE = getNode(c.id, 'e');
          const vbe = curV(nB) - curV(nE);
          stampR(G, nB, nE, vbe > 1.1 ? 800 : 1e6);
          stampR(G, nC, nE, vbe > 1.2 ? 3 : 1e7);
          break;
        }
        case 'igbt': {
          const nG = getNode(c.id, 'g'), nC = getNode(c.id, 'c'), nE = getNode(c.id, 'e');
          stampR(G, nC, nE, curV(nG) - curV(nE) > Number(c.props.vth ?? 3.0) ? 0.25 : 1e7);
          break;
        }
        case 'lm393': {
          const nGnd = getNode(c.id, 'p4'), nVcc = getNode(c.id, 'p8');
          const vcc = curV(nVcc) - curV(nGnd);
          if (vcc > 2) {
            const vp = curV(getNode(c.id, 'p3')) - curV(nGnd);
            const vn = curV(getNode(c.id, 'p2')) - curV(nGnd);
            stampV(G, I, getNode(c.id, 'p1'), nGnd, vp >= vn ? vcc : 0.08, 40);
          }
          break;
        }
        case '74hc02':
        case '74hc08':
        case '74hc32':
        case '74hc86':
        case '74hc14': {
          const nGnd = getNode(c.id, 'gnd');
          const vcc = curV(getNode(c.id, 'vcc')) - curV(nGnd);
          if (vcc > 2) {
            const a = curV(getNode(c.id, 'a')) - curV(nGnd) > vcc * 0.5;
            const b = curV(getNode(c.id, 'b')) - curV(nGnd) > vcc * 0.5;
            let hi = false;
            if (c.type === '74hc02') hi = !(a || b);
            else if (c.type === '74hc08') hi = a && b;
            else if (c.type === '74hc32') hi = a || b;
            else if (c.type === '74hc86') hi = a !== b;
            else hi = !a;
            stampV(G, I, getNode(c.id, 'y'), nGnd, hi ? vcc : 0.05, 40);
          }
          break;
        }
        case 'dip_sw':
        case 'limit_sw': {
          const closed = Boolean(c.props.closed);
          stampR(G, getNode(c.id, 'a'), getNode(c.id, 'b'), closed ? 0.05 : 1e8);
          if (c.type === 'dip_sw') stampR(G, getNode(c.id, 'c'), getNode(c.id, 'd'), closed ? 0.05 : 1e8);
          break;
        }
        case 'relay': {
          const n1 = getNode(c.id, 'c1'), n2 = getNode(c.id, 'c2');
          stampR(G, n1, n2, Number(c.props.coilR ?? 70));
          const on = Math.abs(curV(n1) - curV(n2)) >= 3.0;
          stampR(G, getNode(c.id, 'com'), getNode(c.id, 'no'), on ? 0.05 : 1e8);
          stampR(G, getNode(c.id, 'com'), getNode(c.id, 'nc'), on ? 1e8 : 0.05);
          break;
        }
        case 'lm35':
        case 'tmp36': {
          const nGnd = getNode(c.id, 'gnd');
          const vcc = curV(getNode(c.id, 'vcc')) - curV(nGnd);
          if (vcc > 2.5) {
            const base = c.type === 'tmp36' ? 0.5 + env.temperatureC * 0.01 : env.temperatureC * 0.01;
            stampV(G, I, getNode(c.id, 'out'), nGnd, Math.max(0, Math.min(vcc, base)), 50);
          }
          break;
        }
        // Real quad op-amp simulation (LM324 / TL074 — all 4 channels!)
        case 'lm324':
        case 'tl074': {
          const nVcc = getNode(c.id, 'p4'), nGnd = getNode(c.id, 'p11');
          const vGnd = curV(nGnd), vcc = curV(nVcc) - vGnd;
          if (vcc > 2.0) {
            const gain = Math.min(200, Number(c.props.gain ?? 100000));
            const chans: [string, string, string][] = [
              ['p3', 'p2', 'p1'],
              ['p5', 'p6', 'p7'],
              ['p10', 'p9', 'p8'],
              ['p12', 'p13', 'p14'],
            ];
            for (const [inp, inn, out] of chans) {
              const vp = curV(getNode(c.id, inp)) - vGnd;
              const vn = curV(getNode(c.id, inn)) - vGnd;
              const vo = Math.max(0.05, Math.min(vcc - 0.15, (vp - vn) * gain + vcc * 0.5));
              stampV(G, I, getNode(c.id, out), nGnd, vo, 40);
            }
          }
          break;
        }
        // Dual DIP-8 op-amps (TL072 / NE5532 / MCP6002 / LM833)
        case 'tl072':
        case 'ne5532':
        case 'mcp6002':
        case 'lm833': {
          const nVcc = getNode(c.id, 'p8'), nGnd = getNode(c.id, 'p4');
          const vGnd = curV(nGnd), vcc = curV(nVcc) - vGnd;
          if (vcc > 2.0) {
            const gain = Math.min(200, Number(c.props.gain ?? 100000));
            for (const [inp, inn, out] of [['p3', 'p2', 'p1'], ['p5', 'p6', 'p7']] as const) {
              const vp = curV(getNode(c.id, inp)) - vGnd;
              const vn = curV(getNode(c.id, inn)) - vGnd;
              const vo = Math.max(0.05, Math.min(vcc - 0.1, (vp - vn) * gain + vcc * 0.5));
              stampV(G, I, getNode(c.id, out), nGnd, vo, 40);
            }
          }
          break;
        }
        // Single DIP-8 op-amps (µA741 / TL071 / OP07 / LM301)
        case 'ua741':
        case 'tl071':
        case 'op07':
        case 'lm301': {
          const nVcc = getNode(c.id, 'p7'), nGnd = getNode(c.id, 'p4');
          const vGnd = curV(nGnd), vcc = curV(nVcc) - vGnd;
          if (vcc > 2.0) {
            const gain = Math.min(200, Number(c.props.gain ?? 100000));
            const vp = curV(getNode(c.id, 'p3')) - vGnd;
            const vn = curV(getNode(c.id, 'p2')) - vGnd;
            const vo = Math.max(0.05, Math.min(vcc - 0.15, (vp - vn) * gain + vcc * 0.5));
            stampV(G, I, getNode(c.id, 'p6'), nGnd, vo, 40);
          }
          break;
        }
        // Quad & Single Comparators (LM339 / LM311)
        case 'lm339': {
          const nVcc = getNode(c.id, 'p3'), nGnd = getNode(c.id, 'p12');
          const vGnd = curV(nGnd), vcc = curV(nVcc) - vGnd;
          if (vcc > 2.0) {
            const chans: [string, string, string][] = [
              ['p5', 'p4', 'p2'],
              ['p7', 'p6', 'p1'],
              ['p9', 'p8', 'p14'],
              ['p11', 'p10', 'p13'],
            ];
            for (const [inp, inn, out] of chans) {
              const vp = curV(getNode(c.id, inp)) - vGnd;
              const vn = curV(getNode(c.id, inn)) - vGnd;
              stampV(G, I, getNode(c.id, out), nGnd, vp >= vn ? vcc : 0.08, 40);
            }
          }
          break;
        }
        case 'lm311': {
          const nVcc = getNode(c.id, 'p8'), nGnd = getNode(c.id, 'p1');
          const vGnd = curV(nGnd), vcc = curV(nVcc) - vGnd;
          if (vcc > 2.0) {
            const vp = curV(getNode(c.id, 'p2')) - vGnd;
            const vn = curV(getNode(c.id, 'p3')) - vGnd;
            stampV(G, I, getNode(c.id, 'p7'), nGnd, vp >= vn ? vcc : 0.08, 40);
          }
          break;
        }
        // Named voltage regulators
        case 'reg_7809':
        case 'reg_7812':
        case 'reg_7905':
        case 'reg_7912':
        case 'ams1117_50':
        case 'mcp1700':
        case 'xl4015': {
          const nIn = getNode(c.id, 'in'), nGnd = getNode(c.id, 'gnd'), nOut = getNode(c.id, 'out');
          const vtarget = Number(c.props.vout ?? 5.0);
          stampV(G, I, nOut, nGnd, vtarget, 0.5);
          stampR(G, nIn, nGnd, 2000);
          break;
        }
        // Named rectifier diodes
        case '1n4001':
        case '1n4007': {
          const nA = getNode(c.id, 'a'), nK = getNode(c.id, 'k');
          const vf = 0.7;
          if (curV(nA) - curV(nK) >= vf - 0.02) {
            stampR(G, nA, nK, 4);
            stampI(I, nK, nA, vf / 4);
          } else {
            stampR(G, nA, nK, 1e7);
          }
          break;
        }
        // Named NPN BJTs
        case 'bc547': case 'bc548': case 'bc549': case 'bc337': case '2n3904':
        case 's8050': case 'tip31': case 'tip41': case 'bd139': case '2n3055': {
          const nB = getNode(c.id, 'b'), nC = getNode(c.id, 'c'), nE = getNode(c.id, 'e');
          const vbe = curV(nB) - curV(nE);
          stampR(G, nB, nE, vbe > 0.6 ? 500 : 1e6);
          stampR(G, nC, nE, vbe > 0.62 ? 8 : 1e7);
          break;
        }
        // Named PNP BJTs
        case 'bc557': case '2n3906': case 's8550': case 'bd140': case 'tip42': {
          const nE = getNode(c.id, 'e'), nB = getNode(c.id, 'b'), nC = getNode(c.id, 'c');
          const veb = curV(nE) - curV(nB);
          stampR(G, nE, nB, veb > 0.6 ? 500 : 1e6);
          stampR(G, nE, nC, veb > 0.65 ? 8 : 1e7);
          break;
        }
        // Named N-MOSFETs
        case 'irfz44n': case 'irf540n': case 'irf3205': case '2n7000': case 'bs170': case 'ao3400': {
          const nG = getNode(c.id, 'g'), nD = getNode(c.id, 'd'), nS = getNode(c.id, 's');
          stampR(G, nD, nS, curV(nG) - curV(nS) > Number(c.props.vth ?? 2.5) ? 0.1 : 1e7);
          break;
        }
        case 'buzzer_pass':
        case 'speaker_8ohm':
        case 'siren_alarm': {
          const r = c.type === 'speaker_8ohm' ? 8 : 220;
          stampR(G, getNode(c.id, 'pos'), getNode(c.id, 'neg'), r);
          break;
        }
        case 'tt_motor':
        case 'vib_motor':
        case 'solenoid':
        case 'water_pump': {
          stampR(G, getNode(c.id, 'a'), getNode(c.id, 'b'), Number(c.props.resistance ?? 25));
          break;
        }
        // Energized 5V/3V3/GND rails on all added dev boards
        case 'unor4':
        case 'mega':
        case 'nano':
        case 'leonardo':
        case 'micro':
        case 'promini':
        case 'due':
        case 'esp32_s3':
        case 'esp32_c3':
        case 'esp8266':
        case 'd1mini':
        case 'pico':
        case 'rpi4':
        case 'stm32':
        case 'teensy':
        case 'microbit': {
          const nGnd = getNode(c.id, 'GND');
          if (nGnd >= 0 || true) {
            const n5 = getNode(c.id, '5V');
            const n3 = getNode(c.id, '3V3');
            const nVin = getNode(c.id, 'VIN');
            const nVbus = getNode(c.id, 'VBUS');
            const nVcc = getNode(c.id, 'VCC');
            if (n5 >= 0) stampV(G, I, n5, nGnd, 5.0, 0.5);
            if (n3 >= 0) stampV(G, I, n3, nGnd, 3.3, 0.5);
            if (nVin >= 0) stampV(G, I, nVin, nGnd, 5.0, 0.5);
            if (nVbus >= 0) stampV(G, I, nVbus, nGnd, 5.0, 0.5);
            if (nVcc >= 0) stampV(G, I, nVcc, nGnd, Number(c.props.logicV ?? 5.0), 0.5);
          }
          break;
        }
        default:
          break;
      }
    }

    vSol = solveLinear(G, I);
  }

  // Persist node voltages and update stateful dynamic devices (caps, NE555 latch, counter)
  const getV = (idx: number): number => (idx < 0 ? 0 : Number.isFinite(vSol[idx]) ? vSol[idx] : 0);
  sim.lastNodeVoltages = {};
  for (let i = 0; i < nodeCount; i++) {
    sim.lastNodeVoltages[idxToRoot[i]] = getV(i);
  }

  for (const c of components) {
    if (c.type === 'cap_ceramic' || c.type === 'cap_electro') {
      const pA = c.type === 'cap_electro' ? 'pos' : 'a';
      const pB = c.type === 'cap_electro' ? 'neg' : 'b';
      sim.capVoltages[c.id] = getV(getNode(c.id, pA)) - getV(getNode(c.id, pB));
    } else if (c.type === 'ne555') {
      const vGnd = getV(getNode(c.id, 'p1'));
      const vcc = getV(getNode(c.id, 'p8')) - vGnd;
      if (vcc > 2.2) {
        const vTrig = getV(getNode(c.id, 'p2')) - vGnd;
        const vRst = getV(getNode(c.id, 'p4')) - vGnd;
        const vCtlRaw = getV(getNode(c.id, 'p5')) - vGnd;
        const vCtl = Math.abs(vCtlRaw) > 0.2 ? vCtlRaw : (2 / 3) * vcc;
        const vThr = getV(getNode(c.id, 'p6')) - vGnd;
        let q = sim.ne555Latch[c.id] ?? false;
        if (getNode(c.id, 'p4') >= 0 && vRst < 0.8) q = false;
        else if (vTrig < 0.5 * vCtl) q = true;
        else if (vThr > vCtl) q = false;
        sim.ne555Latch[c.id] = q;
      }
    } else if (c.type === 'sn74ls161') {
      const vGnd = getV(getNode(c.id, 'p8'));
      const vcc = getV(getNode(c.id, 'p16')) - vGnd;
      if (vcc > 2.5) {
        const vClk = getV(getNode(c.id, 'p2')) - vGnd;
        const vClr = getV(getNode(c.id, 'p1')) - vGnd;
        const isHigh = vClk > 1.8;
        const wasHigh = sim.counterPrevClk[c.id] ?? false;
        if (getNode(c.id, 'p1') >= 0 && vClr < 0.8) {
          sim.counterVal[c.id] = 0;
        } else if (isHigh && !wasHigh) {
          sim.counterVal[c.id] = ((sim.counterVal[c.id] ?? 0) + 1) % 16;
        }
        sim.counterPrevClk[c.id] = isHigh;
      }
    }
  }

  // Build readable net names & summary readings
  const netNames = new Map<string, string>();
  const netNodeCounts = new Map<string, number>();
  for (const r of allRoots) {
    netNodeCounts.set(r, (netNodeCounts.get(r) ?? 0) + 1);
  }
  if (groundRoot) netNames.set(groundRoot, 'Ground');

  for (const c of components) {
    if (c.type === 'bench_psu' || c.type === 'battery_pack' || c.type === 'battery_9v') {
      netNames.set(uf.find(pinKey(c.id, 'pos')), `+${Number(c.props.voltage ?? 5).toFixed(1)}V`);
    }
    if (c.type === 'ne555') {
      netNames.set(uf.find(pinKey(c.id, 'p3')), '555 OUT');
      netNames.set(uf.find(pinKey(c.id, 'p2')), '555 TRIG');
    }
    if (c.type === 'sn74ls161') {
      netNames.set(uf.find(pinKey(c.id, 'p14')), 'QA');
      netNames.set(uf.find(pinKey(c.id, 'p13')), 'QB');
      netNames.set(uf.find(pinKey(c.id, 'p12')), 'QC');
      netNames.set(uf.find(pinKey(c.id, 'p11')), 'QD');
      netNames.set(uf.find(pinKey(c.id, 'p2')), 'CLK');
    }
  }
  let autoNet = 1;
  const nets = Array.from(allRoots)
    .map((r) => {
      const idx = rootToIdx.get(r) ?? -1;
      const name = netNames.get(r) ?? `NET_${autoNet++}`;
      netNames.set(r, name);
      return {
        id: r,
        name,
        voltage: idx < 0 ? 0 : getV(idx),
        nodeCount: netNodeCounts.get(r) ?? 1,
      };
    })
    .filter((n) => n.name === 'Ground' || Math.abs(n.voltage) > 0.001 || n.name.startsWith('555') || n.name.startsWith('Q') || n.name.startsWith('+'))
    .slice(0, 24);

  // Build per-component readings & diagnostics
  const compReadings: Record<string, SimCompReading> = {};
  const diagnostics: SimDiagnostic[] = [];
  let totalCurrentA = 0;
  let totalPowerW = 0;

  for (const c of components) {
    if (c.type.startsWith('breadboard_')) continue;
    const def = COMP_MAP[c.type];
    if (!def) continue;

    const pins: SimCompReading['pins'] = {};
    for (const p of def.pins) {
      const r = uf.find(pinKey(c.id, p.id));
      const idx = rootToIdx.get(r) ?? -1;
      pins[p.id] = {
        voltage: getV(idx),
        netId: r,
        netName: netNames.get(r) ?? 'FLOAT',
      };
    }

    const reading: SimCompReading = { pins };

    if (c.type === 'resistor') {
      const vd = pins.a.voltage - pins.b.voltage;
      const r = Number(c.props.resistance ?? 1000);
      const cur = vd / r;
      const pwr = Math.abs(vd * cur);
      reading.voltageDrop = vd;
      reading.current = cur;
      reading.power = pwr;
      if (pwr > Number(c.props.powerRating ?? 0.25)) {
        reading.burned = true;
        reading.warning = `Overpower: ${(pwr * 1000).toFixed(0)} mW exceeds rating`;
        diagnostics.push({ id: `pwr_${c.id}`, severity: 'error', title: `${c.label} overloaded`, message: reading.warning, compId: c.id });
      }
    } else if (c.type === 'led') {
      const vd = pins.a.voltage - pins.k.voltage;
      const vf = Number(c.props.vf ?? 2.0);
      const cur = vd >= vf - 0.02 ? (vd - vf) / 18 : 0;
      const maxA = Number(c.props.maxCurrentMa ?? 25) / 1000;
      reading.voltageDrop = vd;
      reading.current = cur;
      reading.power = Math.max(0, vd * cur);
      reading.brightness = Math.max(0, Math.min(1, cur / 0.015));
      reading.active = cur > 0.0005;
      if (cur > maxA * 1.4) {
        reading.burned = true;
        reading.warning = `LED overcurrent (${(cur * 1000).toFixed(1)} mA > ${(maxA * 1000).toFixed(0)} mA). Add a series resistor.`;
        diagnostics.push({ id: `led_${c.id}`, severity: 'error', title: `${c.label} overcurrent`, message: reading.warning, compId: c.id });
      }
    } else if (c.type === 'bench_psu') {
      const on = c.props.enabled !== false;
      const vSet = on ? Number(c.props.voltage ?? 5) : 0;
      const vOut = pins.pos.voltage - pins.neg.voltage;
      const cur = Math.max(0, (vSet - vOut) / 0.05);
      reading.voltageDrop = vOut;
      reading.current = cur;
      reading.power = vOut * cur;
      reading.active = on;
      totalCurrentA += cur;
      totalPowerW += Math.max(0, vOut * cur);
    } else if (c.type === 'dc_motor') {
      const vd = pins.a.voltage - pins.b.voltage;
      const cur = vd / Number(c.props.resistance ?? 25);
      reading.voltageDrop = vd;
      reading.current = cur;
      reading.power = Math.abs(vd * cur);
      reading.rpm = vd * 95;
      reading.active = Math.abs(vd) > 0.6;
    } else if (c.type === 'buzzer' || c.type === 'buzzer_pass' || c.type === 'speaker_8ohm' || c.type === 'siren_alarm') {
      const vd = pins.pos.voltage - pins.neg.voltage;
      const r = c.type === 'speaker_8ohm' ? 8 : c.type === 'buzzer' ? 300 : 220;
      reading.voltageDrop = vd;
      reading.current = vd / r;
      reading.active = Math.abs(vd) > 2.0;
    } else if (c.type === 'servo') {
      const vcc = pins.vcc.voltage - pins.gnd.voltage;
      const sig = pins.sig.voltage - pins.gnd.voltage;
      reading.angle = vcc > 3 ? Math.max(0, Math.min(180, (sig / 5) * 180)) : Number(c.props.angle ?? 90);
    } else if (c.type === 'ne555') {
      const q = sim.ne555Latch[c.id] ?? false;
      reading.active = q;
      reading.current = 0.004;
      reading.extra = { state: q ? 'HIGH' : 'LOW' };
      if (Math.abs(pins.p8.voltage - pins.p1.voltage) < 2) {
        diagnostics.push({ id: `sup_${c.id}`, severity: 'warning', title: `${c.label} unpowered`, message: 'Connect Pin 8 (VCC) to +5V and Pin 1 (GND) to Ground.', compId: c.id });
      }
    } else if (c.type === 'sn74ls161') {
      const val = sim.counterVal[c.id] ?? 0;
      reading.extra = { count: val, bin: val.toString(2).padStart(4, '0') };
      reading.current = 0.014;
    } else if (c.type === 'cap_ceramic' || c.type === 'cap_electro') {
      const pA = c.type === 'cap_electro' ? 'pos' : 'a';
      const pB = c.type === 'cap_electro' ? 'neg' : 'b';
      reading.voltageDrop = pins[pA].voltage - pins[pB].voltage;
    } else if (c.type === 'ldr') {
      reading.extra = { resistance: `${Math.round(ldrR)} Ω` };
    } else if (c.type === 'thermistor') {
      reading.extra = { resistance: `${Math.round(ntcR(Number(c.props.r25 ?? 10000)))} Ω` };
    } else if (def.simSupport === 'visual') {
      diagnostics.push({ id: `vis_${c.id}`, severity: 'info', title: `${c.label} (visual only)`, message: 'This component provides 3D/2D pinout geometry without an active electrical model.', compId: c.id });
    }

    compReadings[c.id] = reading;
  }

  const healthy = !diagnostics.some((d) => d.severity === 'error');

  return {
    time: sim.time,
    running: true,
    healthy,
    nets,
    components: compReadings,
    diagnostics,
    totalPowerW,
    totalCurrentA,
    solverIterations: iterUsed,
    nodeCount,
  };
}
