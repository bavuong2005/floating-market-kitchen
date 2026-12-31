// Read-only presentation helpers. The server owns allocation and settlement.
export const PHASE = {gather:'Trên dòng sông',quan:'Bếp nhà nổi',shop:'Cuối ngày'};
export const BUYER = {sau:'Dì Sáu',bay:'Chú Bảy'};
export const ROLE = {safe:'Lời hẹn quen',opportunity:'Lời hẹn cơ hội'};
export const STATUS = {served:'Đã giao',missed:'Lỡ vé',released:'Đã nhả'};
export const UPGRADE = {basket:'Giỏ rộng',cooler:'Tủ giữ tươi',stove:'Bếp nhanh',seat:'Bàn êm',oxygen:'Bình oxy',hp:'Thêm sức bền'};
export function clock(ticks,hz=60){
  if(!Number.isFinite(ticks))return '—';
  const seconds=Math.max(0,Math.ceil(ticks/hz));
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}
export function seconds(ticks,hz=60){return Number.isFinite(ticks)?+(Math.max(0,ticks)/hz).toFixed(1)+' giây':'—';}
export function ticketName(ticket){return ticket.kind==='appointment'?BUYER[ticket.buyer]||'Khách hẹn':ticket.kind==='walkup'?'Khách ghé':ticket.kind==='fallback'?'Bát cháo dự phòng':'Khách '+(ticket.id||'').replace(/^K/,'');}
export function hasShortage(ticket){return ticket.production==='blocked'||Object.keys(ticket.shortage||{}).length>0;}
export function ticketState(ticket,tick){
  if(ticket.status!=='pending')return STATUS[ticket.status]||'Đã kết thúc';
  if(hasShortage(ticket))return 'Thiếu nguyên liệu';
  if(ticket.production==='cooking')return 'Đang nấu';
  if(ticket.production==='ready')return 'Chín · lấy ở bếp';
  if(ticket.production==='hand')return 'Đang trên tay';
  if(ticket.production==='counter')return 'Đang ở quầy';
  if(tick<ticket.arrival_tick)return 'Khách chưa tới';
  return ticket.location==='seated'?'Khách đang chờ':'Đang chờ bàn';
}
export function sortedTickets(tickets){return [...tickets].sort((a,b)=>(a.status!=='pending')-(b.status!=='pending')||a.arrival_tick-b.arrival_tick||a.ref.localeCompare(b.ref));}
export function appointmentNeeds(appointments,menu){
  const needs={};
  for(const a of appointments)for(const [kind,n] of Object.entries(menu[a.dish]?.recipe||{}))needs[kind]=(needs[kind]||0)+n;
  return needs;
}
export function plannedTotals(counts){const selected=Object.values(counts).map(Number).filter(n=>n>0);return{portions:selected.reduce((a,b)=>a+b,0),dishes:selected.length};}
export function cookTicks(snap,ticket,stove){
  const cfg=snap.meta.depth_v4;
  let ticks=ticket.kind==='fallback'?cfg.fallback.cook_ticks:Math.floor(snap.depth_v4.demand.menu[ticket.dish].cook_s*snap.meta.tick_hz);
  if(snap.active_upgrades?.stove&&stove===cfg.upgrades.stove.id)ticks=Math.max(1,Math.floor(ticks*cfg.upgrades.stove.time_bp/cfg.precision));
  return ticks;
}
export function cookChoiceView(snap,ticket,stoveId,kindName=kind=>kind){
  const stove=snap.stoves.find(item=>item.id===stoveId),pending=ticket?.status==='pending';
  const raw=pending&&['raw','blocked'].includes(ticket.production),blocked=raw&&hasShortage(ticket);
  const pos=snap.player?.pos,radius=snap.meta.interact_radius;
  const nearby=!!pos&&!!stove?.pos&&Number.isFinite(radius)&&Math.hypot(pos[0]-stove.pos[0],pos[1]-stove.pos[1])<=radius;
  const reason=!pending?'Vé đã kết thúc.':blocked?'Chưa đủ nguyên liệu giữ cho vé.':ticket.production!=='raw'?ticketState(ticket,snap.phase_tick):snap.paused?'Tiếp tục game trước khi nấu.':stove?.state!=='idle'?'Bếp đang bận.':!nearby?'Đến sát bếp '+stoveId+' để nấu.':'';
  const items=raw?(snap.stock||[]).filter(item=>ticket.reserved_ids.includes(item.id)):[];
  const stock=!raw?'':ticket.kind==='fallback'?'Cháo dự phòng không cần nguyên liệu; thu cố định '+snap.meta.depth_v4.fallback.price+' tiền khi giao.':items.length?'Hàng giữ: '+items.map(item=>kindName(item.kind)+' '+Math.floor(item.fresh)+'% tươi').join(' · ')+'. Chất lượng được chốt theo độ tươi thật khi bắt đầu nấu.':'';
  const missing=blocked?Object.entries(ticket.shortage||{}).map(([kind,n])=>n+' '+kindName(kind)).join(', '):'';
  return{
    blocked,reason,stock,
    label:ticket?ticketName(ticket)+' · '+(ticket.table_id||'Chưa xếp bàn'):'Vé đã kết thúc',
    schedule:pending?'Khách tới '+clock(ticket.arrival_tick,snap.meta.tick_hz)+' · hết kiên nhẫn '+clock(ticket.deadline_tick,snap.meta.tick_hz)+' · nấu '+seconds(cookTicks(snap,ticket,stoveId),snap.meta.tick_hz):'',
    onTime:pending&&ticket.on_time_end?'Đúng giờ trước '+clock(ticket.on_time_end,snap.meta.tick_hz):'',
    shortage:blocked?(missing?'Thiếu '+missing:'Chưa đủ nguyên liệu giữ cho vé.'):'',
    status:reason||(snap.phase_tick<ticket.arrival_tick?'Khách tới sau '+clock(ticket.arrival_tick-snap.phase_tick,snap.meta.tick_hz):'Còn '+clock(ticket.deadline_tick-snap.phase_tick,snap.meta.tick_hz)+' để giao')+(ticket.table_id?' · bàn '+ticket.table_id:''),
  };
}
export function cookedLabel(snap,readyAt){
  if(!Number.isFinite(readyAt))return '';
  const age=Math.max(0,snap.phase_tick-readyAt),cfg=snap.meta.depth_v4;
  const tier=[...cfg.quality.cooked].reverse().find(([threshold])=>age>=threshold);
  const labels=['Còn nóng','Đang nguội','Đã nguội'];
  return labels[cfg.quality.cooked.indexOf(tier)]||'Đã nguội';
}
export function friendlyError(message){
  const mappings=[
    [/save_error|checksum|rules.hash/i,'Chưa lưu được hồ sơ. Hãy xem trạng thái lưu và checkpoint gần nhất.'],
    [/stale|revision|epoch/i,'Trạng thái đã thay đổi. Hãy xem lại lựa chọn và xem trước mẻ một lần nữa.'],
    [/owner|another|tab|điều khiển/i,'Một cửa sổ khác đang điều khiển game. Hãy dùng một tab duy nhất.'],
    [/paused/i,'Game đang tạm dừng. Tiếp tục trước khi thao tác.'],
    [/shortage|stock|ingredients|nguyên liệu/i,'Chưa đủ nguyên liệu tự do cho lựa chọn này. Hãy kiểm tra phần hàng đã giữ cho các vé.'],
    [/move to|stove|counter|bếp|quầy/i,'Hãy đứng sát đúng bếp hoặc quầy và kiểm tra tay đang cầm món gì.'],
    [/pending tickets/i,'Vẫn còn vé chưa kết thúc. Hãy giao món hoặc nhả những vé đó trước khi đóng quán.'],
    [/market unavailable/i,'Chợ đã đóng hoặc lần cập bến này không được bán. Hãy đặt số bán về 0.'],
    [/batch budget|count.cap/i,'Số phần hoặc số món vượt giới hạn hôm nay. Hãy giảm mẻ trước khi xem trước.'],
    [/retained appointments/i,'Mẻ phải gồm đủ phần cho các lời hẹn đang giữ. Muốn bỏ hẹn, hãy chọn nhả hẹn và xem phí.'],
    [/choose porridge or close/i,'Mẻ đang trống. Hãy chọn số phần, hoặc chọn cháo dự phòng hay đóng ca rỗng rồi xem trước lại.'],
    [/Failed to fetch|NetworkError|fetch|HTTP/i,'Mất kết nối với game. Giữ cửa sổ launcher mở; trang sẽ tự nối lại.'],
  ];
  return mappings.find(([pattern])=>pattern.test(message))?.[1]||'Chưa thực hiện được thao tác. Hãy kiểm tra trạng thái hiện tại rồi thử lại.';
}
