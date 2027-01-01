import {keepDialogFocus} from './ui-dialog.js';
import { asItemList } from "./hud.js";
const words = {
vi: ["Đơn hẹn", "Nhận", "Bỏ", "Nhả đơn", "Suất", "Tiền công", "Cọc", "Phạt", "Đủ", "Thiếu", "Chợ tan sau", "Chợ đã tan", "Khách đi chợ", "Khách quen", "Khách hẹn", "Không thể cập nhật. Hãy thử lại.", "Ngôn ngữ", "Hạng", "Chưa có công thức", "Đã nhận", "Đã bỏ"],
en: ["Appointments", "Accept", "Decline", "Release order", "Portions", "Payout", "Deposit", "Penalty", "Ready", "Missing", "Market closes in", "Market closed", "Market visitor", "Regular", "Appointment", "Unable to update. Please retry.", "Language", "Tier", "Recipe unavailable", "Accepted", "Declined"],
ja: ["予約", "受ける", "断る", "予約を手放す", "人数分", "報酬", "前金", "違約金", "材料あり", "不足", "閉市まで", "閉市しました", "買い物客", "常連客", "予約客", "更新できません。再試行してください。", "言語", "等級", "レシピ未取得", "受付済み", "辞退済み"]
};
const translations = {
"goi_bong_sung":["Gỏi bông súng","Water lily salad","スイレンのサラダ"], "ca_keo_nuong":["Cá kèo nướng","Grilled goby","ハゼ焼き"], "ca_loc_nuong_trui":["Cá lóc nướng trui","Grilled snakehead","ライギョ焼き"], "canh_chua_ca_loc":["Canh chua cá lóc","Sour fish soup","酸味魚スープ"], "lau_ca_linh_dien_dien":["Lẩu cá linh điên điển","Linh fish hotpot","リン魚の鍋"], "lau_mam":["Lẩu mắm","Fermented fish hotpot","発酵魚の鍋"],
"ca_loc":["Cá lóc","Snakehead","ライギョ"], "ca_keo":["Cá kèo","Goby","ハゼ"], "ca_linh":["Cá linh","Linh fish","リン魚"], "bong_sung":["Bông súng","Water lily","スイレン"], "bong_dien_dien":["Bông điên điển","Sesbania flowers","セスバニアの花"], "keo_neo":["Kèo nèo","Yellow velvetleaf","キバナオモダカ"],
"Chú Bảy":["Chú Bảy","Uncle Bay","バイおじさん"], "Dì Sáu":["Dì Sáu","Aunt Sau","サウおばさん"], "Chú Tư":["Chú Tư","Uncle Tu","トゥおじさん"], "Bà Tư":["Bà Tư","Grandma Tu","トゥおばあさん"],
"bụi súng ven bờ":["Bụi súng ven bờ","Water lilies near shore","岸辺のスイレン"], "đáy bùn 22-28":["Đáy bùn 22–28","Muddy bottom 22–28","泥底 22–28"], "gốc cây chìm 8-20":["Gốc cây chìm 8–20","Submerged roots 8–20","水中の根 8–20"], "thủy triều":["Thủy triều","Tidal waters","潮の流れ"], "cá lóc + bông điên điển":["Cá lóc + bông điên điển","Snakehead + sesbania flowers","ライギョ＋花"], "cá linh 3-12":["Cá linh 3–12","Linh fish 3–12","リン魚 3–12"], "gốc cây chìm":["Gốc cây chìm","Submerged roots","水中の根"], "cần 4 loại nguyên liệu":["Cần 4 loại nguyên liệu","Four ingredients required","材料4種類が必要"]
};
export function ingredientNeeds(order,s) {
 const recipe=s.meta?.menu?.[order.dish]?.recipe;
 if (!recipe) return null;
 const counts={};
 for(const item of asItemList(s.hold ?? s.stock)) counts[item.kind]=(counts[item.kind]||0)+1;
 return Object.entries(recipe).map(([kind,n])=>({kind,have:counts[kind]||0,need:n*order.portions,missing:Math.max(0,n*order.portions-(counts[kind]||0))}));
}
const extra = {
  vi: ["Đóng", "Chưa nhận đơn hẹn nào.", "Giờ trong ca vẫn chạy", "Đang gửi…", "Nhả đơn này và chịu phí phạt?"],
  en: ["Close", "No appointments accepted.", "The shift clock is running", "Sending…", "Release this order and pay the penalty?"],
  ja: ["閉じる", "受けた予約はありません。", "時間は進みます", "送信中…", "違約金を払って予約を手放しますか？"],
};

function el(tag, text, parent, cls) {
  const item = document.createElement(tag);
  if (text != null) item.textContent = text;
  if (cls) item.className = cls;
  parent.append(item);
  return item;
}

// A small entry point leaves room for the route, the counter and pause.
// Keep the toolbar mounted. The clock must never replace a focused control.
export function createCommitmentUi(state, world, stopMoving) {
  const root = el('aside', null, document.body);
  root.id = 'commitment-ui';
  root.hidden = true;
  const toggle = el('button', null, root);
  toggle.id = 'v3-toggle';
  toggle.setAttribute('aria-keyshortcuts','L');
  toggle.setAttribute('aria-haspopup','dialog');
  toggle.setAttribute('aria-expanded','false');
  const title = el('span', '', toggle);
  el('kbd','L',toggle).ariaHidden='true';
  const dialog = el('dialog',null,root);
  dialog.setAttribute('aria-labelledby','v3-heading');
  keepDialogFocus(dialog);
  const bar = el('header',null,dialog,'v3-toolbar');
  const heading = el('h2','',bar);
  heading.id='v3-heading';
  const label = el('label',null,bar);
  const language = el('span','',label);
  const select = el('select', null, label);
  const codes = ['vi','en','ja'];
  let lang = new URLSearchParams(location.search).get('lang') || document.documentElement.lang;
  if (!codes.includes(lang)) lang = 'vi';
  for (const code of codes) el('option',code.toUpperCase(),select).value=code;
  select.value=lang;
  const close = el('button',null,bar);
  close.setAttribute('aria-keyshortcuts','Escape');
  const back = el('span','',close);
  el('kbd','ESC',close).ariaHidden='true';
  const status = el('p',null,dialog,'v3-market');
  const alert = el('p',null,dialog,'v3-notice');
  alert.setAttribute('role','status');
  const list = el('div',null,dialog,'v3-list');
  const t=i=>words[lang][i];
  const local=v=>translations[v]?.[codes.indexOf(lang)]||v;
  const update=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  let pending=false, error=false, previous='', scope='', returnTo=null;
  function shut() {
    if (!dialog.open) return;
    dialog.close();
    toggle.setAttribute('aria-expanded','false');
    if(!root.hidden && returnTo?.isConnected) returnTo.focus({preventScroll:true});
    returnTo=null;
  }
  function open() {
    if (root.hidden || dialog.open) return;
    returnTo=document.activeElement;
    stopMoving();
    dialog.showModal();
    toggle.setAttribute('aria-expanded','true');
    render();
    close.focus({preventScroll:true});
  }
  toggle.onclick=open;
  close.onclick=shut;
  dialog.oncancel=e=>{e.preventDefault();shut();};
  select.onchange=()=>{lang=select.value;render();};
  async function act(action,id) {
    if(pending || state.DEMO || !dialog.open)return;
    if(action==='release' && !confirm(extra[lang][4])) return;
    pending=true; error=false;
    render();
    try {
      const result=await fetch('/commitment',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id})});
      if(!result.ok)throw Error();
      const fresh=await fetch('/state',{cache:'no-store'});
      if(!fresh.ok)throw Error();
      const snapshot=await fresh.json();
      if(snapshot.run_id===state.snap?.run_id && snapshot.tick>=state.snap.tick) state.snap=snapshot;
    }catch{error=true;}
    finally{pending=false;render();}
  }
  function action(parent,word,kind,order) {
    const b=el('button',t(word),parent,kind);
    b.dataset.focus=order.id+kind;
    b.setAttribute('aria-label',t(word)+' · '+local(order.dish)+' · '+local(order.buyer));
    b.onclick=()=>act(kind,order.id);
  }
  function render() {
    const s=state.snap, phase=s?.phase||s?.mode;
    const visible=s?.ruleset_version==='cho-noi-v3' && ['play','dayIntro','eveningIntro'].includes(state.uiScreen)
      && !(s.finished || s.error || state.paused || state.pauseRequest || state.audioSettings || state.counterPicker || state.cookPicker || state.DEMO);
    if(!visible){if(!root.hidden){root.hidden=true;shut();}return;}
    const context=[s.run_id,s.day,state.uiScreen,phase].join('/');
    if(context!==scope){shut(); error=false;scope=context;}
    if(root.hidden)root.hidden=false;
    root.classList.toggle('playing',state.uiScreen==='play');
    root.classList.toggle('high-contrast',!!state.highContrast);
    root.classList.toggle('large-type',!!state.largeType);
    if(root.lang!==lang)root.lang=lang;
    const morning=phase==='gather' && s.started===false;
    const orders=morning?s.board||[]:(s.commitments||[]).filter(o=>o.status==='accepted');
    const count=orders.filter(o=>o.status==='accepted').length;
    update(title,t(0)+(count?' ('+count+')':''));
    if(!dialog.open)return;
    update(heading,t(0));update(language,t(16));update(back,extra[lang][0]);
    const seconds=Math.ceil(Math.max(0,s.market?.ticks_left||0)/60);
    const market=phase==='gather' && s.market && !morning ? (s.market.open?t(10)+' '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):t(11)) : '';
    update(status,[market,s.started?extra[lang][2]:''].filter(Boolean).join(' · '));
    update(alert,error?t(15):pending?extra[lang][3]:'');
    const quests=orders.map(o=>[o,morning?null:ingredientNeeds(o,s)]);
    const guests=phase==='quan'?[...(s.customers||[]),...(s.queue||[])].map(c=>[c.table_id||c.id,c.customer_type,c.commitment_id]):[];
    const signature=JSON.stringify([quests,guests,morning,phase,s.started,lang]);
    if(previous!==signature){
      previous=signature;
      const focused=list.contains(document.activeElement)?document.activeElement.dataset.focus:null;
      const offset=list.scrollTop;
      list.replaceChildren();
      for(const [o,needs] of quests){
        const row=el('article',null,list,'v3-order');
        const thumb=world?.getThumbnail?.(o.dish);
        if(thumb){
          const art=el('canvas',null,row);
          art.width=art.height=112;
          art.getContext('2d').drawImage(thumb,0,0,112,112);
          art.ariaHidden='true';
        }
        const info=el('div',null,row,'v3-info');
        el('h3',local(o.dish)+'  × '+o.portions,info);
        el('p',[local(o.buyer),t(17)+' '+o.tier].join(' · '),info);
        const desc=el('div',null,row,'v3-terms');
        const controls=el('div',null,row,'v3-choices');
        if(morning){
          el('strong',t(5)+' '+o.payout+' · '+t(6)+' '+o.deposit+' · '+t(7)+' '+o.penalty,desc);
          el('p',local(o.hint),desc);
          if(o.status==='offered'){
            action(controls,1,'accept',o);action(controls,2,'decline',o);
          }else el('strong',t(o.status==='accepted'?19:20),controls);
        }else{
          if(!needs)el('p',t(18),desc);
          else for(const n of needs)el('p',local(n.kind)+' '+n.have+'/'+n.need+' · '+(n.missing?t(9)+' '+n.missing:t(8)),desc);
          if(phase==='quan'&&s.started)action(controls,3,'release',o);
        }
      }
      if(!orders.length)el('p',extra[lang][1],list);
      for(const [id,kind,appointment] of guests){
        const type={di_cho:12,quen:13,hen:14}[kind];
        if(type!==undefined)el('p',[id,t(type),appointment].filter(Boolean).join(' · '),list,'v3-guest');
      }
      list.scrollTop=offset;
      if(focused){
        const current=[...list.querySelectorAll('button')].find(b=>b.dataset.focus===focused);
        (current||close).focus({preventScroll:true});
      }
    }
    // aria-disabled keeps the selected order focused while its POST is pending.
    if(list.getAttribute('aria-busy')!==String(pending)){
      list.setAttribute('aria-busy',String(pending));
    }
    for(const b of list.querySelectorAll('button')){
      if(b.ariaDisabled!==String(pending))b.ariaDisabled=String(pending);
    }
  }
  function keydown(e){
    if(root.hidden)return false;
    if(e.key.toLowerCase()==='l' && e.target!==select){
      e.preventDefault();if(!e.repeat)dialog.open?shut():open();return true;
    }
    if(dialog.open){
      if(e.key==='Escape'&&e.target!==select){e.preventDefault();shut();}
      if(e.repeat&&(e.key==='Enter'||e.key===' '))e.preventDefault();
      return true;
    }
    if(e.target!==toggle)return false;
    if(['Tab','Enter',' '].includes(e.key))return true;
    toggle.blur();return false;
  }
  return {render,keydown};
}
