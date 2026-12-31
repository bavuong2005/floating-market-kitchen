import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {clock,seconds,appointmentNeeds,plannedTotals,cookTicks,cookedLabel,ticketName,ticketState,sortedTickets,friendlyError,hasShortage} from '../chonoi/web/v4-model.js';

const features=JSON.parse(await readFile(new URL('../chonoi/live-features-v4.json',import.meta.url),'utf8'));
const contract=JSON.parse(await readFile(new URL('../game.contract.json',import.meta.url),'utf8'));
function snapshot(overrides={}){
  return {phase_tick:0,meta:{depth_v4:features.depth_v4,tick_hz:contract.tuning.tick_hz},
          depth_v4:{demand:{menu:contract.tuning.menu}},active_upgrades:{},...overrides};
}

test('clocks round up remaining time and use the supplied simulation tick rate',()=>{
  assert.equal(clock(1,60),'0:01');
  assert.equal(clock(3600,60),'1:00');
  assert.equal(clock(3601,60),'1:01');
  assert.equal(clock(30,30),'0:01');
  assert.equal(clock(-1,60),'0:00');
  assert.equal(clock(undefined),'—');
  assert.equal(seconds(45,30),'1.5 giây');
});

test('each appointment requests exactly one recipe; quantities and recipe inputs stay unchanged',()=>{
  const appointments=[{dish:'a'},{dish:'a'},{dish:'b'}];
  const menu={a:{recipe:{fish:1,herb:2},portions:3},b:{recipe:{herb:1}}};
  const before=structuredClone({appointments,menu});
  assert.deepEqual(appointmentNeeds(appointments,menu),{fish:2,herb:5});
  assert.deepEqual({appointments,menu},before);
  assert.deepEqual(plannedTotals({a:2,b:'1',c:0}),{portions:3,dishes:2});
});

test('cook time applies B1 upgrade to real recipes and the fallback porridge',()=>{
  const s=snapshot(),cfg=s.meta.depth_v4;
  const fallback={kind:'fallback',dish:cfg.fallback.dish};
  const ticket={kind:'regular',dish:'ca_loc_nuong_trui'};
  const base=contract.tuning.menu[ticket.dish].cook_s*s.meta.tick_hz;
  assert.equal(cookTicks(s,ticket,'B1'),base);
  assert.equal(cookTicks(s,fallback,'B1'),cfg.fallback.cook_ticks);
  s.active_upgrades.stove=1;
  const reduce=ticks=>Math.max(1,Math.floor(ticks*cfg.upgrades.stove.time_bp/cfg.precision));
  assert.equal(cookTicks(s,ticket,cfg.upgrades.stove.id),reduce(base));
  assert.equal(cookTicks(s,fallback,cfg.upgrades.stove.id),reduce(cfg.fallback.cook_ticks));
  assert.equal(cookTicks(s,fallback,'B2'),cfg.fallback.cook_ticks);
});

test('ready-age labels switch precisely at configured cooling thresholds',()=>{
  const s=snapshot(),thresholds=s.meta.depth_v4.quality.cooked;
  for(const [tick,label] of [[0,'Còn nóng'],[thresholds[1][0]-1,'Còn nóng'],
                            [thresholds[1][0],'Đang nguội'],[thresholds[2][0]-1,'Đang nguội'],
                            [thresholds[2][0],'Đã nguội']]){
    s.phase_tick=100+tick;
    assert.equal(cookedLabel(s,100),label);
  }
  assert.equal(cookedLabel(s,undefined),'');
});

test('ticket labels distinguish future, waiting, production, shortage and terminal results',()=>{
  const t={id:'K1',ref:'menu:test:1',kind:'regular',status:'pending',production:'raw',arrival_tick:600,location:'not_arrived'};
  assert.equal(ticketState(t,599),'Khách chưa tới');
  assert.equal(ticketState({...t,location:'queued'},600),'Đang chờ bàn');
  assert.equal(ticketState({...t,location:'seated'},600),'Khách đang chờ');
  assert.equal(ticketState({...t,production:'ready'},599),'Chín · lấy ở bếp');
  assert.equal(ticketState({...t,shortage:{fish:1}},599),'Thiếu nguyên liệu');
  assert.equal(ticketState({...t,status:'served',shortage:{fish:1}},700),'Đã giao');
  assert.equal(ticketName({...t,kind:'appointment',buyer:'sau'}),'Dì Sáu');
  assert.equal(ticketName({...t,kind:'walkup'}),'Khách ghé');
});

test('replaced reservation with empty shortage map is cookable; blocked remains explicit',()=>{
  const raw={status:'pending',production:'raw',arrival_tick:600,location:'not_arrived'};
  for(const shortage of [undefined,null,{}]){
    const t={...raw,shortage},before=structuredClone(t);
    assert.equal(hasShortage(t),false);
    assert.equal(ticketState(t,0),'Khách chưa tới');
    assert.deepEqual(t,before);
  }
  for(const shortage of [undefined,{}, {fish:1}]){
    const t={...raw,production:'blocked',shortage};
    assert.equal(hasShortage(t),true);
    assert.equal(ticketState(t,0),'Thiếu nguyên liệu');
  }
  assert.equal(hasShortage({...raw,shortage:{fish:1}}),true);
});

test('ticket sorting prioritizes pending arrival schedule without mutating snapshot order',()=>{
  const tickets=[{ref:'c',status:'served',arrival_tick:10},{ref:'b',status:'pending',arrival_tick:20},
                 {ref:'a',status:'pending',arrival_tick:10}];
  const before=structuredClone(tickets);
  assert.deepEqual(sortedTickets(tickets).map(t=>t.ref),['a','b','c']);
  assert.deepEqual(tickets,before);
});

test('known transport and guard errors explain the next player action',()=>{
  assert.match(friendlyError('v4: stale preview revision/day'),/xem trước mẻ/);
  assert.match(friendlyError('v4: market unavailable'),/số bán về 0/);
  assert.match(friendlyError('v4: pending tickets'),/vé/);
  assert.match(friendlyError('TypeError: Failed to fetch'),/launcher/);
  assert.match(friendlyError('save_error'),/Chưa lưu/);
  assert.match(friendlyError('v4: choose porridge or close only for empty batch'),/cháo dự phòng hay đóng ca rỗng/);
});
