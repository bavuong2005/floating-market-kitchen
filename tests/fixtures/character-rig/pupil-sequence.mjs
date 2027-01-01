// Identical controller inputs for the Node deformation test and browser capture.
export const pupilKinds = ['hoc_sinh_nam','hoc_sinh_nu'];
export const pupilFrames = 360;
export function pupilState(frame,copy=0,sex=0) {
  const t=frame/30, time=t+copy*.73+sex*.17;
  const action=['idle','walk','turn','look','talk','react','idle','walk'][Math.floor(frame/45)%8];
  const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
  const q=(time+.32)%3.14;
  let blink=smooth((q-.88)/.083)*(1-smooth((q-.991)/.137));
  if (frame>=180 && frame<225) {
    const f=(frame-180+copy*20)%45;
    blink=smooth((f-5)/10)*(1-smooth((f-19)/12));
  }
  return {dt:1/30, time, action, speed:action==='walk'?.86:0,
    lookYaw:action==='turn'||action==='look' ? .47*Math.sin(3.5*time) : .115*Math.sin(2*time),
    phase:(t*1.52+copy*.35+sex*.18)%1,blink,reducedMotion:frame>=320,paused:frame>=250&&frame<262};
}
