// Original lettering and ornaments for the title screen. Rasterize once at
// double resolution so the Vietnamese marks stay intact on every platform.
let cached;
function paintTitle() {
  const canvas = document.createElement('canvas');
  canvas.width = 1440;
  canvas.height = 852;
  const g = canvas.getContext('2d');
  g.scale(2, 2);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const ink = '#103c4c', cream = '#fff6d5', gold = '#fbb342';
  function path(d, fill, stroke, width = 3) {
    const p = new Path2D(d);
    if (fill) { g.fillStyle = fill; g.fill(p); }
    if (stroke) { g.lineWidth = width; g.strokeStyle = stroke; g.stroke(p); }
  }
  function ellipse(x,y,a,b,angle,fill,outline,width = 3) {
    g.beginPath(); g.ellipse(x,y,a,b,angle,0,Math.PI*2);
    g.fillStyle = fill; g.fill();
    if (outline) { g.strokeStyle = outline; g.lineWidth = width; g.stroke(); }
  }
  function gradient(y1, y2, colors) {
    const grad = g.createLinearGradient(0,y1,0,y2);
    colors.forEach((c,i) => grad.addColorStop(i/(colors.length-1), c));
    return grad;
  }
  function leaf(x,y,r,s) {
    g.save(); g.translate(x,y); g.rotate(r); g.scale(s,s);
    const d = 'M0 0 Q-44 -35 -9 -86 Q33 -57 0 0Z';
    path(d,'#3caa73',cream,12); path(d,'#3caa73',ink,6);
    path('M-2 -9 Q-29 -45 -10 -81 Q0 -50 -2 -9Z','#a9d951');
    path('M0 -3 Q-13 -28 -9 -58',null,'#195861',4);
    g.restore();
  }
  function flower(x,y,s) {
    g.save(); g.translate(x,y); g.scale(s,s);
    for (const [color,w] of [[cream,14],[ink,7],['#ffcf4a',0]]) {
      for (let i=0;i<5;i++) {
        g.rotate(Math.PI*0.4);
        ellipse(0,-18,13,19,0,'#ffcf4a',w && color,w);
      }
    }
    ellipse(0,0,12,12,0,'#f17a30','#ffe9a2',3);
    ellipse(-3,-4,4,3,0,cream);
    g.restore();
  }
  function lotus(x,y,s) {
    g.save();g.translate(x,y);g.scale(s,s);
    ellipse(0,9,60,13,-0.05,'#2abb93',ink,6);
    for(const a of [0,-0.67,0.67,-1.15,1.15]) {
      g.save();g.rotate(a);
      const d = 'M0 3 C-19 -6 -22 -39 0 -65 C22 -39 19 -6 0 3Z';
      path(d,gradient(-63,0,['#fffad5','#ff99a1','#f35679']),ink,4);
      path('M0 -52 Q-11 -32 -3 -19',null,'#fff9e1',4);
      g.restore();
    }
    ellipse(0,0,16,7,0,'#ffd75b',ink,3);g.restore();
  }
  // Rice-bowl crest with rising steam, herbs and a pair of chopsticks.
  leaf(188,157,-0.88,1.06); leaf(188,152,-0.15,0.91);
  leaf(529,160,1.22,1.1); leaf(518,143,0.47,0.95);
  for (const [x1,x2] of [[390,487],[416,521]]) {
    const d = 'M'+x1+' 99 L'+x2+' 30';
    for (const [c,w] of [[cream,21],[ink,13],['#e58534',6]]) path(d,null,c,w);
  }
  for(const x of [320,350,380]) {
    g.save();g.translate(x, x===350 ? 8 : 21);
    path('M-6 46 C-20 24 16 20 7 0 C28 20 -2 30 -6 46Z',cream);
    g.restore();
  }
  ellipse(362,92,76,31,0,cream,ink,7);
  for(const [x,y,a] of [[309,80,-0.6],[323,75,-0.48],[337,77,0.21]]) ellipse(x,y,9,17,a,'#6ac769',ink,4);
  ellipse(389,77,23,22,0,'#fff9db',ink,4);ellipse(391,79,14,13,0,'#ffae1b');
  path('M276 87 Q362 100 444 87 Q432 152 357 152 Q293 149 276 87Z','#ef6140',cream,16);
  path('M276 87 Q362 100 444 87 Q432 152 357 152 Q293 149 276 87Z','#fa6949',ink,8);
  path('M290 101 Q361 111 430 101',null,'#ffe485',5);
  const banner = 'M156 142 Q350 95 556 142 L536 184 Q344 150 175 186Z';
  path(banner,ink,cream,16);path(banner,gradient(107,192,['#229994','#146679','#124859']),ink,7);
  path('M171 145 Q349 104 541 145',null,'#82dbbe',3);
  g.font = '900 47px "Segoe UI", system-ui, sans-serif';
  g.textAlign = 'center';g.fillStyle = '#fff9dc';
  const line = Array.from('QUÁN NỔI');
  let cursor = -line.reduce((a,c)=>a+g.measureText(c).width+3,0)/2;
  for (const c of line) {
    const half = (g.measureText(c).width+3)/2;
    const dx = cursor + half;
    g.save();g.translate(354+dx,166+dx*dx*0.00064);g.rotate(dx*0.00128);
    g.fillText(c,0,0);g.restore();cursor+=2*half;
  }
  flower(177,155,0.79);flower(535,151,0.65);
  // The sweep below the letters is the upturned bow of a sampan.
  const hull = 'M86 303 Q338 351 631 301 Q576 387 356 393 Q154 386 86 303Z';
  path(hull,ink,cream,17);path(hull,gradient(319,391,['#228d92','#0d5263','#10374e']),ink,8);
  path('M132 334 C251 369 443 369 575 330',null,'#fa9936',7);
  path('M157 353 Q358 399 547 348',null,'#ffda76',4);
  path('M123 379 Q224 402 299 397 M420 398 Q515 398 587 371 M307 410 Q357 416 392 410',null,'#f6ffd6',5);
  // Each glyph is a single rounded skeleton. Stroke all glyphs in layers
  // so adjacent outlines join without obscuring accents.
  const glyphs = [
    [129,269,-0.115,'M-52 -49 L-52 6 C-52 76 52 76 52 6 L52 -49'],
    [282,261,-0.045,'M-52 -52 L52 -52 M0 -52 L0 56'],
    [449,261,0.055,'M-53 -52 L-5 54 Q0 62 5 54 L53 -52'],
    [607,270,0.128,'M-52 -49 L0 7 L52 -49 M0 7 L0 51'],
  ];
  glyphs.push([115,182,-0.115,'M-12 8 L14 -9',0.67]);
  const letters = gradient(194,334,['#fffceb','#fff9cd','#ffe580','#ffb039']);
  for (const [extra,dy,c] of [[38,8,cream],[30,9,ink],[22,5,'#136068'],[15,0,ink],[6,4,'#d67628'],[1,1,'#fff7c4'],[-3,0,letters]]) {
    for (const [x,y,r,d,weight=1] of glyphs) {
      g.save();g.translate(x,y+dy);g.rotate(r);
      const p = new Path2D(d);
      g.lineWidth = 33*weight+extra*(weight < 1 ? 0.81 : 1);
      g.strokeStyle = c===letters ? gradient(194-y,334-y,['#fffce2','#fff5bf','#ffda68','#ffb144']) : c;
      g.stroke(p);g.restore();
    }
  }
  lotus(133,359,0.92);flower(589,353,0.7);
  for (const [x,y,s] of [[62,129,1.08],[95,98,0.46],[609,61,0.88],[659,169,0.63],[213,397,0.55],[494,384,0.52],[37,334,0.59]]) {
    g.save();g.translate(x,y);g.scale(s,s);
    path('M0 -21 Q3 -3 16 0 Q3 3 0 21 Q-3 3 -16 0 Q-3 -3 0 -21Z',gold,cream,4);
    g.restore();
  }
  return canvas;
}

export function drawTitle(ctx, x, y, width) {
  if (!cached) cached = paintTitle();
  ctx.save();
  ctx.shadowColor = 'rgba(12,41,55,0.35)';
  ctx.shadowOffsetY = width * 0.014;
  ctx.shadowBlur = width * 0.033;
  ctx.drawImage(cached, x, y, width, width*426/720);
  ctx.restore();
}
