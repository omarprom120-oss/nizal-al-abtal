// arena.js — boxing ring, lighting rig, arena atmosphere.
import * as THREE from 'three';

function canvasTexture(draw, w = 1024, h = 1024) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createArena(scene, opts = {}) {
  const ringSize = 5.4;      // canvas area
  const platSize = 7.2;      // platform
  const platH = 0.9;         // platform height (ring raised)
  const group = new THREE.Group();

  // ---------- canvas (floor) ----------
  const canvasTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#9db3c8'; g.fillRect(0, 0, w, h);
    // canvas weave noise
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '20,30,50'},${Math.random() * 0.05})`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    // center emblem
    g.save(); g.translate(w / 2, h / 2);
    g.strokeStyle = 'rgba(180,30,30,0.85)'; g.lineWidth = 14;
    g.beginPath(); g.arc(0, 0, 190, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(212,175,55,0.9)'; g.lineWidth = 6;
    g.beginPath(); g.arc(0, 0, 168, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(20,24,36,0.85)';
    g.font = 'bold 120px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('🥊', 0, 10);
    g.restore();
    // scuffs
    for (let i = 0; i < 60; i++) {
      g.strokeStyle = `rgba(40,45,60,${Math.random() * 0.12})`;
      g.lineWidth = 2 + Math.random() * 3;
      g.beginPath();
      const x = Math.random() * w, y = Math.random() * h;
      g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 90, y + (Math.random() - 0.5) * 90);
      g.stroke();
    }
  });
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(ringSize + 0.6, 0.1, ringSize + 0.6),
    new THREE.MeshStandardMaterial({ map: canvasTex, roughness: 0.9 })
  );
  floor.position.y = platH; floor.receiveShadow = true; group.add(floor);

  // ---------- platform + apron skirt ----------
  const plat = new THREE.Mesh(
    new THREE.BoxGeometry(platSize, platH, platSize),
    new THREE.MeshStandardMaterial({ color: 0x181d2a, roughness: 0.85 })
  );
  plat.position.y = platH / 2 - 0.05; group.add(plat);
  const apronTex = canvasTexture((g, w, h) => {
    g.fillStyle = '#141a2c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d4af37'; g.font = 'bold 90px Arial'; g.textAlign = 'center';
    g.fillText('FIGHT NIGHT', w / 2, h / 2 + 30);
    g.strokeStyle = '#d4af37'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20);
  }, 1024, 256);
  for (let i = 0; i < 4; i++) {
    const ap = new THREE.Mesh(new THREE.PlaneGeometry(platSize, platH),
      new THREE.MeshStandardMaterial({ map: apronTex, roughness: 0.8 }));
    const a = i * Math.PI / 2;
    ap.position.set(Math.sin(a) * (platSize / 2 + 0.001), platH / 2 - 0.05, Math.cos(a) * (platSize / 2 + 0.001));
    ap.rotation.y = a; group.add(ap);
  }

  // ---------- posts + pads + ropes ----------
  const half = ringSize / 2 + 0.25;
  const cornerColors = [0xc02121, 0xeeeeee, 0x1d4ed8, 0xeeeeee];
  const postM = new THREE.MeshStandardMaterial({ color: 0x30343c, roughness: 0.4, metalness: 0.6 });
  const corners = [];
  [[-half, -half], [half, -half], [half, half], [-half, half]].forEach(([x, z], i) => {
    corners.push(new THREE.Vector3(x, 0, z));
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.6, 10), postM);
    post.position.set(x, platH + 0.85, z); post.castShadow = true; group.add(post);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.5, 0.22),
      new THREE.MeshStandardMaterial({ color: cornerColors[i], roughness: 0.55 }));
    pad.position.set(x * 0.96, platH + 1.25, z * 0.96);
    pad.lookAt(0, platH + 1.25, 0); pad.castShadow = true; group.add(pad);
  });
  const ropeColors = [0xc02121, 0xf0f0f0, 0x1d4ed8];
  [1.42, 1.12, 0.82].forEach((ry, ri) => {
    for (let s = 0; s < 4; s++) {
      const a = corners[s], b = corners[(s + 1) % 4];
      const mid = a.clone().add(b).multiplyScalar(0.5);
      mid.y = 0; mid.multiplyScalar(1.045); // sag outward slightly
      mid.y = 0;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(a.x, platH + ry, a.z),
        new THREE.Vector3(mid.x, platH + ry - 0.05, mid.z),
        new THREE.Vector3(b.x, platH + ry, b.z));
      const rope = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 20, 0.028, 8),
        new THREE.MeshStandardMaterial({ color: ropeColors[ri], roughness: 0.6 }));
      rope.castShadow = true; rope.userData.side = s; group.add(rope);
    }
  });

  // ---------- arena floor (dark) ----------
  const arena = new THREE.Mesh(new THREE.CircleGeometry(30, 40),
    new THREE.MeshStandardMaterial({ color: 0x0a0c12, roughness: 1 }));
  arena.rotation.x = -Math.PI / 2; arena.position.y = -0.049; arena.receiveShadow = true; group.add(arena);

  // ---------- crowd (bokeh dots) ----------
  const crowdN = 900;
  const pos = new Float32Array(crowdN * 3);
  const col = new Float32Array(crowdN * 3);
  for (let i = 0; i < crowdN; i++) {
    const ring = 9 + Math.random() * 16;
    const ang = Math.random() * Math.PI * 2;
    pos[i * 3] = Math.cos(ang) * ring;
    pos[i * 3 + 1] = 1.5 + Math.random() * 8 + (ring - 9) * 0.35;
    pos[i * 3 + 2] = Math.sin(ang) * ring;
    const warm = Math.random();
    col[i * 3] = 0.25 + warm * 0.5; col[i * 3 + 1] = 0.22 + warm * 0.4; col[i * 3 + 2] = 0.28 + warm * 0.25;
  }
  const crowdGeo = new THREE.BufferGeometry();
  crowdGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  crowdGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const crowd = new THREE.Points(crowdGeo, new THREE.PointsMaterial({
    size: 0.22, vertexColors: true, transparent: true, opacity: 0.9, sizeAttenuation: true,
  }));
  group.add(crowd);

  if (opts.hideSide !== undefined) {
    group.traverse(o => { if (o.userData.side === opts.hideSide) o.visible = false; });
  }

  scene.add(group);
  return { group, canvasTop: platH + 0.05 };
}

export function createLights(scene) {
  scene.fog = new THREE.Fog(0x05060a, 14, 38);
  scene.background = new THREE.Color(0x05060a);

  const amb = new THREE.AmbientLight(0x334, 0.5); scene.add(amb);
  const hemi = new THREE.HemisphereLight(0x8fa3c7, 0x1a1410, 0.35); scene.add(hemi);

  const key = new THREE.SpotLight(0xfff2e0, 200, 40, 0.5, 0.45, 1.4);
  key.position.set(4, 10, 4); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004;
  key.shadow.camera.near = 2; key.shadow.camera.far = 25;
  scene.add(key); scene.add(key.target); key.target.position.set(0, 1, 0);

  const fill = new THREE.SpotLight(0xbfd4ff, 90, 40, 0.55, 0.6, 1.4);
  fill.position.set(-5, 9, -3); scene.add(fill); scene.add(fill.target);

  const rim = new THREE.SpotLight(0xffd9a0, 90, 40, 0.5, 0.5, 1.5);
  rim.position.set(0, 8, -7); scene.add(rim); scene.add(rim.target);

  // visible light cones (fake volumetrics)
  const coneM = new THREE.MeshBasicMaterial({ color: 0xfff2dd, transparent: true, opacity: 0.045, side: THREE.DoubleSide, depthWrite: false });
  [[4, 10, 4], [-5, 9, -3], [0, 8, -7]].forEach(([x, y, z]) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(3.4, 11, 24, 1, true), coneM);
    cone.position.set(x / 2, y - 5.5, z / 2);
    cone.lookAt(new THREE.Vector3(0, y, 0).add(new THREE.Vector3(x, 0, z)));
    cone.rotation.x = 0; cone.rotateX(Math.PI);
    scene.add(cone);
  });
  return { key, fill, rim };
}
