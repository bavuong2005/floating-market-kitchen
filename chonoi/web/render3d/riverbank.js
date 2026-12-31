import * as THREE from '../vendor/three.module.min.js';
import { blade, DetailBatch } from './scenery.js';
import { MarketArt } from './market-art.js';
import { getContactShadowTexture } from './painted-textures.js';

const { PI, sin, cos } = Math;
const canopy = [0x44876a,0x60965a,0x47845d,0x87aa66,0x408278];

// Tán lá cắt mảng cứng kiểu hoạt hình (faceted low-poly 2-3 bậc sáng tối sắc nét).
function canopyLobe() {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const p=geo.attributes.position, c=[];
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const h=THREE.MathUtils.clamp(0.48+0.50*y+0.22*x,0,1);
    const w=1+0.10*sin(5*x+2*y)*cos(6*z-y);
    p.setXYZ(i,x*w,y*w,z*w);
    // A cool underside and one warm sunlit plane, with enough blue left
    // in both to keep the distant trees behind the market stalls.
    const b1 = THREE.MathUtils.smoothstep(h, 0.28, 0.35);
    const b2 = THREE.MathUtils.smoothstep(h, 0.65, 0.73);
    const r = 0.56 + b1 * 0.31 + b2 * 0.54;
    const g = 0.56 + b1 * 0.32 + b2 * 0.21;
    const b = 1.02 - b1 * 0.14 - b2 * 0.23;
    c.push(r, g, b);
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
  return geo;
}

export function riverbank(shore,heightAt) {
  const group=new THREE.Group();
  const tree = new DetailBatch(canopyLobe(),new THREE.MeshBasicMaterial({vertexColors:true}),32);
  const leaf = new DetailBatch(blade(0.67,0.16,0.61,6),new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}),24);
  const flower = new DetailBatch(new THREE.SphereGeometry(1,6,4),new THREE.MeshStandardMaterial({roughness:0.82}),24);
  const ao = new DetailBatch(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:getContactShadowTexture(),transparent:true,depthWrite:false}),22);
  for(let i=0;i<93;i++) {
    const x=-31+i*1.98;
    const z=shore(x)-12.5-4.1*sin(i*3.8);
    const y=heightAt(x,z);
    const gap = 1-0.56*Math.exp(-0.019*(x-1)*(x-1));
    const r=(1.87+0.59*sin(i*1.3)+0.43*cos(i*3.43))*gap;
    const tint=canopy[i%5];
    tree.place(x,y,z-12,r*3.4,r*2.2,r*1.7,0x6490b2);
    tree.place(x,y+0.27*r,z,r*1.63,r,r*1.05,tint);
    for(let j=0;j<12;j++) {
      const a=j*2.4+i, h=0.31+0.76*Math.abs(sin(a*2.61));
      const s=r*(0.53+0.17*cos(a*3.75));
      tree.place(x+cos(a)*r*1.24,y+h*r,z+sin(a)*r,s*1.36,s,s,tint);
      if(j%2===0) tree.place(x+cos(a)*r*1.38,y+h*r+s*0.57,z+sin(a)*r+s*0.39,s*0.72,s*0.58,s*0.74,tint);
    }
  }
  // Tamarind hedges, river ferns and little flowering shrubs hug the actual bank.
  for(let i=0;i<174;i++) {
    const x = -15+i*0.79+0.24*sin(i*3.52);
    const z = shore(x)-3.4-1.66*cos(i*3.63)-0.83*cos(i*0.47);
    const y=heightAt(x,z)-0.095;
    const s=0.76+0.42*cos(i*0.67)+0.21*cos(i*1.48);
    if(s<0.39) continue;
    ao.place(x,y+0.14,z,s*2.8,s*2.15,1,0xffffff,-PI/2);
    if(i%4===0) tree.place(x,y,z-0.69,s*1.71,s*1.1,s,canopy[i%5]);
    for(let j=0;j<16;j++) {
      const a=j*2.4;
      const h=(0.76+0.18*cos(j*3.5))*s*(j<5?1.48:0.89);
      leaf.place(x+0.39*sin(a)*s,y,z+cos(a)*s*0.45,h*0.238,h,h,
        [0x337c64,0x87ac52,0x63a261,0xbbca6c][(i+j)%4],j<5 ? 0.05 : 0.34,a,0.28*sin(a));
    }
    if(i%3) continue;
    for(let k=0;k<7;k++) {
      const fx=x+0.62*s*sin(k*2.4), fy=y+s*(0.64+0.19*cos(k*4.1)), fz=z+s*(0.28+0.38*cos(k*2.4));
      const hue = [0xff8e78,0xffc21e,0xff78a6,0xfff7dc][i%4];
      for(let j=0;j<4;j++) {
        const a=j*1.571+k;
        flower.place(fx+0.076*s*sin(a),fy+0.071*s*cos(a),fz,s*0.076,s*0.075,s*0.069,hue,0,0,-a);
      }
      flower.place(fx,fy,fz+s*0.059,s*0.063,s*0.063,s*0.046,0xff9f25);
    }
  }
  for(const batch of [tree,leaf,flower,ao]) batch.addTo(group);
  return group;
}

export function jettyDetails() {
  const group = new THREE.Group();
  const art = new MarketArt();
  art.bouquet(0.54,0.48,-2.06,0.212,0xff7778,0x308f8d);
  art.basket(3.43,0.48,-1.73,0.28);
  art.bouquet(3.59,0.48,-2.46,0.18,0xffc239,0xb74a39);
  for (const x of [0.25,3.75]) {
    art.rod.place(x,1.86,-3.15,0.048,2.32,0.048,0x874625);
    for (const dy of [0.0,0.065,0.126]) art.rod.place(x,2.77+dy,-3.15,0.061,0.044,0.061,0xf2bc67);
    art.round.place(x,3.01,-3.15,0.086,0.118,0.086,0xe9af49);
  }
  art.string([0.25,2.94,-3.15],[3.75,2.94,-3.15],0.28,10,0.99);
  art.string([3.75,2.94,-3.15],[12,5.32,-3.8],0.39,19,1.1);
  art.string([-4.5,4.24,-3.7],[0.25,2.94,-3.15],0.35,11,1.12);
  art.lantern(0.25,2.42,-3.12,0.195);
  art.lantern(3.75,2.49,-3.12,0.195);
  art.rod.place(0.25,2.742,-3.11,0.013,0.25,0.013,0xf69640);
  art.rod.place(3.75,2.79,-3.11,0.013,0.25,0.013,0xf69640);
  for (let i=0;i<7;i++) {
    for (const z of [-1.2,-3.19]) {
      for (const dx of [-0.147,0.147]) art.rod.place(0.44+i*0.52+dx,0.481,z,0.016,0.008,0.016,0x623b2a);
    }
  }
  for(const x of [0.25,3.75]) {
    art.shade(x,0.48,-1.25,0.83,0.55);
    art.shade(x,0.48,-3.15,0.83,0.55);
  }
  art.lakeFlowers(-0.19,0.07,0.87,0.51);
  art.lakeFlowers(1.53,0.055,0.07,0.32);
  art.lakeFlowers(3.18,0.085,-0.39,0.39);
  art.lakeFlowers(-0.6,0.055,-2.55,0.45);
  art.finish(group);
  return group;
}

export function actorShadows(positions = [[1.3,-2.05],[2.68,-1.95]]) {
  const art = new MarketArt();
  for (const [x,z] of positions) {
    art.shade(x,0.48,z,1.27,0.84);
    for(const d of [-1,1]) art.shade(x+d*0.12,0.482,z+0.035,0.34,0.39);
  }
  const group = new THREE.Group();
  art.finish(group);
  return group;
}

// Fitted against the local pivots of the seven stilt houses.
export function veranda(style) {
  const group = new THREE.Group();
  const art = new MarketArt();
  const trim = [0x117f78,0xe2653b,0x146e80][style];
  art.box.place(0,3.51,-0.52,4.62,0.51,2.41,0x743e20);
  art.box.place(0,3.87,-0.29,4.61,0.21,1.52,0x9a562a);
  art.box.place(0,3.28,2.3,6.35,0.18,0.12,trim);
  art.rod.place(0,3.38,2.34,0.046,6.45,0.046,0xffc55a,0,0,PI/2);
  art.box.place(0,1,1.9,5.47,0.12,0.12,trim);
  for(let j=0;j<18;j++) {
    const x=-2.975+j*0.35;
    art.round.place(x,3.17,2.3,0.181,0.114,0.04,trim);
  }
  for(const x of [-2.45,2.45]) {
    for(const y of [1.23,1.81,3.08]) art.rod.place(x,y,1.55,0.145,0.15,0.145,trim);
  }
  for (let i=0;i<6;i++) art.box.place(-0.95,1.42+i*0.255,0.744,0.91,0.033,0.05,0x9b5536);
  art.box.place(1.05,1.66,0.79,1.68,0.09,0.43,0x914724);
  art.box.place(1.05,2.86,0.82,1.65,0.14,0.46,trim,-0.18);
  for(const x of [-1.86,1.46]) art.bouquet(x,1.14,1.31,0.25,style===1 ? 0xffc138 : 0xff6d8c,trim);
  art.basket(-0.17,1.14,1.48,0.39);
  art.basket(0.41,1.14,1.55,0.26);
  art.string([-2.38,3.15,1.74],[2.4,3.15,1.74],0.27,11,1.1);
  art.lantern(2.12,2.63,1.65,0.27);
  art.rod.place(2.12,3.04,1.64,0.012,0.29,0.012,0x583325);
  art.finish(group);
  return group;
}
