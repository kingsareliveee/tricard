import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, before } from 'node:test';
import { build } from 'esbuild';

const CACHE_DIR = path.resolve('node_modules/.cache');
const OUT_FILE = path.join(CACHE_DIR, 'tricard-fixes-test.mjs');

let mod;

function createMemStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
  };
}

before(async () => {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const entry = `
    export { getPinWorldPos, getComponentPins, getBreadboardStripAt, isBreadboardType } from './src/utils/geometry.ts';
    export {
      sanitizeProject,
      parseProjectJson,
      saveCurrentProject,
      loadCurrentProject,
      listSavedProjects,
      saveProjectToLibrary,
      deleteSavedProject,
    } from './src/utils/projectStorage.ts';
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

describe('geometry null-safety and breadboard_170 support', () => {
  it('returns null instead of throwing when getPinWorldPos receives undefined/null', () => {
    assert.equal(mod.getPinWorldPos(undefined, 'a'), null);
    assert.equal(mod.getPinWorldPos(null, 'a'), null);
    assert.deepEqual(mod.getComponentPins(undefined), []);
  });

  it('recognizes breadboard_170 holes in pin lookup and strip hit testing', () => {
    assert.equal(mod.isBreadboardType('breadboard_170'), true);
    const bb170 = { id: 'bb1', type: 'breadboard_170', label: 'BB-170', x: 2, y: 4, rotation: 0, props: {} };
    const pos = mod.getPinWorldPos(bb170, 'a_1');
    assert.deepEqual(pos, [4, 8]);
    const hit = mod.getBreadboardStripAt([bb170], 4, 8);
    assert.ok(hit);
    assert.equal(hit.compId, 'bb1');
    assert.equal(hit.holeId, 'a_1');
  });
});

describe('projectStorage sanitization and CRUD', () => {
  it('drops dangling wires and defaults missing component props', () => {
    const raw = JSON.stringify({
      id: 'p1',
      name: 'Imported',
      components: [
        { id: 'r1', type: 'resistor', label: 'R1', x: 5, y: 5, rotation: 0 },
        { id: 'bad', x: 1, y: 1 },
      ],
      wires: [
        { id: 'w_ok', from: { compId: 'r1', pinId: 'a' }, to: { compId: 'r1', pinId: 'b' }, bends: [] },
        { id: 'w_dangling', from: { compId: 'r1', pinId: 'a' }, to: { compId: 'missing_ic', pinId: 'p1' }, bends: [] },
      ],
    });
    const parsed = mod.parseProjectJson(raw);
    assert.ok(parsed);
    assert.equal(parsed.components.length, 1);
    assert.deepEqual(parsed.components[0].props, {});
    assert.equal(parsed.wires.length, 1);
    assert.equal(parsed.wires[0].id, 'w_ok');
  });

  it('saves, lists, updates, reloads, and deletes projects in storage', () => {
    const store = createMemStorage();
    const p1 = {
      version: 4,
      id: 'proj_a',
      name: 'First',
      components: [{ id: 'r1', type: 'resistor', label: 'R1', x: 2, y: 3, rotation: 0, props: { resistance: 220 } }],
      wires: [],
      annotations: [],
      environment: { temperatureC: 25, lightLux: 100 },
      arduinoCode: '',
      scopeChannels: [],
      updatedAt: 1,
    };
    const p2 = { ...p1, id: 'proj_b', name: 'Second' };

    mod.saveProjectToLibrary(p1, store);
    mod.saveProjectToLibrary(p2, store);
    assert.deepEqual(mod.listSavedProjects(store).map((p) => p.id), ['proj_b', 'proj_a']);
    assert.equal(mod.loadCurrentProject(store).id, 'proj_b');

    // Update existing project id in place without duplicates
    mod.saveProjectToLibrary({ ...p1, name: 'First Updated' }, store);
    const updated = mod.listSavedProjects(store);
    assert.equal(updated.length, 2);
    assert.equal(updated[0].id, 'proj_a');
    assert.equal(updated[0].name, 'First Updated');

    // Delete
    const afterDelete = mod.deleteSavedProject('proj_a', store);
    assert.deepEqual(afterDelete.map((p) => p.id), ['proj_b']);
    assert.deepEqual(mod.listSavedProjects(store).map((p) => p.id), ['proj_b']);
  });
});
