import * as THREE from '../vendor/three.module.min.js';
import { DetailBatch, glowMaterial } from './scenery.js';
import { MarketArt } from './market-art.js';
import { getSoftGlowSpriteTexture } from './painted-textures.js';
import { applyPetitMaterial, PETIT_GLOBALS } from './petit-shaders.js';

const {sin, cos, PI} = Math;
const BRASS = 0xd9a265, GREEN = 0x2a6364, PLUM = 0x784658;

function texture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function createDeckTexture() {
  const rand = (i) => Math.sin((i + 0.415) * 129.3127) * 0.5 + 0.5;
  return texture(1024, 640, (g, w, h) => {
    const rh = h/26;
    g.fillStyle = '#693e34';
    g.fillRect(0,0,w,h);
    for (let j=0;j<26;j++) {
      const y = rh*j, step = 282+45*rand(j), offset = step*rand(j+27);
      for (let i=-1;i<5;i++) {
        const x = i*step + offset, v = rand(i*69+j*27);
        const a = 39 + v * 7;
        const band = g.createLinearGradient(x,y,x,y+rh);
        band.addColorStop(0, 'hsl('+ (27+v*5) +' 43% '+(a+6)+'%)');
        band.addColorStop(0.14, 'hsl('+ (21+v*6) +' 40% '+(a+2)+'%)');
        band.addColorStop(1, 'hsl('+ (22+v*5) +' 36% '+a+'%)');
        g.fillStyle = band;
        g.fillRect(x+1.5,y+1.2,step-1.7,rh-1.25);
        for(let k=0;k<9;k++) {
          const r=rand(j*13+k+i*67);
          const xx=x+step*r, yy=y+2+rand(k*13+i*82+j*5)*(rh-4);
          g.strokeStyle = k%3?'rgba(82,43,39,.16)':'rgba(255,214,156,.16)';
          g.lineWidth = k%2?0.65:1.1;
          g.beginPath();
          g.moveTo(x+3, yy);
          g.bezierCurveTo(xx-30,yy,xx+30,yy+5*r,x+step-3,yy+2.1*sin(k+j));
          g.stroke();
        }
        if (i%2===j%2) {
          g.fillStyle = '#875b47';
          for (const yy of [y+6.2,y+rh-5.8]) {
            for (const xx of [x+6,x+step-7]) {
              g.beginPath();
              g.arc(xx,yy,1.25,0,2*PI);
              g.fill();
            }
          }
        }
      }
    }
  });
}

function roofTile() {
  const p=[], color=[], index=[];
  for (let row=0;row<4;row++) {
    const width=[0.93,0.98,1,1.03][row];
    const z=[-0.5,-0.29,0.4,0.5][row];
    for (let j=0;j<=8;j++) {
      const a=j*PI/8;
      p.push(cos(a)*width,sin(a)*(row===3?1.06:1),z);
      const f=0.66+sin(a)*0.41+(row===2?0.11:row===3?-0.17:0);
      color.push(f*0.87,f,Math.min(1.15,f+0.04));
      if (row && j) {
        const n=row*9+j;
        index.push(n-10,n-9,n-1,n-1,n-9,n);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function trimCurve(parent, points, radius, color, roughness = 0.6) {
  const curve = new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, points.length*3), radius, 7),
    new THREE.MeshStandardMaterial({ color, roughness }));
  parent.add(mesh);
}

function buildRoof(parent, art) {
  const width=18, center=8, start=center-width/2;
  const lift=x=>0.71 * Math.pow(Math.abs(x-center)/(width/2),7);
  const surface=(x,z)=>4.45 - 0.395*(z+0.99) + 0.083*cos((z+0.88)*2.35)+lift(x);
  const p=[], idx=[];
  for (let j=0;j<=12;j++) {
    const z=-1.22+j*0.237;
    for(let i=0;i<=36;i++) {
      const x=start+i*width/36;
      p.push(x,surface(x,z)-0.035,z);
      if(i&&j){const n=j*37+i;idx.push(n-38,n-1,n-37,n-37,n-1,n);}
    }
  }
  const under = new THREE.BufferGeometry();
  under.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  under.setIndex(idx);
  under.computeVertexNormals();
  const base = new THREE.Mesh(under,new THREE.MeshStandardMaterial({color:0x204646,side:THREE.DoubleSide,roughness:0.83}));
  base.castShadow=true;
  parent.add(base);
  const tileMat = applyPetitMaterial(new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.9,metalness:0.0,side:THREE.DoubleSide}), {
    rimColor: 0xacdec9, rimStrength: 0.23, shadowLift: 0x162448, toonStrength: 0.90, toonCrisp: 0.032,
  });
  const tiles = new DetailBatch(roofTile(),tileMat);
  for (let i=0;i<54;i++) {
    const x=start+(i+0.5)*width/54;
    for (let j=0;j<7;j++) {
      const z=-1.005+j*0.39;
      const y=surface(x,z), slope=(surface(x,z-0.02)-surface(x,z+0.02))/0.04;
      const glaze=sin(i*8.71+j*11.27)*0.5+0.5;
      tiles.place(x,y,z,0.172,0.13+0.018*glaze,0.452,
        [0x2c5c64,0x326a6e,0x407477,0x558880,0x467873][Math.floor(glaze*4.99)],Math.atan(slope));
    }
    const z=1.60, y=surface(x,z);
    art.round.place(x,y+0.026,z,0.144,0.086,0.076,0x326e69);
    art.round.place(x,y+0.031,z+0.048,0.083,0.043,0.038,0x63ac99);
  }
  tiles.addTo(parent);
  const line = (z,d)=>Array.from({length:21},(_,i)=>{
    const x=start+i*width/20;
    return [x,surface(x,z)+d,z];
  });
  trimCurve(parent,line(1.59,-0.105),0.117,0x22484c,0.59);
  trimCurve(parent,line(1.67,-0.181),0.032,BRASS,0.55);
  trimCurve(parent,line(-1.11,0.105),0.17,0x48877b,0.45);
  trimCurve(parent,line(-1.14,0.236),0.043,0xf3b877,0.51);
  for (const side of [-1,1]) {
    const x=center+side*width/2, z=-1.10, y=surface(x,z)+0.1;
    trimCurve(parent,[[x-0.73*side,y-0.32,z],[x-0.2*side,y-0.13,z],
      [x+0.22*side,y+0.21,z],[x+0.26*side,y+0.45,z],[x+0.12*side,y+0.58,z]],0.105,GREEN);
    art.round.place(x+side*0.13,y+0.57,z,0.088,0.094,0.095,BRASS);
  }
}

function signOutline(p) {
  p.moveTo(-1.84,0.42);
  p.bezierCurveTo(-1.48,0.41,-1.29,0.54,0,0.55);
  p.bezierCurveTo(1.29,0.54,1.48,0.41,1.84,0.42);
  p.quadraticCurveTo(2.04,0.42,2.04,0.24);
  p.lineTo(2.04,-0.22);
  p.quadraticCurveTo(2.03,-0.4,1.84,-0.4);
  p.bezierCurveTo(1.32,-0.43,0.91,-0.52,0,-0.55);
  p.bezierCurveTo(-0.91,-0.52,-1.32,-0.43,-1.84,-0.4);
  p.quadraticCurveTo(-2.03,-0.4,-2.04,-0.22);
  p.lineTo(-2.04,0.24);
  p.quadraticCurveTo(-2.04,0.42,-1.84,0.42);
  p.closePath();
}

function signFace(lit) {
  return texture(1024,280,(g,w,h)=>{
    g.save();
    g.translate(w/2,h/2);
    g.scale(w/4.14,-h/1.14);
    g.beginPath();
    signOutline(g);
    g.clip();
    const c = g.createLinearGradient(0,-0.53,0,0.53);
    c.addColorStop(0,lit?'#0d4c58':'#1b4148');
    c.addColorStop(1,lit?'#3b9d88':'#376959');
    g.fillStyle=c;
    g.fillRect(-2.1,-0.62,4.2,1.24);
    for(let i=0;i<19;i++){
      const y=-0.55+i*0.066;
      g.beginPath();
      g.moveTo(-2.08,y);
      for(let x=-2.08;x<2.1;x+=0.07)g.lineTo(x,y+0.016*sin(x*6.8+i*1.4)+0.014*cos(x*3.2-i*0.8));
      g.strokeStyle=i%2?'rgba(116,48,29,.13)':'rgba(255,229,184,.13)';
      g.lineWidth=0.012;
      g.stroke();
    }
    g.strokeStyle=lit?'#e8b367':'#b49059';
    g.lineWidth=0.13;
    g.beginPath();
    signOutline(g);
    g.stroke();
    g.scale(0.947,0.83);
    g.strokeStyle='#d9b26d';
    g.lineWidth=0.012;
    g.beginPath();
    signOutline(g);
    g.stroke();
    g.restore();
    // A small painted water lily on both sides of the lettering.
    for (const x of [137,887]) {
      g.save();g.translate(x,144);
      for (let i=-2;i<=2;i++) {
        g.rotate(i*0.38);
        g.beginPath();
        g.moveTo(0,22);
        g.bezierCurveTo(-21,-6,-9,-17,0,-34);
        g.bezierCurveTo(12,-20,21,-5,0,22);
        g.fillStyle=i%2?'#efb77f':'#e19c73';g.fill();
        g.rotate(-i*0.38);
      }
      g.beginPath();g.ellipse(0,25,38,5,0,0,PI*2);g.fillStyle='#c7c983';g.fill();
      g.restore();
    }
    g.font='900 101px Georgia, serif';
    g.textAlign='center';g.textBaseline='middle';
    g.lineJoin='round';g.lineWidth=6;g.strokeStyle='#26423f';
    g.strokeText('QUÁN ÚT VY',w/2,142,638);
    g.fillStyle=lit?'#fff3b7':'#f5d799';
    g.fillText('QUÁN ÚT VY',w/2,139,638);
  });
}

function buildSign(parent, art) {
  const shape = new THREE.Shape();
  signOutline(shape);
  const geo = new THREE.ExtrudeGeometry(shape,{depth:0.095,bevelEnabled:true,bevelThickness:0.046,
    bevelSize:0.046,bevelSegments:2,curveSegments:12});
  const sign = new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:0x92583a,roughness:0.72}));
  sign.position.set(8,3.07,1.53);
  parent.add(sign);
  const signTexDim = signFace(false), signTexLit = signFace(true);
  const signMat = new THREE.MeshStandardMaterial({map:signTexDim,roughness:0.85,alphaTest:0.38,
    emissiveMap:signTexDim,emissive:0xffe6bb,emissiveIntensity:0.16});
  const face = new THREE.Mesh(new THREE.PlaneGeometry(4.14,1.14),signMat);
  face.position.z=0.145;
  sign.add(face);
  for(const x of [6.52,9.48]) {
    art.rod.place(x,3.63,1.54,0.028,0.36,0.028,BRASS,0.28);
    art.rim.place(x,3.45,1.7,0.08,0.08,0.08,BRASS);
  }
  return {signMat,signTexDim,signTexLit};
}

function curtainGeometry() {
  const p=[], color=[], ids=[];
  for (let r=0;r<=8;r++){
    const v=r/8;
    for(let i=0;i<=18;i++){
      const u=i/18,w=cos(u*PI*6),fade=0.73+(w+1)*0.16;
      p.push((u-0.5)*(1-0.43*sin(v*PI*0.83)), -v+0.10*u*v*v, w*(0.055+v*0.03));
      const f=(v===0||v===0.875)?fade*1.26:fade;
      color.push(f,f*(v===0.875?1:0.94),f*(v===0.875?0.65:1));
      if(r&&i){const n=r*19+i;ids.push(n-20,n-1,n-19,n-19,n-1,n);}
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  g.setIndex(ids);
  g.computeVertexNormals();
  return g;
}

function buildWall(parent, art) {
  const curtains=new DetailBatch(curtainGeometry(),new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:0.97}));
  const insetGlow=glowMaterial(getSoftGlowSpriteTexture(),0xffc66b,0.26);
  const glow = new DetailBatch(new THREE.PlaneGeometry(1,1),insetGlow);
  const panes = new DetailBatch(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0xffb77d,
    roughness:0.76,emissive:0xff9f53,emissiveIntensity:0.5}));
  for (const [i,x] of [2.1,5.18,10.91,14.06].entries()) {
    const z=-0.285,w=1.96,b=0.86,h=1.72;
    art.box.place(x,b+h/2,z,w+0.12,h+0.15,0.14,GREEN);
    art.box.place(x,b+0.025,z+0.115,w+0.29,0.1,0.32,BRASS);
    for(let j=0;j<3;j++){
      panes.place(x+(j-1)*0.595,b+h/2,z+0.09,0.53,h-0.20,0.015,j===1?0xffd49b:0xffac69);
      art.box.place(x+(j-1)*0.595,b+h*0.46,z+0.12,0.56,0.035,0.04,0x9a654a);
    }
    const cloth=i===0||i===3?0x577e81:PLUM;
    curtains.place(x-w*0.31,b+h+0.015,z+0.16,0.77,1.13,1,cloth);
    curtains.place(x+w*0.31,b+h+0.015,z+0.16,0.77,1.13,1,cloth,0,PI);
    art.rod.place(x,b+h+0.055,z+0.18,0.042,w+0.19,0.042,BRASS,0,0,PI/2);
    for(const s of [-1,1]) art.round.place(x+s*(w*0.5+0.105),b+h+0.055,z+0.18,0.06,0.059,0.06,BRASS);
    glow.place(x,b+h*0.5,z+0.1,2.9,2.7,1,0xffc38c);
  }
  curtains.addTo(parent);
  panes.addTo(parent);
  glow.addTo(parent);
  // Painted wall plates and ledges with small bowls. Interaction props go in front of them.
  for(const [x,y,c] of [[7.05,1.9,0xbad9c3],[8.05,2.18,0xf5b477],[9.04,1.86,0x99a6d3]]){
    art.round.place(x,y,-0.29,0.34,0.34,0.13,c);
    art.rim.place(x,y,-0.164,0.31,0.31,0.31,0x936643);
    for (let j=0;j<5;j++) {
      const a=j*2*PI/5;
      art.round.place(x+0.11*sin(a),y+0.11*cos(a),-0.155,0.048,0.11,0.016,0x3a6f6e,0,0,-a);
    }
    art.round.place(x,y,-0.138,0.046,0.046,0.014,0xe8a84c);
  }
  art.box.place(8.05,0.71,-0.16,2.83,0.14,0.44,0x594340);
  for (let j=0;j<5;j++) {
    const x=7.01+j*0.51,y=0.8,r=0.12+0.04*sin(j*2);
    art.pot.place(x,y+r*0.55,-0.12,r,r*1.1,r,[0xc9d4bc,0x769891,0x6c8eac,0xefbb7a,0xcc9fb0][j]);
    art.rim.place(x,y+r*1.11,-0.12,r,r,r,0xd5b184,PI/2);
    art.round.place(x,y+r*1.08,-0.12,r*0.92,0.019,r*0.92,0x584042);
  }
}

function buildRails(art) {
  for (const [s,x,from,to] of [[-1,-0.53,-0.43,10.46],[1,16.52,-0.43,3.22],[1,16.52,6.78,10.46]]) {
    const len=to-from;
    const mid=(from+to)/2;
    art.box.place(x,0.95,mid,0.165,0.118,len,GREEN);
    art.box.place(x,0.33,mid,0.129,0.096,len,0x6a4c47);
    art.box.place(x+s*0.085,0.933,mid,0.022,0.034,len,BRASS);
    for(let j=0;j<=Math.floor(len/0.84);j++){
      const z=from+0.12+j*(len-0.24)/Math.floor(len/0.84);
      const post=j%3===0||to-z<0.17;
      art.pot.place(x,0.584,z,post?0.098:0.049,post?1.12:0.73,post?0.098:0.049,post?GREEN:0x94674d);
      if (post) {
        art.rod.place(x,1.11,z,0.12,0.061,0.12,BRASS);
        art.round.place(x,1.15,z,0.083,0.051,0.083,0xd3ad86);
      }
    }
  }
  for (let i=0;i<8;i++) {
    const x=-0.4+i*2.38;
    art.rim.place(x,0.115,10.44,0.182,0.182,0.182,BRASS,PI/2);
    art.round.place(x,0.345,10.44,0.169,0.034,0.169,0x9a704f);
  }
  for(const [x,z] of [[0.16,8.85],[15.87,8.86],[0.1,1.2],[15.93,1.17]]){
    art.box.place(x,0.18,z,0.42,0.24,0.38,GREEN);
    art.box.place(x,0.31,z,0.45,0.08,0.41,0x836044);
    art.light.place(x,0.43,z,0.105,0.125,0.105,new THREE.Color(0xffaf4b).multiplyScalar(1.5));
    art.pot.place(x,0.62,z,0.19,0.13,0.19,0x476867);
    art.halo.place(x,0.47,z+0.11,0.9,0.9,1,0xffbc65,-0.57);
  }
}

// A woven runner folds over the front plank. The centre remains clear for
// plated meals, the two dirty bowls and the upgraded seat's lantern.
function tableRunner() {
  const map = texture(256,512,(g,w,h) => {
    g.fillStyle='#f6d89c'; g.fillRect(0,0,w,h);
    g.fillStyle='rgba(191,58,48,0.50)';
    for(let i=0;i<h;i+=32){
      g.fillRect(i,0,16,h); g.fillRect(0,i,w,16);
    }
    for(const x of [0,w-18]){
      g.fillStyle='#9b3439'; g.fillRect(x,0,18,h);
      g.fillStyle='#ffda7b'; g.fillRect(x+7,0,4,h);
    }
    for(const y of [20,32,468,480]){
      g.fillStyle='#ffe5a1'; g.fillRect(0,y,w,6);
    }
    g.fillStyle='#155b5f'; g.fillRect(0,399,w,64);
    for(let k=0;k<7;k++) {
      const x=21+k*36;
      g.save();g.translate(x,430);g.rotate(PI/4);
      g.fillStyle='#ffcd73';g.fillRect(-10,-10,20,20);
      g.fillStyle='#a64c3e';g.fillRect(-5,-5,10,10);g.restore();
    }
  });
  const points=[],uv=[],indices=[];
  const rows=[[.798,-.597,0],[.8,.57,.725],[.794,.61,.754],[.773,.62,.773],[.662,.625,.837],[.463,.647,1]];
  for(const [i,[y,z,v]] of rows.entries()){
    for(let j=0;j<=12;j++){
      const u=j/12, drop=Math.max(0,v-.75)*4;
      points.push((u-.5)*.748,y+drop*.008*cos(6*PI*u),z+drop*(.026+.025*sin(6*PI*u)));
      uv.push(u,1-v);
      const a=i*13+j;
      if(i && j) indices.push(a-14,a-1,a-13,a-13,a-1,a);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(indices); geo.computeVertexNormals();
  const cloth=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map,roughness:0.97,side:THREE.DoubleSide}));
  cloth.receiveShadow=true;
  return cloth;
}

// A single instanced garnish layer follows the dish from the menu thumbnails
// to the serving tray and the close-up. Different garnishes identify the meals.
const brothLevel = { chao_trang: .20, canh_chua_ca_loc: .22, lau_mam: .25, lau_ca_linh_dien_dien: .23 };
function finishMeal(model,id) {
  const soup = brothLevel[id];
  const grilled = id === 'ca_loc_nuong_trui' || id === 'ca_keo_nuong';
  if (!soup && !grilled && id !== 'goi_bong_sung') return;
  const art = new DetailBatch(new THREE.SphereGeometry(1,10,6),new THREE.MeshStandardMaterial({roughness:.61}));
  const herb = (x,y,z,r) => {
    for (let k=0;k<5;k++) {
      const a = k*2.39;
      art.place(x+r*.49*sin(a),y+.014*(k%2),z+r*.49*cos(a),.31*r,.13*r,.71*r,
        [0x459343,0x77ba38,0xaccf4b][k%3],-.31,a,.08*sin(a));
    }
  };
  if (soup) {
    const porridge = id === 'chao_trang';
    for(let i=0;i<23;i++) {
      const a = i*2.4, r = (porridge ? .27 : .34)*Math.sqrt((i+.5)/23);
      const x = cos(a)*r, z = sin(a)*r;
      const color = porridge ? [0xffdf98,0xf3b66b,0xfff3d8,0x74b143] : [0xff9043,0xffdf63,0x72a83c,0xe95833];
      art.place(x,soup+.008,z,.012,.012,.027,color[i%4],0,1.27*a);
    }
    herb(-.044,porridge ? .22 : .289,.006,.078);
    if (porridge || id==='canh_chua_ca_loc') {
      const glaze = new DetailBatch(new THREE.TorusGeometry(1,.019,6,40),
        new THREE.MeshStandardMaterial({roughness:.39}));
      const radius = porridge ? .371 : .431;
      for (const offset of [0,-.036]) {
        const r = radius+offset*.55;
        glaze.place(0,soup+.023+offset,0,r,r,r,offset ? 0x56a4ab : 0x276095,PI/2);
      }
      glaze.addTo(model);
    }
  } else if (grilled) {
    if (id==='ca_loc_nuong_trui') {
      for (let j=-2;j<=2;j++) {
        const x=j*.076, y=.248-.023*(j/2)**2;
        for (const side of [-1,1]) {
          art.place(x,y-.031,.074*side,.012,.01,.093,0x803c20,side*.55,.22);
          art.place(x+.013,y-.028,.074*side,.008,.006,.089,0xffbf60,side*.55,.22);
        }
      }
      for(const side of [-1,1]) art.place(.252,.153,.067*side,.022,.021,.014,0x582822);
    }
    herb(-.148,.08,.219,.094);
    for(let k=0;k<6;k++) art.place(.041+.016*k,.076+.009*sin(k),.216-.002*k*k,.014,.014,.024,0xe44124,0,1.45);
  } else {
    for (let i=0;i<29;i++) {
      const a = i*2.4, r = .27*Math.sqrt((i+1)/29);
      art.place(r*cos(a),.32-.6*r,r*sin(a),.019,.016,.068,[0xffbdad,0xffefd1,0xa5ce42][i%3],.21,a);
    }
    herb(0,.304,0,.098);
  }
  art.addTo(model);
}

export function dressDiningProp(model,kind){
  if(kind!=='table' && kind!=='counter')return finishMeal(model,kind);
  const root=model.getObjectByName('Root');
  if(!root?.children.some(c=>c.material?.name==='mat_wood_plank'))return;
  const art=new MarketArt();
  if(kind==='table' && root.getObjectByName('SeatAnchor')){
    root.add(tableRunner());
    // Give the paper lamp a little bronze cage. Both the lamp and the
    // cushion belong to the same optional seating upgrade.
    const upgrade = root.getObjectByName('UpgradeSeat');
    const lamp = upgrade?.children.find(m => m.material?.name === 'mat_lantern_glow');
    if (lamp) {
      lamp.material = lamp.material.clone();
      lamp.material.emissive.setHex(0xfd771f);
      lamp.material.emissiveIntensity = .38;
      lamp.material.color.setHex(0xffab4f);
      const frame = new DetailBatch(new THREE.CylinderGeometry(1,1,1,12), new THREE.MeshStandardMaterial());
      for (const y of [.828,.986]) frame.place(-.60,y,-.36,.076,.035,.076,0x955833);
      frame.place(-.60,1.014,-.36,.031,.023,.031,BRASS);
      for (let i=0; i<6; i++) {
        const a = i*PI/3;
        frame.place(-.60+.087*cos(a),.907,-.36+.087*sin(a),.006,.135,.006,0xb16b35);
      }
      frame.addTo(upgrade);
    }
    // A glazed chopstick cup and a porcelain tea bowl on the right corner.
    const x=.641,z=-.366;
    art.pot.place(x,.926,z,.112,.257,.112,0xfce6bc);
    for(const dy of [-.076,.064,.105]) art.rod.place(x,.926+dy,z,.107+dy*.095,.024,.107+dy*.095,0x28668b);
    art.rod.place(x,1.057,z,.093,.009,.093,0x58352b);
    for(let j=0;j<6;j++){
      const a=j*2.4;
      art.rod.place(x+.096*cos(a),1.15,z+.087*sin(a),.013,.41+.063*cos(j),.013,j%3?0x9a4825:0xd8a447,
        .226*sin(a),0,-.28*cos(a));
    }
    art.pot.place(.622,.853,.006,.107,.106,.107,0xfff1d6);
    art.rod.place(.622,.911,.006,.091,.009,.091,0x985023);
    art.rod.place(.622,.867,.006,.102,.027,.102,0x316b8d);
    for(const s of [-1,1]){
      art.box.place(.724*s,.628,.48,.151,.081,.155,BRASS);
      art.box.place(.724*s,.088,.48,.133,.09,.133,GREEN);
    }
    art.shade(.63,.798,-.18,.62,.96);
    art.shade(-1.055,.012,0,.88,.82);
  }else if(kind==='counter' && root.getObjectByName('SlotAnchor0')){
    art.box.place(0,.42,.482,2.3,.697,.052,GREEN);
    for(const y of [.126,.728]) art.box.place(0,y,.519,2.34,.036,.041,BRASS);
    for(const x of [-1.13,-.405,.405,1.13]) art.box.place(x,.423,.519,.035,.58,.05,BRASS);
    for(const x of [-.758,0,.758]) {
      art.box.place(x,.416,.535,.285,.285,.027,BRASS,0,0,PI/4);
      art.box.place(x,.416,.553,.225,.225,.025,0x934739,0,0,PI/4);
      for(let j=0;j<5;j++){
        const a=j*PI*.4;
        art.round.place(x-.061*sin(a),.416+.061*cos(a),.575,.036,.059,.015,0xffdd79,0,0,a);
      }
    }
    art.box.place(0,.858,.558,2.57,.038,.016,BRASS);
  }
  art.finish(root);
}

function farShore(art, scene) {
  // Silhouettes of stilt houses along the opposite bank, seen in portrait
  // and when looking past the sides of the roof. Windows share the lamp batch.
  const windows=new DetailBatch(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial());
  for(let i=-6;i<=6;i++) {
    const x=8+i*7.6+1.55*cos(i*2.43), z=-26+3.35*sin(i*4.7), y=.73+.35*sin(i*2.3);
    const warm=new THREE.Color(i%2?0xff956e:0xffc476).multiplyScalar(.85);
    art.round.place(x,-.5,z-3,9.6,1.5,5.3,0x204569);
    for(let j=0;j<6;j++){
      const r=1.8+1.54*(1+cos(i*4.1+j*2.9));
      art.round.place(x+j*1.7-4,r*.42-0.2,z-5+.77*sin(j),r*.88,r,r, j%2?0x1b4b57:0x193652);
    }
    if((i+2)%4===0)continue;
    const scale=.84+.174*sin(i*2.31+1.3), width=5.07*scale;
    const h=2.63+.49*sin(i*3.87), roof=i%3?0x286b77:0x985260;
    art.box.place(x,y+h*.5,z,width,h,3.6,i%2?0x795268:0x486782);
    art.box.place(x,y,z+.38,width+.68,.27,4.74,0x805760);
    art.box.place(x,y+.73,z+2.54,width+.52,.09,.14,0xbb7d6a);
    art.box.place(x,y+h+1.08,z,width+1.18,.14,.28,0x916a65);
    for (const s of [-1,1]) {
      art.box.place(x,y+h+.46,z+s*1.15,width+1.05,.23,2.81,roof,.43*s);
      art.rod.place(x+s*width*.46,y+h*.5,z+2.47,.104,h,.104,0x694454);
      art.rod.place(x+s*width*.46,y*.45-.2,z+2.38,.166,y+1.09,.166,0x523b4f);
      const wx=x+s*width*.24, wy=y+h*.52;
      art.box.place(wx,wy,z+1.825,width*.31,h*.61,.11,0x162841);
      for(const j of [-1,1]) {
        if(s===1 && i%2 && j===1)continue;
        windows.place(wx+j*width*.07,wy,z+1.906,width*.115,h*.51,.065,warm);
      }
      art.box.place(wx,wy+.14,z+1.96,width*.29,.06,.07,0x6d4938);
      art.halo.place(wx,wy,z+2,3.1,2.51,1,0xffb353,-.39);
      for(let k=0;k<7;k++) art.halo.place(wx+.33*sin(4.3*k),-.475,z+3.05+k*.6,1.9-.14*k,.39,1,0xff8c42,-PI/2);
    }
    art.lantern(x-width*.43,y+h-.6,z+2.76,.29,true);
  }
  windows.addTo(scene);
  // Little floating candles and broken amber trails at the edges of the market.
  const locations=[[-6.5,-5.6],[-5.2,-6.2],[21,-6.3],[22.8,-5],[-3.54,5.24],[20.4,7.34],
    [2.9,14.3],[3.71,14.91],[11.7,15.31],[13.2,14.35],[6.1,-11.5],[10.7,-12.5]];
  for(const [i,[x,z]] of locations.entries()){
    const r=.21+.047*sin(i*2.64);
    art.pot.place(x,-.477,z,r*1.59,.15,r*1.59,0x923449);
    art.lamp.place(x,-.228,z,r,r*1.25,r,0xffe9a4);
    art.rod.place(x,-.228+r*1.17,z,r*.55,.049,r*.55,0xa04432);
    art.halo.place(x,-.12,z+.178,1.9,1.9,1,0xffb65c,-.71);
    for(let j=0;j<5;j++){
      const w=r*(3-j*.41);
      art.halo.place(x+sin(j*4.2+i)*.078,-.513,z+.33+j*.199,w,.18,1,0xffbb68,-PI/2);
    }
  }
}

export function buildQuanArt(house, scene) {
  const art=new MarketArt();
  buildRoof(house,art);
  buildRails(art);
  buildWall(house,art);
  const sign=buildSign(house,art);
  const lanternNodes=[];
  // Additional lanterns appear after the first two nights as the shop grows.
  for (const [day,list] of [[1,[0.85,4.95,11.05,15.15]],[3,[2.83,13.17]]]) {
    const group=new THREE.Group(), lamps = new MarketArt();
    group.userData.fromDay=day;
    group.visible=day===1;
    for(const x of list) {
      const y=2.88+0.125*cos((x-8)*0.48), z=1.59, scale=day===1?0.27:0.22;
      lamps.rod.place(x,y+0.51,z,0.017,0.49,0.017,0x603d2c);
      lamps.lantern(x,y,z,scale,true);
    }
    lamps.finish(group);
    house.add(group);
    lanternNodes.push(group);
  }
  art.string([-0.39,3.5,1.54],[5.79,3.46,1.54],0.29,9,0.61,true);
  art.string([10.23,3.46,1.54],[16.39,3.5,1.54],0.29,9,0.61,true);
  for (const [x,z,s] of [[-0.14,0.71,0.36],[16.07,0.67,0.37],[0.27,9.47,0.39],[15.94,9.52,0.42]]) {
    art.bouquet(x,0.05,z,s,z>5?0xff9aba:0xffce83,z>5?0x316a7c:0x375e5a);
    art.bouquet(x<8?x+0.43:x-0.43,0.05,z+0.34,s*0.63,0xffaaa2,0x97715d);
  }
  for (const [x,z,y] of [[9.13,0.19,0.05],[6.71,0.19,0.05]]) art.basket(x,y,z,0.27);
  const pools=new DetailBatch(new THREE.PlaneGeometry(1,1),glowMaterial(getSoftGlowSpriteTexture(),0xffbb75,0.18));
  for (const [x,z,w,d] of [[2.9,1.52,6.7,5.5],[12.3,1.69,6.3,5.9],[5.2,6.2,7.4,5.0],[11.3,6.2,6.1,4.1]]){
    pools.place(x,0.054,z,w,d,1,0xffbf89,-PI/2);
  }
  pools.addTo(house);
  art.finish(house);

  const shore=new MarketArt();
  farShore(shore, scene);
  // Keep the boat opening on the right and the submerged steps free of lily pads.
  for (const [x,z,r] of [[-1.95,1.1,.43],[-2.57,2.1,.28],[17.95,.58,.42],[18.62,1.67,.37],
    [-2.22,8.1,.48],[-2.92,8.97,.32],[17.92,8.39,.48],[19.2,9.1,.37],
    [0.52,12.18,.48],[1.9,11.93,.31],[-0.82,12.8,.30],[15.86,12.09,.37],[16.89,12.48,.27]]) {
    shore.lakeFlowers(x,-0.515,z,r,true);
  }
  shore.finish(scene);
  return {...sign,lanternNodes};
}

// Animated fireflies use a single point draw. Small soft glows stay readable at any zoom.
export function makeQuanFireflies() {
  const positions=[], phases=[];
  const anchors=[[0,1.6,9.6],[15.7,1.6,9.6],[0.3,1.5,0.6],[15.7,1.4,0.6],[-2.3,0.41,7.4],[18.5,0.6,8.6],
    [0.3,0.39,12.1],[16.2,0.47,11.9],[6.2,2.27,1.5],[10.5,2.4,1.2]];
  for (let i=0;i<38;i++) {
    const [x,y,z]=anchors[i%anchors.length];
    positions.push(x+0.78*sin(i*7.5),y+0.33*cos(i*4.3),z+0.77*sin(i*5.7));
    phases.push(i*1.37);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('phase',new THREE.Float32BufferAttribute(phases,1));
  const material=new THREE.ShaderMaterial({
    uniforms:{uTime:PETIT_GLOBALS.uTime,uMotion:PETIT_GLOBALS.uWindAmp,uSize:{value:155}},
    vertexShader:`
      attribute float phase;
      uniform float uTime,uMotion,uSize;
      varying float glow;
      void main(){
        float t=uTime*0.8+phase;
        vec3 p=position+vec3(sin(t*1.1)*.43,sin(t*1.7)*.24,cos(t*.9)*.45)*uMotion;
        vec4 v=modelViewMatrix*vec4(p,1.);
        glow=.58+.3*sin(t*2.6);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp(uSize*glow/-v.z,2.,17.);
      }`,
    fragmentShader:`
      varying float glow;
      void main(){
        float d=length(gl_PointCoord-.5)*2.;
        float a=pow(max(0.,1.-d),2.6)*glow;
        gl_FragColor=vec4(1.,.63+.23*(1.-d),.26,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
  });
  const mesh=new THREE.Points(geo,material);
  mesh.frustumCulled=false;
  return mesh;
}
