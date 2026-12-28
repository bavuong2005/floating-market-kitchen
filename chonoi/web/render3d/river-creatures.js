import * as THREE from '../vendor/three.module.min.js';
import { DetailBatch } from './scenery.js';

// The bundled lofts run from snout to tail. Project each flank separately so
// the painted back, lateral markings, and pale belly meet along the spine.
function flankUV(geo) {
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  const { position, uv } = geo.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, (max.x - position.getX(i)) / (max.x - min.x), (position.getY(i) - min.y) / (max.y - min.y));
  }
  uv.needsUpdate = true;
}

const species = {
  ca_linh: [0.86, 0.22, 0.11, 0x358eab, 0xffae84],
  ca_loc:  [1.55, 0.25, 0.21, 0x39775f, 0x83bd75],
  ca_keo:  [1.18, 0.15, 0.14, 0xa25d3b, 0xffb253],
};

const beadwork = () => new DetailBatch(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial());
const sculpture = () => new DetailBatch(new THREE.SphereGeometry(1, 10, 7), new THREE.MeshStandardMaterial({ roughness: 0.6 }));

function eye(b, side, x, y, z, r, iris) {
  const bead = (dx,dy,dz,w,h,d,c) => b.place(x+r*dx,y+r*dy,side*(z+r*dz),w*r,h*r,d*r,c);
  bead(0,0,0,1.08,1.08,0.63,0x41272a);
  bead(0.03,0.01,0.17,0.97,0.96,0.58,iris);
  bead(0.16,0.07,0.39,0.71,0.78,0.52,0x201a29);
  bead(0.34,0.42,0.84,0.24,0.24,0.12,0xfff9dc);
  bead(-0.11,-0.39,0.79,0.12,0.10,0.07,0xffd487);
}

// Two layers of gently arched rays and a bright hem. The caudal fin remains
// parented to its original pivot, including the fork of the silver barb.
function fin(parent, outline, base, edge, root, normal) {
  const points = [], colors = [], indices = [];
  const dark = new THREE.Color(base), light = new THREE.Color(edge);
  const curve = new THREE.CatmullRomCurve3(outline.map(p => new THREE.Vector3(...p)), false, 'catmullrom', 0.36);
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const tip = curve.getPoint(i / n);
    const shade = 1 - 0.17 * (i % 3 === 1 ? 1 : 0);
    for (const [j,t] of [0,0.50,0.93,1].entries()) {
      const p = root.clone().lerp(tip,t).addScaledVector(normal,Math.sin(t*Math.PI));
      points.push(...p.toArray());
      colors.push(...dark.clone().lerp(light,t*t*0.84).multiplyScalar(shade * (j === 3 ? 1.38 : 1)).toArray());
      const a = 4*i + j;
      if (i < n && j < 3) indices.push(a,a+1,a+5, a,a+5,a+4);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points,3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  parent.add(new THREE.Mesh(geo,new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true })));
}

function fish(model, kind, body, skin) {
  const tail = model.getObjectByName('Tail');
  if (!tail || skin.geometry.attributes.position.count !== 227) return;
  const [l,h,w,base,edge] = species[kind];
  for (const part of body.children) {
    const name = part.material?.name;
    if (name === 'mat_' + kind + '_fin' || name === 'mat_eye_yellow' || name === 'mat_eye_dark') part.material.visible = false;
  }
  // glTF can store a single primitive directly on the pivot. Keep its children visible.
  tail.traverse(part => { if (part.material?.name === 'mat_' + kind + '_fin') part.material.visible = false; });
  flankUV(skin.geometry);
  const b = beadwork(), flat = kind === 'ca_loc';
  for (const s of [-1,1]) {
    const r = Math.min(h * 0.35, l * 0.083);
    const z = w * (flat ? 0.97 : 0.87);
    eye(b,s,0.32*l,0.26*h,z,r,flat ? 0xfed16a : 0xffe7bb);
    b.place(0.239*l,-0.18*h,s*w*(flat ? 1.064 : 0.969),0.066*l,0.098*h,0.08*w,flat ? 0xd3c470 : 0xff9c71,0,0,0.15);
    b.place(l*0.46,-h*0.037,s*w*(flat ? 0.429 : 0.387),l*0.046,h*0.037,w*0.081,0x573b3e,0,s*0.43,-0.1);
  }
  b.addTo(body);
  const v = (x,y,z=0) => new THREE.Vector3(x*l,y*h,z*w);
  const shape = (pts,z=0) => pts.map(([x,y]) => v(x,y,z).toArray());
  const dorsal = flat ? [[.2,.8],[.13,1.4],[-.04,1.43],[-.34,1.03],[-.41,.56],[-.38,.3]]
    : [[.17,.79],[.06,1.39],[-.18,1.55],[-.15,1.13],[-.33,.53]];
  fin(body,shape(dorsal),base,edge,v(0,.56),v(0,0,.14));
  const caudal = kind === 'ca_linh' ? [[0,.12],[-.35,1.18],[-.31,.58],[-.18,.02],[-.31,-.58],[-.35,-1.18],[0,-.12]]
    : [[0,.12],[-.21,1.04],[-.28,.77],[-.31,0],[-.28,-.77],[-.21,-1.04],[0,-.12]];
  fin(tail,shape(caudal),base,edge,v(0,0),v(0,0,.18));
  for (const s of [-1,1]) {
    const tips = [[.13,-.17,.91],[.035,-.25,1.21],[-.096,-.59,1.41],[-.064,-.84,1.3],[.08,-.59,1.05]];
    fin(body,tips.map(([x,y,z])=>v(x,y,z*s).toArray()),base,edge,v(.155,-.38,s*.88),v(0,0,.1*s));
  }
}

function crocodile(model, body, skin) {
  const head = model.getObjectByName('Head');
  if (!head || skin.geometry.attributes.position.count !== 313) return;
  flankUV(skin.geometry);
  const tail = model.getObjectByName('Tail');
  tail?.traverse(part => { if (part.material?.name === 'mat_ca_sau') flankUV(part.geometry); });
  const b = beadwork(), muzzle = sculpture(), feet = sculpture();
  for (const part of head.children) if (part.material?.name.startsWith('mat_eye_')) part.visible = false;
  muzzle.place(.04,.053,0,.305,.229,.304,0x6e9f60);
  muzzle.place(.94,.084,0,.159,.089,.148,0x73ad68);
  for (const s of [-1,1]) {
    muzzle.place(.168,.209,.158*s,.161,.164,.135,0x669856);
    eye(b,s,.191,.222,.252,.101,0xf9b860);
    b.place(.204,.319,.315*s,.118,.021,.022,0x374e3c,0,0,-.27);
    muzzle.place(.983,.159,.075*s,.058,.038,.053,0x80b760);
    b.place(.997,.182,.092*s,.032,.018,.029,0x254443);
    for (let i=0;i<3;i++) b.place(.365+i*.113,.082+i%2*.027,s*(.219-i*.018),.029,.021,.019,0xfdd279);
    for (const x of [-.46,.44]) {
      feet.place(x+.055,-.244,s*.502,.139,.063,.096,0x578852);
      for (let i=-1;i<=1;i++) {
        feet.place(x+.15-.02*Math.abs(i),-.265,s*(.498+i*.066),.104,.041,.037,0x7fa74e,0,-s*i*.28);
        feet.place(x+.238-.02*Math.abs(i),-.268,s*(.498+i*.085),.048,.022,.028,0xffe3a2);
      }
    }
  }
  b.addTo(head);
  muzzle.addTo(head);
  feet.addTo(body);
}

export function dressRiverCreature(model, kind) {
  if (!species[kind] && kind !== 'ca_sau') return;
  const body = model.getObjectByName('Body');
  const skin = body?.children.find(c => c.material?.name === 'mat_' + kind);
  if (!skin) return;
  if (kind === 'ca_sau') crocodile(model, body, skin);
  else fish(model, kind, body, skin);
}
