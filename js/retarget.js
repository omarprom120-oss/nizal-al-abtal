// Runtime retargeting of Mixamo FBX clips (no-skin, mixamorig skeleton)
// onto the Grab3D CC0 boxer rig (Hips/Spine/Spine01/Spine02/neck/Head/... names).
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

export const MAP = {
  Hips: 'mixamorigHips', Spine: 'mixamorigSpine', Spine01: 'mixamorigSpine1', Spine02: 'mixamorigSpine2',
  neck: 'mixamorigNeck', Head: 'mixamorigHead',
  LeftShoulder: 'mixamorigLeftShoulder', LeftArm: 'mixamorigLeftArm', LeftForeArm: 'mixamorigLeftForeArm', LeftHand: 'mixamorigLeftHand',
  RightShoulder: 'mixamorigRightShoulder', RightArm: 'mixamorigRightArm', RightForeArm: 'mixamorigRightForeArm', RightHand: 'mixamorigRightHand',
  LeftUpLeg: 'mixamorigLeftUpLeg', LeftLeg: 'mixamorigLeftLeg', LeftFoot: 'mixamorigLeftFoot', LeftToeBase: 'mixamorigLeftToeBase',
  RightUpLeg: 'mixamorigRightUpLeg', RightLeg: 'mixamorigRightLeg', RightFoot: 'mixamorigRightFoot', RightToeBase: 'mixamorigRightToeBase',
};
const ORDER = ['Hips','Spine','Spine01','Spine02','neck','Head',
  'LeftShoulder','LeftArm','LeftForeArm','LeftHand','RightShoulder','RightArm','RightForeArm','RightHand',
  'LeftUpLeg','LeftLeg','LeftFoot','LeftToeBase','RightUpLeg','RightLeg','RightFoot','RightToeBase'];

export const CLIP_FILES = {
  idle: 'anims/idle.fbx', jab: 'anims/jab.fbx', cross: 'anims/cross.fbx', hook: 'anims/hook.fbx',
  uppercut: 'anims/hook.fbx', block: 'anims/block.fbx',
  step_fwd: 'anims/step_fwd.fbx', step_back: 'anims/step_back.fbx',
  step_left: 'anims/step_left.fbx', step_right: 'anims/step_right.fbx',
  knockout: 'anims/knockout.fbx', victory: 'anims/victory.fbx', defeat: 'anims/defeat.fbx',
};

export async function retargetOnto(model, fbx, srcClip) {
  const tgtBones = {};
  model.traverse(o => { if (o.isBone) tgtBones[o.name] = o; });
  model.updateMatrixWorld(true);
  const tgtRest = {};
  for (const [n, b] of Object.entries(tgtBones)) {
    tgtRest[n] = { wq: b.getWorldQuaternion(new THREE.Quaternion()), wp: b.getWorldPosition(new THREE.Vector3()) };
  }
  const srcBones = {};
  fbx.traverse(o => { if (o.isBone) srcBones[o.name] = o; });
  fbx.updateMatrixWorld(true);
  const srcRest = {};
  for (const [n, b] of Object.entries(srcBones)) {
    srcRest[n] = { wq: b.getWorldQuaternion(new THREE.Quaternion()), wp: b.getWorldPosition(new THREE.Vector3()) };
  }
  const hipScale = tgtRest.Hips.wp.y / Math.max(1e-6, srcRest.mixamorigHips.wp.y);
  const tgtHipsParent = tgtBones.Hips.parent;

  const fps = 30;
  const numFrames = Math.max(2, Math.round(srcClip.duration * fps));
  const dt = srcClip.duration / (numFrames - 1);
  const mixer = new THREE.AnimationMixer(fbx);
  mixer.clipAction(srcClip).play();
  const times = [], quatData = {}, hipPos = [];
  const delta = new THREE.Quaternion(), wq = new THREE.Quaternion(), pq = new THREE.Quaternion();
  for (let i = 0; i < numFrames; i++) {
    mixer.setTime(i * dt);
    fbx.updateMatrixWorld(true);
    times.push(i * dt);
    const worldR = {};
    for (const tn of ORDER) {
      const sn = MAP[tn];
      if (!srcBones[sn] || !tgtBones[tn]) continue;
      const s = srcRest[sn], cur = srcBones[sn].getWorldQuaternion(wq);
      delta.copy(s.wq).invert().premultiply(cur);
      const tgtW = new THREE.Quaternion().copy(tgtRest[tn].wq).premultiply(delta);
      worldR[tn] = tgtW;
      const parent = tgtBones[tn].parent;
      let parentW;
      if (parent && worldR[parent.name]) parentW = worldR[parent.name];
      else if (parent && tgtRest[parent.name]) parentW = tgtRest[parent.name].wq;
      else parentW = parent.getWorldQuaternion(pq);
      const local = new THREE.Quaternion().copy(parentW).invert().multiply(tgtW);
      (quatData[tn] = quatData[tn] || []).push(local.x, local.y, local.z, local.w);
    }
    const sp = srcBones.mixamorigHips.getWorldPosition(new THREE.Vector3());
    const wp = tgtRest.Hips.wp.clone().add(sp.sub(srcRest.mixamorigHips.wp).multiplyScalar(hipScale));
    const lp = tgtHipsParent.worldToLocal(wp.clone());
    hipPos.push(lp.x, lp.y, lp.z);
  }
  const tracks = [new THREE.VectorKeyframeTrack('Hips.position', times, hipPos)];
  for (const [tn, vals] of Object.entries(quatData)) {
    tracks.push(new THREE.QuaternionKeyframeTrack(tn + '.quaternion', times, vals));
  }
  return new THREE.AnimationClip(srcClip.name, srcClip.duration, tracks);
}

export async function loadAllClips(model, onProgress) {
  const loader = new FBXLoader();
  const clips = {};
  const names = Object.keys(CLIP_FILES);
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    const fbx = await loader.loadAsync(CLIP_FILES[name]);
    clips[name] = await retargetOnto(model, fbx, fbx.animations[0]);
    clips[name].name = name;
    if (onProgress) onProgress(name, i + 1, names.length);
  }
  return clips;
}
