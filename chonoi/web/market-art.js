// Small vector motifs shared by the HUD, the album and the dialogue window.
// Paths are defined once, and at a scale that stays crisp on high-DPI screens.
const leaf = new Path2D('M0 1 Q-14 -9 0 -24 Q14 -9 0 1Z');
const petal = new Path2D('M0 1 C-6 -1 -10 -11 -1 -21 Q0 -22 1 -21 C10 -11 6 -1 0 1Z');
const heart = new Path2D('M0 11 C-3 7 -13 1 -12 -6 C-11 -13 -4 -13 0 -8 C5 -14 12 -12 12 -5 C12 1 4 8 0 11Z');
const sparkle = new Path2D('M0 -10 Q1 -1 8 0 Q1 1 0 10 Q-1 1 -8 0 Q-1 -1 0 -10Z');
const hands = new Path2D('M0 -6 V0 L4 2');
const pad = new Path2D('M-23 0 C-21 -5 8 -5 22 0 Q26 7 0 8 Q-22 7 -23 0Z');
const stitch = new Path2D('M-8 1 Q0 -6 8 1');
const vest = new Path2D('M-12 11 L-12 0 Q-7 -2 -8 -10 L-4 -12 Q0 -5 4 -12 L8 -10 Q7 -2 12 0 L12 11 Q5 13 0 10 Q-5 13 -12 11Z');
const flame = new Path2D('M-5 8 Q-7 4 -3 1 Q-3 4 -1 4 Q2 2 1 -2 Q9 4 4 9 Q-1 12 -5 8Z');
const seam = new Path2D('M-10 1 Q0 7 10 1 M0 -7 L0 9');
const propColors = {
  oxygen: '#b3e5dc', hp: '#ffe1b0', basket: '#dbe7ab',
  cooler: '#c0dfed', stove: '#ffcfb6', seat: '#f4d1d2',
};

function disc(g, x, y, r, fill, stroke) {
  g.beginPath(); g.arc(x, y, r, 0, Math.PI*2); g.fillStyle = fill; g.fill();
  if (stroke) { g.strokeStyle = stroke; g.stroke(); }
}

export function motif(g, id, x, y, size) {
  g.save();
  g.translate(x, y);
  g.scale(size/28, size/28);
  g.lineJoin = g.lineCap = 'round';
  g.lineWidth = 1.6;
  const paint = (d, fill, stroke) => {
    g.fillStyle = fill; g.fill(d);
    if (stroke) { g.strokeStyle = stroke; g.stroke(d); }
  };
  if (id === 'lotus') {
    g.scale(.59,.59); g.translate(0,6);
    paint(pad,'#53c7a7','#16524c');
    for (const a of [-1.21,1.21,-.61,.61,0]) {
      g.save(); g.rotate(a);
      paint(petal, a===0 ? '#ffacb4' : Math.abs(a)<1 ? '#ff7d93' : '#ffe4c8','#944256');
      g.scale(.54,.77); paint(petal, a===0 ? '#fff5cf' : '#ffc4bf');
      g.restore();
    }
    g.scale(1,.62);disc(g,0,0,6,'#ffc749','#925331');
  } else if (id === 'flower') {
    g.scale(.69,.69); g.rotate(-.26);
    for (let i=0;i<5;i++) {
      g.rotate(2*Math.PI/5);
      disc(g,0,-10,8.8,'#ffcc57','#fffbdf');
    }
    disc(g,0,0,6.3,'#ee803c','#fff6c1');
  } else if (id === 'spark') {
    paint(sparkle, '#fff8bb', '#e2a13d');
  } else if (id === 'heart') {
    paint(heart, '#fd6861', '#a83d3b');
    disc(g,-6,-6,2.3,'#ffd5b7');
  } else if (id === 'clock') {
    disc(g,0,0,12,'#ffc95a','#a6632f');
    disc(g,0,0,9.1,'#fff9de','#d4833d');
    g.lineWidth=2.3;g.strokeStyle='#653f31';g.stroke(hands);
    disc(g,0,0,1.7,'#b55530');
  } else if (id === 'coin') {
    disc(g,0,1.6,11.6,'#e99638','#a76223');
    disc(g,0,-.9,11.1,'#ffdc57','#bc7729');
    disc(g,0,-.9,8,'#ffbe32','#ffe891');
    g.rotate(Math.PI/4);g.fillStyle='#ffe88c';g.fillRect(-4,-5,7,7);
    g.fillStyle='#b56a2f';g.fillRect(-3.2,-4,5.3,5.3);
  } else if (id === 'basket') {
    g.lineWidth=2.1;g.strokeStyle='#90472b';g.stroke(stitch);
    g.translate(0,-1);g.scale(.43,.43);g.rotate(-.61);
    paint(leaf,'#74bf66','#246953');g.rotate(1.29);paint(leaf,'#b1d864','#38684c');
    g.rotate(-.68);g.scale(1/.43,1/.43);g.translate(0,1);
    g.fillStyle='#ffc45a';g.beginPath();g.roundRect(-11,-2,22,13,[2,2,7,7]);g.fill();g.stroke();
    g.fillStyle='#c7773e';g.fillRect(-10,1,20,2);g.fillRect(-8,6,16,1.5);
  }
  g.restore();
}

// Match the shapes and trim of the equipment in the river and dining room.
export function equipment(g,id,x,y,size) {
  g.save();
  g.translate(x,y); g.scale(size/38,size/38);
  g.lineJoin=g.lineCap='round'; g.lineWidth=1.5;
  disc(g,0,0,18,propColors[id] || '#f7db97','#fffcdd');
  const shape = (x,y,w,h,r,fill,stroke) => {
    g.beginPath(); g.roundRect(x,y,w,h,r);
    g.fillStyle=fill; g.fill();
    if (stroke) { g.strokeStyle=stroke; g.stroke(); }
  };
  if (id==='oxygen') {
    g.rotate(.34);
    shape(-3,-14,6,6,1.5,'#ffbf51','#874521');
    shape(-7.5,-10,15,23,6,'#24b8b3','#134854');
    for (const dy of [-6,5]) shape(-7.5,dy,15,3,1,'#ffce52','#b97530');
    shape(-4.6,-1.6,2.5,5,2,'#e6ffff');
    disc(g,8.4,-10.7,2.7,'#f2ffff','#379da0');disc(g,11,-4,1.6,'#ecffff','#379da0');
  } else if (id==='hp') {
    g.rotate(-.18);g.fillStyle='#ff8540';g.strokeStyle='#914331';g.fill(vest);g.stroke(vest);
    for (const cx of [-6,6]) shape(cx-3,-1,6,3,1,'#fff2ba');
    shape(-11,5,22,3,1,'#654445');shape(-3,4,6,5,1,'#ffdb86','#7c5029');
    g.beginPath();g.moveTo(0,-6);g.lineTo(0,4);g.stroke();
  } else if (id==='stove') {
    shape(-9,-5,18,17,4,'#c65f46','#653138');
    shape(-6,0,12,10,[5,5,2,2],'#5a2b2b');
    g.fillStyle='#ffbb32';g.fill(flame);
    shape(-11,-10,22,8,[2,2,6,6],'#8f5441','#482d29');
    shape(-12,-11,24,3,2,'#ffbe63','#a85a35');
  } else if (id==='cooler') {
    g.rotate(-.13);shape(-11,-7,22,17,4,'#5aaabe','#265978');
    shape(-12,-10,24,6,2,'#c1faff','#386485');
    g.strokeStyle='#fff';g.lineWidth=2;
    for(let i=0;i<3;i++){g.beginPath();g.moveTo(0,-2);g.lineTo(0,6);g.stroke();g.translate(0,2);g.rotate(Math.PI/3);g.translate(0,-2);}
  } else if (id==='seat') {
    g.rotate(-.14);shape(-13,-8,26,17,6,'#ee826a','#8e4036');
    g.strokeStyle='#af473f';g.stroke(seam);
    motif(g,'flower',0,0,14);
  } else motif(g,'basket',0,0,32);
  g.restore();
}

export function panelRibbon(g,cx,cy,width,height) {
  g.save();g.translate(cx,cy);
  const edge=width/2, sy=height/2;
  const paint=g.createLinearGradient(0,-sy,0,sy);
  paint.addColorStop(0,'#328b77');paint.addColorStop(1,'#155850');
  const plate=(pad,stroke,fill)=>{
    const w=edge-pad, y=sy-pad;
    g.beginPath();g.moveTo(-w+16,-y);g.lineTo(w-16,-y);
    for(const s of [1,-1]) {
      g.bezierCurveTo(w-6,-y,w-12,-y*.48,w,-y*.36);
      g.lineTo(w,y*.36);g.bezierCurveTo(w-12,y*.48,w-6,y,w-16,y);
      g.lineTo(-w+16,y);g.rotate(Math.PI);
    }
    g.closePath();
    if (fill) {g.fillStyle=fill;g.fill();}
    g.strokeStyle=stroke;g.stroke();
  };
  g.lineWidth=2.2;plate(0,'#b97938',paint);
  g.lineWidth=1.35;plate(3,'#ffe4a5');
  for (const dir of [-1,1]) {
    motif(g,'flower',dir*(edge-16),0,height*.46);
    motif(g,'spark',dir*(edge+12),0,height*.47);
  }
  g.restore();
}

export function cameo(g, portrait, cx, cy, size, member, selected, highContrast) {
  g.save();
  const r = size/2;
  g.shadowColor = 'rgba(49,29,17,.29)'; g.shadowBlur=8; g.shadowOffsetY=3;
  g.lineWidth=selected ? 3 : 2;
  disc(g,cx,cy,r,selected ? '#ffcc53' : '#f5ddb4',highContrast ? '#ffff00' : '#fffaf0');
  g.shadowColor='transparent';
  const bg = g.createLinearGradient(cx,cy-r,cx,cy+r);
  bg.addColorStop(0,member.light); bg.addColorStop(1,member.color);
  const inset = Math.min(6,size*.055);
  g.lineWidth=1.2;
  disc(g,cx,cy,r-inset,bg,highContrast ? '#000' : selected ? '#bd691c' : member.color);
  g.clip();
  if (size > 100) {
    motif(g,'spark',cx-.68*r,cy+.3*r,r*.17);
    motif(g,'spark',cx+.65*r,cy-.52*r,r*.24);
  }
  if (portrait) g.drawImage(portrait,cx-r+inset,cy-r+inset,size-2*inset,size-2*inset);
  g.restore();
}

export function waveBorder(g, x, y, w, color) {
  g.save();g.translate(x,y);g.strokeStyle=color;g.lineWidth=1.4;
  g.beginPath();
  for (let i=0;i+18<=w;i+=18) {
    g.moveTo(i,3);g.quadraticCurveTo(i+9,-6,i+18,3);
    g.moveTo(i,7);g.quadraticCurveTo(i+9,-2,i+18,7);
  }
  g.stroke(); g.restore();
}
