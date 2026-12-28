import * as THREE from '../vendor/three.module.min.js';
import { blade, DetailBatch, glowMaterial } from './scenery.js';
import { getContactShadowTexture, getSoftGlowSpriteTexture } from './painted-textures.js';
import { PETIT_GLOBALS } from './petit-shaders.js';

const { PI, sin, cos } = Math;
const satin = () => new THREE.MeshStandardMaterial({ roughness: 0.78 });
const backlit = () => new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const gleam = (hex, value) => new THREE.Color(hex).multiplyScalar(value);

// A garland is one curved rope plus a single draw for all the fabric pennants.
// The hem has a second colour, and the two corners at the top stay pinned.
function pennantGeometry() {
  const geo = new THREE.BufferGeometry();
  const verts = [], colors = [], idx = [];
  const rows = [0,0.07,0.12,0.28,0.58,0.83,1];
  rows.forEach((v,i) => {
    for (let j=-1;j<=1;j++) {
      const shade = (j ? 0.87 : 1.15) * (i === 1 || i === 2 ? 1.5 : 1-v*0.29);
      verts.push(j*0.5*(1-v*0.97)+0.1*v*v, -v, (0.32+0.12*j)*v*v+0.05*sin(v*PI));
      colors.push(shade, shade, shade*0.95);
    }
    if (i) {
      const a = 3*i;
      idx.push(a-3,a-2,a, a,a-2,a+1, a-2,a-1,a+1, a+1,a-1,a+2);
    }
  });
  geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(idx);
  return geo;
}

function cloth() {
  const m = backlit();
  m.onBeforeCompile = shader => {
    shader.uniforms.uBreeze = PETIT_GLOBALS.uWindAmp;
    shader.uniforms.uTime = PETIT_GLOBALS.uTime;
    shader.vertexShader = 'uniform float uBreeze,uTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float flutter = sin(uTime * 2.1 + instanceMatrix[3].x * 1.8 + position.y * 2.1);
      transformed.z += flutter * position.y * position.y * 0.15 * uBreeze;
      transformed.x += flutter * position.y * 0.065 * uBreeze;
    `);
  };
  return m;
}

function silkLantern() {
  const geo = new THREE.SphereGeometry(1,16,10);
  const pos = geo.attributes.position, colors = [];
  for (let i=0; i<pos.count; i++) {
    const h = pos.getY(i), a = Math.atan2(pos.getZ(i),pos.getX(i));
    const rib = 0.9 + 0.105 * cos(a*8);
    const t = 1-h*h;
    colors.push((1+0.88*t)*rib, (0.105+0.55*t*t)*rib, 0.024+0.12*t*t*t);
    pos.setXYZ(i,pos.getX(i)*(1+0.19*h*h),h,pos.getZ(i)*(1+0.19*h*h));
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return geo;
}

// Accumulate small objects across the whole set instead of a separate draw per petal.
export class MarketArt {
  constructor(span = Infinity) {
    const solid = satin();
    const batch = (geo,mat = solid) => new DetailBatch(geo,mat,span);
    this.round = batch(new THREE.SphereGeometry(1,9,6));
    this.box = batch(new THREE.BoxGeometry(1,1,1));
    this.rod = batch(new THREE.CylinderGeometry(1,1,1,10));
    this.rim = batch(new THREE.TorusGeometry(1,0.068,5,20));
    this.pot = batch(new THREE.CylinderGeometry(1,0.72,1,16));
    this.leaf = batch(blade(0.56,0.18,0.54,6),backlit());
    this.petal = batch(blade(0.55,0.17,0.58,5),backlit());
    this.flag = batch(pennantGeometry(),cloth());
    this.lamp = batch(silkLantern(),new THREE.MeshBasicMaterial({vertexColors:true}));
    this.light = batch(new THREE.SphereGeometry(1,7,5),new THREE.MeshBasicMaterial());
    this.halo = batch(new THREE.PlaneGeometry(1,1),glowMaterial(getSoftGlowSpriteTexture(),0xffb543,0.3));
    this.ao = batch(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:getContactShadowTexture(),
      transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
  }

  shade(x,y,z,w,d) {
    this.ao.place(x,y+0.006,z,w,d,1,0xffffff,-PI/2);
  }

  lantern(x,y,z,r,night = false) {
    this.lamp.place(x,y,z,r,r*1.12,r,night ? 0xffcc90 : 0xffbd72);
    for (const side of [-1,1]) {
      this.rod.place(x,y+side*r*1.035,z,r*0.56,r*0.26,r*0.56,0x7a3d26);
      this.rod.place(x,y+side*r*0.914,z,r*0.69,r*0.075,r*0.69,0xffb531);
    }
    this.rod.place(x,y-r*1.45,z,r*0.075,r*0.67,r*0.075,0xbe3723);
    this.round.place(x,y-r*1.49,z,r*0.146,r*0.17,r*0.146,0xffbf36);
    this.pot.place(x,y-r*1.91,z,r*0.24,r*0.61,r*0.24,0xf2482c,PI);
    this.halo.place(x,y+r*(night ? 0.46 : 0),z+r*0.93,r*5.5,r*5.5,1,night ? 0xff8634 : 0xffc366,night ? -0.64 : 0);
  }

  string(a,b,sag,n,scale=1,night=false) {
    const [x,y,z] = a;
    const dx = b[0]-x, dy = b[1]-y, dz = b[2]-z;
    const length = Math.hypot(dx,dz);
    const azimuth = Math.atan2(-dz,dx);
    const at = t => [x + dx*t, y + dy*t - 4*t*(1-t)*sag, z + dz*t];
    const colors = [0xf5694b,0xffc44d,0x26bdb0,0xfff4c2,0xf38a94];
    for (let j=0; j<n*2; j++) {
      const t = (j+0.5)/(2*n);
      const slope = Math.atan2(dy-4*sag*(1-2*t),length);
      this.rod.place(...at(t),0.012*scale,length/(n*2*cos(slope))+0.014,0.012*scale,0x683e2a,0,azimuth,slope-PI/2);
    }
    for (let i=0;i<n;i++) {
      const t = (i+0.5)/n, [fx,fy,fz] = at(t);
      const slope = Math.atan2(dy-4*sag*(1-2*t),length);
      this.flag.place(fx,fy,fz,0.66*length/n,0.29*scale,0.25*scale,colors[i%5],0,azimuth,slope);
      const [lx,ly,lz] = at((i+1)/n);
      this.light.place(lx,ly-0.016*scale,lz,0.029*scale,0.039*scale,0.029*scale,gleam(0xffdb7d,night ? 3.3 : 1.5));
      this.halo.place(lx,ly,lz+0.03,scale*0.36,scale*0.36,1,0xffcf88,night ? -0.68 : 0);
    }
  }

  bouquet(x,y,z,r,petals=0xff829a,pot=0x177c84) {
    this.shade(x,y,z,r*3.4,r*3);
    this.pot.place(x,y+0.625*r,z,r,r*1.25,r,pot);
    this.rod.place(x,y+1.16*r,z,1.06*r,0.27*r,1.06*r,pot);
    this.rod.place(x,y+0.98*r,z,r,0.13*r,r,0xffde8e);
    this.rod.place(x,y+1.3*r,z,r*0.91,0.025*r,r*0.91,0x63383a);
    for (let j=0;j<19;j++) {
      const a = j*2.4, h = 0.84 + 0.49*cos(j*2.86);
      this.leaf.place(x+r*0.55*sin(a),y+1.21*r,z+r*0.55*cos(a),0.35*r,1.89*r,1.65*r,
        [0x54ab45,0x9bca40,0x26a273][j%3],h,a);
    }
    for (let j=0;j<9;j++) {
      const a=j*2.4;
      const fx=x+0.91*r*sin(a), fy=y+(2.35+0.37*cos(j))*r, fz=z+r*0.95*cos(a);
      this.rod.place(fx,fy-0.44*r,fz,0.052*r,1.04*r,0.052*r,0x39924f);
      for (let k=0;k<5;k++) {
        this.petal.place(fx,fy,fz,0.19*r,0.45*r,0.42*r,j%3 ? petals : 0xffefba,0.56,k*1.257);
      }
      this.round.place(fx,fy+0.12*r,fz,0.155*r,0.14*r,0.155*r,0xffb120);
    }
  }

  // Woven fruit baskets and picked leaves for the jetty and food stalls.
  basket(x,y,z,r) {
    this.shade(x,y,z,3.2*r,3.2*r);
    this.pot.place(x,y+r*0.43,z,r,0.86*r,r,0xc98a45);
    for (let i=0;i<6;i++) {
      const a = (0.78+0.048*i)*r;
      this.rim.place(x,y+r*(0.12+0.15*i),z,a,a,a,i%2 ? 0xe6ad62 : 0xb36f34,PI/2);
    }
    for (let i=0;i<12;i++) {
      const a = i*2.4, t = i/12;
      const fx=x+r*0.82*sin(a)*t, fy=y+r*(1.43-t*0.64), fz=z+r*0.82*cos(a)*t;
      this.round.place(fx,fy,fz,r*0.33,r*0.33,r*0.33,[0xff9821,0xf9523f,0xffb728,0xb9d53b][i%4]);
      this.leaf.place(fx,fy+r*0.28,fz,r*0.12,r*0.31,r*0.39,0x65ad47,0.47,a);
    }
  }

  lakeFlowers(x,y,z,r,night=false) {
    for (let j=0;j<6;j++) {
      const a=j*2.4, w=r*(0.64+0.3*cos(j*1.4));
      this.round.place(x+r*1.05*sin(a), y+0.015*sin(a), z+r*0.78*cos(a),w,0.048*r,0.84*w,
        night ? 0x15807f : j%2 ? 0x58b56a : 0x148d71,0.035,a,0.05);
    }
    for(let j=0;j<16;j++) {
      const outside = j<9;
      this.petal.place(x,y+0.017,z,r*(outside ? 0.24 : 0.18),0.82*r,0.75*r,
        outside ? 0xff68a1 : 0xffbbcb,outside ? 0.52 : 0.02,j*2.4);
    }
    this.light.place(x,y+0.41*r,z,0.21*r,0.24*r,0.21*r,gleam(0xffcd55,night ? 2.2 : 1));
    if (night) this.halo.place(x,y+0.5*r,z+0.32*r,2*r,2*r,1,0xffad4a,-0.7);
  }

  finish(parent) {
    for (const b of Object.values(this)) {
      b.addTo(parent,b === this.box || b === this.pot);
    }
  }
}
