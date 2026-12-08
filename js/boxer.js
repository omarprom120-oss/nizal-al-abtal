// boxer.js — parametric 3D boxer with an animatable rig.
// Design object: { skin, hair, hairStyle: 'short'|'bald'|'buzz', beard, shorts, trim, gloves, boots, build }
import * as THREE from 'three';

const D2R = Math.PI / 180;

function skinTexture(base) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const col = new THREE.Color(base);
  g.fillStyle = `#${col.getHexString()}`; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = (Math.random() - 0.5) * 0.14;
    const cc = col.clone().offsetHSL(0, 0, v * 0.5);
    g.fillStyle = `rgba(${cc.r * 255 | 0},${cc.g * 255 | 0},${cc.b * 255 | 0},0.25)`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function std(color, roughness = 0.55, metalness = 0.0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function capsule(r, len, mat) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 16), mat);
  m.castShadow = true;
  return m;
}

function sphere(r, mat, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 22, 18), mat);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  return m;
}

function box(w, h, d, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.castShadow = true;
  return m;
}

export const DESIGNS = {
  pharaoh: {
    name: 'الفرعون', skin: 0xc58a5a, hair: 0x14100c, hairStyle: 'buzz', beard: true,
    shorts: 0x11131a, trim: 0xd4af37, gloves: 0xb01e1e, boots: 0x16181f, build: 1.0,
  },
  falcon: {
    name: 'الصقر', skin: 0x7a4a2b, hair: 0x0c0a08, hairStyle: 'short', beard: false,
    shorts: 0x0e5c3a, trim: 0xf2f2f2, gloves: 0x1d4ed8, boots: 0x0f1116, build: 1.04,
  },
  tiger: {
    name: 'النمر', skin: 0xe8b98d, hair: 0x3a2a18, hairStyle: 'short', beard: false,
    shorts: 0x8f1414, trim: 0xffffff, gloves: 0x111111, boots: 0x1a1a1a, build: 0.97,
  },
};

export function createBoxer(design) {
  const d = design;
  const skinTex = skinTexture(d.skin);
  const skin = new THREE.MeshStandardMaterial({ map: skinTex, roughness: 0.52, envMapIntensity: 0.7 });
  const skinSoft = new THREE.MeshStandardMaterial({ map: skinTex, roughness: 0.62, envMapIntensity: 0.5 });
  const gloveM = std(d.gloves, 0.28); gloveM.envMapIntensity = 1.0;
  const shortsM = std(d.shorts, 0.38); shortsM.envMapIntensity = 0.8;
  const trimM = std(d.trim, 0.5);
  const bootM = std(d.boots, 0.3);
  const hairM = std(d.hair, 0.8);

  const root = new THREE.Group();
  const J = {};

  // ---- hips (top of legs / pelvis pivot) ----
  const hips = new THREE.Group(); hips.position.y = 0.98; root.add(hips); J.hips = hips;
  const pelvis = sphere(0.148, skin, 1.18, 0.82, 0.88); pelvis.position.y = 0.02; hips.add(pelvis);

  // shorts: skirt + waistband + side stripes
  const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.225, 0.32, 20, 1, true), shortsM);
  shorts.position.y = -0.10; shorts.castShadow = true; hips.add(shorts);
  const shortsTop = sphere(0.185, shortsM, 1, 0.55, 1); shortsTop.position.y = 0.045; hips.add(shortsTop);
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.178, 0.19, 0.065, 20), trimM);
  waist.position.y = 0.075; hips.add(waist);
  const stripeGeo = new THREE.BoxGeometry(0.022, 0.30, 0.022);
  for (const s of [-1, 1]) {
    const st = new THREE.Mesh(stripeGeo, trimM);
    st.position.set(s * 0.212, -0.10, 0); hips.add(st);
  }

  // ---- torso ----
  const torso = new THREE.Group(); torso.position.y = 0.08; hips.add(torso); J.torso = torso;
  const profile = [
    [0.122, 0.00], [0.138, 0.07], [0.124, 0.15], [0.132, 0.22],
    [0.158, 0.30], [0.176, 0.37], [0.172, 0.43], [0.124, 0.485], [0.064, 0.52],
  ].map(p => new THREE.Vector2(p[0] * d.build, p[1]));
  const torsoMesh = new THREE.Mesh(new THREE.LatheGeometry(profile, 24), skin);
  torsoMesh.castShadow = true; torso.add(torsoMesh);
  for (const s of [-1, 1]) {
    const pec = sphere(0.066, skinSoft, 1.05, 0.75, 0.62);
    pec.position.set(s * 0.078 * d.build, 0.375, 0.12); torso.add(pec);
    const delt = sphere(0.072, skin, 1, 1.15, 1);
    delt.position.set(s * 0.185 * d.build, 0.435, 0.0); torso.add(delt);
    const lat = sphere(0.07, skinSoft, 0.9, 1.5, 0.55);
    lat.position.set(s * 0.135 * d.build, 0.26, -0.055); torso.add(lat);
  }
  const abs = sphere(0.088, skinSoft, 1.15, 1.3, 0.6);
  abs.position.set(0, 0.17, 0.06); torso.add(abs);
  // neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.1, 12), skin);
  neck.position.y = 0.53; neck.castShadow = true; torso.add(neck);

  // ---- head ----
  const head = new THREE.Group(); head.position.y = 0.615; torso.add(head); J.head = head;
  const skull = sphere(0.105, skin, 0.92, 1.05, 0.98); skull.position.y = 0.05; head.add(skull);
  const jaw = sphere(0.082, skin, 0.9, 0.78, 0.9); jaw.position.set(0, -0.015, 0.018); head.add(jaw);
  const nose = box(0.028, 0.048, 0.038, skinSoft); nose.position.set(0, 0.028, 0.098); nose.rotation.x = 14 * D2R; head.add(nose);
  const brow = box(0.108, 0.024, 0.032, skinSoft); brow.position.set(0, 0.075, 0.085); head.add(brow);
  for (const s of [-1, 1]) {
    const socket = sphere(0.021, skinSoft, 1.1, 0.85, 0.7);
    socket.position.set(s * 0.038, 0.052, 0.082); head.add(socket);
    const eye = sphere(0.0125, std(0x151009, 0.2), 1, 0.8, 0.55);
    eye.position.set(s * 0.038, 0.052, 0.094); head.add(eye);
    const ear = sphere(0.02, skinSoft, 0.5, 0.9, 0.7);
    ear.position.set(s * 0.095, 0.03, 0.0); head.add(ear);
    const cheek = sphere(0.03, skinSoft, 1, 0.9, 0.8);
    cheek.position.set(s * 0.052, 0.01, 0.062); head.add(cheek);
  }
  const mouth = box(0.042, 0.008, 0.012, std(0x4a2a20, 0.6)); mouth.position.set(0, -0.028, 0.088); head.add(mouth);
  if (d.hairStyle !== 'bald') {
    const hair = sphere(0.108, hairM, 0.94, d.hairStyle === 'buzz' ? 0.8 : 0.98, 0.99);
    hair.position.y = d.hairStyle === 'buzz' ? 0.075 : 0.078;
    hair.position.z = -0.014; head.add(hair);
  }
  if (d.beard) {
    const beard = sphere(0.086, hairM, 0.92, 0.62, 0.92);
    beard.position.set(0, -0.032, 0.024); head.add(beard);
    const mo = box(0.056, 0.015, 0.02, hairM); mo.position.set(0, -0.002, 0.09); head.add(mo);
  }

  // ---- arms ----
  function arm(side) {
    const sx = side * 0.215 * d.build;
    const sh = new THREE.Group(); sh.position.set(sx, 0.435, 0); torso.add(sh);
    const up = capsule(0.058, 0.19, skin); up.position.y = -0.15; sh.add(up);
    const biceps = sphere(0.062, skin, 1, 1.25, 1); biceps.position.y = -0.13; sh.add(biceps);
    const el = new THREE.Group(); el.position.y = -0.30; sh.add(el);
    const fo = capsule(0.049, 0.17, skin); fo.position.y = -0.125; el.add(fo);
    const wr = new THREE.Group(); wr.position.y = -0.26; el.add(wr);
    const gl = sphere(0.09, gloveM, 0.95, 1.05, 1.18); gl.position.set(0, -0.055, 0.012); wr.add(gl);
    const thumb = sphere(0.032, gloveM, 0.8, 1.1, 1); thumb.position.set(side * -0.05, -0.03, 0.055); wr.add(thumb);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.075, 14), gloveM);
    cuff.position.y = 0.03; cuff.castShadow = true; wr.add(cuff);
    const lace = box(0.03, 0.05, 0.012, trimM); lace.position.set(0, 0.028, 0.062); wr.add(lace);
    return { sh, el, wr, glove: gl };
  }
  const aL = arm(-1), aR = arm(1);
  J.shL = aL.sh; J.elL = aL.el; J.wrL = aL.wr; J.gloveL = aL.glove;
  J.shR = aR.sh; J.elR = aR.el; J.wrR = aR.wr; J.gloveR = aR.glove;

  // ---- legs ----
  function leg(side) {
    const sx = side * 0.105;
    const th = new THREE.Group(); th.position.set(sx, 0.0, 0); hips.add(th);
    const thigh = capsule(0.082, 0.28, skin); thigh.position.y = -0.20; th.add(thigh);
    const quad = sphere(0.085, skinSoft, 0.95, 1.3, 0.95); quad.position.set(0, -0.16, 0.02); th.add(quad);
    const legOpening = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.115, 0.22, 16, 1, true), shortsM);
    legOpening.position.y = -0.115; legOpening.castShadow = true; th.add(legOpening);
    const kn = new THREE.Group(); kn.position.y = -0.43; th.add(kn);
    const kneeCap = sphere(0.047, skin, 1, 0.85, 1); kn.add(kneeCap);
    const shin = capsule(0.056, 0.28, skin); shin.position.y = -0.21; kn.add(shin);
    const calf = sphere(0.06, skinSoft, 0.9, 1.35, 1); calf.position.set(0, -0.15, -0.02); kn.add(calf);
    const an = new THREE.Group(); an.position.y = -0.44; kn.add(an);
    const boot = box(0.10, 0.115, 0.23, bootM); boot.position.set(0, -0.045, 0.05); an.add(boot);
    const toe = sphere(0.05, bootM, 1, 0.7, 1.25); toe.position.set(0, -0.082, 0.15); an.add(toe);
    const bootTop = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.062, 0.09, 12), bootM);
    bootTop.position.y = 0.02; bootTop.castShadow = true; an.add(bootTop);
    const lace = box(0.052, 0.02, 0.11, trimM); lace.position.set(0, 0.005, 0.055); an.add(lace);
    return { th, kn, an };
  }
  const lL = leg(-1), lR = leg(1);
  J.thL = lL.th; J.knL = lL.kn; J.anL = lL.an;
  J.thR = lR.th; J.knR = lR.kn; J.anR = lR.an;

  root.traverse(o => { if (o.isMesh) o.castShadow = true; });

  return {
    group: root, joints: J, design: d,
    applyPose(pose, lerp = 1) { applyPose(J, pose, lerp); },
  };
}

export function applyPose(J, pose, t = 1) {
  for (const k in pose) {
    if (k === 'hipsPos') { J.hips.position.set(pose[k][0], pose[k][1], pose[k][2]); continue; }
    const j = J[k]; if (!j) continue;
    const e = pose[k];
    const target = new THREE.Euler(e[0] * D2R, e[1] * D2R, e[2] * D2R);
    if (t >= 1) j.rotation.copy(target);
    else { j.rotation.x += (target.x - j.rotation.x) * t; j.rotation.y += (target.y - j.rotation.y) * t; j.rotation.z += (target.z - j.rotation.z) * t; }
  }
}

// ---------------- POSES (orthodox, facing +Z) ----------------
export const POSES = {
  guard: {
    hips: [0, -22, 0], hipsPos: [0, 0.95, 0],
    torso: [7, -12, 0], head: [-4, 14, 0],
    shL: [-54, 10, 20], elL: [-100, 0, 0],
    shR: [-50, -16, -24], elR: [-108, 0, 0],
    thL: [-14, 8, 3], knL: [20, 0, 0], anL: [-4, 8, 0],
    thR: [12, -12, -3], knR: [26, 0, 0], anR: [8, -12, 0],
  },
  jab: {
    hips: [0, -34, 0], hipsPos: [0, 0.94, 0],
    torso: [8, -30, 0], head: [-2, 8, 0],
    shL: [-86, 12, 4], elL: [-6, 0, 0],
    shR: [-50, -16, -18], elR: [-118, 0, 0],
    thL: [-16, 8, 3], knL: [18, 0, 0], anL: [-2, 8, 0],
    thR: [12, -12, -3], knR: [26, 0, 0], anR: [14, -12, 0],
  },
  cross: {
    hips: [0, 6, 0], hipsPos: [0, 0.93, 0],
    torso: [9, 26, 0], head: [-2, -14, 0],
    shL: [-54, 10, 16], elL: [-110, 0, 0],
    shR: [-90, -4, 0], elR: [-2, 0, 0],
    thL: [-16, 8, 3], knL: [18, 0, 0], anL: [-2, 8, 0],
    thR: [14, -12, -3], knR: [22, 0, 0], anR: [16, -12, 0],
  },
  hook: {
    hips: [0, -10, 0], hipsPos: [0, 0.94, 0],
    torso: [10, 8, -4], head: [-2, -6, 0],
    shL: [-78, 34, 46], elL: [-78, 0, 0],
    shR: [-50, -16, -18], elR: [-116, 0, 0],
    thL: [-14, 8, 3], knL: [20, 0, 0], anL: [-4, 8, 0],
    thR: [12, -12, -3], knR: [26, 0, 0], anR: [14, -12, 0],
  },
  uppercut: {
    hips: [4, 2, 0], hipsPos: [0, 0.88, 0],
    torso: [16, 18, 0], head: [-6, -10, 0],
    shL: [-54, 10, 16], elL: [-112, 0, 0],
    shR: [-34, -6, -6], elR: [-128, 0, 0],
    thL: [-18, 8, 3], knL: [24, 0, 0], anL: [-4, 8, 0],
    thR: [14, -12, -3], knR: [30, 0, 0], anR: [14, -12, 0],
  },
  block: {
    hips: [0, -18, 0], hipsPos: [0, 0.92, 0],
    torso: [12, -8, 0], head: [2, 10, 0],
    shL: [-62, 18, 26], elL: [-128, 0, 0],
    shR: [-62, -18, -26], elR: [-130, 0, 0],
    thL: [-14, 8, 3], knL: [22, 0, 0], anL: [-4, 8, 0],
    thR: [12, -12, -3], knR: [28, 0, 0], anR: [14, -12, 0],
  },
  hitHead: {
    hips: [0, -20, 0], hipsPos: [0, 0.95, 0],
    torso: [-6, -10, 0], head: [-24, 20, 8],
    shL: [-46, 8, 18], elL: [-96, 0, 0],
    shR: [-42, -14, -20], elR: [-104, 0, 0],
    thL: [-14, 8, 3], knL: [20, 0, 0], anL: [-4, 8, 0],
    thR: [12, -12, -3], knR: [26, 0, 0], anR: [14, -12, 0],
  },
  ko: {
    hips: [86, -10, 0], hipsPos: [0, 0.32, 0],
    torso: [4, 0, 0], head: [10, 0, 0],
    shL: [-20, 0, 30], elL: [-20, 0, 0],
    shR: [-10, 0, -40], elR: [-30, 0, 0],
    thL: [-10, 0, 8], knL: [16, 0, 0], anL: [80, 0, 0],
    thR: [-24, 0, -8], knR: [30, 0, 0], anR: [60, 0, 0],
  },
};
