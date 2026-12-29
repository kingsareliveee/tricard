import { LearnLevel } from '../types/learn';
import {
  create555CounterTemplate,
  createLdrDividerTemplate,
  createLedDemoTemplate,
  createRcFilterTemplate,
  ProjectTemplate,
} from './templates';
import { DEFAULT_ARDUINO_CODE } from '../sim/arduino';

function createLevel2OhmsLawCircuit(): ProjectTemplate {
  const base = createLedDemoTemplate();
  return {
    ...base,
    id: 'learn_tpl_ohms_law',
    name: 'Ohm’s Law & LED Safety',
    description: 'Adjust the series resistor and supply voltage to see Ohm’s law and live overcurrent protection.',
    components: base.components.map((c) => {
      if (c.id === 'led1') {
        return { ...c, label: 'Red LED', props: { color: '#ef4444', vf: 1.9, maxCurrentMa: 25 } };
      }
      if (c.id === 'r1') {
        return { ...c, label: 'R1 (220Ω)', props: { resistance: 220, powerRating: 0.25 } };
      }
      return c;
    }),
  };
}

function createLevel5DiodeTransistorCircuit(): ProjectTemplate {
  return {
    version: 4,
    id: 'learn_tpl_diode_npn',
    name: 'Diode & NPN Transistor Switch',
    category: 'Active',
    difficulty: 'Intermediate' as const,
    description: 'A tiny current through a switch, resistor, and silicon diode triggers an NPN transistor to light the main LED.',
    tags: ['Diode', '2N2222', 'NPN', 'Switch'],
    updatedAt: Date.now(),
    environment: { temperatureC: 25, lightLux: 100 },
    arduinoCode: DEFAULT_ARDUINO_CODE,
    components: [
      { id: 'bb1', type: 'breadboard_400', label: 'Breadboard', x: 0, y: 4, rotation: 0, props: { color: '#f2f0ea' } },
      { id: 'psu1', type: 'bench_psu', label: 'BENCH PSU', x: 4, y: -3, rotation: 0, props: { voltage: 5.0, currentLimit: 1.0, enabled: true } },
      // Switch inside center ravine (y=12 -> pins at y=13) so no accidental strip shorts
      { id: 'sw1', type: 'slide_switch', label: 'Base SW', x: 4, y: 12, rotation: 0, showLabel: true, props: { state: 'a' } },
      { id: 'r_base', type: 'resistor', label: 'R_B (1kΩ)', x: 8, y: 10, rotation: 0, showLabel: true, props: { resistance: 1000, powerRating: 0.25 } },
      { id: 'd1', type: 'diode', label: '1N4148', x: 13, y: 10, rotation: 0, showLabel: true, props: { vf: 0.7, ron: 5 } },
      // NPN inside center ravine (y=12 -> e,b,c at y=13)
      { id: 'q1', type: 'npn', label: '2N2222 NPN', x: 18, y: 12, rotation: 0, showLabel: true, props: { beta: 150, vbe: 0.65 } },
      { id: 'r_col', type: 'resistor', label: 'R_C (220Ω)', x: 21, y: 9, rotation: 0, showLabel: true, props: { resistance: 220, powerRating: 0.25 } },
      { id: 'led1', type: 'led', label: 'Load LED', x: 26, y: 8, rotation: 0, showLabel: true, props: { color: '#34d399', vf: 2.0, maxCurrentMa: 25 } },
    ],
    wires: [
      { id: 'w_p', from: { compId: 'psu1', pinId: 'pos' }, to: { compId: 'bb1', pinId: 'tp_6' }, color: '#ef4444', thickness: 2.4, bends: [] },
      { id: 'w_n', from: { compId: 'psu1', pinId: 'neg' }, to: { compId: 'bb1', pinId: 'tn_5' }, color: '#1f2937', thickness: 2.4, bends: [] },
      { id: 'w_sw_in', from: { compId: 'bb1', pinId: 'tp_6' }, to: { compId: 'sw1', pinId: 'c' }, color: '#f97316', thickness: 1.9, bends: [] },
      { id: 'w_sw_rb', from: { compId: 'sw1', pinId: 'a' }, to: { compId: 'r_base', pinId: 'a' }, color: '#eab308', thickness: 1.9, bends: [] },
      { id: 'w_rb_d', from: { compId: 'r_base', pinId: 'b' }, to: { compId: 'd1', pinId: 'a' }, color: '#b78aff', thickness: 1.9, bends: [] },
      { id: 'w_d_b', from: { compId: 'd1', pinId: 'k' }, to: { compId: 'q1', pinId: 'b' }, color: '#06b6d4', thickness: 1.9, bends: [] },
      { id: 'w_e_g', from: { compId: 'q1', pinId: 'e' }, to: { compId: 'bb1', pinId: 'tn_17' }, color: '#1f2937', thickness: 2.0, bends: [[18, 16], [18, 6]] },
      { id: 'w_rc_p', from: { compId: 'bb1', pinId: 'tp_20' }, to: { compId: 'r_col', pinId: 'a' }, color: '#ef4444', thickness: 2.0, bends: [] },
      { id: 'w_rc_l', from: { compId: 'r_col', pinId: 'b' }, to: { compId: 'led1', pinId: 'a' }, color: '#34d399', thickness: 2.0, bends: [] },
      { id: 'w_l_c', from: { compId: 'led1', pinId: 'k' }, to: { compId: 'q1', pinId: 'c' }, color: '#10b981', thickness: 2.0, bends: [[27, 15], [20, 15]] },
    ],
    annotations: [],
    scopeChannels: [
      { id: 'ch_b', label: 'Base V_B', color: '#06b6d4', enabled: true, coupling: 'DC', target: { compId: 'q1', pinId: 'b' } },
      { id: 'ch_c', label: 'Collector V_C', color: '#34d399', enabled: true, coupling: 'DC', target: { compId: 'q1', pinId: 'c' } },
    ],
  };
}

function createLevel6InductorMotorCircuit(): ProjectTemplate {
  return {
    version: 4,
    id: 'learn_tpl_inductor_motor',
    name: 'Inductor, DC Motor & Flyback Diode',
    category: 'Robotics',
    difficulty: 'Intermediate' as const,
    description: 'Drive a 6 V DC motor through an inductor coil, protected by a reverse-biased flyback diode.',
    tags: ['Inductor', 'Motor', 'Flyback Diode'],
    updatedAt: Date.now(),
    environment: { temperatureC: 25, lightLux: 100 },
    arduinoCode: DEFAULT_ARDUINO_CODE,
    components: [
      { id: 'bb1', type: 'breadboard_400', label: 'Breadboard', x: 0, y: 4, rotation: 0, props: { color: '#f2f0ea' } },
      { id: 'psu1', type: 'bench_psu', label: 'BENCH PSU', x: 4, y: -3, rotation: 0, props: { voltage: 6.0, currentLimit: 2.0, enabled: true } },
      { id: 'sw1', type: 'slide_switch', label: 'Drive SW', x: 5, y: 12, rotation: 0, showLabel: true, props: { state: 'a' } },
      { id: 'l1', type: 'inductor', label: 'L1 (10mH)', x: 11, y: 10, rotation: 0, showLabel: true, props: { inductanceMh: 10, dcr: 2.5 } },
      { id: 'm1', type: 'dc_motor', label: '6V DC Motor', x: 18, y: 8, rotation: 0, showLabel: true, props: { resistance: 25 } },
      // Reverse-biased flyback diode across motor terminals
      { id: 'd_fly', type: 'diode', label: 'Flyback D', x: 18, y: 16, rotation: 0, showLabel: true, props: { vf: 0.7, ron: 5 } },
    ],
    wires: [
      { id: 'w_p', from: { compId: 'psu1', pinId: 'pos' }, to: { compId: 'bb1', pinId: 'tp_6' }, color: '#ef4444', thickness: 2.4, bends: [] },
      { id: 'w_n', from: { compId: 'psu1', pinId: 'neg' }, to: { compId: 'bb1', pinId: 'tn_5' }, color: '#1f2937', thickness: 2.4, bends: [] },
      { id: 'w_sw_p', from: { compId: 'bb1', pinId: 'tp_6' }, to: { compId: 'sw1', pinId: 'c' }, color: '#ef4444', thickness: 2.2, bends: [] },
      { id: 'w_sw_l', from: { compId: 'sw1', pinId: 'a' }, to: { compId: 'l1', pinId: 'a' }, color: '#f59e0b', thickness: 2.2, bends: [] },
      { id: 'w_l_m', from: { compId: 'l1', pinId: 'b' }, to: { compId: 'm1', pinId: 'a' }, color: '#eab308', thickness: 2.2, bends: [] },
      { id: 'w_m_g', from: { compId: 'm1', pinId: 'b' }, to: { compId: 'bb1', pinId: 'tn_21' }, color: '#1f2937', thickness: 2.2, bends: [] },
      // Reverse-biased flyback diode: K to Motor (+), A to Motor (-) / GND
      { id: 'w_fly_k', from: { compId: 'd_fly', pinId: 'k' }, to: { compId: 'm1', pinId: 'a' }, color: '#3b82f6', thickness: 1.8, bends: [[21, 14], [18, 14]] },
      { id: 'w_fly_a', from: { compId: 'd_fly', pinId: 'a' }, to: { compId: 'm1', pinId: 'b' }, color: '#1f2937', thickness: 1.8, bends: [[18, 18], [23, 18], [23, 10]] },
    ],
    annotations: [],
    scopeChannels: [
      { id: 'ch_m', label: 'Motor +', color: '#f59e0b', enabled: true, coupling: 'DC', target: { compId: 'm1', pinId: 'a' } },
    ],
  };
}

function createLevel7OpAmpCircuit(): ProjectTemplate {
  return {
    version: 4,
    id: 'learn_tpl_lm358_comparator',
    name: 'LM358 Op-Amp Light Comparator',
    category: 'Analog ICs',
    difficulty: 'Advanced' as const,
    description: 'Compares an LDR light sensor voltage against a 2.5 V reference divider. Output swings rail-to-rail!',
    tags: ['LM358', 'Op-Amp', 'Comparator', 'LDR'],
    updatedAt: Date.now(),
    environment: { temperatureC: 25, lightLux: 260 },
    arduinoCode: DEFAULT_ARDUINO_CODE,
    components: [
      { id: 'bb1', type: 'breadboard_400', label: 'Breadboard', x: 0, y: 4, rotation: 0, props: { color: '#f2f0ea' } },
      { id: 'psu1', type: 'bench_psu', label: 'BENCH PSU', x: 4, y: -3, rotation: 0, props: { voltage: 5.0, currentLimit: 1.0, enabled: true } },
      // LM358 straddles ravine: top pins y=12 (a-e), bottom pins y=15 (f-j)
      { id: 'u1_opamp', type: 'lm358', label: 'LM358 Op-Amp', x: 12, y: 12, rotation: 0, showLabel: true, props: { gain: 10000 } },
      // Light sensor divider (IN+): LDR (col 3 -> col 5), R_SEN (col 5 -> col 9)
      { id: 'ldr1', type: 'ldr', label: 'LDR Sensor', x: 4, y: 15, rotation: 0, showLabel: true, props: {} },
      { id: 'r_sen', type: 'resistor', label: 'R_SEN (10k)', x: 6, y: 18, rotation: 0, showLabel: true, props: { resistance: 10000, powerRating: 0.25 } },
      // Fixed 2.5 V reference divider (IN-): R_REF1 (col 15 -> col 19), R_REF2 (col 19 -> col 23)
      { id: 'r_ref1', type: 'resistor', label: 'R_REF1 (10k)', x: 16, y: 8, rotation: 0, showLabel: true, props: { resistance: 10000, powerRating: 0.25 } },
      { id: 'r_ref2', type: 'resistor', label: 'R_REF2 (10k)', x: 20, y: 10, rotation: 0, showLabel: true, props: { resistance: 10000, powerRating: 0.25 } },
      // Output indicator LED
      { id: 'r_out', type: 'resistor', label: 'R_OUT (330Ω)', x: 20, y: 17, rotation: 0, showLabel: true, props: { resistance: 330, powerRating: 0.25 } },
      { id: 'led1', type: 'led', label: 'OUT LED', x: 25, y: 16, rotation: 0, showLabel: true, props: { color: '#b78aff', vf: 2.0, maxCurrentMa: 25 } },
    ],
    wires: [
      { id: 'w_p', from: { compId: 'psu1', pinId: 'pos' }, to: { compId: 'bb1', pinId: 'tp_6' }, color: '#ef4444', thickness: 2.4, bends: [] },
      { id: 'w_n', from: { compId: 'psu1', pinId: 'neg' }, to: { compId: 'bb1', pinId: 'tn_5' }, color: '#1f2937', thickness: 2.4, bends: [] },
      { id: 'w_rail_p', from: { compId: 'bb1', pinId: 'tp_2' }, to: { compId: 'bb1', pinId: 'bp_2' }, color: '#f43f5e', thickness: 2.0, bends: [[1, 5], [1, 21]] },
      { id: 'w_rail_n', from: { compId: 'bb1', pinId: 'tn_3' }, to: { compId: 'bb1', pinId: 'bn_3' }, color: '#1f2937', thickness: 2.0, bends: [[1.6, 6], [1.6, 22]] },
      // Op-amp power
      { id: 'w_oa_vcc', from: { compId: 'bb1', pinId: 'tp_11' }, to: { compId: 'u1_opamp', pinId: 'vcc' }, color: '#ef4444', thickness: 2.0, bends: [] },
      { id: 'w_oa_gnd', from: { compId: 'u1_opamp', pinId: 'gnd' }, to: { compId: 'bb1', pinId: 'bn_14' }, color: '#1f2937', thickness: 2.0, bends: [] },
      // Sensor divider to IN+
      { id: 'w_ldr_p', from: { compId: 'bb1', pinId: 'bp_3' }, to: { compId: 'ldr1', pinId: 'a' }, color: '#fb7185', thickness: 1.9, bends: [] },
      { id: 'w_rsen_g', from: { compId: 'r_sen', pinId: 'b' }, to: { compId: 'bb1', pinId: 'bn_9' }, color: '#1f2937', thickness: 1.9, bends: [] },
      { id: 'w_inp', from: { compId: 'ldr1', pinId: 'b' }, to: { compId: 'u1_opamp', pinId: 'inp' }, color: '#22c55e', thickness: 2.0, bends: [[6, 13.8], [14, 13.8]] },
      // Reference divider to IN-
      { id: 'w_ref_p', from: { compId: 'bb1', pinId: 'tp_15' }, to: { compId: 'r_ref1', pinId: 'a' }, color: '#f97316', thickness: 1.9, bends: [] },
      { id: 'w_ref_g', from: { compId: 'r_ref2', pinId: 'b' }, to: { compId: 'bb1', pinId: 'tn_23' }, color: '#1f2937', thickness: 1.9, bends: [] },
      { id: 'w_inn', from: { compId: 'r_ref1', pinId: 'b' }, to: { compId: 'u1_opamp', pinId: 'inn' }, color: '#f59e0b', thickness: 2.0, bends: [[20, 13.2], [13, 13.2]] },
      // Output to LED
      { id: 'w_out_r', from: { compId: 'u1_opamp', pinId: 'out' }, to: { compId: 'r_out', pinId: 'a' }, color: '#b78aff', thickness: 2.0, bends: [[12, 20], [20, 20]] },
      { id: 'w_r_led', from: { compId: 'r_out', pinId: 'b' }, to: { compId: 'led1', pinId: 'a' }, color: '#b78aff', thickness: 2.0, bends: [] },
      { id: 'w_led_g', from: { compId: 'led1', pinId: 'k' }, to: { compId: 'bb1', pinId: 'bn_25' }, color: '#1f2937', thickness: 1.9, bends: [] },
    ],
    annotations: [],
    scopeChannels: [
      { id: 'ch_inp', label: 'IN+ (LDR)', color: '#22c55e', enabled: true, coupling: 'DC', target: { compId: 'u1_opamp', pinId: 'inp' } },
      { id: 'ch_inn', label: 'IN- (Ref)', color: '#f59e0b', enabled: true, coupling: 'DC', target: { compId: 'u1_opamp', pinId: 'inn' } },
      { id: 'ch_out', label: 'OUT', color: '#b78aff', enabled: true, coupling: 'DC', target: { compId: 'u1_opamp', pinId: 'out' } },
    ],
  };
}

export const LEARN_LEVELS: LearnLevel[] = [
  {
    id: 'lvl_1_loop',
    order: 1,
    tier: 'Basics',
    title: 'Closed Loop & Switch',
    subtitle: 'Complete circle = current',
    summary: 'Flip the switch. Watch flow stop.',
    theoryConcept: 'Unbroken path = ON · Gap = 0 A',
    keyFormula: 'Closed = Flow · Open = 0 A',
    estimatedMinutes: 2,
    circuit: createLedDemoTemplate(),
    componentRoles: {
      bb1: 'Links 5-hole vertical strips',
      psu1: 'Supplies 5 V rail power',
      r1: 'Limits LED current safely',
      led1: 'Lights when loop is closed',
      sw1: 'Opens or closes the loop',
    },
    steps: [
      { id: 's1', title: 'PSU', instruction: '5 V power source', focusCompId: 'psu1' },
      { id: 's2', title: 'LED', instruction: 'Glows from + to −', focusCompId: 'led1' },
      { id: 's3', title: 'Switch', instruction: 'Flip to break loop', focusCompId: 'sw1' },
    ],
    controls: [
      { kind: 'toggle', id: 'c_sw1', label: 'Power SW', compId: 'sw1', onLabel: 'ON', offLabel: 'OFF' },
    ],
    checkpoint: {
      question: 'Why does the LED turn off when SW opens?',
      options: [
        { id: 'a', label: 'PSU ran out of power' },
        { id: 'b', label: 'Loop broken → 0 A' },
        { id: 'c', label: 'Resistor ate the light' },
      ],
      correctOptionId: 'b',
      explanation: 'No closed path back to GND = zero current.',
    },
  },
  {
    id: 'lvl_2_ohms_law',
    order: 2,
    tier: 'Basics',
    title: 'Ohm’s Law & Safety',
    subtitle: 'Balance V, I, and R',
    summary: 'Drop R1 under 80 Ω to see overload.',
    theoryConcept: 'Lower R = more current',
    keyFormula: 'I = (Vs − Vf) / R',
    estimatedMinutes: 2,
    circuit: createLevel2OhmsLawCircuit(),
    componentRoles: {
      bb1: 'Holds the series loop',
      psu1: 'Adjustable DC voltage',
      r1: 'Controls LED current',
      led1: 'Safe under ~25 mA',
      sw1: 'Turns test circuit ON/OFF',
    },
    steps: [
      { id: 's1', title: 'R1', instruction: 'Watch color bands shift', focusCompId: 'r1' },
      { id: 's2', title: 'LED', instruction: 'Glows red when overloaded', focusCompId: 'led1' },
      { id: 's3', title: 'PSU', instruction: 'Try 9 V too', focusCompId: 'psu1' },
    ],
    controls: [
      { kind: 'slider', id: 'c_r1', label: 'R1', unit: 'Ω', min: 20, max: 1500, step: 10, target: { scope: 'compProp', compId: 'r1', propKey: 'resistance' } },
      { kind: 'slider', id: 'c_v', label: 'PSU', unit: 'V', min: 3, max: 9, step: 0.5, target: { scope: 'compProp', compId: 'psu1', propKey: 'voltage' } },
    ],
    checkpoint: {
      question: 'Double R1 from 220 Ω to 440 Ω. Current?',
      options: [
        { id: 'a', label: 'Doubles' },
        { id: 'b', label: 'Cuts in half' },
        { id: 'c', label: 'Same' },
      ],
      correctOptionId: 'b',
      explanation: 'I = V / R, so 2× R means ½ current.',
    },
  },
  {
    id: 'lvl_3_divider',
    order: 3,
    tier: 'Basics',
    title: 'Voltage Divider & LDR',
    subtitle: 'Light → voltage',
    summary: 'Slide light to dim or brighten the LED.',
    theoryConcept: 'Two resistors split 5 V by ratio',
    keyFormula: 'Vout = Vin · R2 / (R1 + R2)',
    estimatedMinutes: 2,
    circuit: createLdrDividerTemplate(),
    componentRoles: {
      bb1: 'Holds divider & LED',
      psu1: 'Steady +5 V supply',
      ldr1: 'Top R — drops in bright light',
      r1: 'Fixed 10 kΩ bottom R',
      led1: 'Follows midpoint voltage',
    },
    steps: [
      { id: 's1', title: 'LDR', instruction: 'Bright = lower ohms', focusCompId: 'ldr1' },
      { id: 's2', title: 'R_DIV', instruction: 'Anchors midpoint V', focusCompId: 'r1' },
      { id: 's3', title: 'LED', instruction: 'Try Voltage Colors', focusCompId: 'led1' },
    ],
    controls: [
      { kind: 'slider', id: 'c_lux', label: 'Light', unit: 'lx', min: 15, max: 1000, step: 15, target: { scope: 'env', envKey: 'lightLux' } },
    ],
    checkpoint: {
      question: 'Bright light drops LDR ohms. Midpoint V?',
      options: [
        { id: 'a', label: 'Rises toward 5 V' },
        { id: 'b', label: 'Drops toward 0 V' },
        { id: 'c', label: 'Stays at 2.5 V' },
      ],
      correctOptionId: 'a',
      explanation: 'Smaller top R leaves more voltage on bottom R.',
    },
  },
  {
    id: 'lvl_4_rc_timing',
    order: 4,
    tier: 'Intermediate',
    title: 'Capacitors & RC Curve',
    subtitle: 'Smooth charge & discharge',
    summary: 'Tweak R or C and watch the scope curve bend.',
    theoryConcept: 'Caps resist sudden voltage jumps',
    keyFormula: 'τ = R × C',
    estimatedMinutes: 3,
    showScope: true,
    circuit: createRcFilterTemplate(),
    componentRoles: {
      bb1: 'Connects RC branch',
      clk1: '0 V ↔ 5 V square wave',
      r1: 'Sets charge speed',
      c1: 'Stores charge (watch 3D ring)',
    },
    steps: [
      { id: 's1', title: 'Cap C1', instruction: 'Purple ring fills with V', focusCompId: 'c1' },
      { id: 's2', title: 'R1', instruction: 'Higher R = slower curve', focusCompId: 'r1' },
      { id: 's3', title: 'CLK', instruction: 'Square input wave', focusCompId: 'clk1' },
    ],
    controls: [
      { kind: 'slider', id: 'c_rc_r', label: 'R1', unit: 'Ω', min: 2000, max: 33000, step: 1000, target: { scope: 'compProp', compId: 'r1', propKey: 'resistance' } },
      { kind: 'slider', id: 'c_rc_c', label: 'C1', unit: 'µF', min: 5, max: 82, step: 1, target: { scope: 'compProp', compId: 'c1', propKey: 'capacitance' } },
    ],
    checkpoint: {
      question: 'Double C1. What happens to time τ?',
      options: [
        { id: 'a', label: 'Stays same' },
        { id: 'b', label: 'Doubles' },
        { id: 'c', label: 'Drops to 0' },
      ],
      correctOptionId: 'b',
      explanation: 'τ = R × C — bigger tank takes 2× longer.',
    },
  },
  {
    id: 'lvl_5_diode_transistor',
    order: 5,
    tier: 'Intermediate',
    title: 'Diode & NPN Switch',
    subtitle: 'Tiny signal → big load',
    summary: 'Flip Base SW to switch the collector LED.',
    theoryConcept: 'Base current unlocks Collector → Emitter',
    keyFormula: 'Ic ≈ β · Ib  (Vbe > 0.62 V)',
    estimatedMinutes: 3,
    circuit: createLevel5DiodeTransistorCircuit(),
    componentRoles: {
      bb1: 'Splits base & load sides',
      psu1: '+5 V power rail',
      sw1: 'Tiny control signal',
      r_base: 'Limits base current',
      d1: 'One-way valve (~0.7 V drop)',
      q1: 'Electronic switch (E/B/C)',
      r_col: 'Protects main LED',
      led1: 'Load switched by NPN',
    },
    steps: [
      { id: 's1', title: 'Diode', instruction: 'Band = K cathode', focusCompId: 'd1' },
      { id: 's2', title: 'NPN', instruction: 'Check E · B · C tags', focusCompId: 'q1' },
      { id: 's3', title: 'Base SW', instruction: 'Flip ON/OFF', focusCompId: 'sw1' },
    ],
    controls: [
      { kind: 'toggle', id: 'c_sw_base', label: 'Base SW', compId: 'sw1', onLabel: 'ON', offLabel: 'OFF' },
    ],
    checkpoint: {
      question: 'Which NPN pin turns the switch ON?',
      options: [
        { id: 'a', label: 'Base (B)' },
        { id: 'b', label: 'Collector (C)' },
        { id: 'c', label: 'Cathode (K)' },
      ],
      correctOptionId: 'a',
      explanation: 'Small Base current switches the larger C → E path.',
    },
  },
  {
    id: 'lvl_6_inductor_motor',
    order: 6,
    tier: 'Intermediate',
    title: 'Inductor & Motor',
    subtitle: 'Magnetic coil + flyback diode',
    summary: 'Inspect the 3D copper coil and spin the motor.',
    theoryConcept: 'Coils resist sudden current drops',
    keyFormula: 'V = L · dI/dt',
    simulatorNote: 'Solver models L1 as DC resistance (2.5 Ω); real cut-off spikes hit D_FLY.',
    estimatedMinutes: 3,
    circuit: createLevel6InductorMotorCircuit(),
    componentRoles: {
      bb1: 'Holds coil, motor & diode',
      psu1: '6 V motor supply',
      sw1: 'Starts / stops motor',
      l1: 'Copper coil (magnetic field)',
      m1: 'Spins when V > 0.6 V',
      d_fly: 'Catches shut-off spikes',
    },
    steps: [
      { id: 's1', title: 'Coil L1', instruction: 'Cyan halo = magnetic field', focusCompId: 'l1' },
      { id: 's2', title: 'Motor', instruction: 'Spins live in 3D', focusCompId: 'm1' },
      { id: 's3', title: 'Flyback', instruction: 'Points K → +', focusCompId: 'd_fly' },
    ],
    controls: [
      { kind: 'toggle', id: 'c_sw_m', label: 'Motor SW', compId: 'sw1', onLabel: 'RUN', offLabel: 'STOP' },
      { kind: 'slider', id: 'c_psu_m', label: 'Voltage', unit: 'V', min: 1, max: 9, step: 0.5, target: { scope: 'compProp', compId: 'psu1', propKey: 'voltage' } },
    ],
    checkpoint: {
      question: 'Why does Flyback D point backwards (K to +)?',
      options: [
        { id: 'a', label: 'Blocks run I, catches spikes' },
        { id: 'b', label: 'Doubles motor speed' },
        { id: 'c', label: 'Diodes have no polarity' },
      ],
      correctOptionId: 'a',
      explanation: 'Idle during run; safely shorts reverse coil spikes at shut-off.',
    },
  },
  {
    id: 'lvl_7_opamp',
    order: 7,
    tier: 'Advanced',
    title: 'LM358 Comparator',
    subtitle: 'Automatic voltage threshold',
    summary: 'Cross ~220 lx to snap OUT between 0 V and 5 V.',
    theoryConcept: 'Compares IN+ against 2.5 V IN−',
    keyFormula: 'V+ > V− → OUT HIGH',
    estimatedMinutes: 4,
    showScope: true,
    circuit: createLevel7OpAmpCircuit(),
    componentRoles: {
      bb1: 'Holds op-amp & 2 dividers',
      psu1: '+5 V supply',
      u1_opamp: 'Snaps OUT high or low',
      ldr1: 'Moves IN+ with light',
      r_sen: 'Sensor divider bottom R',
      r_ref1: '2.5 V ref top R',
      r_ref2: '2.5 V ref bottom R',
      r_out: 'Limits LED current',
      led1: 'ON when light > threshold',
    },
    steps: [
      { id: 's1', title: '2.5V Ref', instruction: 'Two equal 10k resistors', focusCompId: 'r_ref1' },
      { id: 's2', title: 'LM358', instruction: 'Compares IN+ vs IN−', focusCompId: 'u1_opamp' },
      { id: 's3', title: 'OUT LED', instruction: 'Snaps ON past threshold', focusCompId: 'led1' },
    ],
    controls: [
      { kind: 'slider', id: 'c_oa_lux', label: 'Light', unit: 'lx', min: 15, max: 900, step: 15, target: { scope: 'env', envKey: 'lightLux' } },
    ],
    checkpoint: {
      question: 'When IN+ rises above 2.5 V (IN−), OUT?',
      options: [
        { id: 'a', label: 'Snaps LOW (~0 V)' },
        { id: 'b', label: 'Snaps HIGH (~5 V)' },
        { id: 'c', label: 'Turns into a capacitor' },
      ],
      correctOptionId: 'b',
      explanation: 'Positive gap × huge gain drives OUT to the +5 V rail.',
    },
  },
  {
    id: 'lvl_8_555_counter',
    order: 8,
    tier: 'Advanced',
    title: '555 & Binary Counter',
    subtitle: 'Analog clock → digital count',
    summary: 'Watch QA blink at half speed, or step manually.',
    theoryConcept: 'Clock edges step 4-bit binary',
    keyFormula: 'f ≈ 1.44 / ((R1+2R2)·C1)',
    estimatedMinutes: 5,
    showScope: true,
    showCodePreview: true,
    circuit: create555CounterTemplate(),
    componentRoles: {
      bb1: 'Links both ICs & LEDs',
      psu1: '+5 V rail supply',
      u1_ne555: 'Creates square clock',
      u2_161: 'Counts 0000 → 1111',
      r1: 'Charge timing R1',
      r2: 'Charge/discharge R2',
      c1: 'Sets clock speed',
      c2: 'Steadies Pin 5 CTL',
      sw1: 'Auto (555) ↔ Manual (BTN)',
      btn1: 'Tap to step manually',
      r_clk: 'CLK LED resistor',
      led_clk: 'Shows every clock pulse',
      led_qa: 'Shows QA (÷2 speed)',
      r_qa: 'QA LED resistor',
    },
    steps: [
      { id: 's1', title: 'NE555', instruction: 'Analog clock core', focusCompId: 'u1_ne555' },
      { id: 's2', title: '74LS161', instruction: 'Divides clock by 2/4/8', focusCompId: 'u2_161' },
      { id: 's3', title: 'Manual', instruction: 'Tap BTN in Manual mode', focusCompId: 'btn1' },
    ],
    controls: [
      { kind: 'toggle', id: 'c_sw_mode', label: 'Clock', compId: 'sw1', onLabel: 'Auto', offLabel: 'Manual' },
      { kind: 'momentary', id: 'c_btn_step', label: 'Step Pulse', compId: 'btn1' },
    ],
    checkpoint: {
      question: 'Clock blinks 4×/s. How fast does QA toggle?',
      options: [
        { id: 'a', label: '2×/s (÷2)' },
        { id: 'b', label: '8×/s (×2)' },
        { id: 'c', label: 'Always HIGH' },
      ],
      correctOptionId: 'a',
      explanation: 'Bit QA flips every rising edge → half frequency.',
    },
  },
];
