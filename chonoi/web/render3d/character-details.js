import * as THREE from '../vendor/three.module.min.js';
import { DetailBatch } from './scenery.js';

// Fit ornaments to the original rig once. Their meshes then follow the bones
// through portraits, story poses and swimming.
function enamel() {
  return new DetailBatch(new THREE.SphereGeometry(1, 12, 8),
    new THREE.MeshStandardMaterial({ roughness: 0.56 }));
}

function blossom(batch, x, y, z, r, hue, center) {
  for (let i = 0; i < 5; i++) {
    const a = i * 2 * Math.PI / 5;
    batch.place(x - Math.sin(a)*r*0.56, y + Math.cos(a)*r*0.56, z,
      r*0.385, r*0.55, r*0.23, hue, 0, 0, a);
  }
  batch.place(x,y,z+r*0.22,r*0.37,r*0.37,r*0.22,center);
}

function flowerPin(head, marketRig) {
  const pin = new THREE.Group();
  pin.position.set(0.195, 0.357, 0.139);
  if (marketRig) {
    pin.position.set(0.149, 0.304, 0.087);
    pin.scale.setScalar(0.77);
  }
  pin.rotation.set(-0.39, 0.76, -0.2, 'YXZ');
  const b = enamel();
  b.place(0.05,0.028,-0.009,0.019,0.049,0.012,0xb1de59,0,0,-0.8);
  b.place(-0.032,0.038,-0.007,0.018,0.042,0.01,0x4db783,0,0,0.44);
  b.place(0.037,-0.053,-0.001,0.005,0.034,0.005,0xe39b40);
  b.place(0.037,-0.087,0,0.013,0.018,0.013,0xff7643);
  blossom(b,0,0,0,0.054,0xffcf35,0xf87316);
  blossom(b,0.053,-0.023,0.008,0.028,0xfff7d7,0xffb11b);
  b.addTo(pin);
  head.add(pin);
  return pin;
}

function glasses(head) {
  const frames = new DetailBatch(new THREE.TorusGeometry(1,0.061,6,32),
    new THREE.MeshStandardMaterial({ roughness: 0.48, metalness: 0.36 }));
  const b = enamel();
  for (const side of [-1,1]) {
    frames.place(side*0.112,-0.026,0.258,0.094,0.083,0.098,0x804537,0,side*0.33);
    b.place(side*0.244,-0.015,0.139,0.006,0.007,0.11,0x8d4a36,0,-side*0.48);
    b.place(side*0.205,-0.019,0.231,0.012,0.012,0.01,0xf9b84a);
    b.place(side*0.287,-0.104,0.04,0.017,0.022,0.018,0xffd777);
  }
  b.place(0,-0.017,0.289,0.027,0.006,0.006,0x995d3a);
  frames.addTo(head);
  b.addTo(head);
}

// One spoon per seated guest. Separate the bowl from the handle so the food
// stays level as the wrist rotates. Dimensions match the normalized character.
export function makeSpoon(body, fade = false) {
  const grip = new THREE.Group(), cup = new THREE.Group(), food = new THREE.Group();
  grip.name = 'Spoon';
  const stem = enamel(), wood = enamel(), rice = enamel();
  stem.place(0,0,.038, .009,.006,.089, 0xa95125);
  stem.place(0,0,-.037, .011,.008,.021, 0xcb6b29);
  stem.place(0,0,-.028, .011,.008,.005, 0xffc852);
  stem.addTo(grip);
  cup.position.z = .132;
  wood.place(0,0,0, .026,.01,.032, 0xa95427);
  wood.place(0,.004,0, .024,.006,.03, 0xe59745);
  wood.addTo(cup);
  rice.place(0,0,0, .022,.013,.026, 0xfff2cd);
  rice.place(.009,.01,.001, .009,.005,.009, 0xf57739);
  rice.place(-.007,.012,0, .005,.003,.011, 0x57a237,0,.67);
  rice.addTo(food);
  food.position.y = .011;
  cup.add(food); grip.add(cup); body.add(grip);
  grip.visible = false;
  const materials = [];
  if (fade) grip.traverse(o=>{
    if (!o.isMesh) return;
    o.material.transparent = true;
    materials.push(o.material);
  });
  return { grip, cup, food, materials };
}

export function dressCharacter(model, assetId, rig = null) {
  const head = model.getObjectByName('Head');
  if (!head) return;
  if (assetId === 'ba_tu' && head.children.some(c => c.material?.name === 'mat_batu_face')) {
    glasses(head);
    const collar = enamel();
    for (const side of [-1,1]) {
      const arm = model.getObjectByName(side === -1 ? 'ArmL' : 'ArmR');
      if (!arm) continue;
      arm.position.x = 0.225 * side;
      arm.position.y = 0.835;
      const sleeve = enamel();
      sleeve.place(0,0.008,0,0.094,0.082,0.082,0x704957);
      sleeve.place(side*0.038,-0.235,0.032,0.079,0.032,0.077,0xb66b62);
      sleeve.place(side*0.074,-0.301,0.081,0.032,0.04,0.029,0xf7cbab);
      sleeve.addTo(arm);
      collar.place(side*0.096,0.894,0.156,0.048,0.125,0.039,0xbd7261,0.16,0,-side*0.94);
    }
    for (let i=0;i<4;i++) collar.place(0,0.54+i*0.093,0.202,0.019,0.019,0.015,0xffca67);
    collar.addTo(head.parent);
    head.scale.setScalar(1.12);
    head.position.y += 0.032;
  }
  const mesh = model.getObjectByName('UtVy_SkinnedMesh');
  const marketVy = model.getObjectByName('MarketCharacter')?.material?.name === 'market_ut_vy';
  if (!marketVy && mesh?.material?.name !== 'mat_ut_vy_hunyuan') return;
  const pin = flowerPin(head, marketVy);
  if (rig) {
    rig.sockets.ornament.add(pin);pin.position.set(0,0,0);
  }
  if (assetId === 'ut_vy_river') {
    const tank = new THREE.Group();
    tank.name = 'OxyTank';
    if (marketVy) {
      tank.scale.setScalar(.78);
      tank.position.y = -.015;
    }
    const b = enamel();
    b.place(0,-0.01,-0.152,0.079,0.172,0.078,0x11c6bd);
    for (const y of [-0.092, 0.065]) b.place(0,y,-0.152,0.076,0.027,0.075,0xfebc3a);
    b.place(0,0.152,-0.152,0.032,0.026,0.032,0xffbd57);
    b.addTo(tank);
    if (rig) { rig.sockets.tank.add(tank);tank.position.set(0,0,0); }
    else model.getObjectByName('Body')?.add(tank);
  }
}
