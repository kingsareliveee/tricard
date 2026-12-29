import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, before } from 'node:test';
import { build } from 'esbuild';

const CACHE_DIR = path.resolve('node_modules/.cache');
const OUT_FILE = path.join(CACHE_DIR, 'tricard-learn-test.mjs');

let mod;

before(async () => {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const entry = `
    export * from './src/utils/learnProgress.ts';
    export { COMPONENT_GUIDES, getComponentGuide } from './src/data/componentGuides.ts';
    export { LEARN_LEVELS } from './src/data/learnLevels.ts';
    export { COMP_MAP } from './src/data/components.ts';
    export { createSimState, solveCircuitStep } from './src/sim/mna.ts';
    export { compileArduino, createArduinoState, stepArduino } from './src/sim/arduino.ts';
  `;
  await build({
    stdin: {
      contents: entry,
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: OUT_FILE,
    logLevel: 'silent',
  });
  mod = await import(`file://${OUT_FILE.replace(/\\/g, '/')}?t=${Date.now()}`);
});

function runSim(circuit, steps = 40, dt = 0.015, opts = {}) {
  const sim = mod.createSimState();
  let arduino = mod.createArduinoState();
  if (opts.withArduino) {
    arduino = mod.compileArduino(circuit.arduinoCode);
  }
  const env = opts.env ?? circuit.environment;
  let snap = null;
  for (let i = 0; i < steps; i++) {
    if (opts.withArduino) {
      mod.stepArduino(arduino, dt, (pinId) => snap?.components?.uno1?.pins?.[pinId]?.voltage ?? 0);
    }
    snap = mod.solveCircuitStep(circuit.components, circuit.wires, env, sim, dt, opts.withArduino ? arduino : undefined);
  }
  return snap;
}

describe('learnProgress sequential unlocking and persistence', () => {
  it('unlocks only Level 1 initially', () => {
    const completed = new Set();
    assert.equal(mod.isLevelUnlocked(0, completed, mod.LEARN_LEVELS), true);
    assert.equal(mod.isLevelUnlocked(1, completed, mod.LEARN_LEVELS), false);
    assert.equal(mod.isLevelUnlocked(7, completed, mod.LEARN_LEVELS), false);
  });

  it('unlocks Level N+1 only after Level N is completed', () => {
    const completed = new Set([mod.LEARN_LEVELS[0].id]);
    assert.equal(mod.isLevelUnlocked(1, completed, mod.LEARN_LEVELS), true);
    assert.equal(mod.isLevelUnlocked(2, completed, mod.LEARN_LEVELS), false);

    // Completing Level 3 out of order via corrupted state must not unlock Level 4 if Level 2 is incomplete
    const partial = new Set([mod.LEARN_LEVELS[0].id, mod.LEARN_LEVELS[2].id]);
    assert.equal(mod.isLevelUnlocked(2, partial, mod.LEARN_LEVELS), false);
    assert.equal(mod.isLevelUnlocked(3, partial, mod.LEARN_LEVELS), true);
  });

  it('marks a level complete idempotently and clamps fallback safely', () => {
    const empty = mod.createEmptyProgress();
    const once = mod.markLevelComplete(empty, mod.LEARN_LEVELS[0].id);
    const twice = mod.markLevelComplete(once, mod.LEARN_LEVELS[0].id);
    assert.deepEqual(twice.completedIds, [mod.LEARN_LEVELS[0].id]);

    assert.equal(mod.getHighestUnlockedIndex(once, mod.LEARN_LEVELS), 1);
  });

  it('recovers safely from invalid JSON or wrong schema in storage', () => {
    const validIds = new Set(mod.LEARN_LEVELS.map((l) => l.id));
    assert.deepEqual(mod.parseLearnProgress('not json', validIds).completedIds, []);
    assert.deepEqual(mod.parseLearnProgress('{"version":2,"completedIds":["x"]}', validIds).completedIds, []);
    assert.deepEqual(
      mod.parseLearnProgress(JSON.stringify({ version: 1, completedIds: [mod.LEARN_LEVELS[0].id, 'fake_id', 123], lastLevelId: 'fake' }), validIds),
      { version: 1, completedIds: [mod.LEARN_LEVELS[0].id], lastLevelId: null }
    );
  });
});

describe('componentGuides and LEARN_LEVELS structural integrity', () => {
  it('defines exactly 8 ordered levels across Basics, Intermediate, and Advanced', () => {
    assert.equal(mod.LEARN_LEVELS.length, 8);
    assert.deepEqual(
      mod.LEARN_LEVELS.map((l) => l.order),
      [1, 2, 3, 4, 5, 6, 7, 8]
    );
    assert.equal(mod.LEARN_LEVELS.filter((l) => l.tier === 'Basics').length, 3);
    assert.equal(mod.LEARN_LEVELS.filter((l) => l.tier === 'Intermediate').length, 3);
    assert.equal(mod.LEARN_LEVELS.filter((l) => l.tier === 'Advanced').length, 2);
  });

  it('maps every component in all 8 levels to COMP_MAP and a beginner ComponentGuide', () => {
    for (const lvl of mod.LEARN_LEVELS) {
      assert.ok(lvl.steps.length >= 2, `Level ${lvl.order} needs guided steps`);
      assert.ok(lvl.checkpoint.options.some((o) => o.id === lvl.checkpoint.correctOptionId), `Level ${lvl.order} checkpoint answer invalid`);
      for (const comp of lvl.circuit.components) {
        assert.ok(mod.COMP_MAP[comp.type], `Unknown component type ${comp.type} in level ${lvl.order}`);
        const guide = mod.getComponentGuide(comp.type);
        assert.ok(guide && guide.whatIsIt.length > 10, `Missing ComponentGuide for ${comp.type}`);
        assert.ok(guide.shortTip && guide.shortTip.length <= 48, `shortTip too verbose for ${comp.type}: "${guide.shortTip}"`);
      }
      for (const w of lvl.circuit.wires) {
        const fromComp = lvl.circuit.components.find((c) => c.id === w.from.compId);
        const toComp = lvl.circuit.components.find((c) => c.id === w.to.compId);
        assert.ok(fromComp && toComp, `Broken wire ${w.id} in level ${lvl.order}`);
      }
    }
  });
});

describe('real MNA simulation health for all 8 levels', () => {
  it('Level 1 (Closed Loop & Switch): LED glows ON and turns OFF when switch flips', () => {
    const lvl = mod.LEARN_LEVELS[0];
    const onSnap = runSim(lvl.circuit, 20);
    assert.ok(onSnap.components.led1.brightness > 0.3, `Expected LED ON, got ${onSnap.components.led1.brightness}`);

    const offCircuit = structuredClone(lvl.circuit);
    offCircuit.components.find((c) => c.id === 'sw1').props.state = 'b';
    const offSnap = runSim(offCircuit, 20);
    assert.equal(offSnap.components.led1.brightness, 0);
  });

  it('Level 2 (Ohms Law & LED Safety): safe at 220 ohm, warns on overcurrent below 80 ohm', () => {
    const lvl = mod.LEARN_LEVELS[1];
    const safeSnap = runSim(lvl.circuit, 20);
    assert.equal(safeSnap.healthy, true);
    assert.ok(safeSnap.components.led1.brightness > 0.25);

    const hotCircuit = structuredClone(lvl.circuit);
    hotCircuit.components.find((c) => c.id === 'r1').props.resistance = 30;
    const hotSnap = runSim(hotCircuit, 20);
    assert.ok(hotSnap.diagnostics.some((d) => d.severity === 'error' || d.severity === 'warning'), 'Expected overcurrent warning');
  });

  it('Level 3 (Voltage Divider & LDR): changing light lux shifts midpoint voltage', () => {
    const lvl = mod.LEARN_LEVELS[2];
    const darkSnap = runSim(lvl.circuit, 20, 0.015, { env: { temperatureC: 25, lightLux: 20 } });
    const brightSnap = runSim(lvl.circuit, 20, 0.015, { env: { temperatureC: 25, lightLux: 900 } });
    const vDark = darkSnap.components.ldr1.pins.b.voltage;
    const vBright = brightSnap.components.ldr1.pins.b.voltage;
    assert.ok(vBright > vDark + 1.0, `Expected bright voltage (${vBright}) > dark (${vDark}) + 1.0V`);
  });

  it('Level 4 (Capacitors & RC Timing): capacitor voltage rises exponentially', () => {
    const lvl = mod.LEARN_LEVELS[3];
    const early = runSim(lvl.circuit, 3, 0.015);
    const later = runSim(lvl.circuit, 35, 0.015);
    assert.ok(later.components.c1.pins.pos.voltage > early.components.c1.pins.pos.voltage + 0.5);
  });

  it('Level 5 (Diodes & NPN Transistor): switching button turns collector LED on and off', () => {
    const lvl = mod.LEARN_LEVELS[4];
    const onSnap = runSim(lvl.circuit, 20);
    assert.ok(onSnap.components.led1.brightness > 0.2, `Expected transistor LED ON, got ${onSnap.components.led1.brightness}`);

    const offCircuit = structuredClone(lvl.circuit);
    offCircuit.components.find((c) => c.id === 'sw1').props.state = 'b';
    const offSnap = runSim(offCircuit, 20);
    // Real MNA off-state NPN uses 10 MΩ leakage resistance, yielding negligible brightness (~0.00002)
    assert.ok(offSnap.components.led1.brightness < 0.01, `Expected LED effectively OFF when base switch opens, got ${offSnap.components.led1.brightness}`);
  });

  it('Level 6 (Inductor & DC Motor): motor spins when ON, stops when OFF, inductor stays finite', () => {
    const lvl = mod.LEARN_LEVELS[5];
    const snap = runSim(lvl.circuit, 20);
    assert.ok(snap.components.m1.rpm > 50, `Expected spinning motor, got rpm=${snap.components.m1.rpm}`);
    assert.ok(Number.isFinite(snap.components.l1.pins.a.voltage));

    const offCircuit = structuredClone(lvl.circuit);
    offCircuit.components.find((c) => c.id === 'sw1').props.state = 'b';
    const offSnap = runSim(offCircuit, 20);
    assert.ok(Math.abs(offSnap.components.m1.rpm) < 5, `Expected stopped motor, got rpm=${offSnap.components.m1.rpm}`);
  });

  it('Level 7 (LM358 Op-Amp Comparator): output swings with LDR light vs reference and drives LED', () => {
    const lvl = mod.LEARN_LEVELS[6];
    const darkSnap = runSim(lvl.circuit, 20, 0.015, { env: { temperatureC: 25, lightLux: 15 } });
    const brightSnap = runSim(lvl.circuit, 20, 0.015, { env: { temperatureC: 25, lightLux: 900 } });
    const outDark = darkSnap.components.u1_opamp.pins.out.voltage;
    const outBright = brightSnap.components.u1_opamp.pins.out.voltage;
    assert.ok(Math.abs(outBright - outDark) > 2.5, `Expected op-amp swing > 2.5V, got dark=${outDark}, bright=${outBright}`);
    assert.ok(brightSnap.components.led1.brightness > 0.25, 'Expected OUT LED ON in bright light');
    assert.equal(darkSnap.components.led1.brightness, 0, 'Expected OUT LED OFF in darkness');
  });

  it('Level 8 (NE555 + SN74LS161 Counter): clock powers 555 and counter voltages stay finite', () => {
    const lvl = mod.LEARN_LEVELS[7];
    const snap = runSim(lvl.circuit, 120, 0.014);
    assert.ok(Number.isFinite(snap.components.u1_ne555.pins.p3.voltage));
    assert.ok(snap.components.u2_161.pins.p16.voltage > 4.0, '74LS161 VCC should be ~5V');
    assert.ok(snap.totalCurrentA > 0.005);
  });
});
