import {chapterMark} from './ui-river-sign.js';
import {mark, keycap} from './ui-marks.js';
import {DISH_NAME,KIND_NAME} from './hud.js';
import {BUYER,UPGRADE,clock,seconds,ticketName,plannedTotals,cookChoiceView} from './v4-model.js';
import {createPreviewDraft} from './v4-session.js';
import {isV41,tipView,landingStockView} from './v41-ui.js';
export const name=id=>DISH_NAME[id]||KIND_NAME[id]||UPGRADE[id]||id;
export function el(tag,text,parent,cls){const node=document.createElement(tag);if(text!==null&&text!==undefined)node.textContent=text;if(cls)node.className=cls;parent?.append(node);return node;}
export function createPanels(api){
  const {getSnap,act,command,request,openModal,closeModal}=api;
  const snap=()=>getSnap(),cfg=()=>snap().meta.depth_v4,hz=()=>snap().meta.tick_hz;
  function button(label,fn,parent,cls=''){const b=el('button',label,parent,cls);b.type='button';b.onclick=()=>act(fn,b);return b;}
  function thumb(id,parent){const c=el('canvas',null,parent);c.width=c.height=96;c.setAttribute('aria-hidden','true');const source=api.world()?.getThumbnail?.(id);if(source)c.getContext('2d').drawImage(source,0,0,96,96);return c;}
  function recipe(parent,dish){const row=el('div',null,parent,'recipe');for(const [kind,n] of Object.entries(snap().depth_v4.demand.menu[dish]?.recipe||{})){const chip=el('span',null,row,'ingredient-chip');thumb(kind,chip);el('span',n+' '+name(kind),chip);}return row;}
  function title(parent,label){return el('h2',label,parent,'section-title');}
  function note(parent,text,warning=false){return el('p',text,parent,'notice'+(warning?' warning':''));}
  function dialogue(parent,lines){
    for(const line of lines||[]){
      if(!line.words)continue;
      const quote=el('blockquote',null,parent,'customer-note');
      el('p','“'+line.words+'”',quote);
      const speakers={vy:'Út Vy',tu:'Bà Tư',sau:'Dì Sáu',bay:'Chú Bảy',lan:'Lan',mai:'Bé Mai'};
      el('cite',speakers[line.speaker]||line.speaker||line.buyer||'Bà Tư',quote);
    }
  }
  function economy(parent,{goals=false,settled=false}={}){
    if(!isV41(snap()))return;
    const s=snap(),d=s.depth_v4,f=d.finance||{},v=tipView(s),box=el('section',null,parent,'v41-economy');
    title(box,settled?'Kết quả chiến dịch':'Tiền quán và uy tín');
    const cost=f.maintenance_today??cfg().finance?.maintenance?.[s.day-1]??0;
    el('p',settled?'Uy tín cuối đợt '+Number(s.reputation).toFixed(2):'Trong ví '+s.money+' tiền · duy trì hôm nay '+cost+' tiền',box,'economy-line');
    if(!settled){
      el('p','Uy tín '+Number(s.reputation).toFixed(2)+' · boa uy tín thêm '+(v.bonus/v.precision*100)+' điểm % khi giao sớm.',box,'section-note');
      if(Array.isArray(v.next))el('p','Mốc tiếp '+(v.next[0]/v.scale).toFixed(2)+' uy tín · thêm '+(v.next[1]/v.precision*100)+' điểm % tiền boa.',box,'section-note');
      const rules=el('details',null,box);el('summary','Tiền boa và chi duy trì',rules);
      el('p','Boa uy tín dành cho khách thường và khách ghé khi giao trong nửa đầu thời gian chờ.',rules,'section-note');
      el('p','Chi duy trì được kết vào cuối ngày. Thiếu tiền sẽ giảm uy tín, bạn vẫn có thể tiếp tục chiến dịch.',rules,'section-note');
    }
    if(goals){
      const detail=el('details',null,box);detail.open=settled;el('summary','Mục tiêu năm ngày',detail);
      const labels={beloved:'Quán quen của chợ',open:'Bếp vẫn sáng',retry:'Mai mình thử lại'};
      for(const goal of f.ending_goals||cfg().finance?.endings||[]){
        if(goal.min_profit==null)continue;
        const met=v.rep>=goal.min_rep_u&&(f.net_business??d.summary?.net_business??0)>=goal.min_profit;
        el('p',(settled?(met?'Đã đạt · ':'Chưa đạt · '):'')+(goal.title||labels[goal.id]||goal.id)+' cần '+(goal.min_rep_u/v.scale).toFixed(2)+' uy tín và '+goal.min_profit+' tiền lãi kinh doanh sau phí, chưa trừ sắm sửa.',detail,'section-note');
      }
      el('p','Đang có '+(f.net_business??d.summary?.net_business??0)+' tiền lãi kinh doanh.',detail,'section-note');
    }
  }
  function forecast(parent){
    const s=snap(),d=s.depth_v4,river=d.demand.river;
    if(!isV41(s))return;
    const box=el('section',null,parent,'v41-forecast');
    const conditions=el('div',null,box,'forecast-conditions'),words=el('div',null,box,'forecast-words');
    if(river){title(conditions,river.name||'Con nước hôm nay');el('p',river.hint||'',conditions,'section-note');
      if(river.boat?.hint)el('p',river.boat.hint,conditions,'section-note');}
    dialogue(words,(s.dialogue||[]).slice(0,1));
    if(s.dialogue?.length>1){const more=el('details',null,words);el('summary','Thêm lời nhắn ở bến',more);dialogue(more,s.dialogue.slice(1));}
  }
  function stat(parent,value,label){const box=el('div',null,parent,'stat');el('strong',value,box);el('span',label,box);}
  function shell(root,titleText,subtitle,step){
    root.replaceChildren();
    const head=el('header',null,root,'sheet-header'),copy=el('div',null,head);
    el('small',snap().mode==='day'?'Ngày '+snap().day+'   /   '+step:step,copy,'eyebrow');
    el('h1',titleText,copy).id='gate-title';root.setAttribute('aria-labelledby','gate-title');
    if(subtitle)el('p',subtitle,copy,'sheet-subtitle');
    chapterMark(root.dataset.gate,head);
    const tools=el('div',null,head,'button-row');
    const help=button('',api.help,tools,'round-button');
    mark('help',help);keycap(help,'H');help.setAttribute('aria-keyshortcuts','H');help.setAttribute('aria-label','Cách chơi');help.title='Cách chơi';
    const settings=button('Tùy chọn',api.settings,tools,'round-button');
    keycap(settings,'ESC');settings.setAttribute('aria-keyshortcuts','Escape');
    const body=el('div',null,root,'sheet-body');
    body.tabIndex=0;body.setAttribute('aria-label',titleText);
    return{body,foot:el('footer',null,root,'sheet-footer')};
  }
  function menuRow(parent,dish){
    const row=el('div',null,parent,'menu-row');thumb(dish,row);
    const copy=el('div',null,row,'description');el('strong',name(dish),copy);
    const d=snap().depth_v4.demand;
    el('small',d.prices[dish]+' tiền cơ bản · tối đa '+d.caps[dish]+' phần'+(d.featured===dish?' · Bán chạy':''),copy);
    if(isV41(snap()))el('small','Nấu '+snap().depth_v4.demand.menu[dish]?.cook_s+' giây mỗi phần'+(d.featured===dish?' · giá món được chuộng ×'+(cfg().demand.featured_bp/cfg().precision):''),copy,'menu-cook-time');
    recipe(copy,dish);return{row,copy};
  }
  function morning(root){
    const s=snap(),d=s.depth_v4,limit=d.demand.max_appointments;
    const {body,foot}=shell(root,'Trước khi xuống sông','','Buổi sáng');
    forecast(body);
    const grid=el('div',null,body,'grid-two morning'),left=el('section',null,grid,'column'),right=el('section',null,grid,'column');
    const heading=title(left,'Khách đặt trước'),count=el('span','0 / '+limit,heading,'count');
    count.setAttribute('role','status');
    const roles=[],boxes=[];
    const update=()=>{
      count.textContent=roles.length+' / '+limit;
      for(const b of boxes){
        const i=roles.indexOf(b.role);
        b.box.classList.toggle('selected',b.input.checked);
        b.input.disabled=!b.input.checked&&roles.length>=limit;
        b.time.textContent=i<0?(b.input.disabled?'Đã đủ chỗ':''):
          clock(cfg().schedule.appointment_ticks[i],hz())+' · Bàn '+cfg().schedule.reserved_tables[i];
      }
    };
    for(const card of d.board){
      const box=el('article',null,left,'appointment'),head=el('div',null,box,'card-heading');
      thumb(card.dish,head);
      const copy=el('div',null,head);
      el('small',BUYER[card.buyer],copy,'buyer');
      el('h3',name(card.dish),copy);recipe(copy,card.dish);
      const best=Math.floor(d.demand.prices[card.dish]*cfg().quality.raw[0][1]*cfg().quality.cooked[0][1]*cfg().settlement.service_bp.appointment_on_time/cfg().precision**3);
      const fee=Math.floor(d.demand.prices[card.dish]*cfg().settlement.fee_bp/cfg().precision);
      const flip=card.dish===s.meta.vision.fire.dish?' · Lật cá đúng lúc +'+cfg().settlement.flip_bonus:'';
      const terms=el('p',null,box,'terms');
      el('strong','Tối đa '+best+' tiền'+flip,terms);
      el('span','Hủy hoặc lỡ hẹn mất tối đa '+fee+' tiền',terms);
      const label=el('label',null,box,'choice-label'),input=el('input',null,label);
      input.type='checkbox';input.setAttribute('aria-label','Nhận hẹn '+BUYER[card.buyer]+', 1 phần '+name(card.dish));
      el('span','Nhận hẹn',label);
      const time=el('small','',label,'booking');time.setAttribute('role','status');
      boxes.push({role:card.role,input,box,time});
      input.onchange=()=>{
        const index=roles.indexOf(card.role);
        if(index>=0)roles.splice(index,1);
        if(input.checked)roles.push(card.role);
        update();
      };
    }
    update();
    el('p','Mỗi khách đặt một phần, giữ một bàn cả buổi và đến theo thứ tự bạn nhận hẹn. Món tươi, còn nóng và giao đúng giờ được giá cao nhất.',left,'section-note');
    economy(right,{goals:true});
    title(right,'Chọn lối đi');
    const route=el('select',null,right,'route-select');route.setAttribute('aria-label','Chọn lối đi');
    for(const [id,r] of Object.entries(s.meta.routes)){
      const option=el('option',(r.label||r.name||id)+' · '+(r.oxygen_cost_s?'tốn '+r.oxygen_cost_s+' giây oxy':'không tốn oxy'),route);
      option.value=id;
    }
    const routeText=el('p','',right,'section-note route-description');
    route.onchange=()=>{routeText.textContent=s.meta.routes[route.value]?.description||'';};route.onchange();
    title(right,'Thực đơn hôm nay');
    for(const dish of Object.keys(d.demand.menu))menuRow(right,dish);
    const hints=el('details',null,right);
    el('summary','Chỗ hái rau và bắt cá',hints);
    const list=el('ul',null,hints,'detail-list');
    for(const [kind,hint] of Object.entries(d.demand.ingredient_hints)){
      el('li',name(kind)+(hint.nodes?' trên mặt nước, vị trí '+hint.nodes.map(n=>n.pos[0]).join(', '):' ở độ sâu '+hint.spawn_depths.join('–')+' m, tùy lúc.'),list);
    }
    el('p',isV41(s)&&s.day===1?'Bắt cá đầu tiên ở vùng gần bến. Thả phím bơi, đợi vòng khép rồi nhấn Space.':'Bạn có thể đi ngay. Đồng hồ chạy khi xuống sông.',foot);
    const start=button('Xuống sông',()=>command('morning.start',{route:route.value,appointments:roles}),foot,'primary');
    mark('next',start);
  }
  function stepper(parent,label,max,value,onchange){
    const wrap=el('div',null,parent,'stepper');
    // Local draft edits are synchronous. Only actions sent to the game need the request lock.
    const minus=el('button','−',wrap),input=el('input',null,wrap),plus=el('button','+',wrap);
    minus.type=plus.type='button';minus.onclick=()=>change(-1);plus.onclick=()=>change(1);
    input.type='number';input.inputMode='numeric';input.min=0;input.max=max;input.step=1;input.value=value;input.required=true;
    input.setAttribute('aria-label',label);
    minus.setAttribute('aria-label','Giảm '+label);plus.setAttribute('aria-label','Tăng '+label);
    function update(){minus.disabled=+input.value<=0;plus.disabled=+input.value>=max;onchange();}
    input.refreshStepper=()=>{minus.disabled=+input.value<=0;plus.disabled=+input.value>=max;};input.refreshStepper();
    function change(n){
      const focused=document.activeElement;
      input.value=Math.max(0,Math.min(max,(+input.value||0)+n));update();
      if((focused===plus||focused===minus)&&focused.disabled)input.focus({preventScroll:true});
    }input.addEventListener('input',update);return input;
  }
  function landing(root){
    const s=snap(),d=s.depth_v4,r=d.dock_receipt,{body,foot}=shell(root,'Chuẩn bị mở quán','','Về bến');
    const marketState={not_arrived:'Ghe chợ chưa tới',open:'Ghe chợ đang mua hàng',departed:'Ghe chợ đã đi'};
    const sale=el('div',null,body,'market-note');mark('boat',sale);
    el('strong',marketState[r.market_state]||'Chợ hôm nay',sale);
    el('span',r.can_sell?'Bạn có thể bán phần còn tươi sau khi để dành nguyên liệu nấu ăn.':'Hôm nay giữ nguyên liệu để nấu.',sale);
    if(isV41(s)){
      const rumor=d.demand.rumor||[];
      if(rumor.length){const box=el('section',null,body,'v41-rumor');title(box,'Tin đồn trên sông');el('p','Khách có thể ghé hỏi '+rumor.map(name).join(' hoặc ')+'. Giữ nguyên liệu dư nếu muốn đón thêm, lời đồn không bảo đảm có đơn.',box,'section-note');}
      const boat=d.demand.river?.boat;if(boat?.hint)note(body,boat.hint);
    }
    const grid=el('div',null,body,'grid-two'),left=el('section',null,grid,'column'),right=el('section',null,grid,'column');
    title(left,'Món sẽ nấu');const tally=el('p','',left,'section-note'),counts={},sales={},abandon={},draft=createPreviewDraft();let commit,previewButton,empty;
    tally.setAttribute('role','status');
    const planWarnings=el('p','',left,'notice warning plan-warnings');planWarnings.setAttribute('role','status');planWarnings.hidden=true;
    economy(right);
    const previewStatus=el('p','',right,'section-note preview-status');previewStatus.setAttribute('role','status');
    const previewBox=el('section',null,right,'preview-result');previewBox.tabIndex=-1;
    const invalidate=()=>{
      draft.invalidate();api.clearErrors();
      if(commit)commit.disabled=true;
      if(previewButton)previewButton.disabled=false;
      const portionsByDish=Object.fromEntries(Object.entries(counts).map(([k,v])=>[k,v.value]));
      const total=plannedTotals(portionsByDish);
      const view=isV41(s)?landingStockView(s,portionsByDish,Object.fromEntries(Object.entries(sales).map(([k,v])=>[k,v.value]))):null;
      if(empty&&total.portions>0)empty.value='';
      if(commit)commit.textContent=empty?.value==='close'?'Nghỉ bán':'Mở quán';
      previewStatus.textContent='';previewStatus.classList.remove('bad');
      previewBox.replaceChildren();
      title(previewBox,'Trong giỏ');
      const stock=el('ul',null,previewBox,'detail-list stock-list');
      const ordered=Object.entries(counts).filter(([,i])=>+i.value>0);
      const kinds=[...new Set([...r.items.map(item=>item.kind),...ordered.flatMap(([dish])=>Object.keys(d.demand.menu[dish]?.recipe||{}))])];
      for(const id of kinds){
        const usable=r.items.filter(i=>i.kind===id&&i.u>=cfg().market.minimum_raw_u).length;
        const requested=Object.entries(counts).reduce((sum,[dish,i])=>sum+(+i.value||0)*(d.demand.menu[dish]?.recipe[id]||0),0);
        const row=view?.stock[id],missing=row?.shortage??Math.max(0,requested-usable);
        const item=el('li',null,stock);thumb(id,item);
        el('span',name(id),item);
        el('strong',usable+' có sẵn',item);
        if(isV41(s)){const fresh=r.items.filter(i=>i.kind===id&&i.u>=cfg().market.minimum_raw_u).map(i=>i.u/cfg().fresh_scale);if(fresh.length)el('small',Math.floor(Math.min(...fresh))+'–'+Math.floor(Math.max(...fresh))+'% tươi',item);}
        el('span',missing?'Thiếu '+missing:row?.sold?'Nấu '+requested+' · bán '+row.sold:requested?'Cần '+requested:'Chưa dùng',item,missing?'danger':'');
      }
      if(isV41(s))for(const [dish,input] of Object.entries(counts)){
        const row=input.closest('.menu-row'),copy=row.querySelector('.description');let feasible=copy.querySelector('.menu-feasible');if(!feasible)feasible=el('small','',copy,'menu-feasible');
        const available=view.capacities[dish];
        feasible.textContent='Giữ các món khác, đủ tối đa '+available+' phần món này';feasible.classList.toggle('danger',Number(input.value)>available);
      }
      const warnings=[];
      if(view)for(const [kind,item] of Object.entries(view.stock))if(item.shortage)warnings.push('Thiếu '+item.shortage+' '+name(kind)+' cho tổng phần nấu và bán.');
      if(total.portions>d.demand.budget)warnings.push('Vượt giới hạn '+d.demand.budget+' phần hôm nay.');
      if(total.dishes>d.demand.max_dishes)warnings.push('Chỉ chọn tối đa '+d.demand.max_dishes+' món hôm nay.');
      for(const a of d.appointments)if(!abandon[a.role]?.checked&&Number(counts[a.dish]?.value||0)<d.appointments.filter(b=>b.dish===a.dish&&!abandon[b.role]?.checked).length){
        const message='Chưa đủ phần '+name(a.dish)+' cho lời hẹn đang giữ. Tăng số phần hoặc chọn hủy hẹn có phí.';
        if(!warnings.includes(message))warnings.push(message);
      }
      planWarnings.textContent=warnings.join(' ');planWarnings.hidden=!warnings.length;
      if(!r.items.length)el('p','Giỏ trống. Bạn có thể bán cháo trắng hoặc nghỉ hôm nay.'+(d.appointments.length?' Hãy hủy hẹn trước nếu không đủ phần.':''),previewBox,'section-note');
      if(ordered.length){
        title(previewBox,'Dự định nấu');
        const plan=el('ul',null,previewBox,'preview-schedule');
        for(const [dish,input] of ordered){
          const row=el('li',null,plan);
          el('span',name(dish),row);el('strong',input.value+' phần',row);
        }
      }
      el('p','Xem trước để kiểm tra giờ khách đến và số tiền còn lại.',previewBox,'section-note');
      if(empty?.value==='porridge')el('p','Dự định bán 1 phần cháo trắng. Không cần nguyên liệu trong giỏ.',previewBox,'section-note');
      if(empty?.value==='close')el('p','Hôm nay nghỉ bán. Hãy xem trước để kiểm tra phí hủy hẹn và tiền còn lại.',previewBox,'section-note');
      const portions=empty?.value==='porridge'?1:total.portions,dishes=empty?.value==='porridge'?1:total.dishes;
      tally.textContent=empty?.value==='close'?'Nghỉ bán hôm nay':portions+' / '+d.demand.budget+' phần · '+dishes+' / '+d.demand.max_dishes+' món'+(d.appointments.length&&!empty?.value?' · gồm cả phần đặt trước':'');
      tally.classList.toggle('danger',total.portions>d.demand.budget||total.dishes>d.demand.max_dishes);
    };
    for(const [dish,cap] of Object.entries(d.demand.caps))if(cap){const {row}=menuRow(left,dish);counts[dish]=stepper(row,'Số phần '+name(dish),cap,d.appointments.filter(a=>a.dish===dish).length,invalidate);}
    // Three mutually exclusive plans stay visible and share native radio state.
    // The selected marker, keyboard focus and submitted value use the same input.
    empty=el('fieldset',null,left,'shift-choices');
    el('legend','Cách mở quán hôm nay',empty);
    const shiftInputs=[];
    for(const [value,label,hint] of [['','Dùng thực đơn trên','Nấu các món và số phần đã chọn.'],['porridge','Bán một phần cháo trắng','Bỏ số phần trên. Vẫn cần hủy những hẹn không thể giao.'],['close','Nghỉ bán hôm nay','Bỏ số phần trên. Chi phí duy trì vẫn được tính.']]){
      const row=el('label',null,empty,'shift-choice'),input=el('input',null,row);
      input.type='radio';input.name='landing-shift';input.value=value;input.checked=value==='';
      input.setAttribute('aria-label',label);
      const copy=el('span',null,row);el('strong',label,copy);el('small',hint,copy);
      shiftInputs.push(input);
    }
    Object.defineProperty(empty,'value',{
      get:()=>shiftInputs.find(input=>input.checked)?.value||'',
      set:value=>{for(const input of shiftInputs)input.checked=input.value===value;},
    });
    empty.onchange=()=>{if(empty.value)for(const i of Object.values(counts)){i.value=0;i.refreshStepper();}invalidate();};
    for(const a of d.appointments){const label=el('label',null,left,'choice-label'),check=el('input',null,label);check.type='checkbox';el('span','Hủy hẹn với '+BUYER[a.buyer]+' · '+name(a.dish)+' (có phí)',label);check.onchange=invalidate;abandon[a.role]=check;}
    if(isV41(s)&&r.reason!=='docked')note(body,r.reason==='fainted'?'Bạn đã ngất trên sông. Hàng mang về và cơ hội bán đã bị ảnh hưởng.':'Ca sông đã hết giờ. Ghe chỉ mua khi bạn chủ động cập bến trong giờ mở.',true);
    if(r.can_sell){
      title(left,'Bán cho ghe chợ');
      el('p','Ưu tiên phần khách đặt, rồi đến các món khác. Bạn có thể bán nguyên liệu còn dư.',left,'section-note');
      for(const [kind,price] of Object.entries(r.prices)){
        const available=r.items.filter(i=>i.kind===kind&&i.u>=cfg().market.minimum_raw_u).length;
        if(!available)continue;
        const row=el('div',null,left,'menu-row');thumb(kind,row);
        const copy=el('div',null,row,'description');el('strong',name(kind),copy);
        el('small',available+' còn tươi · '+price+' tiền mỗi '+(kind.startsWith('ca_')?'con':'bông'),copy);
        sales[kind]=stepper(row,'Số bán '+name(kind),available,0,invalidate);
      }
      if(!Object.keys(sales).length)el('p','Không còn nguyên liệu đủ tươi để bán.',left,'section-note');
    }
    function payload(){
      // Keep the server payload identical even when the absent market has no controls.
      const sell={};
      for(const kind of Object.keys(r.prices)){
        if(r.items.some(i=>i.kind===kind&&i.u>=cfg().market.minimum_raw_u))sell[kind]=Number(sales[kind]?.value||0);
      }
      return {
        servings:Object.entries(counts).filter(([,i])=>+i.value>0).map(([dish,i])=>({dish,count:+i.value})),
        sell,abandon_appointments:Object.entries(abandon).filter(([,i])=>i.checked).map(([k])=>k),
        empty_shift:empty.value||null,
      };
    }
    function showPreview(p){
      previewBox.replaceChildren();title(previewBox,p.ok?'Dự tính thu chi':'Thiếu nguyên liệu');
      const stats=el('div',null,previewBox,'stats');stat(stats,p.market_credit,'Tiền bán ở chợ');stat(stats,p.fee_applied,'Phí hủy hẹn');stat(stats,p.bank_after_commit,'Tiền còn lại');
      if(p.fee_requested>p.fee_applied)note(previewBox,'Phí yêu cầu '+p.fee_requested+' tiền, chỉ trừ tối đa số dư ví.');
      if(p.boat_bonus)note(previewBox,'Tiền bán ở chợ đã gồm '+p.boat_bonus+' tiền Dì Sáu mua thêm.');
      for(const [ref,missing] of Object.entries(p.shortages)){
        // The planner only creates complete tickets. Resolve an incomplete
        // order from the appointment or menu reference returned with it.
        const [type,id]=ref.split(':');
        const appointment=type==='appointment'&&d.appointments.find(a=>a.role===id);
        const target=appointment?name(appointment.dish)+' của '+BUYER[appointment.buyer]:type==='menu'?name(id):'Một phần ăn';
        const items=Object.entries(missing).map(([k,n])=>n+' '+name(k)).join(', ');
        note(previewBox,'Thiếu '+items+' để làm '+target+'.',true);
      }
      const detail=el('details',null,previewBox);
      el('summary','Giữ '+p.kept_ids.length+' · Bán '+p.sold_ids.length+' · Hỏng '+p.wasted_ids.length,detail);
      el('p','Còn '+p.free_ids.length+' nguyên liệu chưa dành cho đơn nào.',detail,'section-note');
      for(const item of r.items){
        const owner=p.tickets.find(t=>t.ref===p.ownership[item.id]);
        const use=owner?'Giữ cho '+ticketName(owner):p.sold_ids.includes(item.id)?'Bán':p.wasted_ids.includes(item.id)?'Hỏng':'Còn dư';
        el('p',name(item.kind)+' · '+use+' ('+item.id+')',detail,'section-note');
      }
      if(p.tickets.length)title(previewBox,'Giờ khách đến');
      const schedule=el('ol',null,previewBox,'preview-schedule');for(const t of [...p.tickets].sort((a,b)=>a.arrival_tick-b.arrival_tick)){const li=el('li',null,schedule);el('span',clock(t.arrival_tick,hz())+' · '+ticketName(t)+' · '+name(t.dish),li);el('strong',t.table_id||'Bàn thường',li);}
      if(p.ok&&p.empty_shift==='close')note(previewBox,'Bạn sẽ nghỉ bán hôm nay và chuyển sang xem thu chi.');else if(p.ok)note(previewBox,'Có thể nấu trước khi khách tới. Món để lâu sẽ nguội.');else el('p','Giảm số phần hoặc hủy hẹn rồi xem trước lại.',previewBox,'section-note');
      previewBox.focus({preventScroll:true});previewBox.scrollIntoView({block:'start',behavior:'instant'});
    }
    el('p',r.can_sell?'Ghe chỉ mua số lượng bạn chọn.':'Kiểm tra thực đơn trước khi mở quán.',foot);
    const buttons=el('div',null,foot,'button-row');
    previewButton=button('Xem trước',async()=>{
      for(const input of [...Object.values(counts),...Object.values(sales)])if(!input.checkValidity()){input.reportValidity();return;}
      const token=draft.begin(payload(),snap().depth_v4.revision);
      const p=await request('/v4/preview',{day:s.day,expected_revision:token.revision,data:token.data});
      if(!draft.accept(token,p.ok)){previewStatus.textContent='Bạn đã đổi lựa chọn. Hãy xem trước lần nữa.';return;}
      showPreview(p);
      previewStatus.textContent=p.ok?'Đã kiểm tra lựa chọn.':'Hãy điều chỉnh số phần.';
      previewStatus.classList.toggle('bad',!p.ok);
      commit.textContent=p.empty_shift==='close'?'Nghỉ bán':'Mở quán';
      commit.disabled=!p.ok;
    },buttons,'honey');
    commit=button('Mở quán',()=>{
      const approved=draft.approved();
      if(!approved)throw new Error('stale preview draft');
      return command('landing.commit',approved.data,approved.revision);
    },buttons,'primary');commit.disabled=true;invalidate();
  }
  function ended(root){
    const s=snap(),river=s.mode==='gather';
    if(s.error){
      const {body,foot}=shell(root,'Lượt chơi đã dừng','','Sự cố khi chơi');
      note(body,'Game gặp lỗi khi xử lý lượt này. Bạn có thể xem chi tiết trong cửa sổ chạy game.',true).role='alert';
      if(s.mode==='day')note(body,'Muốn giữ hồ sơ, hãy mở lại game từ mốc lưu gần nhất. Chơi lại từ ngày 1 sẽ thay hồ sơ hiện tại.');
      button(s.mode==='day'?'Chơi lại từ ngày 1':'Chơi lại lượt này',api.restart,foot,'primary');
      return;
    }
    const heading=river?(s.reason==='docked'?'Ghe đã về bến':'Lượt trên sông đã khép lại'):'Ca quán đã khép lại';
    const {body,foot}=shell(root,heading,'',river?'Lượt hái bắt':'Lượt mở quán');
    if(river){
      inventory(body);
      el('p',(s.hold||[]).length+' nguyên liệu mang về.',foot);
    }else{
      const q=s.depth_v4.summary,stats=el('div',null,body,'stats');
      stat(stats,s.money,'Tiền trong ví');stat(stats,q.daily_net_business,'Thu sau phí hẹn');
      title(body,'Đơn trong ca');
      const entries={regular:'Khách thường',appointment:'Lời hẹn',walkup:'Khách ghé',fallback:'Cháo dự phòng'};
      if(!s.depth_v4.tickets.length)note(body,'Ca này không có đơn.');
      for(const [key,label] of Object.entries(entries)){
        const o=q.outcomes[key];
        if(Object.values(o).some(Boolean))el('p',label+': '+o.served+' giao · '+o.missed+' lỡ · '+o.released+' hủy',body,'section-note');
      }
      el('p','Lượt mở quán riêng không có ngày tiếp theo.',foot);
    }
    button(river?'Chơi lại lượt hái bắt':'Chơi lại ca quán',api.restart,foot,'primary');
  }
  function summary(root){
    const s=snap(),d=s.depth_v4,q=d.summary,finished=s.finished,final=s.day>=s.meta.days;
    const {body,foot}=shell(root,finished?s.ending||'Bếp vẫn sáng':'Sổ quán cuối ngày','',finished?'Ngày cuối ở bến':'Buổi tối');
    if(isV41(s))dialogue(body,s.v41_review);
    const grid=el('div',null,body,final?'grid-two closing':'grid-two');
    const left=el('section',null,grid,'column'),right=el('section',null,grid,'column');
    title(left,finished?'Thu chi cả đợt':'Thu chi hôm nay');
    const stats=el('div',null,left,'stats');
    stat(stats,s.money,'Tiền trong ví');
    stat(stats,finished?q.net_business:q.daily_net_business,isV41(s)?'Lãi sau phí và duy trì':'Thu sau phí hẹn');
    const sources={market:'Bán ở chợ',regular:'Khách thường',appointment:'Khách hẹn',walkup:'Khách ghé',fallback:'Cháo trắng'};
    const list=el('ol',null,left,'preview-schedule ledger');
    for(const [key,label] of Object.entries(sources)){
      const row=el('li',null,list);el('span',label,row);
      el('strong',(finished?q.revenue:q.daily_revenue)[key]+' tiền',row);
    }
    const fee=el('li',null,list),paid=finished?q.fee_applied:q.daily_fee_applied;
    el('span','Phí hủy và lỡ hẹn',fee);el('strong',(paid?'−':'')+paid+' tiền',fee);
    if(isV41(s)){
      const expense=el('li',null,list),amount=finished?(q.maintenance_assessed??d.finance?.maintenance_assessed??0):(q.daily_maintenance??d.finance?.maintenance_today??0);
      el('span','Duy trì ghe và quán',expense);el('strong','−'+amount+' tiền',expense);
      const shortfall=finished?(d.finance?.shortfall??q.maintenance_shortfall??0):(q.daily_shortfall??0);
      if(shortfall)note(left,'Thiếu '+shortfall+' tiền duy trì. Ví đã trừ đến 0 và uy tín đã phản ánh khoản thiếu.',true);
      const delta=q.daily_rep_delta??0;el('p','Uy tín '+Number(s.reputation).toFixed(2)+' · hôm nay '+(delta>0?'+':'')+(delta/(cfg().reputation_scale||100)).toFixed(2),left,'economy-line');
    }
    if(q.investments)el('p','Bạn đã chi '+q.investments+' tiền để sắm sửa từ ngày đầu.',left,'section-note');
    const report=final?right:left;
    title(report,finished?'Đơn ngày cuối':'Đơn hôm nay');
    const outcomes=el('ul',null,report,'preview-schedule');
    for(const kind of ['regular','appointment','walkup','fallback']){
      const o=q.outcomes[kind];
      if(!Object.values(o).some(Boolean))continue;
      const line=el('li',null,outcomes);
      el('span',sources[kind],line);el('strong',o.served+' giao · '+o.missed+' lỡ · '+o.released+' hủy',line);
    }
    if(!outcomes.childElementCount)el('p','Hôm nay quán không có đơn.',report,'section-note');
    if(isV41(s)&&s.v41_results){
      const heading=title(report,finished?'Lời hẹn cả năm ngày':'Lời hẹn hôm nay');heading.classList.add('appointment-results-title');
      const totals=s.v41_results[finished?'campaign':'daily'],list=el('ul',null,report,'preview-schedule appointment-results');
      const labels={on_time:'Giao đúng giờ',late:'Giao trễ giờ hẹn',missed:'Lỡ hẹn',released:'Đã hủy',unknown:'Đã giao, thiếu giờ trong mốc lưu cũ'};
      const count=Object.values(totals).reduce((sum,n)=>sum+n,0);
      if(!count)el('p',finished?'Bạn không nhận lời hẹn trong đợt này.':'Hôm nay không nhận lời hẹn.',report,'section-note');
      else for(const [key,label] of Object.entries(labels)){
        if(key==='unknown'&&!totals[key])continue;
        const row=el('li',null,list);el('span',label,row);el('strong',totals[key]||0,row);
      }
    }
    const manifest=d.manifest;
    if(manifest){
      const extra=manifest.unused_raw?.length||0,spoiled=manifest.spoiled_raw?.length||0;
      if(extra||spoiled)el('p','Còn dư '+extra+' nguyên liệu, hỏng '+spoiled+'. Hàng dư không để qua đêm.',report,'section-note');
    }
    for(const line of s.v4_story||[]){
      const quote=el('blockquote',null,report,'customer-note');
      el('p','“'+line.words+'”',quote);el('cite',line.buyer,quote);
    }
    if(final){
      title(right,'Kết sổ');
      if(isV41(s)){
        economy(right,{goals:true,settled:finished});
        const saveReport=el('a','Lưu nhật ký lượt chơi',right,'report-link');saveReport.href='/report';saveReport.download='cho-noi-seed-'+s.seed+'.json';
        if(finished){
          title(right,'Một con nước khác');
          el('p','Đổi seed để gặp lời hẹn và con nước khác. Mỗi lần bắt đầu lại đều thay hồ sơ chiến dịch hiện tại.',right,'section-note');
          const row=el('div',null,right,'button-row');
          for(const seed of cfg().challenge_seeds||[])button('Chơi seed '+seed,()=>api.restart(seed),row,'honey');
        }
      }
      if(!finished)el('p','Hôm nay là ngày cuối. Xem lại thu chi trước khi kết sổ.',right,'section-note');
      else el('p','Bạn đã đi hết '+s.day+' ngày ở chợ nổi. Nếu muốn, bạn có thể bắt đầu lại từ ngày 1.',right,'section-note');
    }else{
      title(right,'Sắm sửa cho ngày mai');
      for(const [uid,item] of Object.entries(s.shop||{})){
        const box=el('article',null,right,'card upgrade');box.dataset.focus='upgrade:'+uid;box.tabIndex=-1;
        const label=UPGRADE[uid]||uid,next=item.next;
        el('h3',label,box);el('p',upgradeDescription(uid,next),box);
        const b=button(next?'Mua · '+next.price+' tiền':'Đã mua đủ',()=>command('shop.buy',{upgrade:uid}),box);
        b.setAttribute('aria-label',next?'Mua '+label+' cấp '+next.level+' với '+next.price+' tiền':label+' đã mua đủ');
        b.dataset.focus='buy:'+uid;b.disabled=!next||s.money<next.price;
        if(next&&s.money<next.price)el('small','Thiếu '+(next.price-s.money)+' tiền',box);
      }
    }
    el('p',finished?'Chơi lại sẽ thay thế bản lưu này.':final?'Kết sổ để lưu ngày cuối.':'Đồ mới dùng được từ ngày mai.',foot);
    button(finished?'Chơi lại từ đầu':final?'Kết sổ':'Sang ngày '+(s.day+1),()=>finished?api.restart():command('shop.finish'),foot,'primary');
  }
  function upgradeDescription(uid,next){
    const u=cfg().upgrades;
    return ({
      basket:next?'Mang tối đa '+next.hold_capacity+' nguyên liệu.':'Giỏ đã rộng nhất.',
      cooler:'Giữ lạnh '+u.cooler.slots+' nguyên liệu. Độ tươi giảm chậm hơn '+(100-u.cooler.decay_bp/cfg().precision*100)+'%.',
      stove:'Bếp '+u.stove.id+' giảm '+(100-u.stove.time_bp/cfg().precision*100)+'% thời gian nấu.',
      seat:'Khách ở '+u.seat.id+' chờ thêm '+seconds(u.seat.patience_ticks,hz())+'.',
      oxygen:next?'Lặn được '+next.oxygen_max_s+' giây.':'Bình oxy lớn nhất.',
      hp:next?'Tăng sức bền lên '+next.hp_max+'.'+(next.protected_items?' Giữ lại thêm '+next.protected_items+' nguyên liệu khi bị Năm Chèo va trúng.':''):'Sức bền đã tối đa.',
    })[uid]||'';
  }
  function cook(root,stove,chooseRef){
    const s=snap();note(root,isV41(s)?'Đồng hồ tạm dừng khi chọn món. Độ tươi được chốt lúc bắt đầu nấu. Các phần cùng món có thể giao cho bàn đang gọi món đó.':'Đồng hồ vẫn chạy. Độ tươi được tính khi bạn bắt đầu nấu.');
    const tickets=s.depth_v4.tickets.filter(t=>t.status==='pending'&&['raw','blocked'].includes(t.production));if(!tickets.length)el('p','Đã nấu hết các đơn hiện có.',root,'empty-state');
    for(const t of tickets){
      const box=el('article',null,root,'card cook-card'),head=el('div',null,box,'card-heading');
      thumb(t.dish,head);const copy=el('div',null,head);
      el('h3',name(t.dish),copy);el('span','',copy,'tag cook-ticket-label');recipe(box,t.dish);
      el('p','',box,'cook-schedule');el('p','',box,'cook-on-time');
      el('p','',box,'notice warning cook-shortage');el('p','',box,'cook-stock');
      const b=button('Nấu',async()=>{await command('cook.start',{stove,ticket:t.ref});await closeModal();},box,'primary');
      b.setAttribute('aria-label','Nấu '+name(t.dish)+' cho '+ticketName(t)+' tại '+stove);
      b.dataset.ticketRef=t.ref;b.dataset.stove=stove;if(t.ref===chooseRef)b.dataset.preferred='true';
      el('p','',box,'live-cook-status');el('span','',box,'sr-only live-cook-reason').setAttribute('role','status');
    }
    refreshCook(root);
  }
  function refreshCook(root){
    const s=snap();
    for(const b of root.querySelectorAll('[data-ticket-ref]')){
      const t=s.depth_v4.tickets.find(t=>t.ref===b.dataset.ticketRef),view=cookChoiceView(isV41(s)?{...s,paused:false}:s,t,b.dataset.stove,name),box=b.parentElement;
      const focused=b===document.activeElement;
      b.disabled=!!view.reason;box.classList.toggle('blocked',view.blocked);
      if(focused&&b.disabled){box.tabIndex=-1;box.focus({preventScroll:true});}
      const stock=view.stock.replace('Hàng giữ: ','').replace('. Chất lượng được chốt theo độ tươi thật khi bắt đầu nấu.','');
      const orderText=text=>(text||'').replace('Vé đã kết thúc','Đơn đã kết thúc').replace('giữ cho vé','cho đơn này');
      for(const [selector,value] of [['.live-cook-reason',orderText(view.reason)],['.cook-ticket-label',orderText(view.label)],['.cook-schedule',view.schedule],['.cook-on-time',view.onTime],['.cook-shortage',orderText(view.shortage)],['.cook-stock',stock],['.live-cook-status',orderText(view.status)]]){
        const node=box.querySelector(selector);if(node.textContent!==value)node.textContent=value;node.hidden=!value;
      }
    }
  }
  function inventory(root){
    const s=snap(),d=s.depth_v4,items=s.hold||s.stock||[];root.classList.add('inventory-list');note(root,s.mode==='gather'?'Nguyên liệu mang về và độ tươi hiện tại.':s.phase==='gather'?'Thả bớt để có chỗ trong giỏ. Hãy giữ đủ phần khách đã đặt.':'Nguyên liệu đã dành cho một đơn không thể dùng cho đơn khác.');
    if(!items.length)el('p',s.phase==='gather'?'Giỏ trống. Hái bông súng trên mặt nước hoặc lặn bắt cá.':'Kho đang trống.',root,'empty-state');
    for(const item of items){const box=el('article',null,root,'card');thumb(item.kind,box);const copy=el('div',null,box,'description'),owner=d.tickets.find(t=>t.ref===d.ownership[item.id]);el('strong',name(item.kind),copy);el('p',item.id+' · '+Number(item.fresh).toFixed(0)+'% tươi'+(d.cooled_ids.includes(item.id)?' · ❄ Đang giữ lạnh':''),copy);el('p',owner?'Giữ cho '+ticketName(owner)+' · '+name(owner.dish):'Chưa dùng',copy);if(s.phase==='gather'&&!d.gate&&!s.finished)button('Thả',()=>api.confirm('Thả '+name(item.kind)+'?','Bạn sẽ mất nguyên liệu này và có thể thiếu phần khách đặt.',async()=>{await command('inventory.discard',{item_id:item.id});}),box,'quiet danger');}
  }
  return{button,thumb,recipe,title,note,stat,morning,landing,summary,ended,cook,refreshCook,inventory};
}
