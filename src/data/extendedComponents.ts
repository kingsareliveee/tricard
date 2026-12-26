import { ComponentCategory, ComponentDef, PinDef, PropertyDef } from '../types/circuit';

interface QuickSpec {
  type: string;
  name: string;
  shortName: string;
  category: ComponentCategory;
  description: string;
  icon: string;
  simSupport: 'simulated' | 'behavioral' | 'visual';
  width: number;
  height: number;
  pins: PinDef[];
  defaultProps?: Record<string, string | number | boolean>;
  propsSchema?: PropertyDef[];
  summary: string;
  specs?: { label: string; value: string }[];
}

const mk = (s: QuickSpec): ComponentDef => ({
  type: s.type,
  name: s.name,
  shortName: s.shortName,
  category: s.category,
  description: s.description,
  icon: s.icon,
  simSupport: s.simSupport,
  width: s.width,
  height: s.height,
  pins: s.pins,
  defaultProps: s.defaultProps ?? {},
  propsSchema: s.propsSchema ?? [],
  datasheet: {
    summary: s.summary,
    specs: s.specs ?? [{ label: 'Simulation', value: s.simSupport }],
  },
});

const twoPin = (a = 'a', b = 'b', al = '1', bl = '2', w = 4): PinDef[] => [
  { id: a, label: al, dx: 0, dy: 0, role: 'passive' },
  { id: b, label: bl, dx: w - 1, dy: 0, role: 'passive' },
];

const dipPins = (labelsTop: string[], labelsBot: string[]): PinDef[] => {
  const pins: PinDef[] = [];
  labelsBot.forEach((lbl, i) => pins.push({ id: `p${i + 1}`, label: lbl, dx: i, dy: 3, role: 'io' }));
  labelsTop.forEach((lbl, i) => {
    const pinNum = labelsBot.length + labelsTop.length - i;
    pins.push({ id: `p${pinNum}`, label: lbl, dx: i, dy: 0, role: 'io' });
  });
  return pins;
};

const modulePins = (labels: string[], dy = 2): PinDef[] =>
  labels.map((lbl, i) => ({
    id: lbl.toLowerCase().replace(/[^a-z0-9]/g, ''),
    label: lbl,
    dx: i,
    dy,
    role: lbl === 'VCC' || lbl === '5V' || lbl === '3V3' || lbl === 'VIN' ? 'power' : lbl === 'GND' ? 'ground' : 'io',
  }));

const boardPins = (leftTop: string[], bot: string[], w: number, h: number): PinDef[] => [
  ...leftTop.map((lbl, i) => ({ id: lbl, label: lbl, dx: 1 + i, dy: 0, role: 'io' as const })),
  ...bot.map((lbl, i) => ({
    id: lbl,
    label: lbl,
    dx: 1 + i,
    dy: h - 1,
    role: (lbl === '5V' || lbl === '3V3' || lbl === 'VIN' ? 'power' : lbl === 'GND' ? 'ground' : 'io') as PinDef['role'],
  })),
];

/**
 * Extended unique hardware catalog (deduplicated — value variants like res_10/res_220/res_1k,
 * led_red/led_green, cap_470/cap_1000, etc. are consolidated into single configurable models).
 */
export const EXTENDED_COMPONENTS: ComponentDef[] = [
  // ==================== BREADBOARD (170 mini) ====================
  mk({
    type: 'breadboard_170',
    name: 'Breadboard (170 Mini)',
    shortName: 'BB-170',
    category: 'Breadboards',
    description: 'Compact 170-point mini solderless breadboard',
    icon: 'grid',
    simSupport: 'simulated',
    width: 19,
    height: 12,
    pins: [],
    defaultProps: { color: '#f2f0ea' },
    propsSchema: [{ key: 'color', label: 'Body Color', type: 'select', options: [{ label: 'White', value: '#f2f0ea' }, { label: 'Black', value: '#22252e' }, { label: 'Lavender', value: '#ddd6fe' }] }],
    summary: 'Mini 170 tie-point breadboard (17 cols × 10 rows) for compact sensor & microcontroller prototypes.',
    specs: [{ label: 'Tie points', value: '170' }, { label: 'Pitch', value: '2.54 mm' }],
  }),

  // ==================== BOARDS / MICROCONTROLLERS ====================
  mk({
    type: 'unor4', name: 'Arduino Uno R4', shortName: 'UNOR4', category: 'Microcontrollers',
    description: 'Renesas RA4M1 32-bit Arduino Uno R4 (5V)', icon: 'cpu', simSupport: 'behavioral', width: 12, height: 9,
    pins: boardPins(['D13', 'D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6'], ['5V', '3V3', 'GND', 'A0', 'A1', 'A2', 'D5', 'D4'], 12, 9),
    summary: '32-bit ARM Cortex-M4 Uno R4 board with energized 5V / 3V3 / GND rails.',
    specs: [{ label: 'MCU', value: 'RA4M1 (48 MHz)' }, { label: 'Logic', value: '5 V' }],
  }),
  mk({
    type: 'mega', name: 'Arduino Mega 2560', shortName: 'MEGA', category: 'Microcontrollers',
    description: 'ATmega2560 extended I/O development board', icon: 'cpu', simSupport: 'behavioral', width: 15, height: 9,
    pins: boardPins(['D13', 'D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'TX1', 'RX1'], ['5V', '3V3', 'GND', 'A0', 'A1', 'A2', 'A3', 'SDA', 'SCL'], 15, 9),
    summary: 'High-pin-count ATmega2560 board with energized 5V, 3V3, and GND rails.',
    specs: [{ label: 'Flash', value: '256 KB' }, { label: 'I/O Pins', value: '54 Digital / 16 Analog' }],
  }),
  mk({
    type: 'nano', name: 'Arduino Nano / Every', shortName: 'NANO', category: 'Microcontrollers',
    description: 'Breadboard-friendly compact Nano / Nano Every board', icon: 'cpu', simSupport: 'behavioral', width: 9, height: 4,
    pins: boardPins(['D13', 'D12', 'D11', 'D10', 'D9', 'D8'], ['5V', '3V3', 'GND', 'A0', 'A1', 'A2'], 9, 4),
    summary: 'Compact DIP-style Arduino Nano (covers Nano V3 & Nano Every variants).',
    propsSchema: [{ key: 'variant', label: 'Variant', type: 'select', options: [{ label: 'Nano V3 (ATmega328P)', value: 'v3' }, { label: 'Nano Every (ATmega4809)', value: 'every' }] }],
    specs: [{ label: 'Logic', value: '5 V' }, { label: 'Form', value: 'Breadboard DIP' }],
  }),
  mk({
    type: 'leonardo', name: 'Arduino Leonardo', shortName: 'LEO', category: 'Microcontrollers',
    description: 'ATmega32U4 native USB HID board', icon: 'cpu', simSupport: 'behavioral', width: 11, height: 8,
    pins: boardPins(['D13', 'D12', 'D11', 'D10', 'D9', 'D8'], ['5V', '3V3', 'GND', 'A0', 'A1', 'A2'], 11, 8),
    summary: 'Native USB HID Arduino board (ATmega32U4) with energized rails.',
  }),
  mk({
    type: 'micro', name: 'Arduino Micro', shortName: 'MICRO', category: 'Microcontrollers',
    description: 'Compact ATmega32U4 breadboard module', icon: 'cpu', simSupport: 'behavioral', width: 8, height: 4,
    pins: boardPins(['D13', 'D11', 'D10', 'D9', 'D8'], ['5V', 'GND', 'A0', 'A1', 'TX'], 8, 4),
    summary: 'Small-footprint native USB ATmega32U4 microcontroller.',
  }),
  mk({
    type: 'promini', name: 'Arduino Pro Mini', shortName: 'PMINI', category: 'Microcontrollers',
    description: 'Minimalist ATmega328P board (3.3V / 5V selectable)', icon: 'cpu', simSupport: 'behavioral', width: 7, height: 4,
    pins: boardPins(['D13', 'D12', 'D11', 'D10', 'D9'], ['VCC', 'GND', 'A0', 'A1', 'TX'], 7, 4),
    defaultProps: { logicV: 5.0 },
    propsSchema: [{ key: 'logicV', label: 'Logic Voltage', type: 'select', options: [{ label: '5 V / 16 MHz', value: 5.0 }, { label: '3.3 V / 8 MHz', value: 3.3 }] }],
    summary: 'Configurable 3.3V/5V Pro Mini board without onboard USB bridge.',
  }),
  mk({
    type: 'due', name: 'Arduino Due', shortName: 'DUE', category: 'Microcontrollers',
    description: '32-bit SAM3X8E ARM Cortex-M3 (3.3V logic)', icon: 'cpu', simSupport: 'behavioral', width: 15, height: 9,
    pins: boardPins(['D13', 'D12', 'D11', 'D10', 'D9', 'D8', 'DAC0', 'DAC1'], ['3V3', '5V', 'GND', 'A0', 'A1', 'A2', 'SDA', 'SCL'], 15, 9),
    summary: '84 MHz 3.3V ARM Cortex-M3 Arduino board.',
  }),
  mk({
    type: 'esp32_s3', name: 'ESP32-S3 DevKit', shortName: 'S3', category: 'Microcontrollers',
    description: 'AI-accelerated dual-core Wi-Fi/BLE MCU with native USB', icon: 'cpu', simSupport: 'behavioral', width: 7, height: 10,
    pins: boardPins(['3V3', 'GND', 'IO1', 'IO2', 'IO4'], ['5V', 'GND', 'IO10', 'IO11', 'IO12'], 7, 10),
    summary: 'ESP32-S3 module with vector instructions & energized 3V3 / 5V rails.',
  }),
  mk({
    type: 'esp32_c3', name: 'ESP32-C3 SuperMini', shortName: 'C3', category: 'Microcontrollers',
    description: 'RISC-V single-core Wi-Fi/BLE miniature board', icon: 'cpu', simSupport: 'behavioral', width: 5, height: 7,
    pins: boardPins(['3V3', 'GND', 'IO2', 'IO3'], ['5V', 'GND', 'IO4', 'IO5'], 5, 7),
    summary: 'Ultra-compact RISC-V ESP32-C3 board (3.3V logic).',
  }),
  mk({
    type: 'esp8266', name: 'NodeMCU ESP8266', shortName: '8266', category: 'Microcontrollers',
    description: 'ESP-12E Wi-Fi IoT microcontroller board', icon: 'cpu', simSupport: 'behavioral', width: 7, height: 9,
    pins: boardPins(['3V3', 'GND', 'D1', 'D2', 'D3'], ['VIN', 'GND', 'D5', 'D6', 'A0'], 7, 9),
    summary: 'Popular Wi-Fi NodeMCU board with 3.3V regulated power rail.',
  }),
  mk({
    type: 'd1mini', name: 'Wemos D1 Mini', shortName: 'D1', category: 'Microcontrollers',
    description: 'Compact ESP8266 Wi-Fi shield-stackable board', icon: 'cpu', simSupport: 'behavioral', width: 6, height: 6,
    pins: boardPins(['3V3', 'GND', 'D1', 'D2'], ['5V', 'GND', 'D5', 'D6'], 6, 6),
    summary: 'Miniature ESP8266 module for breadboards and IoT nodes.',
  }),
  mk({
    type: 'pico', name: 'Raspberry Pi Pico / W', shortName: 'PICO', category: 'Microcontrollers',
    description: 'RP2040 dual-core ARM Cortex-M0+ (Pico / Pico W)', icon: 'cpu', simSupport: 'behavioral', width: 6, height: 10,
    pins: boardPins(['3V3', 'GND', 'GP0', 'GP1', 'GP2'], ['VBUS', 'GND', 'GP15', 'GP16', 'GP26'], 6, 10),
    propsSchema: [{ key: 'wifi', label: 'Model', type: 'select', options: [{ label: 'Pico (RP2040)', value: 'std' }, { label: 'Pico W (Wi-Fi/BLE)', value: 'w' }] }],
    summary: 'RP2040 board with energized 3V3 and 5V VBUS rails (covers Pico & Pico W).',
  }),
  mk({
    type: 'rpi4', name: 'Raspberry Pi 4B', shortName: 'RPI4', category: 'Microcontrollers',
    description: 'Quad-core Linux SBC with 40-pin GPIO header', icon: 'cpu', simSupport: 'behavioral', width: 14, height: 10,
    pins: boardPins(['3V3', '5V', 'GND', 'GPIO2', 'GPIO3', 'GPIO4', 'GPIO17', 'GPIO27'], ['GND', 'GPIO18', 'GPIO22', 'GPIO23', 'GPIO24', 'GPIO25'], 14, 10),
    summary: 'Single-board computer pinout model with energized 5V / 3V3 / GND rails.',
  }),
  mk({
    type: 'stm32', name: 'STM32 Blue Pill / Nucleo', shortName: 'STM32', category: 'Microcontrollers',
    description: 'ARM Cortex-M3/M4 STM32 dev board (3.3V)', icon: 'cpu', simSupport: 'behavioral', width: 7, height: 10,
    pins: boardPins(['3V3', 'GND', 'PA0', 'PA1', 'PA2'], ['5V', 'GND', 'PB6', 'PB7', 'PC13'], 7, 10),
    propsSchema: [{ key: 'variant', label: 'Board', type: 'select', options: [{ label: 'Blue Pill (F103C8)', value: 'bluepill' }, { label: 'Nucleo-64 (F401RE)', value: 'nucleo' }] }],
    summary: 'Configurable STM32 Blue Pill / Nucleo board with 3.3V & 5V power rails.',
  }),
  mk({
    type: 'teensy', name: 'Teensy 4.0', shortName: 'T4.0', category: 'Microcontrollers',
    description: '600 MHz ARM Cortex-M7 microcontroller board', icon: 'cpu', simSupport: 'behavioral', width: 6, height: 8,
    pins: boardPins(['3V3', 'GND', 'D0', 'D1', 'D2'], ['VIN', 'GND', 'D13', 'A0', 'A1'], 6, 8),
    summary: 'High-speed Teensy 4.0 dev board (3.3V logic).',
  }),
  mk({
    type: 'microbit', name: 'BBC micro:bit', shortName: 'μBIT', category: 'Microcontrollers',
    description: 'Educational ARM board with edge connector & LED matrix', icon: 'cpu', simSupport: 'behavioral', width: 9, height: 7,
    pins: boardPins(['P0', 'P1', 'P2'], ['3V3', 'GND', 'P8', 'P12'], 9, 7),
    summary: 'Educational micro:bit board with 3V3 / GND edge rings.',
  }),
  mk({
    type: 'atmega328p', name: 'ATmega328P (DIP-28)', shortName: '328P', category: 'Microcontrollers',
    description: 'Standalone DIP-28 AVR microcontroller chip', icon: 'ic', simSupport: 'visual', width: 14, height: 4,
    pins: dipPins(['PC5', 'PC4', 'PC3', 'PC2', 'PC1', 'PC0', 'GND', 'AREF', 'AVCC', 'PB5', 'PB4', 'PB3', 'PB2', 'PB1'], ['RST', 'PD0', 'PD1', 'PD2', 'PD3', 'PD4', 'VCC', 'GND', 'XT1', 'XT2', 'PD5', 'PD6', 'PD7', 'PB0']),
    summary: 'Standalone ATmega328P DIP-28 chip pinout.',
  }),
  mk({
    type: 'attiny85', name: 'ATtiny85 (DIP-8)', shortName: 'T85', category: 'Microcontrollers',
    description: 'Tiny 8-pin AVR microcontroller IC', icon: 'ic', simSupport: 'visual', width: 4, height: 4,
    pins: dipPins(['VCC', 'PB2', 'PB1', 'PB0'], ['PB5', 'PB3', 'PB4', 'GND']),
    summary: '8-pin ATtiny85 DIP IC for minimalist projects.',
  }),
  mk({
    type: 'pic16f877a', name: 'PIC16F877A (DIP-40)', shortName: 'PIC16', category: 'Microcontrollers',
    description: 'Classic Microchip 8-bit PIC microcontroller', icon: 'ic', simSupport: 'visual', width: 12, height: 4,
    pins: dipPins(['RB7', 'RB6', 'RB5', 'RB4', 'RB3', 'RB2', 'RB1', 'RB0', 'VDD', 'VSS'], ['MCLR', 'RA0', 'RA1', 'RA2', 'RA3', 'RA4', 'RA5', 'RE0', 'VDD', 'VSS']),
    summary: 'Classic PIC16F877A microcontroller pinout reference.',
  }),

  // ==================== EXTRA POWER SOURCES & POWER ICs ====================
  mk({
    type: 'bat_18650', name: '18650 Li-ion Cell', shortName: '18650', category: 'Power',
    description: 'Rechargeable 3.7V lithium-ion cylindrical cell', icon: 'battery', simSupport: 'simulated', width: 6, height: 3,
    pins: [{ id: 'pos', label: '+', dx: 5, dy: 1, role: 'power' }, { id: 'neg', label: '-', dx: 0, dy: 1, role: 'ground' }],
    defaultProps: { voltage: 3.7, resistance: 0.15 },
    propsSchema: [{ key: 'voltage', label: 'Charge Voltage', type: 'number', unit: 'V', min: 2.8, max: 4.2, step: 0.1 }],
    summary: 'Single 18650 Li-ion cell modeled with realistic voltage & internal ESR.',
  }),
  mk({
    type: 'bat_lipo', name: 'LiPo Battery Pack', shortName: 'LiPo', category: 'Power',
    description: 'Configurable 1S–4S lithium polymer pouch pack', icon: 'battery', simSupport: 'simulated', width: 5, height: 4,
    pins: [{ id: 'pos', label: '+', dx: 4, dy: 1, role: 'power' }, { id: 'neg', label: '-', dx: 4, dy: 3, role: 'ground' }],
    defaultProps: { voltage: 7.4, resistance: 0.12 },
    propsSchema: [{ key: 'voltage', label: 'Pack Voltage', type: 'select', options: [{ label: '1S (3.7V)', value: 3.7 }, { label: '2S (7.4V)', value: 7.4 }, { label: '3S (11.1V)', value: 11.1 }, { label: '4S (14.8V)', value: 14.8 }] }],
    summary: 'Configurable multi-cell LiPo battery pack.',
  }),
  mk({
    type: 'usb_psu', name: 'USB 5V Supply', shortName: 'USB', category: 'Power',
    description: 'Regulated 5.0V USB breakout power source', icon: 'power', simSupport: 'simulated', width: 4, height: 3,
    pins: [{ id: 'pos', label: '5V', dx: 3, dy: 1, role: 'power' }, { id: 'neg', label: 'GND', dx: 3, dy: 2, role: 'ground' }],
    defaultProps: { voltage: 5.0, resistance: 0.1 },
    summary: 'Clean 5V USB power rail source.',
  }),
  mk({
    type: 'solar', name: 'Solar Panel', shortName: 'SOLAR', category: 'Power',
    description: 'Photovoltaic panel linked to ambient light (lx) slider', icon: 'sun', simSupport: 'simulated', width: 6, height: 5,
    pins: [{ id: 'pos', label: '+', dx: 5, dy: 1, role: 'power' }, { id: 'neg', label: '-', dx: 5, dy: 4, role: 'ground' }],
    defaultProps: { maxVoltage: 6.0 },
    propsSchema: [{ key: 'maxVoltage', label: 'Open-Circuit V', type: 'number', unit: 'V', min: 1, max: 24, step: 0.5 }],
    summary: 'Outputs voltage scaling dynamically with the Inspector Light slider (lx).',
  }),
  mk({
    type: 'lm317', name: 'LM317 Adjustable Reg', shortName: 'LM317', category: 'Power',
    description: 'Adjustable linear voltage regulator (1.25–30V)', icon: 'chip', simSupport: 'simulated', width: 3, height: 2,
    pins: [{ id: 'adj', label: 'ADJ', dx: 0, dy: 1, role: 'analog' }, { id: 'out', label: 'OUT', dx: 1, dy: 1, role: 'output' }, { id: 'in', label: 'IN', dx: 2, dy: 1, role: 'power' }],
    defaultProps: { vout: 5.0 },
    propsSchema: [{ key: 'vout', label: 'Target Vout', type: 'number', unit: 'V', min: 1.25, max: 24, step: 0.25 }],
    summary: 'Adjustable linear regulator (also covers LM337 negative series visually).',
  }),
  mk({
    type: 'lm2596', name: 'LM2596 Buck Converter', shortName: 'BUCK', category: 'Power',
    description: 'High-efficiency step-down DC-DC buck module', icon: 'chip', simSupport: 'simulated', width: 5, height: 3,
    pins: [{ id: 'in', label: 'IN+', dx: 0, dy: 1, role: 'power' }, { id: 'gnd', label: 'GND', dx: 0, dy: 2, role: 'ground' }, { id: 'out', label: 'OUT+', dx: 4, dy: 1, role: 'output' }],
    defaultProps: { vout: 5.0 },
    propsSchema: [{ key: 'vout', label: 'Output Voltage', type: 'number', unit: 'V', min: 1.25, max: 24, step: 0.25 }],
    summary: 'Configurable step-down switching regulator (covers LM2596 & XL4015 modules).',
  }),
  mk({
    type: 'dcdc_boost', name: 'DC-DC Boost Converter', shortName: 'BOOST', category: 'Power',
    description: 'Step-up voltage boost converter module (MT3608/XL6009)', icon: 'chip', simSupport: 'behavioral', width: 5, height: 3,
    pins: [{ id: 'in', label: 'IN+', dx: 0, dy: 1, role: 'power' }, { id: 'gnd', label: 'GND', dx: 0, dy: 2, role: 'ground' }, { id: 'out', label: 'OUT+', dx: 4, dy: 1, role: 'output' }],
    defaultProps: { vout: 12.0 },
    propsSchema: [{ key: 'vout', label: 'Boosted Vout', type: 'number', unit: 'V', min: 5, max: 28, step: 0.5 }],
    summary: 'Steps up a lower DC supply to a higher regulated output voltage.',
  }),
  mk({
    type: 'tp4056', name: 'TP4056 Li-ion Charger', shortName: '4056', category: 'Power',
    description: '1A USB lithium battery charger module', icon: 'battery', simSupport: 'visual', width: 4, height: 3,
    pins: modulePins(['IN+', 'IN-', 'B+', 'B-'], 2),
    summary: 'Li-ion CC/CV charger breakout board (pinout model).',
  }),
  mk({
    type: 'bms_3s', name: '3S Li-ion BMS', shortName: 'BMS3S', category: 'Power',
    description: '12.6V 3-cell battery protection & balancing board', icon: 'battery', simSupport: 'visual', width: 5, height: 3,
    pins: modulePins(['B-', 'B1', 'B2', 'B+', 'P+'], 2),
    summary: '3S battery management protection board (pinout model).',
  }),

  // ==================== EXTRA PASSIVES ====================
  mk({
    type: 'ptc', name: 'PTC Resettable Fuse', shortName: 'PTC', category: 'Passive',
    description: 'Overcurrent polymer resettable polyfuse', icon: 'resistor', simSupport: 'simulated', width: 4, height: 1,
    pins: twoPin(), defaultProps: { resistance: 0.8, holdMa: 500 },
    propsSchema: [{ key: 'holdMa', label: 'Hold Current', type: 'number', unit: 'mA', min: 50, max: 3000, step: 50 }],
    summary: 'Low-resistance PTC polyfuse that trips high-resistance during severe overcurrent.',
  }),
  mk({
    type: 'cap_tant', name: 'Tantalum Capacitor', shortName: 'CT', category: 'Passive',
    description: 'Polarized dipped tantalum capacitor', icon: 'capacitor', simSupport: 'simulated', width: 3, height: 2,
    pins: [{ id: 'pos', label: '+', dx: 0, dy: 1, role: 'passive' }, { id: 'neg', label: '-', dx: 2, dy: 1, role: 'passive' }],
    defaultProps: { capacitance: 10 },
    propsSchema: [{ key: 'capacitance', label: 'Capacitance', type: 'number', unit: 'µF', min: 0.1, max: 470, step: 0.5 }],
    summary: 'Compact polarized tantalum capacitor solved with Backward Euler model.',
  }),
  mk({
    type: 'cap_film', name: 'Film Capacitor', shortName: 'CF', category: 'Passive',
    description: 'Non-polarized box polypropylene/polyester film cap', icon: 'capacitor', simSupport: 'simulated', width: 3, height: 2,
    pins: [{ id: 'a', label: '1', dx: 0, dy: 1, role: 'passive' }, { id: 'b', label: '2', dx: 2, dy: 1, role: 'passive' }],
    defaultProps: { capacitance: 0.1 },
    propsSchema: [{ key: 'capacitance', label: 'Capacitance', type: 'number', unit: 'µF', min: 0.001, max: 10, step: 0.01 }],
    summary: 'Low-loss audio & timing film capacitor.',
  }),
  mk({
    type: 'supercap', name: 'Supercapacitor (EDLC)', shortName: 'SCAP', category: 'Passive',
    description: 'High-capacitance energy storage double-layer cap', icon: 'capacitor', simSupport: 'simulated', width: 4, height: 3,
    pins: [{ id: 'pos', label: '+', dx: 0, dy: 1, role: 'passive' }, { id: 'neg', label: '-', dx: 3, dy: 1, role: 'passive' }],
    defaultProps: { capacitance: 100000 },
    propsSchema: [{ key: 'capacitance', label: 'Capacitance', type: 'number', unit: 'µF', min: 1000, max: 10000000, step: 10000 }],
    summary: 'High-capacitance backup/energy storage capacitor.',
  }),
  mk({
    type: 'inductor', name: 'Inductor', shortName: 'L', category: 'Passive',
    description: 'Axial / toroidal wire-wound inductor coil', icon: 'wave', simSupport: 'simulated', width: 4, height: 1,
    pins: twoPin(), defaultProps: { inductanceMh: 10, dcr: 2.5 },
    propsSchema: [{ key: 'inductanceMh', label: 'Inductance', type: 'number', unit: 'mH', min: 0.01, max: 1000, step: 1 }, { key: 'dcr', label: 'DC Resistance', type: 'number', unit: 'Ω', min: 0.1, max: 50, step: 0.5 }],
    summary: 'Wire-wound inductor modeled via DC winding resistance (DCR).',
  }),
  mk({
    type: 'transformer', name: 'Transformer', shortName: 'TX', category: 'Passive',
    description: 'Step-down/isolation magnetic transformer', icon: 'wave', simSupport: 'visual', width: 5, height: 4,
    pins: [{ id: 'p1', label: 'P1', dx: 0, dy: 1, role: 'passive' }, { id: 'p2', label: 'P2', dx: 0, dy: 3, role: 'passive' }, { id: 's1', label: 'S1', dx: 4, dy: 1, role: 'passive' }, { id: 's2', label: 'S2', dx: 4, dy: 3, role: 'passive' }],
    summary: 'Magnetic isolation transformer pinout symbol.',
  }),
  mk({
    type: 'crystal', name: 'Crystal Oscillator', shortName: 'XTAL', category: 'Passive',
    description: 'Quartz crystal / ceramic resonator (4–20 MHz)', icon: 'wave', simSupport: 'visual', width: 3, height: 2,
    pins: [{ id: 'a', label: '1', dx: 0, dy: 1, role: 'passive' }, { id: 'b', label: '2', dx: 2, dy: 1, role: 'passive' }],
    defaultProps: { frequencyMhz: 16 },
    propsSchema: [{ key: 'frequencyMhz', label: 'Frequency', type: 'number', unit: 'MHz', min: 1, max: 64, step: 1 }],
    summary: 'Quartz timing crystal (covers crystal & ceramic resonator parts).',
  }),

  // ==================== EXTRA DIODES, LEDs & TRANSISTORS ====================
  mk({
    type: 'schottky', name: 'Schottky Diode (1N5819)', shortName: 'SCH', category: 'Active',
    description: 'Low-drop Schottky barrier diode (Vf ≈ 0.32 V)', icon: 'diode', simSupport: 'simulated', width: 4, height: 1,
    pins: twoPin('a', 'k', 'A', 'K', 4), defaultProps: { vf: 0.32, ron: 4 },
    propsSchema: [{ key: 'vf', label: 'Forward V', type: 'number', unit: 'V', min: 0.15, max: 0.55, step: 0.05 }],
    summary: 'Fast low-forward-drop Schottky diode.',
  }),
  mk({
    type: 'zener', name: 'Zener Diode', shortName: 'ZD', category: 'Active',
    description: 'Configurable voltage reference / clamp Zener diode', icon: 'diode', simSupport: 'simulated', width: 4, height: 1,
    pins: twoPin('a', 'k', 'A', 'K', 4), defaultProps: { vz: 5.1, vf: 0.7 },
    propsSchema: [{ key: 'vz', label: 'Zener Voltage', type: 'number', unit: 'V', min: 2.4, max: 24, step: 0.1 }],
    summary: 'Conducts forward at ~0.7V and clamps reverse breakdown at Vz.',
  }),
  mk({
    type: 'tvs', name: 'TVS Protection Diode', shortName: 'TVS', category: 'Active',
    description: 'Transient voltage suppressor surge clamp diode', icon: 'diode', simSupport: 'visual', width: 4, height: 1,
    pins: twoPin('a', 'k', 'A', 'K', 4), defaultProps: { vc: 12 },
    summary: 'ESD and surge protection clamp diode.',
  }),
  mk({
    type: 'photodiode', name: 'Photodiode', shortName: 'PD', category: 'Active',
    description: 'Optical detector diode sensitive to light slider', icon: 'sun', simSupport: 'simulated', width: 3, height: 2,
    pins: [{ id: 'a', label: 'A', dx: 0, dy: 1, role: 'passive' }, { id: 'k', label: 'K', dx: 2, dy: 1, role: 'passive' }],
    summary: 'Reverse/conductive current varies with Environment light (lx).',
  }),
  mk({
    type: 'bridge_rect', name: 'Bridge Rectifier', shortName: 'BRG', category: 'Active',
    description: 'Full-wave 4-diode bridge rectifier package', icon: 'diode', simSupport: 'visual', width: 4, height: 3,
    pins: modulePins(['~', '+', '-', '~'], 2),
    summary: 'Full-wave AC-to-DC bridge rectifier package pinout.',
  }),
  mk({
    type: 'rgb_led', name: 'RGB LED (CA / CC)', shortName: 'RGB', category: 'Outputs',
    description: '4-pin common-cathode / common-anode RGB LED', icon: 'led', simSupport: 'behavioral', width: 4, height: 2,
    pins: modulePins(['R', 'COM', 'G', 'B'], 1),
    defaultProps: { common: 'cc' },
    propsSchema: [{ key: 'common', label: 'Type', type: 'select', options: [{ label: 'Common Cathode (CC)', value: 'cc' }, { label: 'Common Anode (CA)', value: 'ca' }] }],
    summary: 'Configurable RGB LED (replaces separate rgb_led, rgb_ca, rgb_cc models).',
  }),
  mk({
    type: 'ws2812b', name: 'WS2812B NeoPixel Strip', shortName: 'RGB+', category: 'Outputs',
    description: 'Addressable RGB LED pixel / strip', icon: 'led', simSupport: 'visual', width: 5, height: 2,
    pins: modulePins(['5V', 'DIN', 'DOUT', 'GND'], 1),
    defaultProps: { count: 8 },
    propsSchema: [{ key: 'count', label: 'LED Count', type: 'number', min: 1, max: 60, step: 1 }],
    summary: 'Addressable 5V RGB LED strip (covers ws2812b & led_strip).',
  }),
  mk({
    type: 'pnp', name: 'PNP Transistor (2N3906 / BC557)', shortName: 'PNP', category: 'Active',
    description: 'Configurable PNP BJT (BC557, 2N3906, S8550, TIP42, BD140)', icon: 'transistor', simSupport: 'simulated', width: 3, height: 2,
    pins: [{ id: 'e', label: 'E', dx: 0, dy: 1, role: 'passive' }, { id: 'b', label: 'B', dx: 1, dy: 1, role: 'input' }, { id: 'c', label: 'C', dx: 2, dy: 1, role: 'passive' }],
    defaultProps: { model: 'BC557', beta: 150 },
    propsSchema: [{ key: 'model', label: 'Part Model', type: 'select', options: [{ label: 'BC557', value: 'BC557' }, { label: '2N3906', value: '2N3906' }, { label: 'S8550', value: 'S8550' }, { label: 'BD140', value: 'BD140' }, { label: 'TIP42', value: 'TIP42' }] }],
    summary: 'High-side PNP transistor switching E-C when Veb > 0.65V.',
  }),
  mk({
    type: 'pmos', name: 'P-MOSFET (IRF9540)', shortName: 'PMOS', category: 'Active',
    description: 'P-channel power MOSFET for high-side switching', icon: 'transistor', simSupport: 'simulated', width: 3, height: 2,
    pins: [{ id: 'g', label: 'G', dx: 0, dy: 1, role: 'input' }, { id: 'd', label: 'D', dx: 1, dy: 1, role: 'passive' }, { id: 's', label: 'S', dx: 2, dy: 1, role: 'passive' }],
    defaultProps: { vth: -2.0 },
    summary: 'Conducts S-D when Vsg > |Vth|.',
  }),
  mk({
    type: 'darlington', name: 'Darlington Pair (TIP122)', shortName: 'DARL', category: 'Active',
    description: 'High-gain NPN Darlington power transistor', icon: 'transistor', simSupport: 'simulated', width: 3, height: 2,
    pins: [{ id: 'b', label: 'B', dx: 0, dy: 1, role: 'input' }, { id: 'c', label: 'C', dx: 1, dy: 1, role: 'passive' }, { id: 'e', label: 'E', dx: 2, dy: 1, role: 'passive' }],
    defaultProps: { beta: 1000 },
    summary: 'High-gain Darlington pair switching when Vbe > 1.2V.',
  }),
  mk({
    type: 'igbt', name: 'IGBT Power Switch', shortName: 'IGBT', category: 'Active',
    description: 'Insulated-gate bipolar high-voltage power switch', icon: 'transistor', simSupport: 'simulated', width: 3, height: 2,
    pins: [{ id: 'g', label: 'G', dx: 0, dy: 1, role: 'input' }, { id: 'c', label: 'C', dx: 1, dy: 1, role: 'passive' }, { id: 'e', label: 'E', dx: 2, dy: 1, role: 'passive' }],
    defaultProps: { vth: 3.0 },
    summary: 'High-power insulated-gate switch (turns on when Vge > 3.0V).',
  }),

  // ==================== EXTRA ANALOG / LOGIC ICs ====================
  mk({
    type: 'lm393', name: 'LM393 / LM339 Comparator', shortName: 'LM393', category: 'Analog ICs',
    description: 'Precision voltage comparator IC (LM393 / LM339 / LM311)', icon: 'ic', simSupport: 'simulated', width: 4, height: 4,
    pins: dipPins(['VCC', 'OUT2', 'IN2-', 'IN2+'], ['OUT', 'INN', 'INP', 'GND']),
    summary: 'Drives OUT low when IN- > IN+ and high/open-collector when IN+ > IN-.',
  }),
  mk({
    type: 'lm386', name: 'LM386 Audio Amplifier', shortName: 'LM386', category: 'Analog ICs',
    description: 'Low-voltage audio power amplifier (DIP-8)', icon: 'ic', simSupport: 'behavioral', width: 4, height: 4,
    pins: dipPins(['G8', 'BYP', 'VCC', 'OUT'], ['G1', 'INN', 'INP', 'GND']),
    summary: 'Audio power amplifier IC for 8Ω speakers.',
  }),
  mk({
    type: 'ne556', name: 'NE556 Dual Timer', shortName: 'NE556', category: 'Logic ICs',
    description: 'Dual NE555 precision timer in DIP-14 package', icon: 'ic', simSupport: 'visual', width: 7, height: 4,
    pins: dipPins(['VCC', 'DIS2', 'THR2', 'OUT2', 'RST2', 'CTL2', 'TRG2'], ['DIS1', 'THR1', 'CTL1', 'RST1', 'OUT1', 'TRG1', 'GND']),
    summary: 'Dual timer IC pinout model.',
  }),
  mk({
    type: 'cd4017', name: 'CD4017 Decade Counter', shortName: '4017', category: 'Logic ICs',
    description: '10-output CMOS Johnson decade counter', icon: 'ic', simSupport: 'visual', width: 8, height: 4,
    pins: dipPins(['VDD', 'RST', 'CLK', 'EN', 'CO', 'Q5', 'Q6', 'Q7'], ['Q5_', 'Q1', 'Q0', 'Q2', 'Q6_', 'Q7_', 'Q3', 'VSS']),
    summary: '10-channel sequential LED chaser counter IC pinout.',
  }),
  mk({
    type: 'cd4047', name: 'CD4047 Multivibrator', shortName: '4047', category: 'Logic ICs',
    description: 'CMOS monostable/astable multivibrator IC', icon: 'ic', simSupport: 'visual', width: 7, height: 4,
    pins: dipPins(['VDD', 'RC', 'Q', 'Qn', 'OSC', 'AST', 'TR'], ['C', 'R', 'RC1', 'ASTn', 'TRn', 'RST', 'VSS']),
    summary: 'Astable/monostable CMOS oscillator pinout.',
  }),
  mk({
    type: 'cd4093', name: 'CD4093 Schmitt NAND', shortName: '4093', category: 'Logic ICs',
    description: 'Quad 2-input NAND Schmitt trigger CMOS IC', icon: 'gate', simSupport: 'visual', width: 7, height: 4,
    pins: dipPins(['VDD', 'A4', 'B4', 'Y4', 'Y3', 'B3', 'A3'], ['A1', 'B1', 'Y1', 'Y2', 'B2', 'A2', 'VSS']),
    summary: 'Quad Schmitt-trigger NAND gate.',
  }),
  mk({
    type: '74hc02', name: '74HC02 Quad NOR', shortName: '74HC02', category: 'Logic ICs',
    description: '2-input CMOS NOR gate (Y = !(A | B))', icon: 'gate', simSupport: 'simulated', width: 4, height: 4,
    pins: [{ id: 'vcc', label: 'VCC', dx: 0, dy: 0, role: 'power' }, { id: 'a', label: 'A', dx: 0, dy: 3, role: 'input' }, { id: 'b', label: 'B', dx: 1, dy: 3, role: 'input' }, { id: 'y', label: 'Y', dx: 2, dy: 3, role: 'output' }, { id: 'gnd', label: 'GND', dx: 3, dy: 3, role: 'ground' }],
    summary: 'Simulated 2-input NOR logic gate.',
  }),
  mk({
    type: '74hc08', name: '74HC08 Quad AND', shortName: '74HC08', category: 'Logic ICs',
    description: '2-input CMOS AND gate (Y = A & B)', icon: 'gate', simSupport: 'simulated', width: 4, height: 4,
    pins: [{ id: 'vcc', label: 'VCC', dx: 0, dy: 0, role: 'power' }, { id: 'a', label: 'A', dx: 0, dy: 3, role: 'input' }, { id: 'b', label: 'B', dx: 1, dy: 3, role: 'input' }, { id: 'y', label: 'Y', dx: 2, dy: 3, role: 'output' }, { id: 'gnd', label: 'GND', dx: 3, dy: 3, role: 'ground' }],
    summary: 'Simulated 2-input AND logic gate.',
  }),
  mk({
    type: '74hc32', name: '74HC32 Quad OR', shortName: '74HC32', category: 'Logic ICs',
    description: '2-input CMOS OR gate (Y = A | B)', icon: 'gate', simSupport: 'simulated', width: 4, height: 4,
    pins: [{ id: 'vcc', label: 'VCC', dx: 0, dy: 0, role: 'power' }, { id: 'a', label: 'A', dx: 0, dy: 3, role: 'input' }, { id: 'b', label: 'B', dx: 1, dy: 3, role: 'input' }, { id: 'y', label: 'Y', dx: 2, dy: 3, role: 'output' }, { id: 'gnd', label: 'GND', dx: 3, dy: 3, role: 'ground' }],
    summary: 'Simulated 2-input OR logic gate.',
  }),
  mk({
    type: '74hc86', name: '74HC86 Quad XOR', shortName: '74HC86', category: 'Logic ICs',
    description: '2-input CMOS XOR gate (Y = A ^ B)', icon: 'gate', simSupport: 'simulated', width: 4, height: 4,
    pins: [{ id: 'vcc', label: 'VCC', dx: 0, dy: 0, role: 'power' }, { id: 'a', label: 'A', dx: 0, dy: 3, role: 'input' }, { id: 'b', label: 'B', dx: 1, dy: 3, role: 'input' }, { id: 'y', label: 'Y', dx: 2, dy: 3, role: 'output' }, { id: 'gnd', label: 'GND', dx: 3, dy: 3, role: 'ground' }],
    summary: 'Simulated 2-input XOR logic gate.',
  }),
  mk({
    type: '74hc14', name: '74HC14 Schmitt Inverter', shortName: '74HC14', category: 'Logic ICs',
    description: 'Hex Schmitt-trigger CMOS inverter', icon: 'gate', simSupport: 'simulated', width: 4, height: 4,
    pins: [{ id: 'vcc', label: 'VCC', dx: 0, dy: 0, role: 'power' }, { id: 'a', label: 'A', dx: 0, dy: 3, role: 'input' }, { id: 'y', label: 'Y', dx: 1, dy: 3, role: 'output' }, { id: 'gnd', label: 'GND', dx: 3, dy: 3, role: 'ground' }],
    summary: 'Simulated inverter with hysteresis-ready symbol.',
  }),
  mk({
    type: '74hc74', name: '74HC74 Dual D Flip-Flop', shortName: '74HC74', category: 'Logic ICs',
    description: 'Dual positive-edge-triggered D flip-flop', icon: 'ic', simSupport: 'visual', width: 7, height: 4,
    pins: dipPins(['VCC', 'CLR2', 'D2', 'CLK2', 'PRE2', 'Q2', 'Q2n'], ['CLR1', 'D1', 'CLK1', 'PRE1', 'Q1', 'Q1n', 'GND']),
    summary: 'Dual D-type flip-flop IC pinout.',
  }),
  mk({
    type: '74hc595', name: '74HC595 Shift Register', shortName: '595', category: 'Logic ICs',
    description: '8-bit serial-in parallel-out shift register', icon: 'ic', simSupport: 'visual', width: 8, height: 4,
    pins: dipPins(['VCC', 'Q0', 'DS', 'OE', 'STCP', 'SHCP', 'MR', 'Q7S'], ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'GND']),
    summary: 'Popular GPIO expander shift register (DIP-16).',
  }),
  mk({
    type: '74hc165', name: '74HC165 PISO Register', shortName: '165', category: 'Logic ICs',
    description: '8-bit parallel-in serial-out shift register', icon: 'ic', simSupport: 'visual', width: 8, height: 4,
    pins: dipPins(['VCC', 'CLK_I', 'D4', 'D5', 'D6', 'D7', 'QHn', 'QH'], ['SHLD', 'CLK', 'D0', 'D1', 'D2', 'D3', 'SER', 'GND']),
    summary: 'Reads 8 digital inputs over 3 pins.',
  }),
  mk({
    type: '74hc138', name: '74HC138 3-to-8 Decoder', shortName: '138', category: 'Logic ICs',
    description: '3-line to 8-line inverting decoder/demux', icon: 'ic', simSupport: 'visual', width: 8, height: 4,
    pins: dipPins(['VCC', 'Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'], ['A0', 'A1', 'A2', 'E1', 'E2', 'E3', 'Y7', 'GND']),
    summary: 'Address decoding & multiplexing DIP-16 IC.',
  }),
  mk({
    type: '74hc151', name: '74HC151 / 157 Mux', shortName: 'MUX', category: 'Logic ICs',
    description: '8-to-1 / quad 2-to-1 digital multiplexer', icon: 'ic', simSupport: 'visual', width: 8, height: 4,
    pins: dipPins(['VCC', 'D4', 'D5', 'D6', 'D7', 'S0', 'S1', 'S2'], ['D3', 'D2', 'D1', 'D0', 'Y', 'W', 'EN', 'GND']),
    summary: 'Digital data selector multiplexer IC.',
  }),
  mk({
    type: '74hc4067', name: 'CD74HC4067 16-Ch Mux', shortName: '4067', category: 'Logic ICs',
    description: '16-channel analog/digital multiplexer breakout', icon: 'ic', simSupport: 'visual', width: 7, height: 5,
    pins: modulePins(['VCC', 'GND', 'S0', 'S1', 'S2', 'S3', 'SIG'], 4),
    summary: '16-channel analog mux breakout module.',
  }),
  mk({
    type: 'cd4511', name: 'CD4511 BCD to 7-Seg', shortName: '4511', category: 'Logic ICs',
    description: 'BCD-to-7-segment latch/decoder/driver', icon: 'ic', simSupport: 'visual', width: 8, height: 4,
    pins: dipPins(['VDD', 'f', 'g', 'a', 'b', 'c', 'd', 'e'], ['B', 'C', 'LT', 'BL', 'LE', 'D', 'A', 'VSS']),
    summary: 'Drives common-cathode 7-segment displays from 4-bit BCD.',
  }),
  mk({
    type: 'cd4026', name: 'CD4026 Counter+7Seg', shortName: '4026', category: 'Logic ICs',
    description: 'Decade counter with decoded 7-segment outputs', icon: 'ic', simSupport: 'visual', width: 8, height: 4,
    pins: dipPins(['VDD', 'RST', 'CLK', 'EN', 'CO', 'a', 'b', 'c'], ['d', 'e', 'f', 'g', 'DEI', 'DEO', 'UNG', 'VSS']),
    summary: 'Direct clock-to-7-segment counter IC.',
  }),

  // ==================== MOTOR DRIVERS & INTERFACE ====================
  mk({
    type: 'l298n', name: 'L298N Dual H-Bridge', shortName: 'L298N', category: 'Drivers',
    description: 'High-power 2A dual DC motor driver module', icon: 'ic', simSupport: 'visual', width: 7, height: 5,
    pins: modulePins(['12V', 'GND', '5V', 'IN1', 'IN2', 'IN3', 'IN4'], 4),
    summary: 'Heavy-duty L298N robotics motor driver module.',
  }),
  mk({
    type: 'tb6612', name: 'TB6612FNG / DRV8833', shortName: 'TB66', category: 'Drivers',
    description: 'Compact MOSFET dual motor driver breakout', icon: 'ic', simSupport: 'visual', width: 6, height: 4,
    pins: modulePins(['VM', 'VCC', 'GND', 'AIN1', 'AIN2', 'PWMA'], 3),
    summary: 'Efficient MOSFET dual H-bridge driver (covers TB6612 & DRV8833).',
  }),
  mk({
    type: 'a4988', name: 'A4988 / DRV8825 Stepper', shortName: 'A4988', category: 'Drivers',
    description: 'Microstepping bipolar stepper motor driver carrier', icon: 'ic', simSupport: 'visual', width: 5, height: 4,
    pins: modulePins(['VMOT', 'GND', 'STEP', 'DIR', 'VDD'], 3),
    summary: 'StepStick stepper driver carrier (covers A4988 & DRV8825).',
  }),
  mk({
    type: 'uln2003', name: 'ULN2003 / ULN2803 Array', shortName: '2003', category: 'Drivers',
    description: '7/8-channel Darlington sink driver IC', icon: 'ic', simSupport: 'visual', width: 8, height: 4,
    pins: dipPins(['COM', 'O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7'], ['I1', 'I2', 'I3', 'I4', 'I5', 'I6', 'I7', 'GND']),
    summary: 'Drives relays, solenoids, and 28BYJ-48 steppers.',
  }),
  mk({
    type: 'max7219', name: 'MAX7219 LED Driver', shortName: '7219', category: 'Drivers',
    description: 'Serial SPI 8-digit / 8×8 matrix LED driver', icon: 'ic', simSupport: 'visual', width: 6, height: 4,
    pins: modulePins(['VCC', 'GND', 'DIN', 'CS', 'CLK'], 3),
    summary: 'SPI LED matrix & 7-segment multiplexing driver.',
  }),
  mk({
    type: 'max232', name: 'MAX232 RS-232 Driver', shortName: '232', category: 'Drivers',
    description: 'Dual RS-232 serial level converter IC', icon: 'ic', simSupport: 'visual', width: 6, height: 4,
    pins: modulePins(['VCC', 'GND', 'T1IN', 'R1OUT', 'T1OUT'], 3),
    summary: 'TTL-to-RS232 serial transceiver IC.',
  }),
  mk({
    type: 'ch340', name: 'CH340 / FT232 USB-UART', shortName: 'UART', category: 'Drivers',
    description: 'USB-to-TTL serial bridge converter module', icon: 'chip', simSupport: 'visual', width: 5, height: 3,
    pins: modulePins(['5V', '3V3', 'TX', 'RX', 'GND'], 2),
    summary: 'USB-UART programming bridge (covers CH340 & FT232).',
  }),
  mk({
    type: 'pcf8574', name: 'PCF8574 / MCP23017 I/O', shortName: 'I2C-IO', category: 'Drivers',
    description: 'I2C 8/16-bit GPIO expander breakout', icon: 'ic', simSupport: 'visual', width: 6, height: 4,
    pins: modulePins(['VCC', 'GND', 'SDA', 'SCL', 'INT'], 3),
    summary: 'I2C port expander (covers PCF8574 & MCP23017).',
  }),

  // ==================== SENSORS ====================
  mk({
    type: 'dht11', name: 'DHT11 / DHT22 Sensor', shortName: 'DHT', category: 'Sensor',
    description: 'Digital temperature & humidity sensor module', icon: 'thermo', simSupport: 'behavioral', width: 4, height: 3,
    pins: modulePins(['VCC', 'DATA', 'GND'], 2),
    propsSchema: [{ key: 'model', label: 'Model', type: 'select', options: [{ label: 'DHT11 (±2°C)', value: 'dht11' }, { label: 'DHT22 (±0.5°C)', value: 'dht22' }] }],
    summary: 'Tracks Environment temperature slider (°C).',
  }),
  mk({
    type: 'lm35', name: 'LM35 / TMP36 Temp Sensor', shortName: 'LM35', category: 'Sensor',
    description: 'Precision analog temperature sensor (10 mV/°C)', icon: 'thermo', simSupport: 'simulated', width: 3, height: 2,
    pins: [{ id: 'vcc', label: 'VCC', dx: 0, dy: 1, role: 'power' }, { id: 'out', label: 'OUT', dx: 1, dy: 1, role: 'analog' }, { id: 'gnd', label: 'GND', dx: 2, dy: 1, role: 'ground' }],
    summary: 'Outputs real analog voltage proportional to the Inspector °C slider (10 mV/°C)!',
  }),
  mk({
    type: 'ds18b20', name: 'DS18B20 1-Wire Temp', shortName: '18B20', category: 'Sensor',
    description: 'Digital 1-Wire precision temperature probe', icon: 'thermo', simSupport: 'behavioral', width: 3, height: 2,
    pins: modulePins(['GND', 'DQ', 'VDD'], 1),
    summary: 'Waterproof/TO-92 1-Wire digital thermometer.',
  }),
  mk({
    type: 'bmp280', name: 'BMP280 / BME280 Baro', shortName: 'BME', category: 'Sensor',
    description: 'I2C pressure, altitude, temp & humidity sensor', icon: 'radar', simSupport: 'visual', width: 4, height: 3,
    pins: modulePins(['VCC', 'GND', 'SCL', 'SDA'], 2),
    summary: 'Environmental barometric breakout (covers BMP180, BMP280, BME280).',
  }),
  mk({
    type: 'vl53l0x', name: 'VL53L0X ToF Laser', shortName: 'ToF', category: 'Sensor',
    description: 'Time-of-Flight laser ranging distance sensor', icon: 'radar', simSupport: 'behavioral', width: 4, height: 3,
    pins: modulePins(['VCC', 'GND', 'SCL', 'SDA'], 2),
    defaultProps: { distanceCm: 35 },
    propsSchema: [{ key: 'distanceCm', label: 'Distance', type: 'number', unit: 'cm', min: 2, max: 200, step: 1 }],
    summary: 'I2C laser distance breakout.',
  }),
  mk({
    type: 'ir_dist', name: 'IR Obstacle / Distance', shortName: 'IR-OB', category: 'Sensor',
    description: 'Infrared proximity / obstacle avoidance sensor', icon: 'radar', simSupport: 'behavioral', width: 4, height: 3,
    pins: modulePins(['VCC', 'GND', 'OUT'], 2),
    defaultProps: { detected: false },
    propsSchema: [{ key: 'detected', label: 'Obstacle Detected', type: 'boolean' }],
    summary: 'Outputs logic level when obstacle is detected (covers ir_dist & ir_obst).',
  }),
  mk({
    type: 'pir', name: 'HC-SR501 PIR Motion', shortName: 'PIR', category: 'Sensor',
    description: 'Passive infrared human motion detector', icon: 'radar', simSupport: 'behavioral', width: 5, height: 4,
    pins: modulePins(['VCC', 'OUT', 'GND'], 3),
    defaultProps: { motion: false },
    propsSchema: [{ key: 'motion', label: 'Motion Active', type: 'boolean' }],
    summary: 'Outputs 3.3V HIGH when motion trigger is enabled.',
  }),
  mk({
    type: 'mpu6050', name: 'MPU6050 / MPU9250 IMU', shortName: 'IMU', category: 'Sensor',
    description: '6/9-axis gyroscope & accelerometer (I2C)', icon: 'radar', simSupport: 'visual', width: 5, height: 3,
    pins: modulePins(['VCC', 'GND', 'SCL', 'SDA', 'INT'], 2),
    summary: 'Inertial measurement unit (covers MPU6050, MPU9250, ADXL345).',
  }),
  mk({
    type: 'sw420', name: 'SW-420 Vibration / Tilt', shortName: 'VIB', category: 'Sensor',
    description: 'Digital vibration, shock & tilt switch module', icon: 'radar', simSupport: 'behavioral', width: 4, height: 2,
    pins: modulePins(['VCC', 'GND', 'DO'], 1),
    defaultProps: { triggered: false },
    propsSchema: [{ key: 'triggered', label: 'Triggered', type: 'boolean' }],
    summary: 'Covers SW-420, tilt & vibration modules.',
  }),
  mk({
    type: 'bh1750', name: 'BH1750 / TSL2561 Lux', shortName: 'LUX', category: 'Sensor',
    description: 'Digital I2C ambient light intensity sensor', icon: 'sun', simSupport: 'behavioral', width: 4, height: 3,
    pins: modulePins(['VCC', 'GND', 'SCL', 'SDA'], 2),
    summary: 'High-precision I2C light sensor module.',
  }),
  mk({
    type: 'ir_rx', name: 'IR Receiver (TSOP1738)', shortName: 'IR-RX', category: 'Sensor',
    description: '38 kHz infrared remote receiver module', icon: 'radar', simSupport: 'visual', width: 3, height: 2,
    pins: modulePins(['OUT', 'GND', 'VCC'], 1),
    summary: 'Demodulates NEC/Sony IR remote signals.',
  }),
  mk({
    type: 'mq_gas', name: 'MQ Gas Sensor', shortName: 'MQ-X', category: 'Sensor',
    description: 'Configurable MQ-2/3/4/5/7/135 gas & smoke sensor', icon: 'radar', simSupport: 'behavioral', width: 5, height: 4,
    pins: modulePins(['VCC', 'GND', 'DO', 'AO'], 3),
    defaultProps: { gasType: 'MQ-2', level: 20 },
    propsSchema: [
      { key: 'gasType', label: 'Sensor Model', type: 'select', options: [{ label: 'MQ-2 (Smoke/LPG)', value: 'MQ-2' }, { label: 'MQ-3 (Alcohol)', value: 'MQ-3' }, { label: 'MQ-4 (Methane)', value: 'MQ-4' }, { label: 'MQ-5 (LPG/Natural)', value: 'MQ-5' }, { label: 'MQ-7 (CO)', value: 'MQ-7' }, { label: 'MQ-135 (Air Quality)', value: 'MQ-135' }] },
      { key: 'level', label: 'Gas Concentration', type: 'number', unit: '%', min: 0, max: 100, step: 5 },
    ],
    summary: 'Unified configurable analog/digital gas sensor (covers MQ-2/3/4/5/7/135 & airq).',
  }),
  mk({
    type: 'flame', name: 'Flame Sensor', shortName: 'FLAME', category: 'Sensor',
    description: 'IR flame detection module (DO/AO)', icon: 'sun', simSupport: 'behavioral', width: 4, height: 3,
    pins: modulePins(['VCC', 'GND', 'DO', 'AO'], 2),
    defaultProps: { detected: false },
    propsSchema: [{ key: 'detected', label: 'Flame Present', type: 'boolean' }],
    summary: 'Detects 760–1100 nm flame IR signatures.',
  }),
  mk({
    type: 'rain', name: 'Rain / Water / Soil Sensor', shortName: 'MOIST', category: 'Sensor',
    description: 'Configurable rain, water-level & soil moisture probe', icon: 'radar', simSupport: 'behavioral', width: 4, height: 3,
    pins: modulePins(['VCC', 'GND', 'DO', 'AO'], 2),
    defaultProps: { kind: 'Soil Moisture', wetness: 35 },
    propsSchema: [
      { key: 'kind', label: 'Probe Type', type: 'select', options: [{ label: 'Soil Moisture', value: 'Soil Moisture' }, { label: 'Rain Drop', value: 'Rain Drop' }, { label: 'Water Level', value: 'Water Level' }] },
      { key: 'wetness', label: 'Moisture / Level', type: 'number', unit: '%', min: 0, max: 100, step: 5 },
    ],
    summary: 'Unified configurable moisture sensor (covers rain, waterlvl, soil).',
  }),
  mk({
    type: 'sound_sensor', name: 'Sound / Mic Sensor', shortName: 'MIC', category: 'Sensor',
    description: 'Analog/digital sound & MEMS mic module', icon: 'speaker', simSupport: 'behavioral', width: 4, height: 3,
    pins: modulePins(['VCC', 'GND', 'DO', 'AO'], 2),
    defaultProps: { level: 15 },
    propsSchema: [{ key: 'level', label: 'Sound Level', type: 'number', unit: '%', min: 0, max: 100, step: 5 }],
    summary: 'Covers sound detector and digital mic modules.',
  }),
  mk({
    type: 'rfid_rc522', name: 'RFID RC522 / PN532 NFC', shortName: 'RFID', category: 'Sensor',
    description: '13.56 MHz SPI/I2C RFID & NFC reader module', icon: 'radar', simSupport: 'visual', width: 6, height: 4,
    pins: modulePins(['SDA', 'SCK', 'MOSI', 'MISO', 'GND', '3V3'], 3),
    summary: 'Covers RC522 RFID & PN532 NFC readers.',
  }),
  mk({
    type: 'gps_neo6m', name: 'GPS NEO-6M Module', shortName: 'GPS', category: 'Sensor',
    description: 'UART satellite positioning receiver breakout', icon: 'radar', simSupport: 'visual', width: 5, height: 4,
    pins: modulePins(['VCC', 'RX', 'TX', 'GND'], 3),
    summary: 'Standard 9600-baud NMEA GPS receiver.',
  }),
  mk({
    type: 'hx711', name: 'HX711 + Load Cell', shortName: 'HX711', category: 'Sensor',
    description: '24-bit bridge ADC amplifier for weight cells', icon: 'pot', simSupport: 'visual', width: 5, height: 3,
    pins: modulePins(['VCC', 'GND', 'DT', 'SCK'], 2),
    summary: 'Strain gauge load cell amplifier breakout.',
  }),
  mk({
    type: 'rot_enc', name: 'Rotary Encoder (KY-040)', shortName: 'ENC', category: 'Sensor',
    description: 'Quadrature rotary encoder with push switch', icon: 'pot', simSupport: 'visual', width: 4, height: 3,
    pins: modulePins(['CLK', 'DT', 'SW', 'VCC', 'GND'], 2),
    summary: 'Incremental encoder with A/B outputs and button.',
  }),
  mk({
    type: 'joystick', name: 'Analog 2-Axis Joystick', shortName: 'JOY', category: 'Sensor',
    description: 'Dual-potentiometer XY thumbstick + button', icon: 'pot', simSupport: 'visual', width: 5, height: 5,
    pins: modulePins(['GND', '5V', 'VRX', 'VRY', 'SW'], 4),
    summary: 'Analog XY joystick module.',
  }),
  mk({
    type: 'hall', name: 'Hall Effect / Reed Sensor', shortName: 'HALL', category: 'Sensor',
    description: 'Magnetic field detector module', icon: 'radar', simSupport: 'behavioral', width: 4, height: 2,
    pins: modulePins(['VCC', 'GND', 'OUT'], 1),
    defaultProps: { magnet: false },
    propsSchema: [{ key: 'magnet', label: 'Magnet Near', type: 'boolean' }],
    summary: 'Covers Hall effect & reed switch modules.',
  }),
  mk({
    type: 'fsr', name: 'FSR / Flex Sensor', shortName: 'FSR', category: 'Sensor',
    description: 'Force-sensitive resistor / bend strip', icon: 'resistor', simSupport: 'simulated', width: 4, height: 2,
    pins: twoPin('a', 'b', '1', '2', 4),
    defaultProps: { force: 20 },
    propsSchema: [{ key: 'force', label: 'Force / Bend', type: 'number', unit: '%', min: 0, max: 100, step: 5 }],
    summary: 'Variable resistance sensor covering FSR & Flex strips.',
  }),
  mk({
    type: 'ttp223', name: 'TTP223 Touch Sensor', shortName: 'TOUCH', category: 'Sensor',
    description: 'Capacitive single-pad touch button module', icon: 'button', simSupport: 'behavioral', width: 3, height: 2,
    pins: modulePins(['VCC', 'IO', 'GND'], 1),
    defaultProps: { touched: false },
    propsSchema: [{ key: 'touched', label: 'Touched', type: 'boolean' }],
    summary: 'Covers TTP223 & capacitive touch pads.',
  }),
  mk({
    type: 'fingerprint', name: 'Fingerprint Reader', shortName: 'FP', category: 'Sensor',
    description: 'Optical UART biometric fingerprint sensor', icon: 'radar', simSupport: 'visual', width: 5, height: 4,
    pins: modulePins(['VCC', 'GND', 'TX', 'RX'], 3),
    summary: 'Optical fingerprint authentication module.',
  }),
  mk({
    type: 'max30102', name: 'MAX30102 Heart/SpO2', shortName: 'SpO2', category: 'Sensor',
    description: 'I2C pulse oximeter & heart-rate sensor', icon: 'wave', simSupport: 'visual', width: 4, height: 3,
    pins: modulePins(['VCC', 'GND', 'SCL', 'SDA'], 2),
    summary: 'Optical PPG biomedical sensor breakout.',
  }),

  // ==================== ENVIRONMENT STIMULI ====================
  ...[
    ['stim_flame', 'Flame / Fire Stimulus', 'FIRE', 'sun'],
    ['stim_smoke', 'Smoke / Gas Stimulus', 'GAS', 'radar'],
    ['stim_sun', 'Sun / Flashlight', 'LIGHT', 'sun'],
    ['stim_water', 'Rain / Water / Soil', 'H2O', 'radar'],
    ['stim_thermal', 'Heat / Ice Source', 'TEMP', 'thermo'],
    ['stim_magnet', 'Magnet Stimulus', 'MAG', 'radar'],
    ['stim_motion', 'Hand / Obstacle', 'OBJ', 'radar'],
    ['stim_sound', 'Sound Wave Source', 'SND', 'speaker'],
    ['stim_ir_remote', 'IR Remote Sender', 'IR', 'wave'],
    ['stim_rfid', 'RFID Card Tag', 'TAG', 'chip'],
    ['stim_vib', 'Vibration Shake', 'SHAKE', 'wave'],
  ].map(([t, name, sn, icon]) =>
    mk({
      type: t, name, shortName: sn, category: 'Stimuli',
      description: `Interactive environment trigger (${name})`,
      icon, simSupport: 'visual', width: 3, height: 3, pins: [],
      defaultProps: { intensity: 50 },
      propsSchema: [{ key: 'intensity', label: 'Intensity', type: 'number', unit: '%', min: 0, max: 100, step: 5 }],
      summary: `Visual environment stimulus marker for ${name}. Use Inspector Environment sliders for live electrical response.`,
    })
  ),

  // ==================== DISPLAYS & EXTRA AUDIO OUTPUTS ====================
  mk({
    type: 'lcd1602', name: 'LCD 16×2 / 20×4 Display', shortName: 'LCD', category: 'Displays',
    description: 'Character LCD display (16×2 / 20×4, parallel or I2C)', icon: 'display', simSupport: 'visual', width: 10, height: 4,
    pins: modulePins(['VCC', 'GND', 'SDA', 'SCL', 'RS', 'EN', 'D4', 'D5'], 3),
    defaultProps: { size: '16x2', text: 'TRICARD V4 READY' },
    propsSchema: [
      { key: 'size', label: 'Format', type: 'select', options: [{ label: '16×2 Parallel', value: '16x2' }, { label: '20×4 Parallel', value: '20x4' }, { label: '16×2 I2C Backpack', value: 'i2c' }] },
      { key: 'text', label: 'Preview Text', type: 'text' },
    ],
    summary: 'Consolidated LCD module covering lcd1602, lcd2004, and i2c_lcd.',
  }),
  mk({
    type: 'oled_1306', name: 'OLED SSD1306 / SH1106', shortName: 'OLED', category: 'Displays',
    description: '0.96" / 1.3" monochrome I2C OLED display', icon: 'display', simSupport: 'visual', width: 5, height: 4,
    pins: modulePins(['VCC', 'GND', 'SCL', 'SDA'], 3),
    summary: 'Covers SSD1306 & SH1106 I2C OLED panels.',
  }),
  mk({
    type: 'seg7_4', name: '4-Digit 7-Segment', shortName: '4x7SEG', category: 'Displays',
    description: 'Multiplexed 4-digit LED numeric display', icon: 'display', simSupport: 'visual', width: 8, height: 4,
    pins: modulePins(['D1', 'D2', 'D3', 'D4', 'A', 'B', 'C', 'D'], 3),
    summary: '4-digit multiplexed numeric LED display.',
  }),
  mk({
    type: 'matrix8x8', name: '8×8 LED Matrix', shortName: '8x8', category: 'Displays',
    description: '64-pixel dot matrix module (MAX7219 optional)', icon: 'display', simSupport: 'visual', width: 6, height: 6,
    pins: modulePins(['VCC', 'GND', 'DIN', 'CS', 'CLK'], 5),
    summary: 'Covers matrix8x8 & max7219_mtx modules.',
  }),
  mk({
    type: 'tft_spi', name: 'SPI TFT / Touchscreen', shortName: 'TFT', category: 'Displays',
    description: 'Color ILI9341 SPI TFT display / resistive touch', icon: 'display', simSupport: 'visual', width: 7, height: 5,
    pins: modulePins(['VCC', 'GND', 'CS', 'DC', 'SCK', 'MOSI'], 4),
    summary: 'Covers tft_spi and touchscreen panels.',
  }),
  mk({
    type: 'epaper', name: 'E-Paper Display', shortName: 'EINK', category: 'Displays',
    description: 'Low-power bistable SPI e-ink display', icon: 'display', simSupport: 'visual', width: 7, height: 5,
    pins: modulePins(['VCC', 'GND', 'DIN', 'CLK', 'CS', 'DC'], 4),
    summary: 'Ultra-low-power e-paper module.',
  }),
  mk({
    type: 'buzzer_pass', name: 'Passive Buzzer / Piezo', shortName: 'PIEZO', category: 'Outputs',
    description: 'Frequency-driven passive piezo buzzer / disc', icon: 'speaker', simSupport: 'behavioral', width: 3, height: 3,
    pins: [{ id: 'pos', label: '+', dx: 0, dy: 1, role: 'passive' }, { id: 'neg', label: '-', dx: 2, dy: 1, role: 'passive' }],
    defaultProps: { frequency: 1200 },
    propsSchema: [{ key: 'frequency', label: 'Resonant Freq', type: 'number', unit: 'Hz', min: 200, max: 5000, step: 50 }],
    summary: 'Covers buzzer_pass & piezo_disc. Plays live sound when energized.',
  }),
  mk({
    type: 'speaker_8ohm', name: '8Ω Speaker', shortName: 'SPK', category: 'Outputs',
    description: 'Moving-coil miniature 8Ω audio speaker', icon: 'speaker', simSupport: 'behavioral', width: 4, height: 4,
    pins: [{ id: 'pos', label: '+', dx: 0, dy: 2, role: 'passive' }, { id: 'neg', label: '-', dx: 3, dy: 2, role: 'passive' }],
    defaultProps: { frequency: 520 },
    summary: '8Ω speaker load with live audio alert feedback.',
  }),
  mk({
    type: 'siren_alarm', name: 'Siren / Bell Alarm', shortName: 'SIREN', category: 'Outputs',
    description: 'High-output alarm siren / pulse beeper / bell', icon: 'speaker', simSupport: 'behavioral', width: 4, height: 3,
    pins: [{ id: 'pos', label: '+', dx: 0, dy: 1, role: 'passive' }, { id: 'neg', label: '-', dx: 3, dy: 1, role: 'passive' }],
    defaultProps: { mode: 'siren', frequency: 960 },
    propsSchema: [{ key: 'mode', label: 'Sound Style', type: 'select', options: [{ label: 'Siren', value: 'siren' }, { label: 'Pulse Beeper', value: 'pulse' }, { label: 'Electric Bell', value: 'bell' }] }],
    summary: 'Consolidated alarm covering siren_alarm, beeper_pulse, and bell_alarm.',
  }),

  // ==================== EXTRA MOTORS & ACTUATORS ====================
  mk({
    type: 'tt_motor', name: 'TT / N20 Geared Motor', shortName: 'GEAR-M', category: 'Electromechanical',
    description: 'Geared yellow TT / micro N20 robotics DC motor', icon: 'motor', simSupport: 'simulated', width: 5, height: 3,
    pins: [{ id: 'a', label: '+', dx: 0, dy: 1, role: 'passive' }, { id: 'b', label: '-', dx: 4, dy: 1, role: 'passive' }],
    defaultProps: { resistance: 28, type: 'TT' },
    propsSchema: [{ key: 'type', label: 'Motor Style', type: 'select', options: [{ label: 'Yellow TT Geared', value: 'TT' }, { label: 'N20 Metal Gear', value: 'N20' }, { label: 'High-Torque DC', value: 'HT' }] }],
    summary: 'Covers geared_dc, tt_motor, n20_motor & ht_motor.',
  }),
  mk({
    type: 'vib_motor', name: 'Vibration Motor', shortName: 'VIB-M', category: 'Electromechanical',
    description: 'Coin/cylindrical haptic vibration motor', icon: 'motor', simSupport: 'simulated', width: 3, height: 2,
    pins: twoPin('a', 'b', '+', '-', 3), defaultProps: { resistance: 40 },
    summary: 'Miniature haptic DC vibration actuator.',
  }),
  mk({
    type: 'solenoid', name: 'Solenoid / Linear Actuator', shortName: 'SOL', category: 'Electromechanical',
    description: 'Electromagnetic push-pull solenoid / linear actuator', icon: 'motor', simSupport: 'simulated', width: 5, height: 3,
    pins: twoPin('a', 'b', '+', '-', 5), defaultProps: { resistance: 18 },
    summary: 'Covers solenoid & linear actuator loads.',
  }),
  mk({
    type: 'water_pump', name: 'Mini Water Pump / Fan', shortName: 'PUMP', category: 'Electromechanical',
    description: '5V/12V submersible pump or cooling fan', icon: 'motor', simSupport: 'simulated', width: 4, height: 4,
    pins: twoPin('a', 'b', '+', '-', 4), defaultProps: { resistance: 22 },
    summary: 'Covers water_pump & cool_fan DC loads.',
  }),
  mk({
    type: 'stepper_28byj', name: '28BYJ-48 Stepper Motor', shortName: '28BYJ', category: 'Electromechanical',
    description: '5-wire unipolar geared stepper motor', icon: 'motor', simSupport: 'visual', width: 4, height: 4,
    pins: modulePins(['IN1', 'IN2', 'IN3', 'IN4', 'COM'], 3),
    summary: 'Geared 5V unipolar stepper commonly paired with ULN2003.',
  }),
  mk({
    type: 'nema17', name: 'NEMA 17 / 23 Stepper', shortName: 'NEMA', category: 'Electromechanical',
    description: 'Bipolar 4-wire CNC/robotics stepper motor', icon: 'motor', simSupport: 'visual', width: 5, height: 5,
    pins: modulePins(['A+', 'A-', 'B+', 'B-'], 4),
    propsSchema: [{ key: 'frame', label: 'Frame', type: 'select', options: [{ label: 'NEMA 17', value: '17' }, { label: 'NEMA 23', value: '23' }] }],
    summary: 'Covers stepper, nema17 & nema23 bipolar motors.',
  }),
  mk({
    type: 'bldc', name: 'BLDC Brushless Motor', shortName: 'BLDC', category: 'Electromechanical',
    description: '3-phase brushless drone/robotics outrunner', icon: 'motor', simSupport: 'visual', width: 5, height: 5,
    pins: modulePins(['U', 'V', 'W'], 4),
    summary: 'Covers bldc & brushless motors.',
  }),

  // ==================== ROBOTICS MODULES ====================
  mk({
    type: 'ir_array', name: 'IR Line Sensor Array', shortName: 'LINE', category: 'Robotics',
    description: '5/8-channel line-follower infrared sensor bar', icon: 'radar', simSupport: 'visual', width: 7, height: 2,
    pins: modulePins(['VCC', 'GND', 'S1', 'S2', 'S3', 'S4', 'S5'], 1),
    summary: 'Line-following robot IR reflectance bar.',
  }),
  mk({
    type: 'enc_motor', name: 'Encoder Gear Motor', shortName: 'ENC-M', category: 'Robotics',
    description: 'Geared DC motor with Hall quadrature feedback', icon: 'motor', simSupport: 'visual', width: 5, height: 4,
    pins: modulePins(['M+', 'M-', 'VCC', 'ENC-A', 'ENC-B'], 3),
    summary: 'Closed-loop odometry motor for PID robotics.',
  }),
  mk({
    type: 'hc05', name: 'HC-05 / HC-06 Bluetooth', shortName: 'BT', category: 'Robotics',
    description: 'Classic SPP UART Bluetooth transceiver module', icon: 'radar', simSupport: 'visual', width: 5, height: 3,
    pins: modulePins(['VCC', 'GND', 'TX', 'RX'], 2),
    summary: 'Covers HC-05 & HC-06 wireless serial modules.',
  }),
  mk({
    type: 'nrf24l01', name: 'NRF24L01 2.4GHz Radio', shortName: 'NRF24', category: 'Robotics',
    description: 'SPI 2.4 GHz wireless transceiver module', icon: 'radar', simSupport: 'visual', width: 5, height: 3,
    pins: modulePins(['VCC', 'GND', 'CE', 'CSN', 'SCK'], 2),
    summary: 'Low-latency 2.4 GHz radio link for RC robots.',
  }),
  mk({
    type: 'rf_433', name: '433 MHz RF TX / RX', shortName: 'RF433', category: 'Robotics',
    description: '433 MHz ASK wireless transmitter / receiver', icon: 'radar', simSupport: 'visual', width: 4, height: 3,
    pins: modulePins(['VCC', 'DATA', 'GND'], 2),
    propsSchema: [{ key: 'role', label: 'Role', type: 'select', options: [{ label: 'Transmitter (TX)', value: 'tx' }, { label: 'Receiver (RX)', value: 'rx' }] }],
    summary: 'Consolidated RF module covering rf_tx and rf_rx.',
  }),

  // ==================== MECHANICAL & WHEELS ====================
  ...[
    ['chassis_2wd', 'Robot Chassis (2WD/4WD)', 'CHASSIS', '2WD / 4WD acrylic or aluminum robot base plate'],
    ['bracket_motor', 'Motor / Servo / Ultra Bracket', 'BRKT', 'Mounting bracket for TT motor, SG90 servo, or HC-SR04'],
    ['coupler', 'Shaft Coupler', 'CPLR', 'Flexible aluminum motor shaft coupler'],
    ['gearbox', 'Gear / Gearbox Set', 'GEAR', 'Spur gear & reduction gearbox assembly'],
    ['pulley_belt', 'Pulley & Timing Belt', 'BELT', 'GT2 pulley wheel & timing belt transmission'],
    ['axle_hub', 'Axle & Wheel Hub', 'AXLE', 'Steel shaft axle with hex wheel mounting hub'],
    ['propeller', 'Propeller Blade', 'PROP', 'Drone / cooling fan rotor propeller'],
  ].map(([t, name, sn, desc]) =>
    mk({
      type: t, name, shortName: sn, category: 'Mechanical',
      description: desc, icon: 'wheel', simSupport: 'visual', width: 4, height: 3, pins: [],
      summary: `${desc} (mechanical assembly / visual layout).`,
    })
  ),

  // ==================== SWITCHES & CONNECTORS ====================
  mk({
    type: 'dip_sw', name: 'DIP Switch Bank', shortName: 'DIPSW', category: 'Inputs',
    description: '4/8-position breadboard DIP toggle switch block', icon: 'switch', simSupport: 'simulated', width: 4, height: 3,
    pins: [{ id: 'a', label: '1A', dx: 0, dy: 2, role: 'passive' }, { id: 'b', label: '1B', dx: 0, dy: 0, role: 'passive' }, { id: 'c', label: '2A', dx: 2, dy: 2, role: 'passive' }, { id: 'd', label: '2B', dx: 2, dy: 0, role: 'passive' }],
    defaultProps: { closed: false },
    propsSchema: [{ key: 'closed', label: 'Switches Closed', type: 'boolean' }],
    summary: 'Breadboard DIP switch array.',
  }),
  mk({
    type: 'limit_sw', name: 'Limit / Reed / Rot Switch', shortName: 'LIM', category: 'Inputs',
    description: 'SPST limit micro-switch / magnetic reed / rotary', icon: 'switch', simSupport: 'simulated', width: 3, height: 2,
    pins: [{ id: 'a', label: 'COM', dx: 0, dy: 1, role: 'passive' }, { id: 'b', label: 'NO', dx: 2, dy: 1, role: 'passive' }],
    defaultProps: { closed: false },
    propsSchema: [{ key: 'closed', label: 'Actuated / Closed', type: 'boolean' }],
    summary: 'Covers limit_sw, reed_sw & rot_sw SPST switches.',
  }),
  mk({
    type: 'relay', name: '5V / 12V Relay Module', shortName: 'RELAY', category: 'Electromechanical',
    description: 'Electromagnetic SPDT relay switching load via coil', icon: 'switch', simSupport: 'simulated', width: 5, height: 4,
    pins: [
      { id: 'c1', label: 'COIL+', dx: 0, dy: 1, role: 'input' },
      { id: 'c2', label: 'COIL-', dx: 0, dy: 3, role: 'ground' },
      { id: 'com', label: 'COM', dx: 4, dy: 2, role: 'passive' },
      { id: 'no', label: 'NO', dx: 4, dy: 0, role: 'passive' },
      { id: 'nc', label: 'NC', dx: 4, dy: 3, role: 'passive' },
    ],
    defaultProps: { coilR: 70 },
    summary: 'Real coil-driven SPDT relay: energizing COIL (> 3V) switches COM from NC to NO!',
  }),
  mk({
    type: 'screw_term', name: 'Screw Terminal / Header', shortName: 'TERM', category: 'Inputs',
    description: 'Configurable screw terminal, pin header, JST, DC jack or USB', icon: 'grid', simSupport: 'visual', width: 4, height: 2,
    pins: modulePins(['1', '2', '3'], 1),
    propsSchema: [{ key: 'kind', label: 'Connector', type: 'select', options: [{ label: 'Screw Terminal', value: 'screw' }, { label: 'Male/Female Pin Header', value: 'hdr' }, { label: 'JST Connector', value: 'jst' }, { label: 'DC Barrel Jack', value: 'dc_jack' }, { label: 'USB Connector', value: 'usb' }] }],
    summary: 'Consolidated connector covering screw_term, pin/fem/male_hdr, jst, dc_jack & usb_conn.',
  }),

  // ==================== MEASUREMENT ====================
  ...[
    ['dmm_mod', 'Multimeter (DMM)', 'DMM', 'Bench digital multimeter probe (V / I / Ω)'],
    ['voltmeter', 'Voltmeter Probe', 'V', 'Differential voltage measurement probe'],
    ['ammeter', 'Ammeter Probe', 'A', 'Inline current measurement probe'],
    ['scope_mod', 'Oscilloscope Probe', 'SCOPE', 'Waveform capture probe (linked to Analysis panel)'],
    ['logic_ana', 'Logic Analyzer Probe', 'LA', '8-channel digital protocol analyzer probe'],
    ['freq_cnt', 'Frequency Counter', 'Hz', 'Live digital frequency measurement meter'],
  ].map(([t, name, sn, desc]) =>
    mk({
      type: t, name, shortName: sn, category: 'Measurement',
      description: desc, icon: 'pot', simSupport: 'behavioral', width: 4, height: 3,
      pins: [{ id: 'pos', label: '+', dx: 0, dy: 2, role: 'analog' }, { id: 'neg', label: '-', dx: 3, dy: 2, role: 'ground' }],
      summary: `${desc}. View real-time solved waveforms & tables in the bottom Analysis panel.`,
    })
  ),
];
