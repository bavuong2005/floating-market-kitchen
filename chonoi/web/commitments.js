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
const icons = {goi_bong_sung:"🥗",ca_keo_nuong:"🐟",ca_loc_nuong_trui:"🐟",canh_chua_ca_loc:"🍲",lau_ca_linh_dien_dien:"🍲",lau_mam:"🍲"};
export function ingredientNeeds(order,s) {
 const recipe=s.meta?.menu?.[order.dish]?.recipe;
 if (!recipe) return null;
 const counts={};
 for(const item of asItemList(s.hold ?? s.stock)) counts[item.kind]=(counts[item.kind]||0)+1;
 return Object.entries(recipe).map(([kind,n])=>({kind,have:counts[kind]||0,need:n*order.portions,missing:Math.max(0,n*order.portions-(counts[kind]||0))}));
}
export function createCommitmentUi(state) {
 const root=document.createElement("aside"); root.id="commitment-ui"; document.body.append(root);
 let lang=new URLSearchParams(location.search).get("lang")||document.documentElement.lang||"vi";
 if(!words[lang]) lang="vi";
 let pending=false,error=false,previous="";
 const t=i=>words[lang][i];
 const local=v=>translations[v]?.[["vi","en","ja"].indexOf(lang)]||v;
 function el(tag,text,parent,cls) {const e=document.createElement(tag); if(text!=null)e.textContent=text; if(cls)e.className=cls; parent.append(e); return e;}
 async function act(action,id) {
  if(pending||state.DEMO)return; pending=true; error=false; previous="";
  try {
   const r=await fetch("/commitment",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,id})});
   if(!r.ok)throw Error();
   const fresh=await fetch("/state",{cache:"no-store"}); if(!fresh.ok)throw Error(); state.snap=await fresh.json();
  }catch{error=true;}finally{pending=false;previous="";}
 }
 function button(parent,label,action,order,enabled) {
  const b=el("button",t(label),parent); b.type="button"; b.dataset.focus=order.id+action;
  b.disabled=!enabled||pending||!!state.DEMO; b.onclick=()=>act(action,order.id);
 }
 return {render(){
  const s=state.snap, phase=s?.phase||s?.mode;
  const morning=phase==="gather"&&s?.started===false;
  root.hidden=!(s?.ruleset_version==="cho-noi-v3"&&["play","dayIntro","eveningIntro"].includes(state.uiScreen)&&!s.finished);
  if(root.hidden)return;
  root.classList.toggle("high-contrast",!!state.highContrast);
  const sig=JSON.stringify([s.board,s.commitments,s.hold,s.stock,s.meta?.menu,s.customers,s.queue,s.market,phase,s.started,s.paused,state.paused,lang,pending,error]);
  if(sig===previous)return; previous=sig;
  const focus=root.contains(document.activeElement)?document.activeElement.dataset.focus:null;
  root.replaceChildren(); root.lang=lang;
  const bar=el("div",null,root,"v3-toolbar"); el("strong",t(0),bar);
  const label=el("label",t(16),bar), select=el("select",null,label); select.dataset.focus="language";
  for(const code of ["vi","ja","en"]){const o=el("option",code.toUpperCase(),select);o.value=code;o.selected=code===lang;}
  select.onchange=()=>{lang=select.value;previous="";};
  if(phase==="gather"&&s.market){const seconds=Math.ceil(Math.max(0,s.market.ticks_left)/60);el("p",s.market.open?"⛵ "+t(10)+" "+Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0"):t(11),root,"v3-market");}
  const list=el("div",null,root,morning?"v3-board":"v3-orders");
  for(const o of (morning?s.board||[]:s.commitments||[]).filter(o=>morning||o.status==="accepted")){
   const card=el("article",null,list,"v3-card");
   el("strong",(icons[o.dish]||"🍽️")+" "+local(o.dish)+" · "+local(o.buyer),card);
   el("p",t(17)+" "+o.tier+" · "+t(4)+" "+o.portions,card);
   if(morning){
    el("p",t(5)+" "+o.payout+" · "+t(6)+" "+o.deposit+" · "+t(7)+" "+o.penalty,card);
    el("p",local(o.hint),card);
    if(o.status==="accepted"||o.status==="declined")el("p",t(o.status==="accepted"?19:20),card);
    button(card,1,"accept",o,o.status==="offered");button(card,2,"decline",o,o.status==="offered");
   }else{
    const needs=ingredientNeeds(o,s);
    el("p",needs?needs.map(n=>local(n.kind)+" "+n.have+"/"+n.need+" · "+(n.missing?t(9)+" "+n.missing:t(8))).join(" / "):t(18),card);
    if(phase==="quan")button(card,3,"release",o,s.started===true&&!s.paused&&!state.paused&&!s.finished);
   }
  }
  if(phase==="quan"){
   const guests=el("div",null,root,"v3-guests");
   for(const c of [...(s.customers||[]),...(s.queue||[])]){
    const type={di_cho:12,quen:13,hen:14}[c.customer_type]; if(type===undefined)continue;
    el("span",(c.customer_type==="hen"?"★ ":"")+(c.table_id||c.id)+" · "+t(type)+(c.commitment_id?" · "+c.commitment_id:""),guests,c.customer_type==="hen"?"v3-appointment":"");
   }
  }
  if(error)el("p",t(15),root).setAttribute("role","alert");
  if(focus)[...root.querySelectorAll("[data-focus]")].find(e=>e.dataset.focus===focus)?.focus({preventScroll:true});
 }};
}
