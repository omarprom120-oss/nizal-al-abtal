// game.js — fight engine: simulation, animation, AI, camera, particles.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createArena, createLights } from './arena.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { loadAllClips } from './retarget.js';
import { addGloves, fixSkinMaterials } from './gloves.js';
import * as SFX from './audio.js';
import * as NET from './net.js';

const D2R = Math.PI / 180;
const RING = 2.35;
const REACH = 1.18;

export const PUNCHES = {
  jab:    { pose: 'jab',      dmg: 4,  stam: 6,  range: 1.18, dur: 0.42, hitAt: 0.18, push: 0.06 },
  cross:  { pose: 'cross',    dmg: 7,  stam: 10, range: 1.22, dur: 0.52, hitAt: 0.24, push: 0.10 },
  hook:   { pose: 'hook',     dmg: 9,  stam: 13, range: 0.98, dur: 0.58, hitAt: 0.28, push: 0.12 },
  upper:  { pose: 'uppercut', dmg: 13, stam: 17, range: 0.88, dur: 0.66, hitAt: 0.32, push: 0.14 },
};

function blendPose(a, b, f) {
  const out = {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const A = a[k], B = b[k];
    if (!A) { out[k] = B; continue; }
    if (!B) { out[k] = A; continue; }
    out[k] = [0, 1, 2].map(i => A[i] + (B[i] - A[i]) * f);
  }
  return out;
}
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;


let FIGHTER_ASSETS = null;
export async function loadFighterAssets(onProgress) {
  if (FIGHTER_ASSETS) return FIGHTER_ASSETS;
  const glb = await new GLTFLoader().loadAsync('models/boxer-rigged.glb');
  const template = glb.scene;
  template.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true; o.frustumCulled = false;
    }
  });
  fixSkinMaterials(template);
  const clips = await loadAllClips(template, onProgress);
  FIGHTER_ASSETS = { template, clips };
  return FIGHTER_ASSETS;
}

const ANIM_MAP = { guard: 'idle', idle: 'idle', block: 'block', jab: 'jab', cross: 'cross', hook: 'hook',
  upper: 'uppercut', dodgeL: 'step_left', dodgeR: 'step_right', hit: 'block', hitBody: 'block',
  ko: 'knockout', down: 'knockout', victory: 'victory', defeat: 'defeat' };



class Fighter {
  constructor(scene, assets, gloveColor, x, z, floorY) {
    this.group = SkeletonUtils.clone(assets.template);
    this.group.position.set(x, floorY, z);
    scene.add(this.group);
    addGloves(this.group, gloveColor);
    this.mixer = new THREE.AnimationMixer(this.group);
    this.actions = {};
    for (const [n, c] of Object.entries(assets.clips)) {
      const a = this.mixer.clipAction(c);
      if (n === 'idle' || n === 'block') a.setLoop(THREE.LoopRepeat, Infinity);
      else { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      this.actions[n] = a;
    }
    this.current = 'idle';
    this.actions.idle.play();
    this.pos = new THREE.Vector2(x, z);
    this.yaw = 0;
    this.hp = 100; this.stam = 100;
    this.act = 'idle'; this.actT = 0; this.actDur = 0;
    this.hitDone = false;
    this.move = new THREE.Vector2(0, 0);
    this.wantBlock = false;
    this.blocking = false;
    this.score = 0;
    this.floorY = floorY;
  }
  setAnim(name, dur) {
    this.act = name; this.actT = 0; this.actDur = dur;
    this.hitDone = false;
    const clipName = ANIM_MAP[name] || 'idle';
    if (clipName === this.current) return;
    const next = this.actions[clipName];
    if (!next) return;
    next.reset();
    next.timeScale = PUNCHES[name] ? next.getClip().duration / Math.max(0.2, dur) : 1;
    next.play();
    this.actions[this.current].crossFadeTo(next, 0.09, false);
    this.current = clipName;
  }
  get punching() { return !!PUNCHES[this.act]; }
  get busy() { return this.act !== 'idle' && this.act !== 'block' && this.actT < this.actDur; }
  update(dt, opp, events) {
    this.actT += dt;
    // state machine
    if (this.punching) {
      const P = PUNCHES[this.act];
      if (!this.hitDone && this.actT >= P.hitAt) {
        this.hitDone = true;
        events.push({ type: 'punchPeak', me: this, opp, P });
      }
      if (this.actT >= P.dur) this.setAnim('guard', 0.18);
    } else if (this.act === 'dodgeL' || this.act === 'dodgeR') {
      if (this.actT >= 0.38) this.setAnim('guard', 0.15);
    } else if (this.act === 'hit' || this.act === 'hitBody') {
      if (this.actT >= 0.34) this.setAnim('guard', 0.15);
    } else if (this.act === 'ko' || this.act === 'down' || this.act === 'victory' || this.act === 'defeat') {
      // stays in end pose
    } else {
      this.blocking = this.wantBlock && this.stam > 3;
      const target = this.blocking ? 'block' : 'guard';
      if (this.act !== target || (this.act === 'idle')) this.setAnim(target, 0.14);
    }
    // movement (not while punching/hit/down)
    if (!this.punching && this.act !== 'hit' && this.act !== 'hitBody' && this.act !== 'ko' && this.act !== 'down' && !this.blocking) {
      const sp = this.act.startsWith('dodge') ? 3.2 : 1.7;
      this.pos.x += this.move.x * sp * dt;
      this.pos.y += this.move.y * sp * dt;
    }
    // clamp to ring
    const d = this.pos.length();
    if (d > RING) this.pos.multiplyScalar(RING / d);
    // face opponent
    const dx = opp.pos.x - this.pos.x, dz = opp.pos.y - this.pos.y;
    this.yaw = Math.atan2(dx, dz);
    // stamina regen
    if (!this.punching && !this.blocking) this.stam = Math.min(100, this.stam + 9 * dt);
    if (this.blocking) this.stam = Math.max(0, this.stam - 2.5 * dt);
    // apply to model
    this.group.position.set(this.pos.x, this.floorY, this.pos.y);
    this.group.rotation.y = this.yaw;
    this.mixer.update(dt);
    // life layer: breathing + micro head drift on top of the mocap
    this.breathT = (this.breathT || Math.random() * 7) + dt;
    const bt = this.breathT;
    const spine = this._spine || (this._spine = this.group.getObjectByName('Spine02'));
    if (spine) {
      const s = 1 + Math.sin(bt * 1.9) * 0.012;
      spine.scale.set(s, s, s);
      spine.rotation.x += Math.sin(bt * 1.9) * 0.006;
    }
    const neck = this._neck || (this._neck = this.group.getObjectByName('neck'));
    if (neck) {
      neck.rotation.y += Math.sin(bt * 0.43 + 1.3) * 0.03;
      neck.rotation.x += Math.sin(bt * 0.61) * 0.02;
    }
  }
  tryPunch(name) {
    const P = PUNCHES[name];
    if (this.bbusy || this.act === 'ko' || this.act === 'down') return false;
    if (this.stam < P.stam * 0.5) return false;
    this.stam = Math.max(0, this.stam - P.stam);
    this.setAnim(name, P.dur);
    return true;
  }
  get bbusy() { return this.punching || this.act === 'hit' || this.act === 'hitBody' || this.act === 'dodgeL' || this.act === 'dodgeR'; }
  dodge(dir) {
    if (this.bbusy) return;
    this.setAnim(dir < 0 ? 'dodgeL' : 'dodgeR', 0.38);
    // lateral step relative to facing
    const side = new THREE.Vector2(Math.cos(this.yaw), -Math.sin(this.yaw)).multiplyScalar(dir * 0.45);
    this.pos.add(side);
  }
}

// ---------------- particles ----------------
class Sweat {
  constructor(scene) {
    this.N = 90;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.N * 3);
    this.vel = new Float32Array(this.N * 3);
    this.life = new Float32Array(this.N).fill(0);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.pts = new THREE.Points(this.geo, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 0.03, transparent: true, opacity: 0.9 }));
    this.pts.frustumCulled = false;
    scene.add(this.pts);
    this.cursor = 0;
  }
  burst(p, n = 10, power = 1) {
    for (let i = 0; i < n; i++) {
      const k = this.cursor = (this.cursor + 1) % this.N;
      this.pos[k * 3] = p.x; this.pos[k * 3 + 1] = p.y; this.pos[k * 3 + 2] = p.z;
      this.vel[k * 3] = (Math.random() - 0.5) * 2.4 * power;
      this.vel[k * 3 + 1] = Math.random() * 2.0 * power;
      this.vel[k * 3 + 2] = (Math.random() - 0.5) * 2.4 * power;
      this.life[k] = 0.7;
    }
  }
  update(dt) {
    for (let k = 0; k < this.N; k++) {
      if (this.life[k] <= 0) { this.pos[k * 3 + 1] = -10; continue; }
      this.life[k] -= dt;
      this.vel[k * 3 + 1] -= 9 * dt;
      this.pos[k * 3] += this.vel[k * 3] * dt;
      this.pos[k * 3 + 1] += this.vel[k * 3 + 1] * dt;
      this.pos[k * 3 + 2] += this.vel[k * 3 + 2] * dt;
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}

// ---------------- AI ----------------
class AI {
  constructor(me, opp) { this.me = me; this.opp = opp; this.cool = 1; this.circle = 0; this.circleDir = 1; }
  update(dt) {
    const me = this.me, opp = this.opp;
    if (me.act === 'ko' || me.act === 'down' || opp.act === 'ko') { me.move.set(0, 0); return; }
    this.cool -= dt; this.circle -= dt;
    const dist = me.pos.distanceTo(opp.pos);
    const dir = new THREE.Vector2(opp.pos.x - me.pos.x, opp.pos.y - me.pos.y).normalize();
    me.move.set(0, 0);
    // defense
    if (opp.punching && opp.actT < 0.25 && dist < 1.4) {
      const r = Math.random();
      if (r < 0.42) me.wantBlock = true;
      else if (r < 0.58 && !me.bbusy) me.dodge(Math.random() < 0.5 ? 1 : -1);
    } else if (!opp.punching) me.wantBlock = me.stam < 20 && dist < 1.3;
    // spacing
    if (dist > 1.05) { me.move.copy(dir); if (me.stam < 25) me.move.multiplyScalar(0.3); }
    else if (dist < 0.62) me.move.copy(dir).multiplyScalar(-0.7);
    else {
      if (this.circle <= 0) { this.circle = 1 + Math.random() * 1.6; this.circleDir = Math.random() < 0.5 ? 1 : -1; }
      me.move.set(-dir.y * this.circleDir * 0.4, dir.x * this.circleDir * 0.4);
    }
    // attack
    if (this.cool <= 0 && dist < 1.15 && !me.bbusy && !me.blocking) {
      const r = Math.random();
      let name = r < 0.38 ? 'jab' : r < 0.62 ? 'cross' : r < 0.82 ? 'hook' : 'upper';
      if (dist < 0.9 && r >= 0.82) name = 'upper';
      if (me.tryPunch(name)) {
        this.cool = 0.55 + Math.random() * 0.9;
        if (Math.random() < 0.3) this.cool = 0.28; // combo
      } else this.cool = 0.4;
    }
  }
}

// ---------------- main game ----------------
export class Game {
  constructor(container, ui) {
    this.ui = ui;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const arena = createArena(this.scene);
    createLights(this.scene);
    this.floorY = arena.canvasTop;
    this.cam = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.1, 100);
    this.sweat = new Sweat(this.scene);
    this.shake = 0;
    this.phase = 'idle'; // countdown | fight | over
    this.round = 1; this.rounds = 3; this.roundTime = 60; this.timeLeft = this.roundTime;
    this.phaseT = 0;
    this.mode = 'ai';
    addEventListener('resize', () => {
      this.cam.aspect = innerWidth / innerHeight; this.cam.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
    });
  }

  start(mode, d1, d2, netState = null) {
    this.mode = mode; this.net = netState;
    this.me = new Fighter(this.scene, FIGHTER_ASSETS, 0xd21f2c, -1.1, 0, this.floorY);
    this.opp = new Fighter(this.scene, FIGHTER_ASSETS, 0x1f4fd2, 1.1, 0, this.floorY);
    this.ai = mode === 'ai' ? new AI(this.opp, this.me) : null;
    this.round = 1; this.timeLeft = this.roundTime;
    this.phase = 'countdown'; this.phaseT = 3.2;
    this.me.score = 0; this.opp.score = 0;
    SFX.bellSound(1);
    this.ui.showRound(this.round);
    if (this.net && this.mode === 'host') {
      this.netCb = NET && this.net;
    }
    this.netTimer = 0;
    this.lastNetAct = '';
  }

  applyHit(me, opp, P) {
    const dist = me.pos.distanceTo(opp.pos);
    if (dist > P.range) { SFX.whooshSound(); return; }
    const dodging = opp.act === 'dodgeL' || opp.act === 'dodgeR';
    if (dodging && opp.actT < 0.3) { SFX.whooshSound(); return; }
    let dmg = P.dmg;
    let blocked = false;
    if (opp.blocking) {
      blocked = true;
      dmg = me.act === 'upper' ? dmg * 0.6 : dmg * 0.22;
      opp.stam = Math.max(0, opp.stam - P.stam * 0.5);
      SFX.blockSound();
    } else {
      SFX.punchSound(P.dmg >= 9);
      // sweat from head
      const hp = new THREE.Vector3(opp.pos.x, this.floorY + 1.6, opp.pos.y);
      this.sweat.burst(hp, P.dmg >= 9 ? 16 : 8, P.dmg >= 9 ? 1.4 : 1);
      this.shake = Math.min(0.5, 0.14 + P.dmg * 0.02);
      SFX.crowdExcite(P.dmg >= 9 ? 0.22 : 0.08);
      opp.setAnim('hit', 0.34);
      // pushback
      const push = new THREE.Vector2(opp.pos.x - me.pos.x, opp.pos.y - me.pos.y).normalize().multiplyScalar(P.push);
      opp.pos.add(push);
    }
    opp.hp = Math.max(0, opp.hp - dmg);
    me.score += blocked ? dmg * 0.3 : dmg;
    if (opp.hp <= 0) {
      opp.setAnim('ko', 1);
      me.setAnim('victory', 3);
      this.phase = 'over'; this.phaseT = 0;
      this.winner = me === this.me ? 'me' : 'opp';
      SFX.koSound(); SFX.bellSound(3);
      this.ui.showResult('knockout', me === this.me);
    }
    this.ui.bars(this.me, this.opp);
  }

  localInput(inp) {
    // inp: {move:[x,y], punch?:'jab'|..., block:bool, dodge?:-1|1}
    const f = this.mode === 'guest' ? this.netFighter || this.me : this.me;
    if (this.phase !== 'fight') return;
    if (this.mode === 'guest') { NET.send(this.net, { t: 'in', ...inp }); return; }
    this.me.move.set(inp.move[0], inp.move[1]);
    this.me.wantBlock = !!inp.block;
    if (inp.punch) this.me.tryPunch(inp.punch);
    if (inp.dodge) this.me.dodge(inp.dodge);
  }

  update(dt) {
    if (!this.me) return;
    const events = [];
    if (this.phase === 'countdown') {
      this.phaseT -= dt;
      this.me.update(dt, this.opp, []);
      this.opp.update(dt, this.me, []);
      if (this.phaseT <= 0) { this.phase = 'fight'; SFX.bellSound(1); this.ui.showFight(); }
    } else if (this.phase === 'fight') {
      if (this.mode !== 'guest') {
        this.timeLeft -= dt;
        if (this.ai) this.ai.update(dt);
        this.me.update(dt, this.opp, events);
        this.opp.update(dt, this.me, events);
        for (const e of events) if (e.type === 'punchPeak') this.applyHit(e.me, e.opp, e.P);
        // separation
        const d = this.me.pos.distanceTo(this.opp.pos);
        if (d < 0.55) {
          const push = new THREE.Vector2(this.opp.pos.x - this.me.pos.x, this.opp.pos.y - this.me.pos.y).normalize().multiplyScalar((0.55 - d) / 2);
          this.opp.pos.add(push); this.me.pos.sub(push);
        }
        this.ui.timer(this.timeLeft, this.round);
        if (this.timeLeft <= 0) this.endRound();
      } else {
        // guest: local anim smoothing only
        this.me.update(dt, this.opp, []);
        this.opp.update(dt, this.me, []);
      }
      // net sync (host broadcast)
      if (this.net && this.mode === 'host') {
        this.netTimer -= dt;
        if (this.netTimer <= 0) {
          this.netTimer = 1 / 18;
          NET.send(this.net, { t: 's', s: this.snapshot() });
        }
      }
    } else if (this.phase === 'over') {
      this.me.update(dt, this.opp, []);
      this.opp.update(dt, this.me, []);
    }
    // broadcast-style camera: elevated side-on/3-4 view showing both full bodies
    const me = this.me, opp = this.opp;
    const mid = new THREE.Vector3((me.pos.x + opp.pos.x) / 2, this.floorY + 1.0, (me.pos.y + opp.pos.y) / 2);
    const ax = opp.pos.x - me.pos.x, az = opp.pos.y - me.pos.y;
    const alen = Math.hypot(ax, az) || 1;
    // perpendicular to the line between the fighters, with a slight along-line offset for a 3/4 feel
    let px = -az / alen, pz = ax / alen;
    if (!this.camP) this.camP = new THREE.Vector2(px, pz);
    if (this.camP.x * px + this.camP.y * pz < 0) { px = -px; pz = -pz; } // never swing 180 when fighters cross
    this.camP.set(px, pz);
    const dist = Math.max(5.6, 3.1 + alen * 1.5); // pull back as they separate
    const base = new THREE.Vector3(
      mid.x + px * dist + (ax / alen) * 0.45,
      this.floorY + 2.3,
      mid.z + pz * dist + (az / alen) * 0.45);
    if (this.shake > 0) {
      base.x += (Math.random() - 0.5) * this.shake * 0.25;
      base.y += (Math.random() - 0.5) * this.shake * 0.2;
      this.shake = Math.max(0, this.shake - dt * 1.4);
    }
    if (!this.camInit) { this.cam.position.copy(base); this.camInit = true; }
    this.cam.position.lerp(base, Math.min(1, dt * 5));
    this.cam.lookAt(mid);
    this.sweat.update(dt);
    this.renderer.render(this.scene, this.cam);
  }

  snapshot() {
    const f = x => [+x.pos.x.toFixed(3), +x.pos.y.toFixed(3), +x.hp.toFixed(1), +x.stam.toFixed(1), x.act, +x.actT.toFixed(2)];
    return { me: f(this.me), opp: f(this.opp), round: this.round, tl: +this.timeLeft.toFixed(1), phase: this.phase, winner: this.winner || null };
  }

  applySnapshot(s) {
    // guest side: me = remote-controlled own fighter (s.opp from host's view is guest's fighter)
    const apply = (F, a) => {
      F.pos.set(a[0], a[1]);
      F.hp = a[2]; F.stam = a[3];
      if (a[4] !== F.act) F.setAnim(a[4], a[4] === 'ko' ? 1 : 0.3);
      F.actT = a[5];
    };
    apply(this.opp, s.me);   // host's me = the host player
    apply(this.me, s.opp);   // host's opp = guest (me locally)
    this.round = s.round; this.timeLeft = s.tl;
    if (s.phase !== this.phase) {
      this.phase = s.phase;
      if (s.phase === 'fight') { SFX.bellSound(1); this.ui.showFight(); }
      if (s.phase === 'over') { SFX.koSound(); this.ui.showResult('knockout', s.winner === 'opp'); }
    }
    this.ui.timer(this.timeLeft, this.round);
    this.ui.bars(this.me, this.opp);
  }

  onGuestInput(inp) {
    // host applies guest input to opp fighter
    this.opp.move.set(inp.move ? inp.move[0] : 0, inp.move ? inp.move[1] : 0);
    this.opp.wantBlock = !!inp.block;
    if (inp.punch) this.opp.tryPunch(inp.punch);
    if (inp.dodge) this.opp.dodge(inp.dodge);
  }

  endRound() {
    if (this.round >= this.rounds) {
      this.phase = 'over';
      this.winner = this.me.hp >= this.opp.hp ? 'me' : 'opp';
      SFX.bellSound(3);
      this.ui.showResult('decision', this.winner === 'me');
      return;
    }
    this.round++;
    this.timeLeft = this.roundTime;
    this.me.stam = Math.min(100, this.me.stam + 35);
    this.opp.stam = Math.min(100, this.opp.stam + 35);
    this.me.pos.set(-1.1, 0); this.opp.pos.set(1.1, 0);
    this.phase = 'countdown'; this.phaseT = 2.2;
    this.ui.showRound(this.round);
  }
}
