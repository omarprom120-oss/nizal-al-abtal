// gloves.js — boxing glove meshes fitted onto the rig's hand bones.
// Bone-local units are centimeters (armature scale 0.01 baked).
// The fist center is measured from the skinned vertices dominated by each
// hand bone, so the glove wraps the actual fist instead of floating at the
// wrist joint. Call while the model is in bind pose (before animating).
import * as THREE from 'three';

function fistFit(root, hand) {
  // bounding box of mesh vertices whose dominant bone is `hand`,
  // expressed in the hand bone's local (bind) space
  const inv = new THREE.Matrix4();
  const min = new THREE.Vector3(Infinity, Infinity, Infinity);
  const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  let count = 0;
  const v = new THREE.Vector3();
  root.traverse(o => {
    if (!o.isSkinnedMesh) return;
    const skel = o.skeleton;
    const bi = skel.bones.indexOf(hand);
    if (bi < 0) return;
    inv.copy(skel.boneInverses[bi]).premultiply(o.bindMatrix);
    const pos = o.geometry.attributes.position;
    const si = o.geometry.attributes.skinIndex;
    const sw = o.geometry.attributes.skinWeight;
    if (!pos || !si || !sw) return;
    for (let i = 0; i < pos.count; i++) {
      let bestW = 0.55, best = -1;
      const idx = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)];
      const wts = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)];
      for (let k = 0; k < 4; k++) if (wts[k] > bestW) { bestW = wts[k]; best = idx[k]; }
      if (best !== bi) continue;
      v.fromBufferAttribute(pos, i).applyMatrix4(inv);
      min.min(v); max.max(v); count++;
    }
  });
  if (!count) return null;
  return { min, max };
}

export function addGloves(root, color) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.04 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.82), roughness: 0.55, metalness: 0.03 });
  for (const side of ['Left', 'Right']) {
    const hand = root.getObjectByName(side + 'Hand');
    if (!hand) continue;
    const fit = fistFit(root, hand);
    const g = new THREE.Group();
    g.name = side + 'Glove';

    // padded fist body: unit sphere stretched to the fist's bounding box + padding
    const fist = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), mat);
    if (fit) {
      const pad = 1.6; // cm of padding around the hand
      fist.position.set(
        (fit.min.x + fit.max.x) / 2,
        (fit.min.y + fit.max.y) / 2 + 0.6,
        (fit.min.z + fit.max.z) / 2);
      fist.scale.set(
        Math.max(4.4, (fit.max.x - fit.min.x) / 2 + pad),
        Math.max(4.8, (fit.max.y - fit.min.y) / 2 + pad),
        Math.max(4.4, (fit.max.z - fit.min.z) / 2 + pad));
    } else {
      fist.position.set(0, 9, 0);
      fist.scale.set(5, 6, 5);
    }
    fist.castShadow = true;
    g.add(fist);

    // wrist cuff bridging wrist joint (bone origin) into the fist body
    const cuffDir = fist.position.clone();
    const cuffLen = Math.max(4, cuffDir.length() * 0.55);
    const cuffR = Math.min(fist.scale.x, fist.scale.z) * 0.66;
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(cuffR * 0.92, cuffR * 1.08, cuffLen, 16), cuffMat);
    cuff.position.copy(cuffDir.multiplyScalar(0.28));
    // cylinder default axis is +Y: align it with the wrist->fist direction
    if (cuffLen > 0.01) {
      const dir = fist.position.clone().normalize();
      cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    }
    cuff.castShadow = true;
    g.add(cuff);

    hand.add(g);
  }
}

// fixSkinMaterials — glTF defaults metalness to 1 when unset; that reads as
// plastic skin. Call once on the loaded model (shared materials cover clones).
export function fixSkinMaterials(root) {
  root.traverse(o => {
    if (o.isMesh && o.material) {
      o.material.metalness = 0.0;
      o.material.roughness = 0.58;
      o.material.envMapIntensity = 0.55;
      o.material.needsUpdate = true;
    }
  });
}
