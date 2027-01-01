// The thumb can slide between axes without leaving the canvas or releasing
// another finger's action. Keyboard and touch each own their own held state.
export function stickBounds(w,h) {
  const size = Math.min(112, Math.round(w * .26), Math.round(h * .26));
  return {x:12, y:h-12-size, w:size, h:size};
}

export function stickVector(x,y,area) {
  const a=(x-area.x)*2/area.w-1, b=(y-area.y)*2/area.h-1;
  const limit=Math.max(.18, Math.hypot(a,b)*.38);
  return [Math.abs(a)>limit?Math.sign(a):0, Math.abs(b)>limit?Math.sign(b):0];
}

export function createStick(canvas,state,change) {
  let pointer=null, lastPress=null;
  const set=([x,y])=>{
    if(x===state.stickX && y===state.stickY)return;
    state.stickX=x;state.stickY=y;change();
  };
  function clear(){
    pointer=null;
    state.stickX=state.stickY=0;
  }
  clear();
  canvas.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch')return;
    if(e.pointerId===lastPress)lastPress=null;
    state.touchUi=true;
    const area=state.stickArea;
    if(!area || pointer!==null || e.clientX<area.x || e.clientX>area.x+area.w ||
        e.clientY<area.y || e.clientY>area.y+area.h)return;
    e.preventDefault();e.stopImmediatePropagation();
    pointer=lastPress=e.pointerId;
    canvas.setPointerCapture(pointer);
    set(stickVector(e.clientX,e.clientY,area));
  });
  canvas.addEventListener('click',e=>{
    if(e.pointerId===lastPress){lastPress=null;e.stopImmediatePropagation();}
  });
  canvas.addEventListener('pointermove',e=>{
    if(pointer!==e.pointerId || !state.stickArea)return;
    set(stickVector(e.clientX,e.clientY,state.stickArea));
  });
  function release(e){
    if(e && pointer!==e.pointerId)return;
    pointer=null;set([0,0]);
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,release);
  window.addEventListener('resize',()=>release());
  return {clear};
}

export function drawStick(ctx,state,area) {
  const r=area.w*.5, ink=state.highContrast?'#ffe600':'#fff8e5';
  ctx.save();ctx.translate(area.x+r,area.y+r);
  ctx.fillStyle=state.highContrast?'#061719':'rgba(12,60,62,.82)';
  ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.lineCap='round';ctx.lineJoin='round';
  ctx.beginPath();ctx.arc(0,0,r-1,0,Math.PI*2);ctx.fill();ctx.stroke();
  for(let i=0;i<4;i++){
    ctx.beginPath();ctx.moveTo(-6,-r+18);ctx.lineTo(0,-r+12);ctx.lineTo(6,-r+18);ctx.stroke();
    ctx.rotate(Math.PI/2);
  }
  ctx.beginPath();ctx.arc(state.stickX*r*.37,state.stickY*r*.37,r*.29,0,Math.PI*2);
  ctx.fillStyle=state.stickX||state.stickY?'#ffcc62':ink;ctx.fill();ctx.restore();
}
