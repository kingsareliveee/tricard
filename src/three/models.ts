import * as THREE from 'three';
import { CircuitComponent, PITCH_3D, SimCompReading } from '../types/circuit';
import { COMP_MAP } from '../data/components';
import {
  BREADBOARD_ROW_Y,
  getBreadboardCols,
  getCachedBreadboardHoles,
  resistorBands,
} from '../utils/geometry';

const P = PITCH_3D;

function makeLabelTexture(
  text: string,
  opts: {
    w?: number;
    h?: number;
    bg?: string;
    fg?: string;
    font?: string;
    align?: CanvasTextAlign;
  } = {}
): THREE.CanvasTexture {
  const w = opts.w ?? 256;
  const h = opts.h ?? 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  if (opts.bg && opts.bg !== 'transparent') {
    ctx.fillStyle = opts.bg;
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.clearRect(0, 0, w, h);
  }
  ctx.fillStyle = opts.fg ?? '#f0f0f5';
  ctx.font = opts.font ?? '600 38px "JetBrains Mono", monospace';
  ctx.textAlign = opts.align ?? 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeBreadboardTopTexture(cols: number, bodyHex: string): THREE.CanvasTexture {
  const cw = cols === 63 ? 1680 : 900;
  const ch = 540;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bodyHex;
  ctx.fillRect(0, 0, cw, ch);

  const wGrid = cols + 3;
  const hGrid = 20;
  const sx = cw / wGrid;
  const sy = ch / hGrid;

  const isDark = bodyHex === '#22252e';
  const labelColor = isDark ? '#9ca3af' : '#4a4a52';

  // Power rail stripes
  const drawRailLine = (yGrid: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    if (cols === 63) {
      ctx.beginPath();
      ctx.moveTo(2 * sx, yGrid * sy);
      ctx.lineTo(31 * sx, yGrid * sy);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(35 * sx, yGrid * sy);
      ctx.lineTo(64 * sx, yGrid * sy);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(2 * sx, yGrid * sy);
      ctx.lineTo(31 * sx, yGrid * sy);
      ctx.stroke();
    }
  };
  drawRailLine(0.42, '#dc2626');
  drawRailLine(2.62, '#2563eb');
  drawRailLine(16.4, '#dc2626');
  drawRailLine(18.6, '#2563eb');

  // +/- symbols
  ctx.font = '700 22px "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#dc2626';
  ctx.fillText('+', 1.0 * sx, 1.0 * sy);
  ctx.fillText('+', 1.0 * sx, 17.0 * sy);
  ctx.fillStyle = '#2563eb';
  ctx.fillText('−', 1.0 * sx, 2.0 * sy);
  ctx.fillText('−', 1.0 * sx, 18.0 * sy);

  // Row letters a-e, f-j
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.fillStyle = labelColor;
  for (const r of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']) {
    const yy = BREADBOARD_ROW_Y[r] * sy;
    ctx.fillText(r, 1.0 * sx, yy);
    ctx.fillText(r, (cols + 2.0) * sx, yy);
  }

  // Column numbers
  ctx.font = '600 14px "JetBrains Mono", monospace';
  for (let c = 1; c <= cols; c++) {
    if (c === 1 || c % 5 === 0) {
      ctx.fillText(String(c), (c + 1) * sx, 3.22 * sy);
      ctx.fillText(String(c), (c + 1) * sx, 15.82 * sy);
    }
  }

  // Slight central ravine shading
  ctx.fillStyle = isDark ? 'rgba(0,0,0,0.35)' : 'rgba(130,126,115,0.2)';
  ctx.fillRect(1.3 * sx, 8.7 * sy, (cols + 0.4) * sx, 1.6 * sy);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

const metalMat = new THREE.MeshStandardMaterial({
  color: 0xd4d7de,
  metalness: 0.88,
  roughness: 0.24,
});
metalMat.userData = { shared: true };

const darkPlasticMat = new THREE.MeshStandardMaterial({
  color: 0x1b1d24,
  metalness: 0.08,
  roughness: 0.56,
});
darkPlasticMat.userData = { shared: true };

const copperMat = new THREE.MeshStandardMaterial({
  color: 0xd98a5f,
  metalness: 0.82,
  roughness: 0.28,
});
copperMat.userData = { shared: true };

function createPinLeg(x: number, z: number, height = 0.22): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, height, 8), metalMat);
  m.position.set(x * P, height / 2 - 0.04, z * P);
  m.castShadow = true;
  return m;
}

export interface BuiltModel3D {
  group: THREE.Group;
  update?: (reading: SimCompReading | undefined, comp: CircuitComponent, time: number) => void;
}

export function buildComponent3D(comp: CircuitComponent): BuiltModel3D {
  const group = new THREE.Group();
  group.userData.compId = comp.id;

  const setMeta = (obj: THREE.Object3D) => {
    obj.userData.compId = comp.id;
    obj.traverse((ch) => {
      ch.userData.compId = comp.id;
    });
  };

  // ==================== BREADBOARDS ====================
  if (comp.type.startsWith('breadboard_')) {
    const cols = getBreadboardCols(comp.type);
    const bodyW = (cols + 3) * P;
    const bodyD = comp.type === 'breadboard_170' ? 18 * P : 20 * P;
    const bodyH = 0.28;
    const bodyHex = String(comp.props.color ?? '#f2f0ea');

    const topTex = makeBreadboardTopTexture(cols, bodyHex);
    const sideMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.62, metalness: 0.02 });
    const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.58, metalness: 0.02 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyD), [
      sideMat, sideMat, topMat, sideMat, sideMat, sideMat,
    ]);
    body.position.set(bodyW / 2, -bodyH / 2, bodyD / 2);
    body.receiveShadow = true;
    body.castShadow = true;
    group.add(body);

    // Individual recessed holes via InstancedMesh (ultra fast)
    const holes = getCachedBreadboardHoles(comp.type);
    const holeGeo = new THREE.BoxGeometry(0.105, 0.018, 0.105);
    const holeMat = new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.92, metalness: 0.15 });
    const inst = new THREE.InstancedMesh(holeGeo, holeMat, holes.length);
    const clipGeo = new THREE.BoxGeometry(0.055, 0.012, 0.028);
    const clipInst = new THREE.InstancedMesh(clipGeo, metalMat, holes.length);

    const dummy = new THREE.Object3D();
    holes.forEach((h, i) => {
      dummy.position.set(h.dx * P, -0.002, h.dy * P);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(h.dx * P, -0.006, h.dy * P);
      dummy.updateMatrix();
      clipInst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    clipInst.instanceMatrix.needsUpdate = true;
    group.add(inst, clipInst);

    setMeta(group);
    return { group };
  }

  // ==================== BENCH PSU ====================
  if (comp.type === 'bench_psu') {
    const w = 7 * P, d = 5 * P, h = 0.62;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color: 0x262934, roughness: 0.48, metalness: 0.35 })
    );
    body.position.set(w / 2, h / 2, d / 2);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const vCanvas = document.createElement('canvas');
    vCanvas.width = 256; vCanvas.height = 128;
    const vTex = new THREE.CanvasTexture(vCanvas);
    vTex.colorSpace = THREE.SRGBColorSpace;
    const lcd = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.42),
      new THREE.MeshStandardMaterial({ map: vTex, emissiveMap: vTex, emissive: 0xffffff, emissiveIntensity: 0.85, roughness: 0.25 })
    );
    lcd.rotation.x = -Math.PI / 2;
    lcd.position.set(0.5, h + 0.004, 0.62);
    group.add(lcd);

    const lbl = new THREE.Mesh(
      new THREE.PlaneGeometry(0.65, 0.2),
      new THREE.MeshBasicMaterial({ map: makeLabelTexture('BENCH PSU', { bg: 'transparent', fg: '#9ca3af', font: '600 32px Inter' }), transparent: true })
    );
    lbl.rotation.x = -Math.PI / 2;
    lbl.position.set(1.32, h + 0.005, 0.48);
    group.add(lbl);

    // Rotary knobs
    for (const kx of [1.14, 1.48]) {
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.13, 20), new THREE.MeshStandardMaterial({ color: 0x3b3f4f, roughness: 0.35, metalness: 0.5 }));
      knob.position.set(kx, h + 0.065, 0.8);
      knob.castShadow = true;
      group.add(knob);
    }

    // Power LED
    const pLedMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.4 });
    const pLed = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 14), pLedMat);
    pLed.position.set(0.32, h + 0.02, 1.05);
    group.add(pLed);

    // Binding posts matching pin pos (4,5) and neg (2,5)
    const postPos = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.18, 16), new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 }));
    postPos.position.set(4 * P, 0.12, 5 * P);
    const postNeg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.18, 16), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4 }));
    postNeg.position.set(2 * P, 0.12, 5 * P);
    group.add(postPos, postNeg);

    // Skip dynamic canvas redraw if V and mA haven't changed (saves GPU texture upload every frame)
    let lastKey = '';
    const drawLcd = (v: number, ma: number, on: boolean) => {
      const key = `${v.toFixed(1)}_${Math.round(ma)}_${on ? 1 : 0}`;
      if (key === lastKey) return;
      lastKey = key;
      const ctx = vCanvas.getContext('2d')!;
      ctx.fillStyle = '#090b0e';
      ctx.fillRect(0, 0, 256, 128);
      ctx.strokeStyle = '#333848';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 252, 124);
      ctx.font = '700 44px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillStyle = on ? '#ff4d5e' : '#3d2226';
      ctx.fillText(`${v.toFixed(1)}V`, 236, 52);
      ctx.fillStyle = on ? '#4ade80' : '#1e3526';
      ctx.fillText(`${Math.round(ma)}mA`, 236, 104);
      vTex.needsUpdate = true;
      pLedMat.emissiveIntensity = on ? 1.5 : 0;
    };
    drawLcd(Number(comp.props.voltage ?? 5), 0, comp.props.enabled !== false);

    setMeta(group);
    return {
      group,
      update: (r, c) => {
        const on = c.props.enabled !== false;
        const v = on ? Number(c.props.voltage ?? 5) : 0;
        drawLcd(v, Math.abs((r?.current ?? 0) * 1000), on);
      },
    };
  }

  // ==================== BATTERY PACK / 9V / COIN CELL ====================
  if (comp.type === 'battery_pack' || comp.type === 'battery_9v' || comp.type === 'coin_cell') {
    const is9v = comp.type === 'battery_9v';
    const isCoin = comp.type === 'coin_cell';
    if (isCoin) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 28), metalMat);
      disc.position.set(1 * P, 0.06, 1 * P);
      disc.castShadow = true;
      group.add(disc);
      group.add(createPinLeg(0, 1, 0.08), createPinLeg(2, 1, 0.08));
    } else if (is9v) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(4 * P, 0.45, 5 * P), new THREE.MeshStandardMaterial({ color: 0x1e222b, roughness: 0.4, metalness: 0.35 }));
      b.position.set(2 * P, 0.225, 2.5 * P);
      b.castShadow = true;
      const top = new THREE.Mesh(new THREE.BoxGeometry(4 * P, 0.46, 1.4 * P), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.5 }));
      top.position.set(2 * P, 0.225, 0.7 * P);
      group.add(b, top, createPinLeg(1, 0, 0.14), createPinLeg(3, 0, 0.14));
    } else {
      const box = new THREE.Mesh(new THREE.BoxGeometry(6 * P, 0.38, 4 * P), darkPlasticMat);
      box.position.set(3 * P, 0.19, 2 * P);
      box.castShadow = true;
      group.add(box);
      for (let i = 0; i < 3; i++) {
        const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.25, 16), new THREE.MeshStandardMaterial({ color: i % 2 ? 0x1f2937 : 0xd97706, roughness: 0.32, metalness: 0.4 }));
        cell.rotation.z = Math.PI / 2;
        cell.position.set(3 * P, 0.28, (0.7 + i * 1.25) * P);
        group.add(cell);
      }
      group.add(createPinLeg(6, 1, 0.14), createPinLeg(6, 3, 0.14));
    }
    setMeta(group);
    return { group };
  }

  // ==================== RESISTOR ====================
  if (comp.type === 'resistor') {
    const rVal = Number(comp.props.resistance ?? 1000);
    const [b1, b2, b3, b4] = resistorBands(rVal);
    // Horizontal bent axial leads from (0,0) to (4,0)
    group.add(createPinLeg(0, 0, 0.18), createPinLeg(4, 0, 0.18));
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 4 * P, 8), metalMat);
    wire.rotation.z = Math.PI / 2;
    wire.position.set(2 * P, 0.15, 0);
    group.add(wire);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe3c38a, roughness: 0.45, metalness: 0.05 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.56, 18), bodyMat);
    body.rotation.z = Math.PI / 2;
    body.position.set(2 * P, 0.15, 0);
    body.castShadow = true;
    group.add(body);
    // End caps
    for (const ex of [-0.26, 0.26]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 14), bodyMat);
      cap.scale.set(0.65, 1, 1);
      cap.position.set(2 * P + ex, 0.15, 0);
      group.add(cap);
    }
    // 4 color bands
    const bandXs = [-0.18, -0.07, 0.04, 0.18];
    [b1, b2, b3, b4].forEach((hex, idx) => {
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.081, 0.081, 0.055, 18),
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.35 })
      );
      band.rotation.z = Math.PI / 2;
      band.position.set(2 * P + bandXs[idx], 0.15, 0);
      group.add(band);
    });

    setMeta(group);
    return {
      group,
      update: (r, c, t) => {
        const rating = Math.max(0.05, Number(c.props.powerRating ?? 0.25));
        const heat = Math.min(1, (r?.power ?? 0) / rating);
        if (r?.burned) {
          bodyMat.color.setHex(0x2f2924);
          bodyMat.emissive.setHex(0xef4444);
          bodyMat.emissiveIntensity = 0.25 + Math.sin(t * 9) * 0.15;
        } else if (heat > 0.5) {
          bodyMat.color.setHex(0xe3c38a);
          bodyMat.emissive.setHex(0xf97316);
          bodyMat.emissiveIntensity = (heat - 0.5) * 1.4;
        } else {
          bodyMat.color.setHex(0xe3c38a);
          bodyMat.emissive.setHex(0x000000);
          bodyMat.emissiveIntensity = 0;
        }
      },
    };
  }

  // ==================== POTENTIOMETER ====================
  if (comp.type === 'potentiometer') {
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(2.5 * P, 0.36, 2.5 * P),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.38, metalness: 0.1 })
    );
    housing.position.set(1 * P, 0.24, 1.4 * P);
    housing.castShadow = true;
    group.add(housing);
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 22), new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.3 }));
    dial.position.set(1 * P, 0.44, 1.4 * P);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.05), darkPlasticMat);
    slot.position.set(0, 0.045, 0);
    dial.add(slot);
    group.add(dial);
    group.add(createPinLeg(0, 2, 0.18), createPinLeg(1, 2, 0.18), createPinLeg(2, 2, 0.18));
    setMeta(group);
    return {
      group,
      update: (_r, c) => {
        const pos = Number(c.props.position ?? 0.5);
        dial.rotation.y = (pos - 0.5) * Math.PI * 1.5;
      },
    };
  }

  // ==================== CAPACITORS ====================
  if (comp.type === 'cap_ceramic') {
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.11, 24),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35 })
    );
    disc.rotation.x = Math.PI / 2;
    disc.position.set(1 * P, 0.32, 1 * P);
    disc.castShadow = true;
    group.add(disc);
    const code = String(comp.props.code ?? '105');
    const lbl = new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 0.18),
      new THREE.MeshBasicMaterial({ map: makeLabelTexture(code, { bg: 'transparent', fg: '#1f1608', font: '700 72px Inter' }), transparent: true })
    );
    lbl.position.set(1 * P, 0.32, 1 * P + 0.06);
    group.add(lbl);
    group.add(createPinLeg(0, 1, 0.24), createPinLeg(2, 1, 0.24));
    setMeta(group);
    return { group };
  }

  if (comp.type === 'cap_electro') {
    const can = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.56, 26),
      new THREE.MeshStandardMaterial({ color: 0x1e2436, roughness: 0.32, metalness: 0.35 })
    );
    can.position.set(1 * P, 0.34, 1 * P);
    can.castShadow = true;
    group.add(can);
    const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.02, 24), metalMat);
    topCap.position.set(1 * P, 0.625, 1 * P);
    group.add(topCap);
    // Polarity stripe
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.54, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4 })
    );
    stripe.position.set(1 * P + 0.19, 0.34, 1 * P);
    group.add(stripe);
    // Live 3D charge indicator sleeve (grows with stored voltage)
    const chargeMat = new THREE.MeshBasicMaterial({
      color: 0xb78aff,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const chargeRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.268, 0.268, 0.5, 24, 1, true),
      chargeMat
    );
    chargeRing.position.set(1 * P, 0.08, 1 * P);
    chargeRing.scale.y = 0.01;
    chargeRing.visible = false;
    group.add(chargeRing);
    group.add(createPinLeg(0, 1, 0.16), createPinLeg(2, 1, 0.16));
    setMeta(group);
    return {
      group,
      update: (r) => {
        const v = Math.abs(r?.voltageDrop ?? 0);
        const frac = Math.min(1, v / 5.0);
        chargeRing.visible = frac > 0.03;
        chargeRing.scale.y = Math.max(0.04, frac);
        chargeRing.position.y = 0.08 + frac * 0.25;
        chargeMat.opacity = 0.16 + frac * 0.36;
      },
    };
  }

  // ==================== LED ====================
  if (comp.type === 'led') {
    const hex = String(comp.props.color ?? '#22c55e');
    const col = new THREE.Color(hex);
    // Avoid `transmission` (which triggers an expensive extra full-scene WebGL render pass per frame).
    // Standard glossy transparent material gives identical look at 4x higher FPS.
    const domeMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.12,
      roughness: 0.16,
      metalness: 0.08,
      transparent: true,
      opacity: 0.88,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.22, 20), domeMat);
    base.position.set(0.5 * P, 0.24, 1 * P);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 16), domeMat);
    dome.position.set(0.5 * P, 0.35, 1 * P);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.04, 20), domeMat);
    rim.position.set(0.5 * P, 0.13, 1 * P);
    dome.castShadow = true;
    const halo = new THREE.PointLight(col, 0, 2.2, 2);
    halo.position.set(0.5 * P, 0.48, 1 * P);
    const warnMat = new THREE.MeshBasicMaterial({
      color: 0xf87171,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const warnRing = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 24), warnMat);
    warnRing.rotation.x = -Math.PI / 2;
    warnRing.position.set(0.5 * P, 0.06, 1 * P);
    warnRing.visible = false;
    group.add(base, dome, rim, halo, warnRing, createPinLeg(0, 1, 0.16), createPinLeg(1, 1, 0.16));
    setMeta(group);
    return {
      group,
      update: (r, c, t) => {
        const b = r?.brightness ?? 0;
        const color = new THREE.Color(String(c.props.color ?? '#22c55e'));
        const maxMa = Number(c.props.maxCurrentMa ?? 25);
        const over = Boolean(r?.burned || r?.warning || Math.abs((r?.current ?? 0) * 1000) > maxMa);
        domeMat.color.copy(r?.burned ? new THREE.Color(0x2a2626) : color);
        domeMat.emissive.copy(over ? new THREE.Color(0xef4444) : color);
        domeMat.emissiveIntensity = r?.burned
          ? 0.45 + Math.sin(t * 12) * 0.25
          : over
          ? 1.6 + Math.sin(t * 12) * 0.9
          : 0.12 + b * 2.4;
        halo.color.copy(over ? new THREE.Color(0xef4444) : color);
        halo.intensity = r?.burned ? 0.6 : b * 2.6;
        warnRing.visible = over;
        if (over) {
          const pulse = 1 + Math.sin(t * 10) * 0.18;
          warnRing.scale.set(pulse, pulse, 1);
          warnMat.opacity = 0.55 + Math.sin(t * 10) * 0.25;
        }
      },
    };
  }

  // ==================== INDUCTOR (COPPER WIRE-WOUND COIL) ====================
  if (comp.type === 'inductor') {
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.56, 18),
      new THREE.MeshStandardMaterial({ color: 0x262934, roughness: 0.62, metalness: 0.35 })
    );
    core.rotation.z = Math.PI / 2;
    core.position.set(1.5 * P, 0.18, 0);
    core.castShadow = true;

    const coilPts: THREE.Vector3[] = [];
    const turns = 7;
    const samples = 84;
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const angle = u * turns * Math.PI * 2;
      coilPts.push(
        new THREE.Vector3(
          1.5 * P + (u - 0.5) * 0.5,
          0.18 + Math.sin(angle) * 0.115,
          Math.cos(angle) * 0.115
        )
      );
    }
    const coilGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 72, 0.022, 8, false);
    const coilMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0x38bdf8,
      emissiveIntensity: 0,
      roughness: 0.26,
      metalness: 0.85,
    });
    const coil = new THREE.Mesh(coilGeo, coilMat);
    coil.castShadow = true;

    const fieldMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const fieldRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.012, 8, 32), fieldMat);
    fieldRing.rotation.y = Math.PI / 2;
    fieldRing.position.set(1.5 * P, 0.18, 0);
    fieldRing.visible = false;

    const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 3 * P, 8), metalMat);
    lead.rotation.z = Math.PI / 2;
    lead.position.set(1.5 * P, 0.18, 0);

    group.add(core, coil, fieldRing, lead, createPinLeg(0, 0, 0.18), createPinLeg(3, 0, 0.18));
    setMeta(group);
    return {
      group,
      update: (r, c, t) => {
        const dcr = Math.max(0.1, Number(c.props.dcr ?? 2.5));
        const vDiff = r?.pins?.a && r?.pins?.b ? Math.abs(r.pins.a.voltage - r.pins.b.voltage) : 0;
        const iAbs = r?.current !== undefined ? Math.abs(r.current) : vDiff / dcr;
        const active = iAbs > 0.005;
        fieldRing.visible = active;
        if (active) {
          const strength = Math.min(1, iAbs / 0.25);
          coilMat.emissiveIntensity = 0.08 + strength * 0.35;
          fieldMat.opacity = 0.18 + strength * 0.38;
          const s = 0.92 + Math.sin(t * 4) * 0.12 * strength;
          fieldRing.scale.set(s, s, 1);
        } else {
          coilMat.emissiveIntensity = 0;
        }
      },
    };
  }

  // ==================== DIODE ====================
  if (comp.type === 'diode') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.42, 16), new THREE.MeshStandardMaterial({ color: 0x16181f, roughness: 0.3 }));
    body.rotation.z = Math.PI / 2;
    body.position.set(1.5 * P, 0.14, 0);
    body.castShadow = true;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.06, 16), metalMat);
    band.rotation.z = Math.PI / 2;
    band.position.set(1.5 * P + 0.14, 0.14, 0);
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 3 * P, 8), metalMat);
    wire.rotation.z = Math.PI / 2;
    wire.position.set(1.5 * P, 0.14, 0);
    group.add(body, band, wire, createPinLeg(0, 0, 0.16), createPinLeg(3, 0, 0.16));
    setMeta(group);
    return { group };
  }

  // ==================== TRANSISTORS & REGULATORS ====================
  if (comp.type === 'npn' || comp.type === 'nmos' || comp.type === 'reg_7805' || comp.type === 'reg_ams1117') {
    const isTO220 = comp.type === 'reg_7805' || comp.type === 'nmos';
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(isTO220 ? 0.56 : 0.32, isTO220 ? 0.48 : 0.28, 0.22),
      darkPlasticMat
    );
    body.position.set(1 * P, isTO220 ? 0.34 : 0.25, 1 * P);
    body.castShadow = true;
    group.add(body);
    if (isTO220) {
      const tab = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.04), metalMat);
      tab.position.set(1 * P, 0.58, 1 * P - 0.11);
      group.add(tab);
    }
    group.add(createPinLeg(0, 1, 0.18), createPinLeg(1, 1, 0.18), createPinLeg(2, 1, 0.18));
    setMeta(group);
    return { group };
  }

  // ==================== DIP ICs (NE555, SN74LS161, LM324, uA741, TL072, LM358, LM339, 74HC*, L293D) ====================
  if (['ne555', 'sn74ls161', 'lm358', 'lm324', 'ua741', 'tl071', 'tl072', 'tl074', 'ne5532', 'op07', 'mcp6002', 'lm301', 'lm833', 'lm339', 'lm311', 'lm393', 'lm386', 'logic_nand', 'logic_not', 'l293d'].includes(comp.type)) {
    const defIC = COMP_MAP[comp.type];
    const cols = Math.max(4, defIC?.width ?? 4);
    const w = (cols - 0.3) * P;
    const d = 2.6 * P;
    const h = 0.22;

    const chipBody = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), darkPlasticMat);
    chipBody.position.set(((cols - 1) / 2) * P, 0.21, 1.5 * P);
    chipBody.castShadow = true;
    chipBody.receiveShadow = true;
    group.add(chipBody);

    // Laser-etched top label
    const txt = defIC?.shortName ?? comp.type.toUpperCase();
    const lbl = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.88, d * 0.62),
      new THREE.MeshBasicMaterial({
        map: makeLabelTexture(txt, { w: 256, h: 96, bg: 'transparent', fg: '#e5e7eb', font: `600 ${cols >= 7 ? 38 : 44}px "JetBrains Mono", monospace` }),
        transparent: true,
      })
    );
    lbl.rotation.x = -Math.PI / 2;
    lbl.position.set(((cols - 1) / 2) * P, 0.325, 1.5 * P);
    group.add(lbl);

    // Pin 1 dimple
    const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 14), new THREE.MeshStandardMaterial({ color: 0x6b7280 }));
    dot.position.set(0.15 * P, 0.322, 2.4 * P);
    group.add(dot);

    // Real bent DIP pins descending straight into breadboard holes e & f!
    for (let i = 0; i < cols; i++) {
      group.add(createPinLeg(i, 0, 0.22));
      group.add(createPinLeg(i, 3, 0.22));
    }

    setMeta(group);
    return { group };
  }

  // ==================== PUSH BUTTON ====================
  if (comp.type === 'push_button') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.3 * P, 0.16, 2.3 * P), darkPlasticMat);
    base.position.set(1 * P, 0.11, 1 * P);
    const capPlate = new THREE.Mesh(new THREE.BoxGeometry(2.35 * P, 0.03, 2.35 * P), metalMat);
    capPlate.position.set(1 * P, 0.2, 1 * P);
    const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.16, 20), darkPlasticMat);
    plunger.position.set(1 * P, 0.27, 1 * P);
    plunger.castShadow = true;
    group.add(base, capPlate, plunger);
    group.add(createPinLeg(0, 0, 0.12), createPinLeg(2, 0, 0.12), createPinLeg(0, 2, 0.12), createPinLeg(2, 2, 0.12));
    setMeta(group);
    return {
      group,
      update: (_r, c) => {
        const p = Boolean(c.runtime?.pressed ?? c.props.pressed);
        plunger.position.y = p ? 0.21 : 0.27;
      },
    };
  }

  // ==================== SLIDE SWITCH ====================
  if (comp.type === 'slide_switch') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.8 * P, 0.22, 1.3 * P), metalMat);
    body.position.set(1 * P, 0.15, 1 * P);
    body.castShadow = true;
    const slot = new THREE.Mesh(new THREE.BoxGeometry(1.8 * P, 0.04, 0.55 * P), darkPlasticMat);
    slot.position.set(1 * P, 0.265, 1 * P);
    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.55 * P, 0.16, 0.45 * P), darkPlasticMat);
    knob.position.set(0.65 * P, 0.34, 1 * P);
    group.add(body, slot, knob, createPinLeg(0, 1, 0.12), createPinLeg(1, 1, 0.12), createPinLeg(2, 1, 0.12));
    setMeta(group);
    return {
      group,
      update: (_r, c) => {
        knob.position.x = c.props.state === 'b' ? 1.35 * P : 0.65 * P;
      },
    };
  }

  // ==================== ARDUINO UNO R3 ====================
  if (comp.type === 'arduino_uno') {
    const w = 12 * P, d = 9 * P;
    const pcb = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.12, d),
      new THREE.MeshStandardMaterial({ color: 0x0e6b74, roughness: 0.42, metalness: 0.12 })
    );
    pcb.position.set(w / 2, 0.08, d / 2);
    pcb.castShadow = true;
    pcb.receiveShadow = true;
    group.add(pcb);

    // Silver USB port
    const usb = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.44, 0.62), metalMat);
    usb.position.set(0.18, 0.34, 0.65);
    usb.castShadow = true;
    // Barrel jack
    const jack = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.4, 0.48), darkPlasticMat);
    jack.position.set(0.18, 0.32, 1.85);
    // ATmega328P DIP-28
    const mcu = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.16, 0.36), darkPlasticMat);
    mcu.position.set(1.9, 0.2, 1.55);
    // Headers
    const hdrTop = new THREE.Mesh(new THREE.BoxGeometry(8.2 * P, 0.22, 0.2), darkPlasticMat);
    hdrTop.position.set(7.5 * P, 0.22, 0.12);
    const hdrBot = new THREE.Mesh(new THREE.BoxGeometry(9.2 * P, 0.22, 0.2), darkPlasticMat);
    hdrBot.position.set(7.0 * P, 0.22, 8.0 * P);
    // Label
    const lbl = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.42),
      new THREE.MeshBasicMaterial({ map: makeLabelTexture('UNO R3', { bg: 'transparent', fg: '#f8fafc', font: '700 58px Inter' }), transparent: true })
    );
    lbl.rotation.x = -Math.PI / 2;
    lbl.position.set(1.6, 0.145, 0.62);
    // Built-in L LED
    const lMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.1 });
    const lLed = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.08), lMat);
    lLed.position.set(1.4, 0.15, 0.36);

    group.add(usb, jack, mcu, hdrTop, hdrBot, lbl, lLed);
    setMeta(group);
    return {
      group,
      update: (r) => {
        const d13 = r?.pins?.D13?.voltage ?? 0;
        lMat.emissiveIntensity = d13 > 2.2 ? 2.2 : 0.08;
      },
    };
  }

  // ==================== DC MOTOR ====================
  if (comp.type === 'dc_motor') {
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.85, 28), metalMat);
    can.rotation.z = Math.PI / 2;
    can.position.set(1.5 * P, 0.46, 2 * P);
    can.castShadow = true;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.16, 28), darkPlasticMat);
    cap.rotation.z = Math.PI / 2;
    cap.position.set(1.5 * P - 0.42, 0.46, 2 * P);
    const shaftGroup = new THREE.Group();
    shaftGroup.position.set(1.5 * P + 0.56, 0.46, 2 * P);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.36, 16), copperMat);
    shaft.rotation.z = Math.PI / 2;
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.48, 0.12), new THREE.MeshStandardMaterial({ color: 0xb78aff, roughness: 0.3 }));
    flag.position.x = 0.16;
    shaftGroup.add(shaft, flag);
    group.add(can, cap, shaftGroup, createPinLeg(0, 2, 0.25), createPinLeg(3, 2, 0.25));
    setMeta(group);
    return {
      group,
      update: (r) => {
        const rpm = r?.rpm ?? 0;
        shaftGroup.rotation.x += rpm * 0.002;
      },
    };
  }

  // ==================== SERVO ====================
  if (comp.type === 'servo') {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(3.2 * P, 0.55, 1.8 * P),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35, transparent: true, opacity: 0.9 })
    );
    body.position.set(1.5 * P, 0.28, 1.2 * P);
    body.castShadow = true;
    const hornGroup = new THREE.Group();
    hornGroup.position.set(2.3 * P, 0.6, 1.2 * P);
    const horn = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.14), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }));
    horn.position.x = 0.28;
    hornGroup.add(horn);
    group.add(body, hornGroup, createPinLeg(0, 2, 0.12), createPinLeg(1, 2, 0.12), createPinLeg(2, 2, 0.12));
    setMeta(group);
    return {
      group,
      update: (r) => {
        const ang = ((r?.angle ?? 90) - 90) * (Math.PI / 180);
        hornGroup.rotation.y = ang;
      },
    };
  }

  // ==================== GENERIC FALLBACK (CLOCK/SIG/BUZZER/LDR/NTC/SR04/ESP32/WHEEL/7SEG) ====================
  if (comp.type === 'buzzer') {
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.32, 24), darkPlasticMat);
    can.position.set(1 * P, 0.22, 1 * P);
    can.castShadow = true;
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 16), metalMat);
    hole.position.set(1 * P, 0.385, 1 * P);
    group.add(can, hole, createPinLeg(0, 1, 0.16), createPinLeg(2, 1, 0.16));
    setMeta(group);
    return { group };
  }

  if (comp.type === 'hcsr04') {
    const pcb = new THREE.Mesh(new THREE.BoxGeometry(5.5 * P, 0.09, 2.5 * P), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.4 }));
    pcb.position.set(2.5 * P, 0.35, 1.4 * P);
    for (const tx of [1.1 * P, 3.9 * P]) {
      const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.36, 24), metalMat);
      eye.position.set(tx, 0.56, 1.4 * P);
      eye.castShadow = true;
      group.add(eye);
    }
    group.add(pcb, createPinLeg(1, 3, 0.26), createPinLeg(2, 3, 0.26), createPinLeg(3, 3, 0.26), createPinLeg(4, 3, 0.26));
    setMeta(group);
    return { group };
  }

  if (comp.type === 'ldr' || comp.type === 'thermistor') {
    const col = comp.type === 'ldr' ? 0xc2410c : 0x2563eb;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 20), new THREE.MeshStandardMaterial({ color: col, roughness: 0.35 }));
    head.rotation.x = Math.PI / 2;
    head.position.set(1 * P, 0.28, 1 * P);
    group.add(head, createPinLeg(0, 1, 0.22), createPinLeg(2, 1, 0.22));
    setMeta(group);
    return { group };
  }

  if (comp.type === 'seven_seg') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(3.4 * P, 0.36, 3.2 * P), darkPlasticMat);
    box.position.set(1.5 * P, 0.24, 1.5 * P);
    box.castShadow = true;
    group.add(box);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.06), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.2 }));
    bar.position.set(1.5 * P, 0.43, 1.5 * P);
    group.add(bar);
    setMeta(group);
    return { group };
  }

  if (comp.type === 'clock_gen' || comp.type === 'signal_gen') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(5 * P, 0.44, 3 * P), new THREE.MeshStandardMaterial({ color: 0x232632, roughness: 0.45 }));
    box.position.set(2.5 * P, 0.22, 1.5 * P);
    box.castShadow = true;
    const lbl = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.32),
      new THREE.MeshBasicMaterial({ map: makeLabelTexture(comp.type === 'clock_gen' ? 'CLK GEN' : 'SIG GEN', { bg: '#090b0f', fg: '#b78aff', font: '600 44px "JetBrains Mono"' }) })
    );
    lbl.rotation.x = -Math.PI / 2;
    lbl.position.set(2.3 * P, 0.445, 1.5 * P);
    group.add(box, lbl, createPinLeg(4, 1, 0.14), createPinLeg(4, 2, 0.14));
    setMeta(group);
    return { group };
  }

  if (comp.type === 'esp32') {
    const pcb = new THREE.Mesh(new THREE.BoxGeometry(5.2 * P, 0.1, 9.2 * P), darkPlasticMat);
    pcb.position.set(2.5 * P, 0.16, 4.5 * P);
    pcb.castShadow = true;
    const rf = new THREE.Mesh(new THREE.BoxGeometry(3.2 * P, 0.14, 3.6 * P), metalMat);
    rf.position.set(2.5 * P, 0.28, 2.2 * P);
    group.add(pcb, rf);
    setMeta(group);
    return { group };
  }

  if (comp.type === 'chassis_wheel') {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.42, 32), darkPlasticMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(1.5 * P, 0.65, 2 * P);
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.44, 20), new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.35 }));
    rim.rotation.z = Math.PI / 2;
    rim.position.set(1.5 * P, 0.65, 2 * P);
    group.add(tire, rim);
    setMeta(group);
    return { group };
  }

  // ==================== EXTENDED REALISTIC 3D HARDWARE (ALL 186 PARTS) ====================
  const def = COMP_MAP[comp.type];
  const wU = Math.max(2, def?.width ?? 3);
  const hU = Math.max(2, def?.height ?? 3);
  const bw = wU * P;
  const bd = hU * P;

  // Color & style per hardware family
  let bodyCol = 0x252a38;
  let bodyH = 0.22;
  let accentCol = 0xb78aff;
  let isBoard = false;
  let isDisplay = false;

  if (def?.category === 'Microcontrollers') {
    isBoard = true;
    bodyH = 0.14;
    if (comp.type.startsWith('rpi')) { bodyCol = 0x15803d; accentCol = 0xf8fafc; }
    else if (comp.type.startsWith('stm32') || comp.type.startsWith('pico')) { bodyCol = 0x1e3a8a; accentCol = 0x93c5fd; }
    else if (comp.type.startsWith('esp') || comp.type === 'd1mini') { bodyCol = 0x181a24; accentCol = 0xd4d7de; }
    else if (comp.type === 'microbit') { bodyCol = 0x1c1d24; accentCol = 0xef4444; }
    else { bodyCol = 0x0e6b74; accentCol = 0x5eead4; } // Arduino family teal
  } else if (def?.category === 'Displays') {
    isDisplay = true;
    bodyCol = comp.type === 'lcd1602' ? 0x166534 : 0x161922;
    bodyH = 0.24;
    accentCol = comp.type === 'oled_1306' ? 0x38bdf8 : comp.type === 'matrix8x8' || comp.type === 'seg7_4' ? 0xef4444 : 0x4ade80;
  } else if (def?.category === 'Drivers') {
    bodyCol = comp.type === 'l298n' ? 0x991b1b : 0x1d4ed8;
    bodyH = 0.28;
  } else if (def?.category === 'Sensor') {
    bodyCol = 0x1e3a8a;
    bodyH = 0.22;
  } else if (def?.category === 'Power') {
    bodyCol = 0x262934;
    bodyH = 0.34;
  } else if (comp.type === 'relay') {
    bodyCol = 0x1d4ed8;
    bodyH = 0.56;
  } else if (def?.category === 'Electromechanical') {
    bodyCol = comp.type === 'tt_motor' ? 0xeab308 : 0x3f4454;
    bodyH = 0.42;
  } else if (def?.category === 'Logic ICs' || def?.category === 'Analog ICs') {
    bodyCol = 0x1b1d24;
    bodyH = 0.24;
  } else if (def?.category === 'Stimuli') {
    bodyCol = 0x312e81;
    bodyH = 0.3;
  } else if (def?.category === 'Measurement') {
    bodyCol = 0x1f2937;
    bodyH = 0.34;
  } else if (def?.category === 'Mechanical') {
    bodyCol = 0x374151;
    bodyH = 0.18;
  }

  const baseMesh = new THREE.Mesh(
    new THREE.BoxGeometry(bw, bodyH, bd),
    new THREE.MeshStandardMaterial({ color: bodyCol, roughness: 0.42, metalness: isBoard ? 0.14 : 0.2 })
  );
  baseMesh.position.set(bw / 2, bodyH / 2 + 0.04, bd / 2);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // Add realistic sub-details per family
  if (isBoard) {
    const usb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.26, 0.42), metalMat);
    usb.position.set(0.18, bodyH + 0.14, bd * 0.32);
    const mcu = new THREE.Mesh(new THREE.BoxGeometry(Math.min(1.0, bw * 0.45), 0.1, Math.min(0.8, bd * 0.35)), darkPlasticMat);
    mcu.position.set(bw * 0.56, bodyH + 0.09, bd * 0.55);
    const pwrLed = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.6 }));
    pwrLed.position.set(bw * 0.24, bodyH + 0.08, bd * 0.78);
    group.add(usb, mcu, pwrLed);
  } else if (isDisplay) {
    const scr = new THREE.Mesh(
      new THREE.PlaneGeometry(bw * 0.84, bd * 0.66),
      new THREE.MeshStandardMaterial({ color: accentCol, emissive: accentCol, emissiveIntensity: 0.65, roughness: 0.2 })
    );
    scr.rotation.x = -Math.PI / 2;
    scr.position.set(bw / 2, bodyH + 0.048, bd * 0.46);
    group.add(scr);
  } else if (comp.type === 'relay') {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.86, 0.04, bd * 0.86), new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.3 }));
    cap.position.set(bw / 2, bodyH + 0.055, bd / 2);
    group.add(cap);
  }

  // Crisp silkscreen top label on EVERY component (lifted above MCU chip / display glass so never occluded)
  const lblTxt = def?.shortName ?? comp.type.toUpperCase();
  const lblY = isBoard ? bodyH + 0.16 : isDisplay ? bodyH + 0.056 : bodyH + 0.062;
  const lblMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(0.45, bw * 0.8), Math.max(0.22, bd * 0.42)),
    new THREE.MeshBasicMaterial({
      map: makeLabelTexture(lblTxt, { w: 256, h: 96, bg: 'transparent', fg: isDisplay ? '#08090D' : '#f8fafc', font: '700 44px "JetBrains Mono", monospace' }),
      transparent: true,
    })
  );
  lblMesh.rotation.x = -Math.PI / 2;
  lblMesh.position.set(isBoard ? bw * 0.56 : bw / 2, lblY, isBoard ? bd * 0.55 : bd / 2);
  group.add(lblMesh);

  // Add real metallic pin legs matching the component definition!
  for (const p of (def?.pins ?? [])) {
    group.add(createPinLeg(p.dx, p.dy, 0.16));
  }

  setMeta(group);
  return { group };
}
