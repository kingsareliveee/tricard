import { CircuitProject } from '../types/circuit';
import { DEFAULT_ARDUINO_CODE } from '../sim/arduino';

export interface ProjectTemplate extends CircuitProject {
  category: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  tags: string[];
}

export function create555CounterTemplate(): ProjectTemplate {
  return {
    version: 4,
    id: 'tpl_555_counter',
    name: 'NE555 clock and 74LS161 counter',
    category: 'Digital & Timing',
    difficulty: 'Intermediate',
    description: 'A 555 astable clock stepping a 4-bit binary counter. Flip the switch to manual and step it with the button.',
    tags: ['NE555', '74LS161', 'Oscilloscope', 'Simulated'],
    updatedAt: Date.now(),
    environment: { temperatureC: 25, lightLux: 100 },
    arduinoCode: DEFAULT_ARDUINO_CODE,
    components: [
      { id: 'bb1', type: 'breadboard_400', label: 'Breadboard', x: 0, y: 4, rotation: 0, props: { color: '#f2f0ea' } },
      { id: 'psu1', type: 'bench_psu', label: 'BENCH PSU', x: 4, y: -3, rotation: 0, props: { voltage: 5.0, currentLimit: 1.0, enabled: true } },
      { id: 'u1_ne555', type: 'ne555', label: 'NE555 astable clock', x: 5, y: 12, rotation: 0, showLabel: true, props: {} },
      { id: 'u2_161', type: 'sn74ls161', label: 'SN74LS161', x: 13, y: 12, rotation: 0, showLabel: false, props: {} },
      // Timing resistor R1 (10k): col 1..3 (a_1..e_1) — rotated vertically or placed cleanly across cols 2..4?
      // Place R1 at (2, 10) -> (6, 10)? Wait: col 5 is x=6 (NE555 DIS). That CONNECTS R1:b directly to DIS!
      // And R1:a at x=2 (col 1, free!) wired to tp_4 (VCC). Zero unintended shorts!
      { id: 'r1', type: 'resistor', label: 'R1 (10k)', x: 2, y: 9, rotation: 0, props: { resistance: 10000, powerRating: 0.25 } },
      // Timing resistor R2 (22k): R2:a at x=6 (col 5, DIS!) -> R2:b at x=10 (col 9, free, wired to THR/C1+)
      { id: 'r2', type: 'resistor', label: 'R2 (22k)', x: 6, y: 10, rotation: 0, props: { resistance: 22000, powerRating: 0.25 } },
      // Electrolytic timing cap C1 (15 µF): pos at x=9 (col 8, free) -> neg at x=11 (col 10, free)
      { id: 'c1', type: 'cap_electro', label: 'C1 (15µF)', x: 9, y: 8, rotation: 0, props: { capacitance: 15, maxVoltage: 25 } },
      // Ceramic bypass cap (105 = 1 µF): a at x=9 (bot col 8, free) -> b at x=11 (bot col 10, free)
      { id: 'c2', type: 'cap_ceramic', label: 'C2 (105)', x: 9, y: 16, rotation: 0, props: { capacitance: 1.0, code: '105' } },
      // Slide switch (Auto clock vs Manual push button) inside ravine (y=12..14)
      { id: 'sw1', type: 'slide_switch', label: 'Mode SW', x: 22, y: 12, rotation: 0, props: { state: 'a' } },
      // Manual step push button inside ravine (y=12..14)
      { id: 'btn1', type: 'push_button', label: 'Step BTN', x: 26, y: 12, rotation: 0, props: { pressed: false } },
      // CLK LED + 330Ω resistor on free top cols (r_clk: col 20 -> col 24; led_clk: col 28 -> col 29 — zero overlap with btn1 on col 25/27!)
      { id: 'r_clk', type: 'resistor', label: 'R_CLK', x: 21, y: 9, rotation: 0, props: { resistance: 330, powerRating: 0.25 } },
      { id: 'led_clk', type: 'led', label: 'CLK LED', x: 29, y: 8, rotation: 0, props: { color: '#eab308', vf: 2.0, maxCurrentMa: 25 } },
      // QA LED + 330Ω resistor on free bottom cols 21..28
      { id: 'led_qa', type: 'led', label: 'QA LED', x: 22, y: 16, rotation: 0, props: { color: '#22c55e', vf: 2.0, maxCurrentMa: 25 } },
      { id: 'r_qa', type: 'resistor', label: 'R_QA', x: 25, y: 17, rotation: 0, props: { resistance: 330, powerRating: 0.25 } },
    ],
    wires: [
      // PSU to Top Power Rails
      { id: 'w_psu_p', from: { compId: 'psu1', pinId: 'pos' }, to: { compId: 'bb1', pinId: 'tp_8' }, color: '#ef4444', thickness: 2.5, bends: [[8, 3.5]] },
      { id: 'w_psu_n', from: { compId: 'psu1', pinId: 'neg' }, to: { compId: 'bb1', pinId: 'tn_6' }, color: '#1f2937', thickness: 2.5, bends: [[6, 3.5]] },
      // Tie Top rails to Bottom rails
      { id: 'w_rail_p', from: { compId: 'bb1', pinId: 'tp_2' }, to: { compId: 'bb1', pinId: 'bp_2' }, color: '#f43f5e', thickness: 2, bends: [[1, 5], [1, 21]] },
      { id: 'w_rail_n', from: { compId: 'bb1', pinId: 'tn_3' }, to: { compId: 'bb1', pinId: 'bn_3' }, color: '#1f2937', thickness: 2, bends: [[1.6, 6], [1.6, 22]] },
      // NE555 Power & Ground
      { id: 'w_555_vcc', from: { compId: 'bb1', pinId: 'tp_4' }, to: { compId: 'bb1', pinId: 'a_4' }, color: '#fb7185', thickness: 2, bends: [] },
      { id: 'w_555_gnd', from: { compId: 'bb1', pinId: 'bn_4' }, to: { compId: 'bb1', pinId: 'j_4' }, color: '#1f2937', thickness: 2, bends: [] },
      // NE555 Reset (pin 4 / f7) -> VCC
      { id: 'w_555_rst', from: { compId: 'u1_ne555', pinId: 'p4' }, to: { compId: 'bb1', pinId: 'tp_7' }, color: '#f97316', thickness: 1.8, bends: [[8, 17], [3.5, 17], [3.5, 5]] },
      // Tie NE555 Pin 2 (TRIG) to Pin 6 (THR)
      { id: 'w_555_tr', from: { compId: 'u1_ne555', pinId: 'p2' }, to: { compId: 'u1_ne555', pinId: 'p6' }, color: '#22c55e', thickness: 2, bends: [[4, 15], [4, 10], [7, 10]] },
      // R1 & R2 astable timing network
      { id: 'w_r1_a', from: { compId: 'bb1', pinId: 'tp_4' }, to: { compId: 'r1', pinId: 'a' }, color: '#e11d48', thickness: 1.8, bends: [] },
      { id: 'w_r1_b', from: { compId: 'r1', pinId: 'b' }, to: { compId: 'u1_ne555', pinId: 'p7' }, color: '#f59e0b', thickness: 1.8, bends: [] },
      { id: 'w_r2_a', from: { compId: 'u1_ne555', pinId: 'p7' }, to: { compId: 'r2', pinId: 'a' }, color: '#eab308', thickness: 1.8, bends: [] },
      { id: 'w_r2_b', from: { compId: 'r2', pinId: 'b' }, to: { compId: 'u1_ne555', pinId: 'p6' }, color: '#3b82f6', thickness: 1.8, bends: [] },
      // C1 (+) to THR/TRIG, (-) to GND
      { id: 'w_c1_p', from: { compId: 'u1_ne555', pinId: 'p6' }, to: { compId: 'c1', pinId: 'pos' }, color: '#06b6d4', thickness: 1.8, bends: [] },
      { id: 'w_c1_n', from: { compId: 'c1', pinId: 'neg' }, to: { compId: 'bb1', pinId: 'tn_11' }, color: '#1f2937', thickness: 1.8, bends: [] },
      // C2 bypass from CTL (p5) to GND
      { id: 'w_c2_a', from: { compId: 'u1_ne555', pinId: 'p5' }, to: { compId: 'c2', pinId: 'a' }, color: '#a855f7', thickness: 1.8, bends: [] },
      { id: 'w_c2_b', from: { compId: 'c2', pinId: 'b' }, to: { compId: 'bb1', pinId: 'bn_11' }, color: '#1f2937', thickness: 1.8, bends: [] },
      // 74LS161 Power, GND, CLR -> VCC
      { id: 'w_161_vcc', from: { compId: 'bb1', pinId: 'tp_12' }, to: { compId: 'bb1', pinId: 'a_12' }, color: '#ec4899', thickness: 2, bends: [] },
      { id: 'w_161_clr', from: { compId: 'u2_161', pinId: 'p1' }, to: { compId: 'bb1', pinId: 'bp_12' }, color: '#db2777', thickness: 1.8, bends: [] },
      { id: 'w_161_gnd', from: { compId: 'bb1', pinId: 'bn_19' }, to: { compId: 'bb1', pinId: 'j_19' }, color: '#1f2937', thickness: 2, bends: [] },
      // NE555 OUT -> Switch A (Auto mode) -> Switch COM -> 74LS161 CLK (p2)
      { id: 'w_clk_sw', from: { compId: 'u1_ne555', pinId: 'p3' }, to: { compId: 'sw1', pinId: 'a' }, color: '#10b981', thickness: 2, bends: [[7, 18], [22, 18]] },
      { id: 'w_sw_clk', from: { compId: 'sw1', pinId: 'c' }, to: { compId: 'u2_161', pinId: 'p2' }, color: '#84cc16', thickness: 2, bends: [[23, 19], [14, 19]] },
      // Manual Button -> Switch B
      { id: 'w_btn_vcc', from: { compId: 'bb1', pinId: 'tp_26' }, to: { compId: 'btn1', pinId: 'a1' }, color: '#fb923c', thickness: 1.8, bends: [] },
      { id: 'w_btn_sw', from: { compId: 'btn1', pinId: 'b1' }, to: { compId: 'sw1', pinId: 'b' }, color: '#e5e7eb', thickness: 1.8, bends: [] },
      // CLK LED
      { id: 'w_lclk_r', from: { compId: 'u1_ne555', pinId: 'p3' }, to: { compId: 'r_clk', pinId: 'a' }, color: '#facc15', thickness: 1.8, bends: [[7, 16.5], [20.5, 16.5], [20.5, 9]] },
      { id: 'w_rclk_l', from: { compId: 'r_clk', pinId: 'b' }, to: { compId: 'led_clk', pinId: 'a' }, color: '#0ea5e9', thickness: 1.8, bends: [] },
      { id: 'w_lclk_g', from: { compId: 'led_clk', pinId: 'k' }, to: { compId: 'bb1', pinId: 'tn_29' }, color: '#1f2937', thickness: 1.8, bends: [] },
      // QA LED
      { id: 'w_qa_l', from: { compId: 'u2_161', pinId: 'p14' }, to: { compId: 'led_qa', pinId: 'a' }, color: '#14b8a6', thickness: 1.8, bends: [[15, 7.2], [21.2, 7.2], [21.2, 17]] },
      { id: 'w_lqa_r', from: { compId: 'led_qa', pinId: 'k' }, to: { compId: 'r_qa', pinId: 'a' }, color: '#b78aff', thickness: 1.8, bends: [] },
      { id: 'w_rqa_g', from: { compId: 'r_qa', pinId: 'b' }, to: { compId: 'bb1', pinId: 'bn_28' }, color: '#1f2937', thickness: 1.8, bends: [] },
    ],
    annotations: [],
    scopeChannels: [
      { id: 'ch_555_out', label: '555 OUT', color: '#3b82f6', enabled: true, coupling: 'DC', target: { compId: 'u1_ne555', pinId: 'p3' } },
      { id: 'ch_trig', label: 'TRIG / C1', color: '#b78aff', enabled: true, coupling: 'DC', target: { compId: 'u1_ne555', pinId: 'p2' } },
      { id: 'ch_qa', label: 'QA (÷2)', color: '#22c55e', enabled: true, coupling: 'DC', target: { compId: 'u2_161', pinId: 'p14' } },
      { id: 'ch_qb', label: 'QB (÷4)', color: '#f59e0b', enabled: true, coupling: 'DC', target: { compId: 'u2_161', pinId: 'p13' } },
    ],
  };
}

export function createLedDemoTemplate(): ProjectTemplate {
  return {
    version: 4,
    id: 'tpl_led_resistor',
    name: 'LED + Current-Limiting Resistor',
    category: 'Fundamentals',
    difficulty: 'Beginner',
    description: 'Classic Ohm’s law LED circuit on a 400-point breadboard. Lower the resistor below 80 Ω to trigger live overcurrent diagnostics.',
    tags: ['LED', 'Resistor', 'Ohm’s Law'],
    updatedAt: Date.now(),
    environment: { temperatureC: 25, lightLux: 100 },
    arduinoCode: DEFAULT_ARDUINO_CODE,
    components: [
      { id: 'bb1', type: 'breadboard_400', label: 'Breadboard', x: 0, y: 4, rotation: 0, props: { color: '#f2f0ea' } },
      { id: 'psu1', type: 'bench_psu', label: 'BENCH PSU', x: 6, y: -3, rotation: 0, props: { voltage: 5.0, currentLimit: 1.0, enabled: true } },
      { id: 'r1', type: 'resistor', label: 'R1 (220Ω)', x: 8, y: 11, rotation: 0, showLabel: true, props: { resistance: 220, powerRating: 0.25 } },
      { id: 'led1', type: 'led', label: 'Green LED', x: 15, y: 10, rotation: 0, showLabel: true, props: { color: '#22c55e', vf: 2.0, maxCurrentMa: 25 } },
      { id: 'sw1', type: 'slide_switch', label: 'Power SW', x: 19, y: 10, rotation: 0, props: { state: 'a' } },
    ],
    wires: [
      { id: 'w1', from: { compId: 'psu1', pinId: 'pos' }, to: { compId: 'bb1', pinId: 'tp_8' }, color: '#ef4444', thickness: 2.4, bends: [] },
      { id: 'w2', from: { compId: 'psu1', pinId: 'neg' }, to: { compId: 'bb1', pinId: 'tn_6' }, color: '#1f2937', thickness: 2.4, bends: [] },
      { id: 'w3', from: { compId: 'bb1', pinId: 'tp_8' }, to: { compId: 'r1', pinId: 'a' }, color: '#ef4444', thickness: 2, bends: [] },
      { id: 'w4', from: { compId: 'r1', pinId: 'b' }, to: { compId: 'led1', pinId: 'a' }, color: '#22c55e', thickness: 2, bends: [] },
      { id: 'w5', from: { compId: 'led1', pinId: 'k' }, to: { compId: 'sw1', pinId: 'a' }, color: '#eab308', thickness: 2, bends: [] },
      { id: 'w6', from: { compId: 'sw1', pinId: 'c' }, to: { compId: 'bb1', pinId: 'tn_20' }, color: '#1f2937', thickness: 2, bends: [] },
    ],
    annotations: [],
    scopeChannels: [
      { id: 'ch1', label: 'LED Anode', color: '#22c55e', enabled: true, coupling: 'DC', target: { compId: 'led1', pinId: 'a' } },
      { id: 'ch2', label: 'Supply +5V', color: '#ef4444', enabled: true, coupling: 'DC', target: { compId: 'psu1', pinId: 'pos' } },
    ],
  };
}

export function createArduinoBlinkTemplate(): ProjectTemplate {
  return {
    version: 4,
    id: 'tpl_arduino_blink',
    name: 'Arduino Uno R3 — Blink & Serial',
    category: 'Microcontrollers',
    difficulty: 'Beginner',
    description: 'Live ATmega328P subset running void setup() and loop(). Edit the C++ sketch in the Code tab to change timing or PWM.',
    tags: ['Arduino', 'D13', 'Serial'],
    updatedAt: Date.now(),
    environment: { temperatureC: 25, lightLux: 100 },
    arduinoCode: DEFAULT_ARDUINO_CODE,
    components: [
      { id: 'uno1', type: 'arduino_uno', label: 'Arduino Uno R3', x: 2, y: 8, rotation: 0, showLabel: true, props: {} },
      { id: 'r1', type: 'resistor', label: 'R1 (330Ω)', x: 18, y: 9, rotation: 0, props: { resistance: 330, powerRating: 0.25 } },
      { id: 'led1', type: 'led', label: 'D13 LED', x: 24, y: 8, rotation: 0, showLabel: true, props: { color: '#b78aff', vf: 2.2, maxCurrentMa: 25 } },
    ],
    wires: [
      { id: 'w1', from: { compId: 'uno1', pinId: 'D13' }, to: { compId: 'r1', pinId: 'a' }, color: '#b78aff', thickness: 2, bends: [[6, 5], [18, 5]] },
      { id: 'w2', from: { compId: 'r1', pinId: 'b' }, to: { compId: 'led1', pinId: 'a' }, color: '#b78aff', thickness: 2, bends: [] },
      { id: 'w3', from: { compId: 'led1', pinId: 'k' }, to: { compId: 'uno1', pinId: 'GND' }, color: '#1f2937', thickness: 2, bends: [[25, 19], [7, 19]] },
    ],
    annotations: [],
    scopeChannels: [
      { id: 'ch1', label: 'D13 Output', color: '#b78aff', enabled: true, coupling: 'DC', target: { compId: 'uno1', pinId: 'D13' } },
      { id: 'ch2', label: 'LED Anode', color: '#22c55e', enabled: true, coupling: 'DC', target: { compId: 'led1', pinId: 'a' } },
    ],
  };
}

export function createRcFilterTemplate(): ProjectTemplate {
  return {
    version: 4,
    id: 'tpl_rc_lab',
    name: 'RC Charge / Discharge Lab',
    category: 'Analog & Filters',
    difficulty: 'Beginner',
    description: 'Observe genuine Backward-Euler capacitor exponential charging driven by a 1 Hz square wave clock generator.',
    tags: ['RC', 'Capacitor', 'Waveform'],
    updatedAt: Date.now(),
    environment: { temperatureC: 25, lightLux: 100 },
    arduinoCode: DEFAULT_ARDUINO_CODE,
    components: [
      { id: 'bb1', type: 'breadboard_400', label: 'Breadboard', x: 0, y: 4, rotation: 0, props: { color: '#f2f0ea' } },
      { id: 'clk1', type: 'clock_gen', label: 'CLK (0.8Hz)', x: 4, y: -1, rotation: 0, props: { frequency: 0.8, voltage: 5, duty: 50 } },
      { id: 'r1', type: 'resistor', label: 'R1 (10kΩ)', x: 9, y: 10, rotation: 0, showLabel: true, props: { resistance: 10000, powerRating: 0.25 } },
      { id: 'c1', type: 'cap_electro', label: 'C1 (22µF)', x: 16, y: 11, rotation: 0, showLabel: true, props: { capacitance: 22, maxVoltage: 25 } },
    ],
    wires: [
      { id: 'w1', from: { compId: 'clk1', pinId: 'out' }, to: { compId: 'r1', pinId: 'a' }, color: '#3b82f6', thickness: 2, bends: [[9, 0]] },
      { id: 'w2', from: { compId: 'r1', pinId: 'b' }, to: { compId: 'c1', pinId: 'pos' }, color: '#b78aff', thickness: 2, bends: [] },
      { id: 'w3', from: { compId: 'c1', pinId: 'neg' }, to: { compId: 'clk1', pinId: 'gnd' }, color: '#1f2937', thickness: 2, bends: [[18, 21], [2, 21], [2, 1]] },
    ],
    annotations: [],
    scopeChannels: [
      { id: 'ch_in', label: 'CLK IN', color: '#3b82f6', enabled: true, coupling: 'DC', target: { compId: 'clk1', pinId: 'out' } },
      { id: 'ch_cap', label: 'V_CAP', color: '#b78aff', enabled: true, coupling: 'DC', target: { compId: 'c1', pinId: 'pos' } },
    ],
  };
}

export function createLdrDividerTemplate(): ProjectTemplate {
  return {
    version: 4,
    id: 'tpl_ldr_sensor',
    name: 'LDR Light Sensor Divider',
    category: 'Sensors',
    difficulty: 'Beginner',
    description: 'Adjust the ambient Light slider (lx) in the Inspector panel to watch the real voltage divider output shift live.',
    tags: ['LDR', 'Sensor', 'Environment'],
    updatedAt: Date.now(),
    environment: { temperatureC: 25, lightLux: 180 },
    arduinoCode: DEFAULT_ARDUINO_CODE,
    components: [
      { id: 'bb1', type: 'breadboard_400', label: 'Breadboard', x: 0, y: 4, rotation: 0, props: { color: '#f2f0ea' } },
      { id: 'psu1', type: 'bench_psu', label: 'BENCH PSU', x: 5, y: -3, rotation: 0, props: { voltage: 5.0, currentLimit: 1.0, enabled: true } },
      { id: 'ldr1', type: 'ldr', label: 'LDR Sensor', x: 10, y: 9, rotation: 0, showLabel: true, props: {} },
      { id: 'r1', type: 'resistor', label: 'R_DIV (10k)', x: 15, y: 12, rotation: 0, showLabel: true, props: { resistance: 10000, powerRating: 0.25 } },
      { id: 'led1', type: 'led', label: 'Status LED', x: 22, y: 11, rotation: 0, props: { color: '#f59e0b', vf: 1.9, maxCurrentMa: 25 } },
    ],
    wires: [
      { id: 'w1', from: { compId: 'psu1', pinId: 'pos' }, to: { compId: 'ldr1', pinId: 'a' }, color: '#ef4444', thickness: 2, bends: [] },
      { id: 'w2', from: { compId: 'ldr1', pinId: 'b' }, to: { compId: 'r1', pinId: 'a' }, color: '#b78aff', thickness: 2, bends: [] },
      { id: 'w3', from: { compId: 'ldr1', pinId: 'b' }, to: { compId: 'led1', pinId: 'a' }, color: '#f59e0b', thickness: 2, bends: [] },
      { id: 'w4', from: { compId: 'r1', pinId: 'b' }, to: { compId: 'psu1', pinId: 'neg' }, color: '#1f2937', thickness: 2, bends: [[19, 19], [3, 19], [3, 2]] },
      { id: 'w5', from: { compId: 'led1', pinId: 'k' }, to: { compId: 'psu1', pinId: 'neg' }, color: '#1f2937', thickness: 2, bends: [[23, 19], [19, 19]] },
    ],
    annotations: [],
    scopeChannels: [
      { id: 'ch_vdiv', label: 'V_DIV', color: '#b78aff', enabled: true, coupling: 'DC', target: { compId: 'ldr1', pinId: 'b' } },
    ],
  };
}

export function createMotorSwitchTemplate(): ProjectTemplate {
  return {
    version: 4,
    id: 'tpl_motor_robotics',
    name: 'DC Motor + Bench PSU Driver',
    category: 'Robotics',
    difficulty: 'Beginner',
    description: 'Interactive brushed DC motor powered from a 6V bench supply through a slide switch. Shaft spins in real time in 3D mode!',
    tags: ['Motor', 'Robotics', '3D'],
    updatedAt: Date.now(),
    environment: { temperatureC: 25, lightLux: 100 },
    arduinoCode: DEFAULT_ARDUINO_CODE,
    components: [
      { id: 'bb1', type: 'breadboard_400', label: 'Breadboard', x: 0, y: 4, rotation: 0, props: { color: '#f2f0ea' } },
      { id: 'psu1', type: 'bench_psu', label: 'BENCH PSU', x: 5, y: -3, rotation: 0, props: { voltage: 6.0, currentLimit: 2.0, enabled: true } },
      { id: 'sw1', type: 'slide_switch', label: 'Drive SW', x: 10, y: 11, rotation: 0, showLabel: true, props: { state: 'a' } },
      { id: 'm1', type: 'dc_motor', label: '6V DC Motor', x: 18, y: 10, rotation: 0, showLabel: true, props: { resistance: 25 } },
    ],
    wires: [
      { id: 'w1', from: { compId: 'psu1', pinId: 'pos' }, to: { compId: 'sw1', pinId: 'c' }, color: '#ef4444', thickness: 2.2, bends: [] },
      { id: 'w2', from: { compId: 'sw1', pinId: 'a' }, to: { compId: 'm1', pinId: 'a' }, color: '#f59e0b', thickness: 2.2, bends: [] },
      { id: 'w3', from: { compId: 'm1', pinId: 'b' }, to: { compId: 'psu1', pinId: 'neg' }, color: '#1f2937', thickness: 2.2, bends: [[21, 18], [4, 18], [4, 2]] },
    ],
    annotations: [],
    scopeChannels: [
      { id: 'ch_m', label: 'Motor +', color: '#f59e0b', enabled: true, coupling: 'DC', target: { compId: 'm1', pinId: 'a' } },
    ],
  };
}

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  create555CounterTemplate(),
  createLedDemoTemplate(),
  createArduinoBlinkTemplate(),
  createRcFilterTemplate(),
  createLdrDividerTemplate(),
  createMotorSwitchTemplate(),
];

export function createEmptyProject(name = 'Untitled'): CircuitProject {
  return {
    version: 4,
    id: `proj_${Date.now()}`,
    name,
    components: [],
    wires: [],
    annotations: [],
    environment: { temperatureC: 25, lightLux: 100 },
    arduinoCode: DEFAULT_ARDUINO_CODE,
    scopeChannels: [],
    updatedAt: Date.now(),
  };
}
