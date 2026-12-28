import { ComponentCategory, ComponentDef, PinDef, PropertyDef } from '../types/circuit';

interface NamedSpec {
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

const mk = (s: NamedSpec): ComponentDef => ({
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

const dipPins = (labelsTop: string[], labelsBot: string[]): PinDef[] => {
  const pins: PinDef[] = [];
  labelsBot.forEach((lbl, i) => pins.push({ id: `p${i + 1}`, label: lbl, dx: i, dy: 3, role: lbl === 'GND' || lbl === 'V-' || lbl === 'VSS' ? 'ground' : lbl === 'VCC' || lbl === 'V+' || lbl === 'VDD' ? 'power' : 'io' }));
  labelsTop.forEach((lbl, i) => {
    const pinNum = labelsBot.length + labelsTop.length - i;
    pins.push({ id: `p${pinNum}`, label: lbl, dx: i, dy: 0, role: lbl === 'GND' || lbl === 'V-' || lbl === 'VSS' ? 'ground' : lbl === 'VCC' || lbl === 'V+' || lbl === 'VDD' ? 'power' : 'io' });
  });
  return pins;
};

const bjtPins = (): PinDef[] => [
  { id: 'e', label: 'E', dx: 0, dy: 1, role: 'passive' },
  { id: 'b', label: 'B', dx: 1, dy: 1, role: 'input' },
  { id: 'c', label: 'C', dx: 2, dy: 1, role: 'passive' },
];

const mosPins = (): PinDef[] => [
  { id: 'g', label: 'G', dx: 0, dy: 1, role: 'input' },
  { id: 'd', label: 'D', dx: 1, dy: 1, role: 'passive' },
  { id: 's', label: 'S', dx: 2, dy: 1, role: 'passive' },
];

const modPins = (labels: string[], dy = 2): PinDef[] =>
  labels.map((lbl, i) => ({
    id: lbl.toLowerCase().replace(/[^a-z0-9]/g, ''),
    label: lbl,
    dx: i,
    dy,
    role: lbl === 'VCC' || lbl === '5V' || lbl === '3V3' || lbl === 'VDD' ? 'power' : lbl === 'GND' || lbl === 'VSS' ? 'ground' : 'io',
  }));

/**
 * Individually searchable, authentic named electronic parts (op-amps like LM324/uA741/TL072,
 * classic BJTs/MOSFETs, voltage regulators, diodes, sensors, drivers, and servos) so every
 * favorite part name resolves immediately in search & renders cleanly in 2D/3D.
 */
export const NAMED_COMPONENTS: ComponentDef[] = [
  // ==================== OP-AMPS & ANALOG ICs (FULL REAL PINOUTS) ====================
  mk({
    type: 'lm324',
    name: 'LM324 Quad Op-Amp',
    shortName: 'LM324',
    category: 'Analog ICs',
    description: 'Quad single-supply operational amplifier IC (DIP-14)',
    icon: 'ic',
    simSupport: 'simulated',
    width: 7,
    height: 4,
    pins: dipPins(
      ['OUT4', 'IN4-', 'IN4+', 'GND', 'IN3+', 'IN3-', 'OUT3'],
      ['OUT1', 'IN1-', 'IN1+', 'VCC', 'IN2+', 'IN2-', 'OUT2']
    ),
    defaultProps: { gain: 100000 },
    propsSchema: [{ key: 'gain', label: 'Open-Loop Gain', type: 'number', min: 10, max: 200000, step: 100 }],
    summary: 'Classic DIP-14 quad single-supply op-amp. All 4 channels (OUT1–OUT4) are simulated against VCC (Pin 4) and GND (Pin 11)!',
    specs: [
      { label: 'Channels', value: '4 independent op-amps' },
      { label: 'Supply', value: '3 V – 32 V single (Pin 4 / Pin 11)' },
      { label: 'GBW', value: '1.2 MHz' },
      { label: 'Package', value: 'DIP-14' },
    ],
  }),
  mk({
    type: 'ua741',
    name: 'µA741 Op-Amp',
    shortName: '741',
    category: 'Analog ICs',
    description: 'Classic general-purpose single operational amplifier (DIP-8)',
    icon: 'ic',
    simSupport: 'simulated',
    width: 4,
    height: 4,
    pins: dipPins(['NC', 'VCC', 'OUT', 'OS2'], ['OS1', 'IN-', 'IN+', 'GND']),
    defaultProps: { gain: 100000 },
    propsSchema: [{ key: 'gain', label: 'Open-Loop Gain', type: 'number', min: 10, max: 200000, step: 100 }],
    summary: 'Industry-classic 741 operational amplifier (Pin 2 IN-, Pin 3 IN+, Pin 4 GND/V-, Pin 6 OUT, Pin 7 VCC/V+).',
    specs: [{ label: 'Package', value: 'DIP-8' }, { label: 'Slew Rate', value: '0.5 V/µs' }],
  }),
  mk({
    type: 'tl071',
    name: 'TL071 JFET Op-Amp',
    shortName: 'TL071',
    category: 'Analog ICs',
    description: 'Low-noise single JFET-input audio op-amp (DIP-8)',
    icon: 'ic',
    simSupport: 'simulated',
    width: 4,
    height: 4,
    pins: dipPins(['NC', 'VCC', 'OUT', 'OS2'], ['OS1', 'IN-', 'IN+', 'GND']),
    defaultProps: { gain: 100000 },
    summary: 'Low-noise JFET-input single op-amp for audio preamps and active filters.',
    specs: [{ label: 'Input', value: 'JFET (high Z)' }, { label: 'Package', value: 'DIP-8' }],
  }),
  mk({
    type: 'tl072',
    name: 'TL072 Dual JFET Op-Amp',
    shortName: 'TL072',
    category: 'Analog ICs',
    description: 'Low-noise dual JFET audio operational amplifier (DIP-8)',
    icon: 'ic',
    simSupport: 'simulated',
    width: 4,
    height: 4,
    pins: dipPins(['VCC', 'OUT2', 'IN2-', 'IN2+'], ['OUT1', 'IN1-', 'IN1+', 'GND']),
    defaultProps: { gain: 100000 },
    summary: 'Dual low-noise JFET-input op-amp with both channels simulated.',
    specs: [{ label: 'Channels', value: '2' }, { label: 'Package', value: 'DIP-8' }],
  }),
  mk({
    type: 'tl074',
    name: 'TL074 Quad JFET Op-Amp',
    shortName: 'TL074',
    category: 'Analog ICs',
    description: 'Low-noise quad JFET operational amplifier (DIP-14)',
    icon: 'ic',
    simSupport: 'simulated',
    width: 7,
    height: 4,
    pins: dipPins(
      ['OUT4', 'IN4-', 'IN4+', 'GND', 'IN3+', 'IN3-', 'OUT3'],
      ['OUT1', 'IN1-', 'IN1+', 'VCC', 'IN2+', 'IN2-', 'OUT2']
    ),
    defaultProps: { gain: 100000 },
    summary: 'Quad low-noise JFET op-amp (same pinout as LM324).',
    specs: [{ label: 'Channels', value: '4' }, { label: 'Package', value: 'DIP-14' }],
  }),
  mk({
    type: 'ne5532',
    name: 'NE5532 Dual Audio Op-Amp',
    shortName: '5532',
    category: 'Analog ICs',
    description: 'Ultra-low-noise high-drive dual audio op-amp (DIP-8)',
    icon: 'ic',
    simSupport: 'simulated',
    width: 4,
    height: 4,
    pins: dipPins(['VCC', 'OUT2', 'IN2-', 'IN2+'], ['OUT1', 'IN1-', 'IN1+', 'GND']),
    defaultProps: { gain: 100000 },
    summary: 'Studio-grade dual low-noise audio op-amp.',
  }),
  mk({
    type: 'op07',
    name: 'OP07 Precision Op-Amp',
    shortName: 'OP07',
    category: 'Analog ICs',
    description: 'Ultra-low-offset precision instrumentation op-amp (DIP-8)',
    icon: 'ic',
    simSupport: 'simulated',
    width: 4,
    height: 4,
    pins: dipPins(['NC', 'VCC', 'OUT', 'OS2'], ['OS1', 'IN-', 'IN+', 'GND']),
    defaultProps: { gain: 200000 },
    summary: 'Ultra-low input offset voltage op-amp for precision sensor amplification.',
  }),
  mk({
    type: 'mcp6002',
    name: 'MCP6002 Rail-to-Rail Op-Amp',
    shortName: '6002',
    category: 'Analog ICs',
    description: 'Low-power dual rail-to-rail 1.8–6V op-amp (DIP-8)',
    icon: 'ic',
    simSupport: 'simulated',
    width: 4,
    height: 4,
    pins: dipPins(['VCC', 'OUT2', 'IN2-', 'IN2+'], ['OUT1', 'IN1-', 'IN1+', 'GND']),
    defaultProps: { gain: 100000 },
    summary: 'Rail-to-rail I/O dual op-amp ideal for 3.3V/5V microcontrollers.',
  }),
  mk({
    type: 'lm301',
    name: 'LM301A Op-Amp',
    shortName: 'LM301',
    category: 'Analog ICs',
    description: 'General-purpose externally compensated op-amp (DIP-8)',
    icon: 'ic',
    simSupport: 'simulated',
    width: 4,
    height: 4,
    pins: dipPins(['COMP', 'VCC', 'OUT', 'OS2'], ['OS1', 'IN-', 'IN+', 'GND']),
    defaultProps: { gain: 100000 },
    summary: 'Externally compensated single op-amp.',
  }),
  mk({
    type: 'lm833',
    name: 'LM833 Dual Audio Op-Amp',
    shortName: 'LM833',
    category: 'Analog ICs',
    description: 'Dual low-noise high-speed audio op-amp (DIP-8)',
    icon: 'ic',
    simSupport: 'simulated',
    width: 4,
    height: 4,
    pins: dipPins(['VCC', 'OUT2', 'IN2-', 'IN2+'], ['OUT1', 'IN1-', 'IN1+', 'GND']),
    defaultProps: { gain: 100000 },
    summary: 'High-slew dual audio op-amp.',
  }),
  mk({
    type: 'lm339',
    name: 'LM339 Quad Comparator',
    shortName: 'LM339',
    category: 'Analog ICs',
    description: 'Quad single-supply voltage comparator IC (DIP-14)',
    icon: 'ic',
    simSupport: 'simulated',
    width: 7,
    height: 4,
    pins: dipPins(
      ['OUT4', 'OUT3', 'GND', 'IN3-', 'IN3+', 'IN4-', 'IN4+'],
      ['OUT2', 'OUT1', 'VCC', 'IN1-', 'IN1+', 'IN2-', 'IN2+']
    ),
    summary: 'Quad voltage comparator (all 4 outputs driven from IN+/IN- comparison).',
  }),
  mk({
    type: 'lm311',
    name: 'LM311 Comparator',
    shortName: 'LM311',
    category: 'Analog ICs',
    description: 'Fast differential voltage comparator with strobe (DIP-8)',
    icon: 'ic',
    simSupport: 'simulated',
    width: 4,
    height: 4,
    pins: dipPins(['VCC', 'OUT', 'BAL', 'STR'], ['GND', 'IN+', 'IN-', 'V-']),
    summary: 'High-speed differential comparator.',
  }),

  // ==================== POWER REGULATORS (INDIVIDUAL NAMED) ====================
  mk({ type: 'reg_7809', name: '7809 +9V Regulator', shortName: '7809', category: 'Power', description: 'Fixed +9V linear regulator (TO-220)', icon: 'chip', simSupport: 'simulated', width: 3, height: 2, pins: [{ id: 'in', label: 'IN', dx: 0, dy: 1, role: 'power' }, { id: 'gnd', label: 'GND', dx: 1, dy: 1, role: 'ground' }, { id: 'out', label: 'OUT', dx: 2, dy: 1, role: 'output' }], defaultProps: { vout: 9.0 }, summary: 'Fixed +9V linear voltage regulator.' }),
  mk({ type: 'reg_7812', name: '7812 +12V Regulator', shortName: '7812', category: 'Power', description: 'Fixed +12V linear regulator (TO-220)', icon: 'chip', simSupport: 'simulated', width: 3, height: 2, pins: [{ id: 'in', label: 'IN', dx: 0, dy: 1, role: 'power' }, { id: 'gnd', label: 'GND', dx: 1, dy: 1, role: 'ground' }, { id: 'out', label: 'OUT', dx: 2, dy: 1, role: 'output' }], defaultProps: { vout: 12.0 }, summary: 'Fixed +12V linear voltage regulator.' }),
  mk({ type: 'reg_7905', name: '7905 -5V Regulator', shortName: '7905', category: 'Power', description: 'Fixed -5V negative linear regulator (TO-220)', icon: 'chip', simSupport: 'simulated', width: 3, height: 2, pins: [{ id: 'gnd', label: 'GND', dx: 0, dy: 1, role: 'ground' }, { id: 'in', label: 'IN', dx: 1, dy: 1, role: 'power' }, { id: 'out', label: 'OUT', dx: 2, dy: 1, role: 'output' }], defaultProps: { vout: -5.0 }, summary: 'Fixed -5V negative voltage regulator for dual-supply op-amp circuits.' }),
  mk({ type: 'reg_7912', name: '7912 -12V Regulator', shortName: '7912', category: 'Power', description: 'Fixed -12V negative linear regulator (TO-220)', icon: 'chip', simSupport: 'simulated', width: 3, height: 2, pins: [{ id: 'gnd', label: 'GND', dx: 0, dy: 1, role: 'ground' }, { id: 'in', label: 'IN', dx: 1, dy: 1, role: 'power' }, { id: 'out', label: 'OUT', dx: 2, dy: 1, role: 'output' }], defaultProps: { vout: -12.0 }, summary: 'Fixed -12V negative voltage regulator for dual-supply op-amp rails.' }),
  mk({ type: 'ams1117_50', name: 'AMS1117 5.0V Regulator', shortName: 'AMS5V', category: 'Power', description: 'LDO 5.0V voltage regulator breakout', icon: 'chip', simSupport: 'simulated', width: 3, height: 2, pins: [{ id: 'gnd', label: 'GND', dx: 0, dy: 1, role: 'ground' }, { id: 'out', label: 'OUT', dx: 1, dy: 1, role: 'output' }, { id: 'in', label: 'IN', dx: 2, dy: 1, role: 'power' }], defaultProps: { vout: 5.0 }, summary: 'Low-dropout 5.0V linear regulator.' }),
  mk({ type: 'mcp1700', name: 'MCP1700 3.3V Ultra-LDO', shortName: '1700', category: 'Power', description: 'Low quiescent current 3.3V LDO regulator (TO-92)', icon: 'chip', simSupport: 'simulated', width: 3, height: 2, pins: [{ id: 'gnd', label: 'GND', dx: 0, dy: 1, role: 'ground' }, { id: 'in', label: 'IN', dx: 1, dy: 1, role: 'power' }, { id: 'out', label: 'OUT', dx: 2, dy: 1, role: 'output' }], defaultProps: { vout: 3.3 }, summary: 'Ultra-low-Iq 3.3V regulator for battery IoT builds.' }),
  mk({ type: 'xl4015', name: 'XL4015 5A Buck Converter', shortName: 'XL4015', category: 'Power', description: '5A high-current DC-DC step-down converter', icon: 'chip', simSupport: 'simulated', width: 5, height: 3, pins: [{ id: 'in', label: 'IN+', dx: 0, dy: 1, role: 'power' }, { id: 'gnd', label: 'GND', dx: 0, dy: 2, role: 'ground' }, { id: 'out', label: 'OUT+', dx: 4, dy: 1, role: 'output' }], defaultProps: { vout: 5.0 }, propsSchema: [{ key: 'vout', label: 'Output Voltage', type: 'number', unit: 'V', min: 1.25, max: 30, step: 0.25 }], summary: '5A adjustable buck module.' }),

  // ==================== CLASSIC INDIVIDUAL DIODES ====================
  mk({ type: '1n4007', name: '1N4007 Rectifier Diode', shortName: '4007', category: 'Active', description: '1000V 1A silicon power rectifier diode', icon: 'diode', simSupport: 'simulated', width: 4, height: 1, pins: [{ id: 'a', label: 'A', dx: 0, dy: 0, role: 'passive' }, { id: 'k', label: 'K', dx: 3, dy: 0, role: 'passive' }], defaultProps: { vf: 0.7, ron: 4 }, summary: 'General-purpose 1000V 1A rectifier diode.' }),
  mk({ type: '1n4001', name: '1N4001 Rectifier Diode', shortName: '4001', category: 'Active', description: '50V 1A silicon power rectifier diode', icon: 'diode', simSupport: 'simulated', width: 4, height: 1, pins: [{ id: 'a', label: 'A', dx: 0, dy: 0, role: 'passive' }, { id: 'k', label: 'K', dx: 3, dy: 0, role: 'passive' }], defaultProps: { vf: 0.7, ron: 4 }, summary: 'Standard 50V 1A rectifier diode.' }),
  mk({ type: 'varactor', name: 'Varactor Diode', shortName: 'VAR', category: 'Active', description: 'Voltage-controlled variable capacitance diode', icon: 'diode', simSupport: 'visual', width: 4, height: 1, pins: [{ id: 'a', label: 'A', dx: 0, dy: 0, role: 'passive' }, { id: 'k', label: 'K', dx: 3, dy: 0, role: 'passive' }], summary: 'RF tuning varicap diode symbol.' }),

  // ==================== CLASSIC INDIVIDUAL TRANSISTORS & MOSFETs ====================
  ...[
    ['bc547', 'BC547 NPN Transistor', 'BC547', 'npn', '45V 100mA low-noise NPN BJT (TO-92)'],
    ['bc548', 'BC548 NPN Transistor', 'BC548', 'npn', '30V 100mA general-purpose NPN BJT'],
    ['bc549', 'BC549 Low-Noise NPN', 'BC549', 'npn', 'High-gain low-noise audio NPN BJT'],
    ['bc337', 'BC337 NPN Transistor', 'BC337', 'npn', '45V 800mA medium-current NPN BJT'],
    ['2n3904', '2N3904 NPN Transistor', '3904', 'npn', '40V 200mA classic NPN switching BJT'],
    ['s8050', 'S8050 NPN Transistor', 'S8050', 'npn', 'High-current 500mA NPN BJT'],
    ['tip31', 'TIP31 Power NPN', 'TIP31', 'npn', '3A TO-220 NPN power transistor'],
    ['tip41', 'TIP41 Power NPN', 'TIP41', 'npn', '6A TO-220 NPN power transistor'],
    ['bd139', 'BD139 Medium Power NPN', 'BD139', 'npn', '80V 1.5A audio/driver NPN transistor'],
    ['2n3055', '2N3055 Power NPN (TO-3)', '3055', 'npn', '15A high-power audio/supply NPN transistor'],
    ['bc557', 'BC557 PNP Transistor', 'BC557', 'pnp', '45V 100mA complementary PNP BJT'],
    ['2n3906', '2N3906 PNP Transistor', '3906', 'pnp', '40V 200mA classic PNP BJT'],
    ['s8550', 'S8550 PNP Transistor', 'S8550', 'pnp', '500mA complementary PNP BJT'],
    ['bd140', 'BD140 Medium Power PNP', 'BD140', 'pnp', '80V 1.5A complementary PNP driver'],
    ['tip42', 'TIP42 Power PNP', 'TIP42', 'pnp', '6A TO-220 PNP power transistor'],
    ['irfz44n', 'IRFZ44N N-MOSFET', 'IRFZ44', 'nmos', '55V 49A power N-channel MOSFET (TO-220)'],
    ['irf540n', 'IRF540N N-MOSFET', 'IRF540', 'nmos', '100V 33A power N-channel MOSFET'],
    ['irf3205', 'IRF3205 N-MOSFET', 'IRF3205', 'nmos', '55V 110A ultra-low-Rds(on) N-MOSFET'],
    ['2n7000', '2N7000 Small N-MOSFET', '2N7000', 'nmos', '60V 200mA TO-92 logic N-MOSFET'],
    ['bs170', 'BS170 Small N-MOSFET', 'BS170', 'nmos', '60V 500mA TO-92 N-MOSFET'],
    ['ao3400', 'AO3400 Logic N-MOSFET', 'AO3400', 'nmos', '30V 5.7A ultra-low-threshold N-MOSFET'],
  ].map(([type, name, shortName, kind, desc]) =>
    mk({
      type,
      name,
      shortName,
      category: 'Active',
      description: desc,
      icon: 'transistor',
      simSupport: 'simulated',
      width: 3,
      height: 2,
      pins: kind === 'nmos' ? mosPins() : bjtPins(),
      defaultProps: kind === 'nmos' ? { vth: type === 'ao3400' ? 1.1 : type === '2n7000' || type === 'bs170' ? 2.1 : 3.0 } : { beta: 150 },
      summary: `${desc}. Simulated directly inside the MNA solver.`,
    })
  ),

  // ==================== INDIVIDUAL SENSORS, DRIVERS & SERVOS ====================
  mk({ type: 'dht22', name: 'DHT22 (AM2302) Sensor', shortName: 'DHT22', category: 'Sensor', description: 'High-accuracy digital temp & humidity sensor', icon: 'thermo', simSupport: 'behavioral', width: 4, height: 3, pins: modPins(['VCC', 'DATA', 'GND']), summary: 'Higher-precision DHT22 temperature & humidity sensor.' }),
  mk({ type: 'tmp36', name: 'TMP36 Temp Sensor', shortName: 'TMP36', category: 'Sensor', description: 'Low-voltage analog temp sensor (500 mV @ 0°C)', icon: 'thermo', simSupport: 'simulated', width: 3, height: 2, pins: [{ id: 'vcc', label: 'VCC', dx: 0, dy: 1, role: 'power' }, { id: 'out', label: 'OUT', dx: 1, dy: 1, role: 'analog' }, { id: 'gnd', label: 'GND', dx: 2, dy: 1, role: 'ground' }], summary: 'Outputs real voltage 0.5V + 10mV/°C linked to Inspector temperature slider.' }),
  mk({ type: 'bme280', name: 'BME280 Env Sensor', shortName: 'BME280', category: 'Sensor', description: 'Temp, humidity & barometric pressure (I2C/SPI)', icon: 'radar', simSupport: 'visual', width: 4, height: 3, pins: modPins(['VCC', 'GND', 'SCL', 'SDA']), summary: 'All-in-one environmental I2C sensor.' }),
  mk({ type: 'mpu9250', name: 'MPU9250 9-Axis IMU', shortName: 'MPU9250', category: 'Sensor', description: '9-DOF gyro, accel & magnetometer (I2C)', icon: 'radar', simSupport: 'visual', width: 5, height: 3, pins: modPins(['VCC', 'GND', 'SCL', 'SDA', 'INT']), summary: '9-axis motion tracking IMU.' }),
  mk({ type: 'adxl345', name: 'ADXL345 Accelerometer', shortName: 'ADXL345', category: 'Sensor', description: '3-axis digital MEMS accelerometer', icon: 'radar', simSupport: 'visual', width: 4, height: 3, pins: modPins(['VCC', 'GND', 'SCL', 'SDA']), summary: '3-axis low-power accelerometer breakout.' }),
  mk({ type: 'mq2', name: 'MQ-2 Smoke/LPG Sensor', shortName: 'MQ-2', category: 'Sensor', description: 'Smoke, LPG, butane & hydrogen gas module', icon: 'radar', simSupport: 'behavioral', width: 5, height: 4, pins: modPins(['VCC', 'GND', 'DO', 'AO'], 3), defaultProps: { level: 15 }, summary: 'Combustible gas & smoke detector.' }),
  mk({ type: 'mq135', name: 'MQ-135 Air Quality', shortName: 'MQ-135', category: 'Sensor', description: 'CO2, NH3, benzene & air quality gas sensor', icon: 'radar', simSupport: 'behavioral', width: 5, height: 4, pins: modPins(['VCC', 'GND', 'DO', 'AO'], 3), defaultProps: { level: 25 }, summary: 'Indoor air quality monitoring module.' }),
  mk({ type: 'drv8833', name: 'DRV8833 Dual Motor Driver', shortName: 'DRV8833', category: 'Drivers', description: 'Low-voltage 1.5A dual H-bridge MOSFET driver', icon: 'ic', simSupport: 'visual', width: 6, height: 4, pins: modPins(['VM', 'GND', 'AIN1', 'AIN2', 'BIN1', 'BIN2'], 3), summary: 'Compact robotics H-bridge driver.' }),
  mk({ type: 'drv8825', name: 'DRV8825 Stepper Driver', shortName: 'DRV8825', category: 'Drivers', description: '1/32 microstep 2.5A bipolar stepper carrier', icon: 'ic', simSupport: 'visual', width: 5, height: 4, pins: modPins(['VMOT', 'GND', 'STEP', 'DIR', 'VDD'], 3), summary: 'High-current StepStick stepper driver.' }),
  mk({ type: 'mg90s', name: 'MG90S Metal Gear Servo', shortName: 'MG90S', category: 'Robotics', description: '9g metal-gear micro positional servo', icon: 'servo', simSupport: 'behavioral', width: 4, height: 3, pins: [{ id: 'sig', label: 'SIG', dx: 0, dy: 2, role: 'input' }, { id: 'vcc', label: 'VCC', dx: 1, dy: 2, role: 'power' }, { id: 'gnd', label: 'GND', dx: 2, dy: 2, role: 'ground' }], defaultProps: { angle: 90 }, summary: 'Metal-gear upgrade to SG90 micro servo.' }),
  mk({ type: 'mg996r', name: 'MG996R High-Torque Servo', shortName: 'MG996R', category: 'Robotics', description: '11 kg·cm metal-gear full-size servo motor', icon: 'servo', simSupport: 'behavioral', width: 5, height: 3, pins: [{ id: 'sig', label: 'SIG', dx: 0, dy: 2, role: 'input' }, { id: 'vcc', label: 'VCC', dx: 1, dy: 2, role: 'power' }, { id: 'gnd', label: 'GND', dx: 2, dy: 2, role: 'ground' }], defaultProps: { angle: 90 }, summary: 'High-torque robotics arm servo.' }),
  mk({ type: 'hc06', name: 'HC-06 Bluetooth Slave', shortName: 'HC-06', category: 'Robotics', description: 'UART slave-mode Bluetooth serial module', icon: 'radar', simSupport: 'visual', width: 5, height: 3, pins: modPins(['VCC', 'GND', 'TX', 'RX']), summary: 'Classic Bluetooth serial slave module.' }),
  mk({ type: 'i2c_lcd', name: 'I2C LCD 16×2 Backpack', shortName: 'I2C-LCD', category: 'Displays', description: '4-wire I2C character LCD module (0x27)', icon: 'display', simSupport: 'visual', width: 10, height: 4, pins: modPins(['VCC', 'GND', 'SDA', 'SCL'], 3), defaultProps: { text: 'HELLO TRICARD' }, summary: 'I2C PCF8574 backpack LCD 16×2 display.' }),
  mk({ type: 'lcd2004', name: 'LCD 20×4 Character', shortName: 'LCD20x4', category: 'Displays', description: 'Large 20-column × 4-row character LCD', icon: 'display', simSupport: 'visual', width: 12, height: 5, pins: modPins(['VCC', 'GND', 'SDA', 'SCL', 'RS', 'EN'], 4), summary: 'Large 20×4 backlit character display.' }),
  mk({ type: 'oled_1106', name: 'OLED 1.3" SH1106', shortName: 'SH1106', category: 'Displays', description: '1.3" 128×64 monochrome I2C OLED display', icon: 'display', simSupport: 'visual', width: 6, height: 4, pins: modPins(['VCC', 'GND', 'SCL', 'SDA'], 3), summary: '1.3-inch SH1106 I2C OLED module.' }),
];
