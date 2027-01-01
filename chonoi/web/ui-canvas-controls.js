// Native buttons mirror the current Canvas hit list. Their positions and visible
// focus ring come from the same rectangles as pointer input, including transitions.
const keyName={ESC:'Escape',ENTER:'Enter',SPACE:'Space','SHIFT+R':'Shift+R'};
const tracks={music:'nhạc nền',ambience:'môi trường',effects:'hiệu ứng'};
function accessibleName(button,state){
  if(button.id.startsWith('volume:')){
    const [,track,n]=button.id.split(':');
    return (Number(n)<0?'Giảm ':'Tăng ')+tracks[track]+', '+Math.round(state.volumeMix[track]*100)+'%';
  }
  return button.accessible||button.label||button.id;
}
export function createCanvasControls(state,activate){
  const panel=document.getElementById('canvas-controls');
  const live=document.getElementById('canvas-status');
  const controls=new Map();
  const focusMemory=new Map();
  let mode='',previous='',voice='';
  const isModal=()=>state.audioSettings?'settings':
    state.paused&&['play','shop'].includes(state.uiScreen)?'pause':
    state.cookPicker?'cook':state.counterPicker?'counter':'';
  const buttonFor=id=>state.buttons.find(b=>b.id===id&&!b.disabled);
  function focus(id){
    const node=controls.get(id);
    if(!node||node.disabled)return false;
    node.focus({preventScroll:true});return true;
  }
  function make(id){
    const node=document.createElement('button');node.type='button';node.dataset.control=id;
    node.addEventListener('click',()=>{if(buttonFor(id))activate(id)});
    node.addEventListener('focus',()=>{
      state.focusButtonId=id;focusMemory.set(mode,id);
      if(state.cookPicker&&!state.audioSettings)state.cookPicker.focus=id;
    });
    node.addEventListener('blur',()=>{if(state.focusButtonId===id)state.focusButtonId=null});
    controls.set(id,node);return node;
  }
  function sync(){
    const modal=isModal(),context=state.uiScreen+'-'+modal;
    const line=['dayDialogue','endingDialogue'].includes(state.uiScreen)?state.dayDialogue()[state.dialogueLine]?.words:'';
    const announcement=state.offline?'Mất kết nối. Đang thử lại.':state.snap?.error?'Lượt chơi đã dừng. Xem chi tiết trong cửa sổ chạy game.':state.serviceMessage||state.cookPicker?.error||state.shopFlash||line||'';
    if(announcement!==voice){voice=announcement;live.textContent=voice;}
    const buttons=state.buttons;
    const key=context+'|'+buttons.map(b=>b.id+'='+accessibleName(b,state)+':'+!!b.disabled+':'+b.selected+':'+b.key).join('|');
    if(previous===key)return;
    const old=mode,wasFocused=panel.contains(document.activeElement);
    const changed=context!==old;
    mode=context;previous=key;
    const ids=new Set(buttons.map(b=>b.id));
    for(const [id,node] of controls)if(!ids.has(id)){node.remove();controls.delete(id);}
    for(const [i,b] of buttons.entries()){
      const node=controls.get(b.id)||make(b.id);
      if(panel.children[i]!==node)panel.insertBefore(node,panel.children[i]||null);
      const label=accessibleName(b,state);
      if(node.textContent!==label)node.textContent=label;
      node.disabled=!!b.disabled;
      if(b.key)node.setAttribute('aria-keyshortcuts',keyName[b.key]||b.key);
      else node.removeAttribute('aria-keyshortcuts');
      if(b.selected!==undefined)node.setAttribute('aria-pressed',String(!!b.selected));
      else node.removeAttribute('aria-pressed');
    }
    if(changed){
      if(modal)focus(focusMemory.get(context))||focus(state.cookPicker?.focus)||focus(buttons.find(b=>!b.disabled)?.id);
      else if(old.startsWith(state.uiScreen+'-')&&wasFocused)focus(focusMemory.get(context));
      else if(wasFocused&&state.uiScreen!=='play'){
        focus(focusMemory.get(context))||focus(buttons.find(b=>b.key==='ENTER'&&!b.disabled)?.id)||focus(buttons.find(b=>!b.disabled)?.id);
      }
    }else if(wasFocused&&!panel.contains(document.activeElement)){
      focus(focusMemory.get(context))||focus(buttons.find(b=>!b.disabled)?.id);
    }
  }
  function keydown(e){
    const node=document.activeElement;
    if(e.key==='Tab'){
      if(!isModal())return false;
      const enabled=[...panel.children].filter(n=>!n.disabled);
      const i=enabled.indexOf(node);
      if(enabled.length)enabled[(i+(e.shiftKey?-1:1)+enabled.length)%enabled.length].focus({preventScroll:true});
      e.preventDefault();return true;
    }
    if(!panel.contains(node))return false;
    if(e.key==='Enter'||e.key===' '){
      e.preventDefault();
      if(!e.repeat&&buttonFor(node.dataset.control))node.click();
      return true;
    }
    if(isModal()&&['ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(e.key)){
      e.preventDefault();
      const enabled=[...panel.children].filter(n=>!n.disabled);
      const delta=['ArrowLeft','ArrowUp'].includes(e.key)?-1:1;
      if(enabled.length)enabled[(enabled.indexOf(node)+delta+enabled.length)%enabled.length].focus({preventScroll:true});
      return true;
    }
    if(!isModal()&&state.uiScreen==='play'&&/^(w|a|s|d|e|arrow.*)$/i.test(e.key))node.blur();
    return false;
  }
  return {sync,keydown,focus};
}
