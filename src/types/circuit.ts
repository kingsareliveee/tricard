export type ComponentCategory =
  | 'Breadboards'
  | 'Power'
  | 'Passive'
  | 'Active'
  | 'Analog ICs'
  | 'Logic ICs'
  | 'Microcontrollers'
  | 'Drivers'
  | 'Displays'
  | 'Electromechanical'
  | 'Outputs'
  | 'Inputs'
  | 'Sensor'
  | 'Stimuli'
  | 'Robotics'
  | 'Mechanical'
  | 'Measurement';

export type SimSupport = 'simulated' | 'behavioral' | 'visual';

export interface PinDef {
  id: string;
  label: string;
  /** Offset in grid units (1 unit = 2.54 mm) relative to component origin when rotation = 0 */
  dx: number;
  dy: number;
  role?: 'power' | 'ground' | 'input' | 'output' | 'io' | 'passive' | 'analog' | 'clock';
  description?: string;
}

export interface PropertyDef {
  key: string;
  label: string;
  type: 'number' | 'select' | 'color' | 'boolean' | 'text';
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: { label: string; value: string | number }[];
}

export interface ComponentDef {
  type: string;
  name: string;
  shortName: string;
  category: ComponentCategory;
  description: string;
  icon: string;
  simSupport: SimSupport;
  width: number;  // grid units
  height: number; // grid units
  pins: PinDef[];
  defaultProps: Record<string, string | number | boolean>;
  propsSchema: PropertyDef[];
  datasheet: {
    summary: string;
    specs: { label: string; value: string }[];
    notes?: string;
  };
}

export interface CircuitComponent {
  id: string;
  type: string;
  label: string;
  /** Position in grid units (1 unit = 2.54 mm) */
  x: number;
  y: number;
  /** Rotation in degrees (0, 90, 180, 270) */
  rotation: number;
  showLabel?: boolean;
  locked?: boolean;
  props: Record<string, string | number | boolean>;
  /** Dynamic runtime state (button pressed, switch toggled, etc.) */
  runtime?: Record<string, number | boolean | string>;
}

export interface WireEndpoint {
  /** Component id + pin id, or breadboard hole reference */
  compId: string;
  pinId: string;
}

export interface CircuitWire {
  id: string;
  from: WireEndpoint;
  to: WireEndpoint;
  color: string;
  thickness: number;
  /** Optional intermediate bends in grid units */
  bends: [number, number][];
  autoRoute?: boolean;
  /** Flip orthogonal L-bend routing between horizontal-first and vertical-first */
  flipBend?: boolean;
  /** Reverse visual current-flow / polarity arrow direction on the wire */
  reverseArrow?: boolean;
  /** Force direct straight segment when no bends exist */
  straight?: boolean;
}

export interface Annotation {
  id: string;
  x: number;
  y: number;
  text: string;
  color?: string;
}

export interface EnvironmentState {
  temperatureC: number;
  lightLux: number;
}

export interface CircuitProject {
  version: number;
  id: string;
  name: string;
  description?: string;
  components: CircuitComponent[];
  wires: CircuitWire[];
  annotations: Annotation[];
  environment: EnvironmentState;
  arduinoCode: string;
  scopeChannels: ScopeChannel[];
  updatedAt: number;
}

export interface ScopeChannel {
  id: string;
  label: string;
  color: string;
  enabled: boolean;
  coupling: 'DC' | 'AC';
  target: {
    compId: string;
    pinId: string;
  };
  vDiv?: number;
}

export interface SimPinReading {
  voltage: number;
  netId: string;
  netName: string;
}

export interface SimCompReading {
  pins: Record<string, SimPinReading>;
  current?: number;   // Amps (summary or branch)
  power?: number;     // Watts
  voltageDrop?: number;
  active?: boolean;
  brightness?: number; // 0..1 for LEDs
  rpm?: number;        // for motors
  angle?: number;      // for servo
  burned?: boolean;
  warning?: string;
  extra?: Record<string, string | number | boolean>;
}

export interface SimDiagnostic {
  id: string;
  severity: 'error' | 'warning' | 'info';
  title: string;
  message: string;
  compId?: string;
}

export interface SimSnapshot {
  time: number;
  running: boolean;
  healthy: boolean;
  nets: { id: string; name: string; voltage: number; nodeCount: number }[];
  components: Record<string, SimCompReading>;
  diagnostics: SimDiagnostic[];
  totalPowerW: number;
  totalCurrentA: number;
  solverIterations: number;
  nodeCount: number;
}

export interface ScopeSample {
  time: number;
  values: Record<string, number>;
}

export interface ScopeCapture {
  id: string;
  name: string;
  timestamp: number;
  samples: ScopeSample[];
  channels: ScopeChannel[];
}

export const WIRE_COLORS = [
  '#ef4444', // Red (VCC)
  '#1f2937', // Black (GND)
  '#f59e0b', // Amber
  '#eab308', // Yellow
  '#22c55e', // Green
  '#3b82f6', // Blue
  '#8b5cf6', // Violet
  '#b78aff', // Lavender
  '#ec4899', // Pink
  '#e5e7eb', // White
  '#f97316', // Orange
  '#06b6d4', // Cyan
] as const;

export const PITCH_2D = 18;    // px per 2.54 mm grid unit in 2D SVG
export const PITCH_3D = 0.254; // Three.js scene units per 2.54 mm grid unit
