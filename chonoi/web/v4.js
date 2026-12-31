import {keepDialogFocus} from './ui-dialog.js';
import {mark, keycap, shortcut, populateMarks} from './ui-marks.js';
import {createOrderLayout,createNoticeLayout} from './ui-table-labels.js';
import {createWorld3D} from './render3d/index.js';
import {createPanels,el,name} from './v4-panels.js';
import {PHASE,BUYER,clock,seconds,ticketName,ticketState,sortedTickets,appointmentNeeds,cookedLabel,friendlyError,hasShortage} from './v4-model.js';
import {createStatePoller,createPauseController,createCommandSender,createPostQueue,statePollDelay} from './v4-session.js';
import {createVisualEventFeed} from './v4-events.js';
import {updateLiveSave,updateSheetSave} from './ui-save.js';
import './acoustic-audio.js';
import {isV41,tipView,deliveryTargets,fishPrompt,feedbackForEvent} from './v41-ui.js';
import {createGameplayAudio} from './v41-audio.js';

const $=id=>document.getElementById(id),client=crypto.randomUUID(),keys=new Set(),visualFeed=createVisualEventFeed();
let snap,world,panels,busy=false,inputFlight=false,gateKey='',gateView='',modalKind='',modalPaused=false,modalReturn=null,lastRun,connectionLost=false;
const held={interact:false,catch:false,pause:false},prefs={motion:matchMedia('(prefers-reduced-motion:reduce)').matches,contrast:false,scale:'1',quality:'high',muted:false,volume:.65};
try{Object.assign(prefs,JSON.parse(localStorage.getItem('chonoi_v4_prefs')||'{}'));}catch{}
// Standalone gather has no campaign, board or tickets. Keep this empty
// presentation projection local; never invent campaign state on the server.
const soloDepth={gate:null,tickets:[],appointments:[],ownership:{},cooled_ids:[],walkup:null,demand:{menu:{}}};
const hz=()=>snap?.meta.tick_hz||60,time=t=>clock(t,hz()),depth=()=>snap?.depth_v4||(snap?.mode==='gather'?soloDepth:undefined);
const sfx=createGameplayAudio(()=>prefs);
function savePrefs(){sfx.apply();document.body.classList.toggle('reduced-motion',prefs.motion);document.body.classList.toggle('high-contrast',prefs.contrast);document.documentElement.style.setProperty('--scale',prefs.scale);try{localStorage.setItem('chonoi_v4_prefs',JSON.stringify(prefs));}catch{}}
savePrefs();
populateMarks(document);
keepDialogFocus($('modal'));
const orderLayout=createOrderLayout($('world-labels'));
const placeNotices=createNoticeLayout();
function setText(node,text){if (node.textContent!==String(text)) node.textContent=text;}
// One feedback slot. A connection alert or an action error takes precedence
// over short-lived confirmations. Saving has a separate, persistent indicator.
let noticeTimer, currentNotice, noticeValid, nextMessage;
function clearNotice(){
  clearTimeout(noticeTimer);
  if(currentNotice){
    currentNotice.hidden=true;
    currentNotice.classList.remove('leaving');
    currentNotice.removeAttribute('data-placed');
  }
  currentNotice=null;
  noticeValid=null;
}
function finishNotice(){
  clearNotice();
  const next=nextMessage;
  nextMessage=null;
  if(next)toast(next.message,next.valid);
}
function notify(id,message,duration,valid){
  if(valid&&!valid())return;
  if(connectionLost||$('modal').open||!$('gate-layer').hidden){
    setText($('announcement'),message);
    return;
  }
  if(id==='toast'&&currentNotice){
    if(currentNotice.textContent!==message)nextMessage={message,valid};
    return;
  }
  clearNotice();
  const node=$(id);
  currentNotice=node;
  noticeValid=valid;
  setText(node,message);
  node.hidden=false;
  noticeTimer=setTimeout(()=>{
    if(prefs.motion||matchMedia('(prefers-reduced-motion:reduce)').matches){finishNotice();return;}
    node.classList.add('leaving');
    noticeTimer=setTimeout(finishNotice,150);
  },duration);
}
const toast=(message,valid)=>notify('toast',message,2400,valid);
function showError(error){
  const raw=error.message||String(error);
  if(raw==='save_error'&&['profile_blocked','write_failed'].includes(snap?.save_status?.kind)){
    // The server's persistent notice already gives a more precise recovery action.
    const source=$('modal').open?$('modal-content'):$('gate-layer').hidden?document:$('gate');
    const notice=source.querySelector('.save-status.warning:not([hidden])');
    if(notice){notice.scrollIntoView({block:'nearest'});return;}
  }
  const message=friendlyError(raw)
    .replaceAll('checkpoint','mốc lưu').replaceAll('nhả hẹn','hủy hẹn')
    .replaceAll('nhả những vé đó','hủy đơn').replace(/(?<![\p{L}\p{M}])vé(?![\p{L}\p{M}])/gu,'đơn')
    .replace('đóng ca rỗng','nghỉ bán').replace('cửa sổ launcher mở;', 'cửa sổ game mở.');
  if($('modal').open){$('modal-error').textContent=message;$('modal-error').hidden=false;}
  else if(!$('gate-layer').hidden){$('gate-error').textContent=message;$('gate-error').hidden=false;}
  else notify('error',message,5800);
}
function clearErrors(){
  if(currentNotice===$('error')){clearNotice();nextMessage=null;}
  for(const id of ['modal-error','gate-error'])if($(id))$(id).hidden=true;
}
function setConnection(lost){
  connectionLost=lost;
  const node=$('connection');
  node.removeAttribute('data-placed');
  node.hidden=!lost;
  if(lost){
    keys.clear();clearNotice();nextMessage=null;
    const host=$('modal').open?$('modal'):$('gate-layer').hidden?document.querySelector('.hud-top'):$('gate');
    if(host.classList.contains('hud-top'))$('pause').before(node);else host.querySelector('.sheet-header').after(node);
    node.replaceChildren();
    el('span','Mất kết nối',node);el('span',' Đang thử lại. Hãy giữ cửa sổ game mở.',node,host.classList.contains('hud-top')?'sr-only':'');
  }else{
    document.body.append(node);
    if(!$('modal').open&&!depth()?.gate)toast('Đã nối lại với game');
    else setText($('announcement'),'Đã nối lại với game');
  }
}
const queuedPost=createPostQueue(async(path,data,run)=>{
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Chonoi-Client':client,'X-Chonoi-Run':String(run)},body:JSON.stringify(data)});
  const value=await response.json();if(!response.ok)throw new Error(value.error||'HTTP '+response.status);return value;
},path=>!['/input','/heartbeat'].includes(path)||(!document.hidden&&document.hasFocus()));
function request(path,data={},run=snap?.run_id){
  if(path==='/v4/command'&&isV41(snap)&&$('modal').open&&snap.paused)data={...data,modal:true};
  return queuedPost(path,data,run);
}
async function act(fn,button){
  if(busy)return;
  busy=true;clearErrors();button?.setAttribute('aria-busy','true');
  try{
    await fn();await poll({fresh:true});
  }catch(error){
    try{await poll({fresh:true});}catch{setConnection(true);}
    if(!connectionLost)showError(error);
  }finally{
    busy=false;button?.removeAttribute('aria-busy');
  }
}
const command=createCommandSender(()=>snap,request);
function movement(){
  const pressed=(a,b)=>Number(keys.has(a)||keys.has(b));
  const dx=pressed('d','arrowright')-pressed('a','arrowleft');
  const dy=pressed('s','arrowdown')-pressed('w','arrowup');
  // As in index.html, depth increases downward in the river and toward the rear in the kitchen.
  return [dx, snap?.phase==='quan' ? -dy : dy];
}
async function sendInput(extra={}){if(!snap||depth()?.gate||snap.finished)return;return request('/input',{move:modalKind?[0,0]:movement(),...held,...extra});}
async function pulse(key){held[key]=true;try{await sendInput();await new Promise(resolve=>setTimeout(resolve,75));}finally{held[key]=false;await sendInput();}}
const setPaused=createPauseController(()=>snap,options=>poll(options),async()=>{keys.clear();await pulse('pause');});
// Keep the previous DOM (including select values, scroll and focus) when
// Help or a confirmation temporarily replaces another dialog.
const dialogStack=[];
function showDialog(kind,title){
  modalKind=kind;keys.clear();$('modal-error').hidden=true;
  $('modal').dataset.kind=kind;setText($('modal-title'),title);
  const caption={save:'Lưu và khôi phục',inventory:'Trong giỏ',settings:'Tùy chọn',help:'Cách chơi',cook:'Bếp nhà nổi',counter:'Bếp nhà nổi',confirm:'Xác nhận'};
  setText($('modal-kicker'),caption[kind]||'Chợ nổi');
  const label=dialogStack.length?'Quay lại':'Đóng';
  $('modal-close').querySelector('span').textContent=label;
  $('modal-close').setAttribute('aria-label',label);
}
async function openModal(kind,title,build,pause=true){
  if(isV41(snap))pause=true;
  const dialog=$('modal'),content=$('modal-content'),wasOpen=dialog.open;
  if(!wasOpen){
    clearNotice();nextMessage=null;
    modalReturn=document.activeElement;
    modalPaused=pause&&!snap.paused&&!depth()?.gate&&!snap.finished;
    if(modalPaused)await setPaused(true);
  }else{
    dialogStack.push({kind:modalKind,title:$('modal-title').textContent,focus:document.activeElement,
      nodes:[...content.childNodes],cls:content.className,scroll:content.scrollTop});
  }
  showDialog(kind,title);
  content.className='sheet-body';content.replaceChildren();build(content);content.scrollTop=0;
  if(!wasOpen)dialog.showModal();
  renderSaveIndicators();renderWalkup();
  if(connectionLost)setConnection(true);
  const preferred=content.querySelector('[data-preferred]:enabled');
  (preferred||$('modal-close')).focus({preventScroll:true});
  preferred?.scrollIntoView({block:'nearest'});
}
async function closeModal(){
  if(!$('modal').open)return;
  const resumeGame=modalPaused,target=modalReturn;
  dialogStack.length=0;modalPaused=false;modalKind='';modalReturn=null;
  $('modal').close();$('modal-content').replaceChildren();
  if(connectionLost)setConnection(true);
  if(resumeGame)await setPaused(false);
  if(target?.isConnected&&!target.disabled&&target.getClientRects().length)target.focus({preventScroll:true});
}
async function back(){
  const prev=dialogStack.pop();
  if(!prev)return closeModal();
  showDialog(prev.kind,prev.title);
  const content=$('modal-content');content.className=prev.cls;
  content.replaceChildren(...prev.nodes);renderSaveIndicators();renderWalkup();
  content.scrollTop=prev.scroll;
  (prev.focus?.isConnected&&!prev.focus.disabled?prev.focus:$('modal-close')).focus({preventScroll:true});
}
function confirm(title,message,fn,{resumeBefore=true}={}){
  return openModal('confirm',title,root=>{
    panels.note(root,message,true);
    const row=el('div',null,root,'button-row');
    panels.button('Hủy',back,row).dataset.preferred='true';
    panels.button(snap.paused&&resumeBefore?'Xác nhận và tiếp tục':'Xác nhận',async()=>{
      const wasPaused=snap.paused;
      if(resumeBefore&&!isV41(snap))await setPaused(false);
      try{await fn();}
      catch(e){if(wasPaused&&resumeBefore&&!isV41(snap))await setPaused(true);throw e;}
      if($('modal').open)await closeModal();
    },row,'honey');
  });
}
async function resume(){
  await request('/resume');keys.clear();Object.keys(held).forEach(k=>held[k]=false);gateKey='';
  world?.clearDynamic?.();modalPaused=false;await closeModal();
}
function restart(seed){
  if(typeof seed!=='number')seed=undefined;
  const solo=snap.mode!=='day';
  const title=solo?'Chơi lại lượt này?':'Chơi lại từ ngày 1?';
  const message=solo?'Lượt đang chơi sẽ bắt đầu lại từ đầu.':
    'Ngày 1 sẽ thay thế bản lưu hiện tại. Bạn sẽ mất tiến độ của lượt này. Bản lưu của các chế độ khác vẫn được giữ.';
  return confirm(title,message,async()=>{
    await request('/restart',seed===undefined?{}:{seed});keys.clear();gateKey='';world?.clearDynamic?.();modalPaused=false;
  },{resumeBefore:false});
}
function help(){return openModal('help','Một ngày trên sông',root=>{
  const guide=el('div',null,root,'key-guide');
  const river=snap.mode!=='quan',kitchen=snap.mode!=='gather';
  for(const [label,key] of [['Di chuyển','WASD'],...(river?[['Bắt cá','SPACE']]:[]),['Thao tác','E'],['Xem giỏ','I'],...(kitchen?[['Đơn món','L'],['Bếp','B']]:[]),['Tạm dừng','ESC'],['Cách chơi','H']])shortcut(guide,label,key);
  const day=snap.mode==='day';
  const sections=[
    day&&['Hẹn khách','Bạn có thể xuống sông ngay hoặc nhận hẹn trước. Mỗi khách giữ một bàn suốt buổi và đặt một phần ăn. Ai đặt trước sẽ đến trước.'],
    river&&['Tìm nguyên liệu','Bơi bằng phím mũi tên hoặc các nút hướng. Đến gần bông súng để hái, lặn xuống để bắt cá. Bơi lên mặt nước để lấy hơi.'+(day?' Muốn bán nguyên liệu, hãy về bến lúc ghe chợ còn ở đó.':'')],
    river&&isV41(snap)&&['Cá bình tĩnh','Đến gần cá rồi thả các phím bơi. Đợi vòng quanh cá khép lại và nhấn Space một lần. Nếu cá bỏ chạy, giữ khoảng cách và để ý oxy. Ngày đầu cá nguôi nhanh hơn.'],
    kitchen&&isV41(snap)&&['Chọn món và tạm dừng','Mở giỏ, chọn đơn ở bếp, chọn đĩa trên quầy hoặc đọc xác nhận đều tạm dừng thời gian. Một đĩa có thể giao cho bất kỳ bàn đang chờ đúng loại món đó.'],
    day&&['Về bến','Chọn số phần cho từng món, kể cả phần đã hẹn. Chọn lượng muốn bán rồi xem trước số tiền và giờ khách đến. Nếu giỏ trống, bạn có thể nấu cháo hoặc nghỉ bán.'],
    kitchen&&['Nấu và giao món','Đến bếp, chọn món rồi lấy khi chín. Chạm số bàn để xem khách gọi gì. Bạn có thể nấu trước khi khách tới, nhưng món để lâu sẽ nguội. Giao đúng giờ hẹn sẽ được thưởng.'],
    kitchen&&['Dọn bàn','Giao món xong, đợi khách ăn rồi đến dọn bàn. Bạn có thể gửi món ở quầy và quay lại lấy. Nhớ để ý khách ghé thêm.'],
    day&&['Cuối ngày','Xem sổ thu chi và mua đồ dùng cho ngày mai. Game lưu ở các mốc trong ngày. Thoát giữa chừng sẽ mất phần chơi sau mốc gần nhất.'],
  ].filter(Boolean);
  for(const [title,text] of sections){panels.title(root,title);el('p',text,root,'section-note');}
  if(!matchMedia('(pointer:coarse)').matches)el('p','Cuộn trên cảnh để thu phóng. Cuộn trong bảng để xem thêm.',root,'section-note');
});}
function settings(){return openModal('settings',depth()?.gate||snap.finished?'Cài đặt':'Tạm dừng',root=>{
  const waiting=depth()?.gate||snap.finished,solo=snap.mode!=='day';
  const row=el('div',null,root,'button-row');
  panels.button(waiting?'Về bảng chọn':'Tiếp tục',async()=>{
    modalPaused=false;await closeModal();if(!waiting)await setPaused(false);
  },row,'primary');
  panels.button('Cách chơi',help,row);
  for(const [key,label] of [['motion','Giảm chuyển động'],['contrast','Tương phản cao']]){
    const line=el('label',null,root,'settings-row');el('span',label,line);
    const input=el('input',null,line);input.type='checkbox';input.checked=prefs[key];
    input.onchange=()=>{prefs[key]=input.checked;savePrefs();};
  }
  for(const [key,label,values] of [['scale','Cỡ chữ',[['1','Tiêu chuẩn'],['1.15','Lớn']]],['quality','Đồ họa 3D',[['high','Cao'],['low','Nhẹ']]]]){
    const line=el('label',null,root,'settings-row');el('span',label,line);
    const select=el('select',null,line);
    for(const [value,text] of values){const option=el('option',text,select);option.value=value;}
    select.value=prefs[key];
    select.onchange=()=>{prefs[key]=select.value;savePrefs();if(key==='quality')world.setQuality(prefs.quality);};
  }
  if(isV41(snap)){
    const mute=el('label',null,root,'settings-row');el('span','Tắt âm hiệu ứng',mute);
    const input=el('input',null,mute);input.type='checkbox';input.checked=!!prefs.muted;input.onchange=()=>{prefs.muted=input.checked;savePrefs();};
    const line=el('label',null,root,'settings-row');el('span','Âm lượng hiệu ứng',line);
    const volume=el('input',null,line);volume.type='range';volume.min='0';volume.max='100';volume.step='5';volume.value=Math.round((prefs.volume??.65)*100);volume.setAttribute('aria-label','Âm lượng hiệu ứng');
    const output=el('output',volume.value+'%',line);volume.oninput=()=>{prefs.volume=Number(volume.value)/100;output.textContent=volume.value+'%';savePrefs();};
    panels.button('Nghe chuông bếp',async()=>{await sfx.unlock();sfx.play('ready');},root,'quiet');
    el('p','Đồng hồ, oxy, độ tươi và khách chờ đều dừng trong hộp lựa chọn. Đóng hộp để tiếp tục.',root,'section-note');
  }
  if(!solo&&!snap.save_status?.message)el('p','Nếu thoát giữa chừng, bạn sẽ chơi lại từ mốc lưu gần nhất.',root,'section-note');
  panels.button(solo?'Chơi lại lượt này':'Chơi lại từ ngày 1',restart,root,'quiet danger');
});}
function saveDetails(){
  return openModal('save','Mốc lưu gần nhất',root=>{
    if(connectionLost)panels.note(root,'Hiện chưa thể tạm dừng vì mất kết nối.');
    panels.button('Đã hiểu',back,root,'primary');
  },!connectionLost);
}
function inventory(){return openModal('inventory',snap.phase==='gather'?'Giỏ nguyên liệu':'Kho của quán',root=>panels.inventory(root));}
function cooking(stove,ref){return openModal('cook','Bếp '+stove+' nấu món gì?',root=>panels.cook(root,stove,ref),false);}
function counterChooser(){return openModal('counter','Món trên quầy',root=>{
  panels.note(root,isV41(snap)?'Đồng hồ tạm dừng khi chọn đĩa. Các phần cùng món có thể giao cho bàn đang gọi món đó.':'Chọn phần muốn lấy. Đồng hồ vẫn chạy.');
  for(const [slot,dish] of (snap.counter?.slots||[]).entries())if(dish){
    const t=depth().tickets.find(t=>t.id===dish.ticket_id),box=el('article',null,root,'card');
    const b=panels.button('Lấy '+name(dish.dish_id)+' · '+(t?ticketName(t):'Phần '+(slot+1)),async()=>{await command('counter.take',{slot});await closeModal();},box,'honey');
    b.dataset.slot=slot;b.dataset.ticketId=dish.ticket_id;el('p','',box,'counter-detail');
  }
  refreshCounter();
},false);}
function refreshCounter(){
  for(const b of $('modal-content').querySelectorAll('[data-slot]')){
    const t=depth().tickets.find(t=>t.id===b.dataset.ticketId),dish=snap.counter?.slots[+b.dataset.slot];
    const reason=!t||t.status!=='pending'||dish?.ticket_id!==t.id?'Phần này không còn ở quầy.':snap.paused&&!isV41(snap)?'Tiếp tục chơi để lấy món.':snap.hand?'Tay đang cầm món.':depth().interaction?.kind!=='counter_pick'?'Đến sát quầy để lấy món.':'';
    const focused=b===document.activeElement;
    b.disabled=!!reason;
    if(focused&&b.disabled){b.parentElement.tabIndex=-1;b.parentElement.focus({preventScroll:true});}
    setText(b.parentElement.querySelector('.counter-detail'),reason||cookedLabel(snap,t.ready_at)+(t.table_id?' · bàn '+t.table_id:' · khách chưa có bàn'));
  }
}
async function interact(){const info=depth().interaction;if(snap.phase==='quan'&&info?.kind==='cook')return cooking(info.target);if(snap.phase==='quan'&&info?.kind==='counter_pick'&&snap.counter.slots.filter(Boolean).length>1)return counterChooser();await pulse('interact');}
function paint(node,key,build){if(node.dataset.paint===key)return;node.dataset.paint=key;const focused=node.contains(document.activeElement)?document.activeElement?.dataset.focus:null,scroll=node.scrollTop;node.replaceChildren();build(node);node.scrollTop=scroll;if(focused)node.querySelector('[data-focus="'+CSS.escape(focused)+'"]')?.focus({preventScroll:true});}
function renderGate(){
  const d=depth(),view=[snap.run_id,snap.day,d.gate,snap.finished,!!snap.error].join(':'),key=view+':'+(d.gate==='shop'?d.revision:'');
  $('gate-layer').hidden=!d.gate&&!snap.finished;document.body.classList.toggle('gate-active',!!d.gate||snap.finished);$('game').inert=!!d.gate||snap.finished;if(key===gateKey)return;
  const root=$('gate'),sameShop=d.gate==='shop'&&view===gateView;
  const scroll=sameShop?root.querySelector('.sheet-body')?.scrollTop:0;
  const active=sameShop&&root.contains(document.activeElement)?document.activeElement:null;
  const focus=active?.dataset.focus,fallback=active?.closest('.card')?.dataset.focus;
  gateKey=key;gateView=view;root.dataset.gate=snap.finished?'end':d.gate||'';
  if($('modal').open){modalPaused=false;modalKind='';dialogStack.length=0;$('modal').close();$('modal-content').replaceChildren();}
  if(!sameShop){
    keys.clear();clearNotice();nextMessage=null;
    if($('connection').parentElement===root)document.body.append($('connection'));
  }
  if(!d.gate&&!snap.finished){root.replaceChildren();return;}
  if(snap.error||snap.mode!=='day'&&snap.finished)panels.ended(root);
  else if(d.gate==='morning')panels.morning($('gate'));else if(d.gate==='landing')panels.landing($('gate'));else if(d.gate==='shop'||snap.finished)panels.summary($('gate'));
  root.querySelector('.sheet-header')?.after($('gate-error')||Object.assign(el('p',null,null,'notice warning'),{id:'gate-error',hidden:true,role:'alert'}));
  if(sameShop){
    const target=focus&&root.querySelector('[data-focus="'+CSS.escape(focus)+'"]');
    const next=target&&!target.disabled?target:fallback&&root.querySelector('[data-focus="'+CSS.escape(fallback)+'"]');
    next?.focus({preventScroll:true});const body=root.querySelector('.sheet-body');if(body)body.scrollTop=scroll;
  }else if(d.gate||snap.finished){root.setAttribute('tabindex','-1');root.focus({preventScroll:true});}
}
function renderRiver(){
  const s=snap,p=s.player,m=s.meta.depth_v4.market,t=s.phase_tick;
  const air=Math.max(0,Math.min(1,p.oxygen_ticks/Math.max(1,p.oxygen_max_ticks)));
  const gauge=$('river-status');
  gauge.classList.toggle('low-air',air<.25);
  paint(gauge,'river',root=>{
    const line=el('div',null,root,'air-line');
    el('strong','',line).id='air-text';
    const hp=el('span',null,line,'health');mark('heart',hp);el('span','',hp).id='hp-text';
    const track=el('div',null,root,'air-track');el('span',null,track,'air-fill');
    el('small','',root).id='depth-text';
  });
  setText($('air-text'),'O₂  '+seconds(p.oxygen_ticks,hz()));
  setText($('depth-text'),(p.pos?.[1]||0)>0?'Độ sâu '+p.pos[1].toFixed(1)+' m':'Trên mặt nước');
  setText($('hp-text'),p.hp+' / '+p.hp_max);
  $('hp-text').setAttribute('aria-label','Sức bền '+p.hp+' trên '+p.hp_max);
  gauge.style.setProperty('--air',(air*100).toFixed(1)+'%');
  if(s.mode!=='gather'){
    paint($('market'),'boat',root=>{
      mark('boat',root);const copy=el('div',null,root);
      el('strong','',copy).id='market-title';el('small','',copy).id='market-time';
    });
    const waiting=t<m.arrival_ticks,open=!waiting&&t<m.departure_ticks;
    setText($('market-title'),waiting?'Ghe sắp tới':open?'Ghe đang mua':'Ghe đã đi');
    setText($('market-time'),waiting?'Còn '+time(m.arrival_ticks-t):open?'Rời sau '+time(m.departure_ticks-t):'Giữ hàng cho quán');
    $('market').classList.toggle('open',open);
  }
  const d=depth(),items=s.hold||[],needs=appointmentNeeds(d.appointments,d.demand.menu);
  const rows=Object.entries(needs).map(([id,n])=>[id,n,items.filter(i=>i.kind===id&&i.fresh>=m.minimum_raw_u/s.meta.depth_v4.fresh_scale).length]);
  $('goal').hidden=!rows.length;
  paint($('goal'),JSON.stringify([d.appointments,rows]),root=>{
    if(!rows.length)return;
    el('strong','Khách đã đặt',root);
    for(const [kind,n,have] of rows){
      const row=el('div',null,root,'goal-row');panels.thumb(kind,row);
      el('span',name(kind),row);el('strong',have+' / '+n,row);
      if(have>=n){row.classList.add('met');mark('check',row);}
    }
    for(const a of d.appointments)el('small',BUYER[a.buyer]+' · '+time(a.arrival_tick)+' · '+a.table_id,root);
  });
}
// The strip counts by ingredient. Keep the individual ownership, cold storage
// and exact freshness readings in the inventory rather than repeating icons.
function renderBasket(){
  const items=snap.hold||snap.stock||[],capacity=snap.hold_capacity||items.length;
  const max=innerWidth<640?0:innerWidth<1000?2:innerWidth<1250?3:4;
  setText($('basket-title'),snap.phase==='gather'?'Giỏ':'Kho');
  setText($('basket-count'),items.length+(snap.phase==='gather'?' / '+capacity:''));
  const grouped=new Map();
  for(const {kind,fresh} of items){
    const entry=grouped.get(kind)||{count:0,fresh:100};
    entry.count++;
    entry.fresh=Math.min(entry.fresh,fresh);
    grouped.set(kind,entry);
  }
  const groups=[...grouped],shown=groups.slice(0,max);
  paint($('basket-items'),JSON.stringify([groups.map(([k,g])=>[k,g.count]),max]),root=>{
    for(const [kind,{count}] of shown){
      const slot=el('span',null,root,'ingredient-slot');
      panels.thumb(kind,slot);slot.dataset.item=kind;el('strong',count,slot);
      const track=el('span',null,slot,'fresh-line');el('span',null,track);
    }
    if(max&&groups.length>max)el('span','+'+groups.slice(max).reduce((n,[,g])=>n+g.count,0),root,'slot-more');
  });
  for(const slot of $('basket-items').querySelectorAll('[data-item]')){
    const kind=slot.dataset.item,{count,fresh}=grouped.get(kind);
    slot.style.setProperty('--fresh',Math.max(0,fresh)+'%');
    slot.title=count+' '+name(kind)+' · Độ tươi thấp nhất '+Math.floor(fresh)+'%';
  }
}
function orderState(t){
  if(t.status==='released')return 'Đã hủy';
  if(t.status==='missed')return 'Lỡ đơn';
  if(t.status==='pending'&&t.production==='raw'&&!hasShortage(t)){
    if(snap.phase_tick<t.arrival_tick)return 'Chưa tới';
    return t.location==='seated'?'Đang chờ':'Chờ bàn';
  }
  return ticketState(t,snap.phase_tick);
}
function renderTickets(){
  const d=depth(),tickets=sortedTickets(d.tickets),list=$('tickets');
  setText($('ticket-count'),tickets.filter(t=>t.status==='served').length+' / '+tickets.length);
  const previous=new Map([...list.children].map(n=>[n.dataset.ref,n]));
  const active=list.contains(document.activeElement)?document.activeElement:null;
  const scroll=list.scrollTop;
  for(const [i,t] of tickets.entries()){
    let node=previous.get(t.ref);
    if(!node){node=el('article',null,list,'ticket');node.dataset.ref=t.ref;node.tabIndex=-1;}
    previous.delete(t.ref);
    if(list.children[i]!==node)list.insertBefore(node,list.children[i]||null);
    const key=JSON.stringify([t.status,t.production,t.location,t.table_id,t.shortage,t.ready_at,t.reserved_ids]);
    paint(node,key,root=>{
      root.classList.toggle('done',t.status!=='pending');
      const top=el('div',null,root,'ticket-top');panels.thumb(t.dish,top);
      const copy=el('div',null,top,'ticket-title');el('strong',name(t.dish),copy);
      const sub=el('div',null,copy,'ticket-info');
      el('small',(t.table_id?t.table_id+' · ':'')+ticketName(t),sub);
      el('span','',sub,'ticket-meta ticket-time');
      const row=el('div',null,root,'ticket-buttons');
      el('span','',row,'ticket-status');
      if(t.on_time_end)el('div','Đúng giờ trước '+time(t.on_time_end),root,'ticket-meta');
      if(t.ready_at!==undefined&&t.status==='pending')el('div','',root,'ticket-meta ticket-age');
      if(hasShortage(t))el('div','Thiếu '+Object.entries(t.shortage||{}).map(([k,n])=>n+' '+name(k)).join(', '),root,'ticket-meta danger');
      if(t.status!=='pending')return;
      if(t.production==='raw'){
        const cook=panels.button('Nấu',()=>{
          const target=depth().interaction;
          if(target?.kind==='cook')return cooking(target.target,t.ref);
          toast('Đến gần bếp trống để nấu món này.');
        },row);
        cook.dataset.focus='cook:'+t.ref;cook.setAttribute('aria-label','Nấu '+name(t.dish)+' cho '+ticketName(t));
      }
      const warning=t.kind==='appointment'?'Hủy hẹn sẽ mất phí và giảm uy tín. Bạn có thể dùng lại nguyên liệu chưa nấu.':
        'Hủy đơn có thể làm giảm uy tín. Nếu đã nấu, bạn sẽ mất món này.';
      const release=panels.button('Hủy đơn',()=>confirm('Hủy đơn '+name(t.dish)+'?',warning,
        ()=>command('ticket.release',{ticket:t.ref})),row,'quiet danger');
      release.dataset.focus='release:'+t.ref;release.setAttribute('aria-label','Hủy đơn của '+ticketName(t));
    });
    const state=node.querySelector('.ticket-status');setText(state,orderState(t));
    const soon=t.status==='pending'&&snap.phase_tick>t.deadline_tick-.25*(t.deadline_tick-t.arrival_tick);
    state.className='ticket-status '+(t.status==='served'?'good':t.status!=='pending'||hasShortage(t)||soon?'bad':'');
    const when=node.querySelector('.ticket-time');
    const waiting=snap.phase_tick<t.arrival_tick;
    const text=t.status!=='pending'?'':waiting?'Tới sau '+time(t.arrival_tick-snap.phase_tick):'Còn '+time(t.deadline_tick-snap.phase_tick);
    setText(when,text);
    when.title='Khách đến '+time(t.arrival_tick)+' · hạn giao '+time(t.deadline_tick);
    when.classList.toggle('bad',soon);
    const age=node.querySelector('.ticket-age');if(age)setText(age,cookedLabel(snap,t.ready_at)+' · đã nấu '+time(snap.phase_tick-t.ready_at));
  }
  for(const stale of previous.values())stale.remove();
  if(active&&document.activeElement===document.body)(active.isConnected?active:list).focus({preventScroll:true});
  if(list.scrollTop!==scroll)list.scrollTop=scroll;
}
function renderStoves(){
  const handTicket=(isV41(snap)&&deliveryTargets(snap)[0])||depth().tickets.find(t=>t.id===snap.hand?.ticket_id);
  const slots=snap.counter?.slots||[];
  const key=JSON.stringify([(snap.stoves||[]).map(s=>[s.id,s.state,s.dish?.ticket_id]),snap.hand?.ticket_id,
    slots.map(d=>d?.ticket_id),handTicket?.table_id,handTicket?.location,handTicket?.status,snap.can_close_early]);
  paint($('stove-panel'),key,root=>{
    for(const stove of snap.stoves||[]){
      const row=el('div',null,root,'stove-row');if(stove.dish)panels.thumb(stove.dish.dish_id,row);
      const copy=el('div',null,row);el('strong',stove.id+' · '+({idle:'Trống',cooking:'Đang nấu',ready:'Món đã chín'}[stove.state]||''),copy);
      el('small','',copy).dataset.stove=stove.id;
    }
    if(snap.hand)el('strong','Đang cầm '+name(snap.hand.dish_id),root);
    if(snap.hand)el('p',handTicket?.table_id?'Mang tới '+handTicket.table_id+' · '+ticketName(handTicket):'Khách chưa tới bàn. Có thể đặt món ở quầy.',root);
    el('p','Quầy · '+slots.filter(Boolean).length+' / '+slots.length+' món',root);
    for(const dish of slots.filter(Boolean)){
      const t=depth().tickets.find(t=>t.id===dish.ticket_id);
      el('p',name(dish.dish_id)+' · '+(t?ticketName(t):'Món ở quầy'),root,'counter-item');
    }
    if(slots.some(Boolean))panels.button('Lấy món ở quầy',()=>{
      if(depth().interaction?.kind==='counter_pick')return counterChooser();
      toast('Đến sát quầy với tay trống để lấy món.');
    },root,'quiet').dataset.focus='counter';
    const close=panels.button('Đóng quán',()=>{
      if(!snap.can_close_early){toast('Giao hoặc hủy các đơn còn lại trước khi đóng quán.');return;}
      return confirm('Đóng quán hôm nay?','Ca phục vụ sẽ kết thúc. Bạn sẽ bỏ qua cơ hội đón khách ghé thêm.',()=>command('service.close'));
    },root,'quiet');close.dataset.focus='close';
    close.setAttribute('aria-disabled',String(!snap.can_close_early));
    close.title=snap.can_close_early?'Kết thúc ca hôm nay':'Còn đơn chưa giao';
  });
  for(const line of $('stove-panel').querySelectorAll('[data-stove]')){
    const stove=snap.stoves.find(s=>s.id===line.dataset.stove);
    const label=stove.state==='cooking'?name(stove.dish.dish_id)+' · còn '+time(stove.cook_ticks_left):
      stove.state==='ready'?name(stove.dish.dish_id)+' · Lấy món':'';
    line.hidden=!label;
    paint(line,label,host=>{host.append(label);if(stove.state==='ready')keycap(host,'E');});
  }
}
function renderWalkupNode(node,visible){
  const offer=depth().walkup;
  if(!visible){
    if(node.contains(document.activeElement)){
      (node===$('modal-walkup')?$('modal-close'):$('ticket-toggle')).focus({preventScroll:true});
    }
    node.hidden=true;
    return;
  }
  node.hidden=false;
  paint(node,offer.id,root=>{
    const copy=el('div',null,root,'offer-copy');
    const title=el('strong','Khách ghé',copy);title.setAttribute('role','status');
    el('p','',copy,'offer-timer');
    el('p',name(offer.dish)+' · '+offer.price+' tiền',copy,'offer-dish');
    const row=el('div',null,root,'button-row');
    const respond=async accept=>{
      await command('walkup.respond',{accept});
      if(['cook','counter'].includes(modalKind))await closeModal();
      toast(accept?'Đã nhận thêm '+name(offer.dish):'Đã hẹn khách dịp khác');
    };
    panels.button('Nhận',()=>respond(true),row,'primary').setAttribute('aria-label','Nhận phần này');
    panels.button('Hẹn sau',()=>respond(false),row).setAttribute('aria-label','Hẹn lần sau');
  });
  setText(node.querySelector('.offer-timer'),'Còn '+time(offer.expires-snap.phase_tick));
}
function renderWalkup(){
  const visible=snap.phase==='quan'&&!depth().gate&&!snap.finished&&depth().walkup?.status==='offered';
  renderWalkupNode($('walkup'),visible);
  renderWalkupNode($('modal-walkup'),visible&&$('modal').open&&['cook','counter'].includes(modalKind));
}
function context(){
  if(snap.paused)return{label:'Tiếp tục',fn:()=>setPaused(false),key:'P'};
  if(snap.phase==='gather'){
    const p=snap.player.pos,m=snap.meta,near=(a,b,r)=>Math.hypot(a[0]-b[0],a[1]-b[1])<=r;
    if(near(p,m.dock_pos||[2,0],m.dock_radius||3))return{label:snap.mode==='gather'?'Về bến':'Cập bến',fn:interact};
    if((snap.nodes||[]).some(n=>n.ready!==false&&near(p,n.pos,m.interact_radius||2.2)))return{label:'Hái rau',fn:interact};
    return null;
  }
  const info=depth().interaction;
  if(!info)return null;
  const labels={cook:'Nấu ở '+info.target,turn_fish:'Lật cá ở '+info.target,pick:'Lấy món ở '+info.target,
    serve:'Giao bàn '+info.target,clean:'Dọn bàn '+info.target,counter_pick:'Lấy món ở quầy',counter_put:'Đặt món lên quầy',
    hands_full:'Tay đang cầm món',cooking:'Bếp đang nấu',wrong_table:info.target?'Mang món tới '+info.target:'Khách chưa tới bàn',
    counter_full:'Quầy đã đầy',counter_empty:'Quầy đang trống'};
  if(info.kind==='cook'&&snap.hand){
    const t=(isV41(snap)&&deliveryTargets(snap)[0])||depth().tickets.find(t=>t.id===snap.hand.ticket_id);
    return {label:t?.table_id?'Mang món tới '+t.table_id:'Chờ khách hoặc gửi ở quầy',fn:null};
  }
  if(!labels[info.kind])return null;
  const passive=['hands_full','cooking','wrong_table','counter_full','counter_empty'].includes(info.kind);
  return {label:labels[info.kind],fn:passive?null:interact};
}
function renderAction(river){
  const action=context(),critical=river&&snap.player.oxygen_ticks<.25*snap.player.oxygen_max_ticks;
  const button=$('context'),hint=$('hint');
  button.hidden=!action;
  if(action){
    paint(button,action.label,root=>{
      root.append(action.label);root.disabled=!action.fn;
      if(action.fn){keycap(root,action.key||'E');root.setAttribute('aria-keyshortcuts',action.key||'E');}
      else root.removeAttribute('aria-keyshortcuts');
      root.onclick=action.fn?()=>act(action.fn,root):null;
    });
  }
  $('touch-interact').hidden=!!action||snap.paused;
  hint.classList.toggle('critical',critical);
  const fishing=isV41(snap)&&river?fishPrompt(snap):'';
  paint(hint,[river,critical,snap.paused,fishing].join(':'),root=>{
    if(critical){root.setAttribute('role','alert');root.append('Sắp hết oxy! Bơi lên!');return;}
    root.removeAttribute('role');
    if(snap.paused){root.append('Đã tạm dừng');return;}
    if(fishing){el('span',fishing,root,'fishing-prompt');return;}
    shortcut(root,river?'Bơi':'Đi','WASD');
    if(river)shortcut(root,'Bắt cá','SPACE');
    shortcut(root,'Cách chơi','H');
  });
}
function renderSaveIndicators(){
  const recover=()=>act(()=>confirm('Trở về mốc đã lưu?','Quay lại sẽ mất tiến độ chưa lưu sau mốc này. Bạn muốn tiếp tục?',resume,{resumeBefore:false}));
  for(const [container,always] of [[depth()?.gate||snap.finished?$('gate'):null,true],[$('modal').open?$('modal-content'):null,modalKind==='settings']]){
    if(!container)continue;
    let root=container.querySelector('[data-save-status]');
    if(!root){root=el('section',null,null,'notice save-status');root.dataset.saveStatus='';if(container===$('gate'))container.querySelector('.sheet-header')?.after(root);else container.prepend(root);}
    updateSheetSave(root,snap,recover,container===$('gate')?'gate':modalKind,(always||modalKind==='save')&&(snap.mode==='day'||!!snap.save_status?.checkpoint));
    if(container===$('gate')){
      // Never submit a new day to a protected profile. Restart remains explicit in Settings.
      const main=container.querySelector('.sheet-footer .primary');
      if(main&&snap.save_status?.kind==='profile_blocked'&&!snap.finished){main.disabled=true;main.dataset.protected='true';}
      else if(main?.dataset.protected){main.disabled=false;delete main.dataset.protected;}
    }
  }
  updateLiveSave($('save-status'),snap);
}
let serviceView='';
const compactService=matchMedia('(max-width: 930px), (max-height: 500px)');
function isCondensed(){return compactService.matches || (prefs.scale!=='1'&&innerWidth<1100);}
// The two headings stay in place on phones. The open list gets the space
// between any live offer and the controls below, even when the offer wraps.
const trayHeaders=[$('ticket-panel'),$('stove-dock'),$('walkup')];
const trayFeet=[$('basket'),$('context'),$('hint'),...$('touch-controls').children];
function fitServiceTray(){
  if(!document.body.classList.contains('panel-open') || snap?.phase!=='quan')return;
  const tray=$('tickets').hidden?$('stove-panel'):$('tickets');
  const area=tray.getBoundingClientRect();
  const nearby=nodes=>nodes.map(n=>n.getBoundingClientRect()).filter(b=>b.width&&b.right>area.left&&b.left<area.right);
  const top=Math.ceil(Math.max(0,...nearby(trayHeaders).map(b=>b.bottom)))+6;
  const end=Math.floor(Math.min(innerHeight,...nearby(trayFeet).map(b=>b.top)))-7;
  tray.style.setProperty('--tray-start',top+'px');
  tray.style.setProperty('--tray-room',Math.max(44,end-top)+'px');
}
const trayObserver=new ResizeObserver(fitServiceTray);
for(const node of [...trayHeaders,...trayFeet])trayObserver.observe(node);
function setPanel(which,open){
  const tickets=which==='tickets';
  if(!open&&$(which).contains(document.activeElement))$(tickets?'ticket-toggle':'stove-toggle').focus({preventScroll:true});
  $(which).hidden=!open;
  $(tickets?'ticket-toggle':'stove-toggle').setAttribute('aria-expanded',String(open));
  if(open&&isCondensed())setPanel(tickets?'stove-panel':'tickets',false);
  document.body.classList.toggle('panel-open',compactService.matches&&(!$('tickets').hidden||!$('stove-panel').hidden));
  if(open)fitServiceTray();
}
function serviceLayout(){
  const small=isCondensed(),key=[lastRun,snap.day,snap.phase,small,compactService.matches,innerWidth<1210].join(':');
  if(key!==serviceView){
    serviceView=key;document.body.classList.remove('panel-open');
    setPanel('tickets',!small);setPanel('stove-panel',!small&&innerWidth>=1210);
  }
}
function render(){
  if(!depth())throw new Error('UI v4 requires campaign v4');
  const river=snap.phase==='gather',service=snap.phase==='quan';
  if(document.body.dataset.phase!==snap.phase){
    document.body.dataset.phase=snap.phase;
    $('phase-icon').replaceChildren(mark(river?'day':'night'));
  }
  setText($('day'),snap.mode==='gather'?'Hái bắt':snap.mode==='quan'?'Mở quán':'Ngày '+snap.day);
  setText($('phase'),snap.paused?'Tạm dừng':PHASE[snap.phase]);
  setText($('timer'),time(snap.time_left_ticks));setText($('money'),snap.money);
  setText($('reputation'),Number(snap.reputation).toFixed(2));
  if(isV41(snap)){const v=tipView(snap);$('reputation').parentElement.title='Uy tín '+Number(snap.reputation).toFixed(2)+' · cộng '+(v.bonus/v.precision*100)+' điểm % tiền boa'+(v.next?' · mốc tiếp '+(v.next[0]/v.scale).toFixed(2):'');}
  renderGate();renderSaveIndicators();
  $('river-status').hidden=!river;$('market').hidden=!river||snap.mode==='gather';
  if(!river)$('goal').hidden=true;
  for(const id of ['ticket-panel','stove-dock'])$(id).hidden=!service;
  $('basket').hidden=snap.phase==='shop';$('touch-catch').hidden=!river||snap.paused;
  renderWalkup();
  if(modalKind==='cook'&&$('modal').open)panels.refreshCook($('modal-content'));
  if(modalKind==='counter'&&$('modal').open)refreshCounter();
  if(depth().gate||snap.finished)return;
  if(river)renderRiver();else{serviceLayout();renderTickets();renderStoves();}
  renderBasket();renderAction(river);
}
let eventSeq=0;
function feedback(){
  // Check both the visible prompt and any queued one against this poll. The
  // player may have picked up a dish during a burst of events or a reconnect.
  if(noticeValid&&!noticeValid())finishNotice();
  if(nextMessage?.valid&&!nextMessage.valid())nextMessage=null;
  for(const event of snap.events||[]){
    const data=event.data||{},seq=data.event_seq;
    if(!seq||seq<=eventSeq)continue;
    eventSeq=seq;
    if(isV41(snap)){
      const feedback=feedbackForEvent(event,name);
      if(feedback){toast(feedback.text);sfx.play(feedback.sound);}
    }
    if(event.name==='v4_cook_started'){
      const stove=snap.stoves?.find(b=>b.state==='cooking'&&b.dish?.ticket_id===data.ticket_id);
      if(stove)setText($('announcement'),stove.id+' đang nấu '+name(stove.dish.dish_id));
    }
    if(event.name==='v4_cook_ready'){
      const ready=()=>snap.stoves?.find(b=>b.state==='ready'&&b.dish?.ticket_id===data.ticket_id);
      const stove=ready();
      if(isV41(snap))sfx.play('ready',{stove:data.stove||stove?.id});
      if(!stove)continue;
      const message='Món đã chín ở '+stove.id;
      const action=depth()?.interaction;
      if(action?.kind==='pick'&&action.target===stove.id)setText($('announcement'),message);
      else toast(message,ready);
    }
    if(!isV41(snap)&&event.name==='v4_ticket_settled'&&data.status==='served')toast('Đã giao món · +'+data.credit+' tiền');
    if(event.name==='v4_inventory_discarded')toast('Đã lấy ra khỏi giỏ');
  }
}
const poll=createStatePoller(async()=>{
  const response=await fetch('/state',{cache:'no-store'});
  if(!response.ok)throw new Error('HTTP '+response.status);
  return response.json();
},next=>{
  if(next.run_id!==lastRun){sfx.reset();clearNotice();nextMessage=null;keys.clear();Object.keys(held).forEach(k=>held[k]=false);eventSeq=Math.max(0,...(next.events||[]).map(e=>e.data?.event_seq||0));lastRun=next.run_id;gateKey='';}
  snap=next;if(connectionLost)setConnection(false);
  render();feedback();world?.handleEvents(snap.phase,visualFeed.read(snap),snap,prefs.motion);
});
function toggleTickets(){setPanel('tickets',$('tickets').hidden);}
function toggleStoves(){setPanel('stove-panel',$('stove-panel').hidden);}
$('stove-toggle').onclick=toggleStoves;
$('pause').onclick=()=>act(settings);
$('save-status').querySelector('button').onclick=()=>act(saveDetails);
$('inventory-open').onclick=()=>act(inventory);
$('ticket-toggle').onclick=toggleTickets;
$('modal-close').onclick=()=>act(back);
$('modal').addEventListener('cancel',event=>{event.preventDefault();act(back);});
$('touch-interact').onclick=()=>act(interact);
$('touch-catch').onclick=()=>act(()=>pulse('catch'));
let keyboardNavigation=false;
window.addEventListener('pointerdown',()=>{keyboardNavigation=false;if(isV41(snap))sfx.unlock().catch(()=>{});},true);
window.addEventListener('keydown',()=>{if(isV41(snap))sfx.unlock().catch(()=>{});},true);
document.addEventListener('visibilitychange',()=>{if(document.hidden)sfx.suspend();});
window.addEventListener('keydown',event=>{
  const key=event.key.toLowerCase(),target=document.activeElement;
  if(key==='tab')keyboardNavigation=true;
  if(!snap||event.isComposing||event.ctrlKey||event.altKey||event.metaKey)return;
  if($('modal').open){
    if(event.repeat&&['enter',' ','escape'].includes(key)&&!target.matches('select,input'))event.preventDefault();
    return;
  }
  if(key==='escape'){
    if(!depth()?.gate&&snap.phase==='quan'&&document.body.classList.contains('panel-open')){
      event.preventDefault();
      if(!event.repeat)setPanel($('tickets').hidden?'stove-panel':'tickets',false);
      return;
    }
    if(target.matches('select')&&CSS.supports('selector(select:open)')&&target.matches(':open'))return;
    if(!event.repeat){event.preventDefault();act(settings);}
    return;
  }
  if(['INPUT','SELECT','TEXTAREA'].includes(target.tagName))return;
  if((key===' '||key==='enter')&&event.repeat&&target.matches('button,summary')){event.preventDefault();return;}
  if(key==='h'&&!event.repeat){act(help);return;}
  if(depth()?.gate||snap.finished)return;
  if(target.closest('#tickets,#stove-panel')&&(keyboardNavigation||target.matches('#tickets,#stove-panel'))&&
    ['arrowup','arrowdown','arrowleft','arrowright','home','end','pageup','pagedown'].includes(key))return;
  if((key===' '||key==='enter')&&target.matches('button,summary')&&(keyboardNavigation||key==='enter')){
    if(event.repeat)event.preventDefault();
    return;
  }
  if(['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d'].includes(key)){
    event.preventDefault();foldTrayForMovement();keys.add(key);return;
  }
  if(key===' ')event.preventDefault();
  if(event.repeat)return;
  if(key==='p'){act(snap.paused?()=>setPaused(false):settings);return;}
  if(key==='i')act(inventory);
  if(snap.phase==='quan'&&key==='l')toggleTickets();
  if(snap.phase==='quan'&&key==='b')toggleStoves();
  if(snap.paused)return;
  if(key==='e')act(interact);
  if(key===' '&&snap.phase==='gather')act(()=>pulse('catch'));
});
window.addEventListener('keyup',event=>keys.delete(event.key.toLowerCase()));window.addEventListener('blur',()=>{sfx.suspend();keys.clear();Object.keys(held).forEach(k=>held[k]=false);if(snap)request('/focus').catch(()=>{});});
function foldTrayForMovement(){
  if(document.body.classList.contains('panel-open'))setPanel($('tickets').hidden?'stove-panel':'tickets',false);
}
for(const b of document.querySelectorAll('[data-move]')){const moveKey=()=>{const [x,y]=b.dataset.move.split(',').map(Number);return x<0?'a':x>0?'d':y<0?'w':'s';};b.onpointerdown=event=>{event.preventDefault();foldTrayForMovement();keys.add(moveKey());b.setPointerCapture(event.pointerId);};b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>keys.delete(moveKey());}
$('world').addEventListener('wheel',event=>{
  if(!snap||depth().gate||snap.finished||modalKind||event.ctrlKey)return;
  event.preventDefault();
  // Give a deliberate close-up the full width of the deck. The toggle stays available.
  if(snap.phase==='quan'&&event.deltaY<0&&!$('tickets').contains(document.activeElement))setPanel('tickets',false);
  world?.adjustZoom?.(event.deltaY);
},{passive:false});
const expandedOrders = new Set();
function renderLabels(){
  const root=$('world-labels');
  if(snap?.phase==='gather' && !depth().gate && !snap.finished && !$('modal').open){
    const pt=snap.player?.pos&&world.projectSim('gather',...snap.player.pos,.7);
    placeNotices(pt?.visible?{player:{x:pt.x-36,y:pt.y-38,w:72,h:78}}:{});
  }
  if(!snap||snap.phase!=='quan'||depth().gate||snap.finished){
    if(root.childElementCount){root.replaceChildren();delete root.dataset.paint;expandedOrders.clear();orderLayout([],{});}
    return;
  }
  const faces=world.projectQuanFaces(),orders=[];
  paint(root,snap.tables.map(t=>t.id).join(','),node=>{
    for(const table of snap.tables){
      const label=el('button','',node,'table-label');
      label.type='button';label.dataset.table=table.id;
      label.onclick=()=>{
        const k=label.dataset.orderKey;
        if(!k)return;
        if(expandedOrders.has(k))expandedOrders.delete(k);
        else{
          if(isCondensed())expandedOrders.clear();
          expandedOrders.add(k);
        }
      };
    }
  });
  for(const label of root.children){
    const table=snap.tables.find(t=>t.id===label.dataset.table);
    const cust=snap.customers?.find(c=>c.table_id===table.id);
    const ticket=depth().tickets.find(t=>t.table_id===table.id&&t.status==='pending');
    const waiting=!!(ticket&&cust&&cust.state!=='eating');
    if(!waiting&&!table.dirty){label.hidden=true;continue;}
    const point=world.projectSim('quan',...table.pos,waiting?2.25:1.65);
    if(!point?.visible){label.hidden=true;continue;}
    const face=waiting&&faces[table.id];
    const x=face?face.x+face.w/2:point.x,y=face?face.y-8:point.y;
    const k=waiting?table.id+':'+(ticket.id||ticket.ref):'';
    const open=expandedOrders.has(k);
    const total=waiting?Math.max(1,ticket.deadline_tick-ticket.arrival_tick):1;
    const ratio=waiting?Math.max(0,Math.min(1,(ticket.deadline_tick-snap.phase_tick)/total)):1;
    const status=ratio<.25?'urgent':ratio<.5?'soon':'normal';
    const sizeKey=[table.id,k,open,status,prefs.scale,prefs.contrast,innerWidth,innerHeight].join(':');
    label.hidden=false;
    if(label.dataset.sizeKey!==sizeKey){
      label.dataset.sizeKey=sizeKey;label.dataset.orderKey=k;
      label.className='table-label '+(waiting?(open?'order-open':'order-ring')+' '+status:'dirty-chip');
      label.replaceChildren();label.disabled=!waiting;
      el('span',table.id,label,'table-number');
      if(waiting){
        if(open)el('span',name(ticket.dish),label,'order-name');
        label.setAttribute('aria-expanded',String(open));
        label.setAttribute('aria-label',(open?'Thu gọn':'Xem món')+' bàn '+table.id+', '+name(ticket.dish)+(status==='urgent'?', sắp hết giờ':''));
        label.title=table.id+' · '+name(ticket.dish);
      }else{
        label.removeAttribute('aria-expanded');label.title='Đến gần để dọn bàn '+table.id;
        label.setAttribute('aria-label',label.title);el('span','Cần dọn',label,'order-name');
      }
    }
    const progress=(ratio*100).toFixed(1)+'%';
    if(label.dataset.progress!==progress){label.dataset.progress=progress;label.style.setProperty('--pct',progress);}
    orders.push({id:table.id,node:label,x,y});
  }
  const moved=!$('modal').open&&placeNotices(faces);
  orderLayout(orders,faces,moved);
}
async function boot(){try{
  world=await createWorld3D($('world'),{quality:prefs.quality,onProgress:(done,total)=>{
    const progress=$('loading').querySelector('progress');progress.max=total+1;progress.value=done;
    setText($('loading-note'),done===total?'Đang thắp đèn bên bến…':'Đang dọn quán…');
  }});if(!world.supported)throw new Error('WebGL không hoạt động. Hãy thử trình duyệt hỗ trợ tăng tốc đồ họa.');
  panels=createPanels({getSnap:()=>snap?.depth_v4?snap:{...snap,depth_v4:depth()},world:()=>world,act,command,request,openModal,closeModal,help,settings,resume,restart,confirm,clearErrors});await poll();document.body.classList.add('ready');
  // Schedule after each read so a slow device never builds up state requests.
  async function refreshState(){
    try{if(!busy&&!document.hidden)await poll();}
    catch{if(!connectionLost)setConnection(true);}
    finally{setTimeout(refreshState,statePollDelay(snap,document.hidden));}
  }
  setTimeout(refreshState,statePollDelay(snap));
  setInterval(()=>{if(!inputFlight&&snap&&!snap.paused&&!document.hidden&&!depth()?.gate){inputFlight=true;sendInput().catch(()=>{}).finally(()=>inputFlight=false);}},50);
  setInterval(()=>{if(snap)request('/heartbeat').catch(()=>{});},1000);
  let last=performance.now(),viewWidth=0,viewHeight=0;
  function frame(now){
    const idle=snap&&(snap.paused||depth()?.gate||snap.finished||$('modal').open);
    const resized=viewWidth!==innerWidth||viewHeight!==innerHeight;
    if(document.hidden||idle&&!resized&&now-last<1000/15){requestAnimationFrame(frame);return;}
    const dt=Math.max(0,Math.min((now-last)/1000,.1));last=now;
    if(snap){
      if(viewWidth!==innerWidth||viewHeight!==innerHeight){viewWidth=innerWidth;viewHeight=innerHeight;world.resize(viewWidth,viewHeight);
        // Also fit the new viewport when /state is unavailable during rotation.
        if(!depth()?.gate&&!snap.finished){
          if(snap.phase==='quan'){serviceLayout();fitServiceTray();}
          renderBasket();
        }
      }
      if(snap.phase==='shop')world.renderShowcase('menu',dt,prefs.motion);
      else world.renderGameplay(snap.phase,snap,dt,{reducedMotion:prefs.motion,paused:snap.paused||!!depth().gate});
      renderLabels();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}catch(error){
  $('loading').querySelector('progress').hidden=true;
  $('loading-note').setAttribute('role','alert');
  $('loading-note').textContent=error.message.includes('WebGL')?error.message:
    /Failed to fetch|HTTP|NetworkError/i.test(error.message)?'Chưa kết nối được với game. Hãy kiểm tra cửa sổ chạy game rồi thử lại.':'Chưa mở được quán. Kiểm tra dữ liệu game rồi tải lại.';
  const retry=el('button','Thử tải lại',$('loading'),'honey');retry.onclick=()=>location.reload();retry.focus();
}}
boot();
