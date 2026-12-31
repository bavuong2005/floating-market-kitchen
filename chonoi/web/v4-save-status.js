// Presentation only. The server decides failure context, recovery and saved label.
const phases={gather:'Trên dòng sông',quan:'Bếp nhà nổi',shop:'Cuối ngày'};
export function checkpointLabel(label){
  if(!label)return 'Chưa có checkpoint';
  if(typeof label==='string')return 'Checkpoint: '+label;
  return 'Checkpoint đã lưu: ngày '+label.day+' · '+(label.finished?'Đã kết thúc':phases[label.phase]||label.phase);
}
export function saveStatusView(snap){
  const status=snap.save_status;
  if(!status)return null;
  return{...status,label:checkpointLabel(status.checkpoint),
    warning:['write_failed','profile_blocked'].includes(status.kind)};
}
export function renderSaveStatus(root,snap,onResume,{always=false}={}){
  const view=saveStatusView(snap);
  root.hidden=!view||(!always&&view.kind==='ok');
  if(!view)return;
  if(!root._saveNodes){
    const doc=root.ownerDocument,make=tag=>{const n=doc.createElement(tag);root.append(n);return n;};
    const message=make('p'),label=make('p'),button=make('button'),hint=make('small');
    button.type='button';button.textContent='Trở về checkpoint';
    root._saveNodes={message,label,button,hint};
  }
  const {message,label,button,hint}=root._saveNodes;
  root.dataset.kind=view.kind;root.classList.toggle('warning',view.warning);
  message.setAttribute('role',view.warning?'alert':'status');
  const set=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
  set(message,view.message||'Tiến độ đầu pha đã được lưu.');
  set(label,view.label);
  button.disabled=!view.can_resume;button.onclick=()=>onResume();
  set(hint,view.can_resume?'Tiến độ chưa lưu sẽ được chơi lại sau khi xác nhận.':'Chưa có checkpoint để khôi phục.');
}
