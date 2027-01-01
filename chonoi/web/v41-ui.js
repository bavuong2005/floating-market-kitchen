// Read-only views for the 4.1 interface. All decisions remain on the server.
export const isV41=s=>s?.ruleset_version==='cho-noi-v4.1'||s?.meta?.depth_v4?.edition==='4.1';
// An estimate for explaining edits. The server still allocates stock and validates
// the complete plan through /v4/preview before a single-use commit is enabled.
export function landingStockView(s,counts={},sales={}){
  const d=s.depth_v4,cfg=s.meta.depth_v4,items=d.dock_receipt.items,menu=d.demand.menu;
  const amount=value=>Number.isSafeInteger(Number(value))&&Number(value)>=0?Number(value):0;
  const kinds=new Set([...items.map(i=>i.kind),...Object.keys(sales)]);
  for(const [dish,n] of Object.entries(counts))if(amount(n))for(const kind of Object.keys(menu[dish]?.recipe||{}))kinds.add(kind);
  const stock=Object.fromEntries([...kinds].map(kind=>{
    const usable=items.filter(i=>i.kind===kind&&i.u>=cfg.market.minimum_raw_u);
    const needed=Object.entries(counts).reduce((sum,[dish,n])=>sum+amount(n)*(menu[dish]?.recipe[kind]||0),0);
    const sold=amount(sales[kind]),left=usable.length-needed-sold;
    return [kind,{available:usable.length,needed,sold,left,shortage:Math.max(0,-left),fresh:usable.map(i=>i.u/cfg.fresh_scale)}];
  }));
  const capacities={};
  for(const dish of Object.keys(counts)){
    const ingredients=Object.entries(menu[dish]?.recipe||{});
    capacities[dish]=Math.max(0,Math.min(d.demand.caps[dish]||0,...ingredients.map(([kind,n])=>{
      const row=stock[kind]||{available:0,needed:0,sold:0};
      const others=row.needed-amount(counts[dish])*n;
      return Math.floor((row.available-row.sold-others)/n);
    })));
  }
  return {stock,capacities};
}
export function tipView(s){
  const d=s.depth_v4||{},f=d.finance||{},cfg=s.meta?.depth_v4||{},rep=d.rep_u||0;
  const steps=cfg.finance?.tip_steps||[];
  const current=[...steps].reverse().find(([n])=>rep>=n)||[0,0];
  const next=steps.find(([n])=>rep<n);
  return {bonus:f.tip_bonus_bp??current[1],next:f.next_tip_step||next,rep,scale:cfg.reputation_scale||100,precision:cfg.precision||10000};
}
export function deliveryTargets(s){
  if(!s.hand)return [];
  const supplied=s.serve_targets||s.depth_v4?.serve_targets;
  if(Array.isArray(supplied))return supplied.map(value=>typeof value==='string'?(s.depth_v4.tickets||[]).find(t=>t.id===value||t.ref===value):value).filter(Boolean);
  return (s.depth_v4?.tickets||[]).filter(t=>t.status==='pending'&&t.dish===s.hand.dish_id&&t.location==='seated'&&t.table_id)
    .sort((a,b)=>(a.kind!=='appointment')-(b.kind!=='appointment')||a.deadline_tick-b.deadline_tick||String(a.ref).localeCompare(String(b.ref)));
}
export function fishPrompt(s){
  if(s.fishing?.hint)return s.fishing.hint;
  if(s.player?.at_surface)return 'Lặn xuống gần cá. Thả phím bơi để cá nguôi rồi nhấn Space.';
  const f=s.fishing;
  if(!f?.target_id)return 'Bơi tới gần cá. Còn đủ oxy để ngoi lên trước khi bắt.';
  if(!f.in_range)return 'Đến gần cá hơn để bắt.';
  if(f.can_catch)return 'Cá đã nguôi · nhấn Space để bắt';
  if(f.behavior==='flee')return 'Cá đang bỏ chạy. Chờ nó nguôi hoặc tìm đàn khác.';
  return 'Thả phím bơi · đợi vòng bình tĩnh khép lại';
}
export function feedbackForEvent(event,kindName=id=>id){
  const d=event.data||{},name=String(event.name||'').replace(/^v4_/,'');
  switch(name){
    case 'fish_caught':return {text:'Bắt được '+kindName(d.kind||d.fish_kind||'cá')+' · đã cất vào giỏ',sound:'catch'};
    case 'strike_miss':case 'catch_missed':return {text:({surface:'Hãy lặn xuống gần cá rồi nhấn Space.',cooldown:'Đợi một nhịp rồi bắt tiếp.',hold_full:'Giỏ đã đầy. Mở giỏ để thả bớt.',not_calm:'Cá còn cảnh giác. Thả phím bơi, đợi vòng khép.',flee:'Cá đang bỏ chạy. Hãy đợi hoặc tìm đàn khác.',out_of_range:'Chưa tới tầm bắt. Bơi gần cá hơn.',no_target:'Chưa có cá trong tầm bắt.'})[d.reason]||'Chưa bắt được. Đến gần cá, thả phím bơi rồi thử lại.',sound:'miss'};
    case 'fish_warn':case 'fish_alerted':return {text:'Cá đang cảnh giác · thả phím bơi để nó nguôi',sound:'alert'};
    case 'monster_warn':case 'monster_chase':return {text:'Năm Chèo đang đuổi! Bơi lên vùng nước an toàn.',sound:'monster'};
    case 'monster_hit':return {text:'Năm Chèo va trúng! Kiểm tra giỏ rồi bơi lên vùng nước an toàn.',sound:'hit'};
    case 'air_warning':case 'oxygen_low':return {text:'Oxy sắp hết! Bơi lên mặt nước để lấy hơi.',sound:'warning'};
    case 'oxygen_empty':return {text:'Hết oxy! Bơi lên ngay để giữ sức bền.',sound:'warning'};
    case 'fish_turned':return {text:d.success===false?'Đã qua lúc lật đẹp. Món vẫn có thể phục vụ.':'Lật cá đúng lúc · món được thưởng thêm',sound:'flip'};
    case 'walkup_offered':return {text:'Có khách ghé hỏi thêm món. Xem lời mời trước khi nhận.',sound:'offer'};
    case 'flip_window_opened':return {text:'Đến '+(d.stove||'bếp')+' và nhấn E để lật cá đúng lúc.',sound:'alert'};
    case 'dish_reassigned':return {text:d.reason==='order_closed'?'Đã dành phần cùng món cho khách còn đợi.':'Đã giao phần cùng món cho đúng bàn đang chờ.',sound:'serve'};
    case 'serve_rejected':return {text:'Bàn này gọi món khác. Xem bàn phù hợp với món trên tay.',sound:'miss'};
    case 'ticket_warning':case 'angry_warn':return {text:'Khách sắp hết kiên nhẫn. Ưu tiên đơn còn ít giờ.',sound:'warning'};
    case 'raw_spoiled':return {text:kindName(d.kind||'Nguyên liệu')+' không còn đủ tươi để nấu.',sound:'miss'};
    case 'ticket_settled':{
      const delta=(d.after?.rep_u??0)-(d.before?.rep_u??0),rep=delta?' · uy tín '+(delta>0?'+':'')+(delta/100).toFixed(2):'';
      if(d.status==='served')return {text:(d.kind==='appointment'?(d.on_time===true||d.timing==='on_time'?'Đúng hẹn':'Đã giao hẹn trễ'):'Đã giao món')+' · +'+(d.credit||0)+' tiền'+(d.tip?' gồm '+d.tip+' tiền boa':'')+rep,sound:d.kind==='appointment'&&d.on_time===false?'late':'serve'};
      return {text:(d.status==='released'?'Đã hủy đơn':'Khách đã rời quán')+(d.fee_applied?' · phí '+d.fee_applied+' tiền':'')+rep,sound:'miss'};
    }
    default:return null;
  }
}
