import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {cookChoiceView} from '../chonoi/web/v4-model.js';

const features=JSON.parse(await readFile(new URL('../chonoi/live-features-v4.json',import.meta.url),'utf8'));
const contract=JSON.parse(await readFile(new URL('../game.contract.json',import.meta.url),'utf8'));
const cfg=features.depth_v4,hz=contract.tuning.tick_hz;
const dish='ca_loc_nuong_trui',kind=Object.keys(contract.tuning.menu[dish].recipe)[0];
function fixture(){
  const stoves=structuredClone(contract.tuning.quan.stoves).map(stove=>({...stove,state:'idle'}));
  const ticket={id:'K1',ref:'menu:'+dish+':1',kind:'regular',dish,status:'pending',production:'raw',
    arrival_tick:cfg.schedule.grid[0],deadline_tick:cfg.schedule.grid[0]+cfg.service.regular.patience,reserved_ids:['raw-old'],shortage:{}};
  const snap={phase_tick:0,paused:false,player:{pos:[...stoves[0].pos]},stoves,
    meta:{tick_hz:hz,interact_radius:contract.tuning.quan.interact_radius,depth_v4:structuredClone(cfg)},
    depth_v4:{demand:{menu:structuredClone(contract.tuning.menu)},tickets:[ticket]},active_upgrades:{},
    stock:[{id:'raw-old',kind,fresh:93.9},{id:'raw-new',kind,fresh:71.6}]};
  return{snap,ticket,stove:stoves[0].id};
}
function view(snap,ticket,stove,kindName){
  const before=structuredClone({snap,ticket});
  const result=cookChoiceView(snap,ticket,stove,kindName);
  assert.deepEqual({snap,ticket},before,'view must not mutate snapshot or ticket');
  return result;
}

test('raw stock follows freshness decay and exact replacement reservations',()=>{
  const {snap,ticket,stove}=fixture(),kindName=value=>'Tên '+value;
  const first=view(snap,ticket,stove,kindName);
  assert.match(first.stock,new RegExp('Tên '+kind+' 93% tươi'));
  assert.doesNotMatch(first.stock,/71%/);
  snap.stock[0].fresh=82.2;
  const decayed=view(snap,ticket,stove,kindName);
  assert.match(decayed.stock,/82% tươi/);
  assert.doesNotMatch(decayed.stock,/93%/);
  ticket.reserved_ids=['raw-new'];
  const replacement=view(snap,ticket,stove,kindName);
  assert.match(replacement.stock,/71% tươi/);
  assert.doesNotMatch(replacement.stock,/82%/);
  ticket.reserved_ids=['no-longer-in-stock'];
  assert.equal(view(snap,ticket,stove,kindName).stock,'');
});

test('table assignment, deadlines, appointment timing and live status use each snapshot',()=>{
  const {snap,ticket,stove}=fixture();
  Object.assign(ticket,{kind:'appointment',buyer:'sau',arrival_tick:cfg.schedule.appointment_ticks[0],
    deadline_tick:cfg.schedule.appointment_ticks[0]+cfg.service.appointment.patience,
    on_time_end:cfg.schedule.appointment_ticks[0]+cfg.service.on_time_ticks});
  const before=view(snap,ticket,stove);
  assert.equal(before.label,'Dì Sáu · Chưa xếp bàn');
  assert.equal(before.schedule,'Khách tới 0:30 · hết kiên nhẫn 1:15 · nấu 6 giây');
  assert.equal(before.onTime,'Đúng giờ trước 0:50');
  assert.equal(before.status,'Khách tới sau 0:30');
  Object.assign(ticket,{table_id:cfg.schedule.reserved_tables[1],arrival_tick:3600,deadline_tick:5100,on_time_end:4800});
  snap.phase_tick=4200;
  const seated=view(snap,ticket,stove);
  assert.equal(seated.label,'Dì Sáu · '+cfg.schedule.reserved_tables[1]);
  assert.equal(seated.schedule,'Khách tới 1:00 · hết kiên nhẫn 1:25 · nấu 6 giây');
  assert.equal(seated.onTime,'Đúng giờ trước 1:20');
  assert.equal(seated.status,'Còn 0:15 để giao · bàn '+cfg.schedule.reserved_tables[1]);
  delete ticket.on_time_end;
  assert.equal(view(snap,ticket,stove).onTime,'');
});

test('recovered blocked ticket clears shortage and enables the current raw reservation',()=>{
  const {snap,ticket,stove}=fixture();
  Object.assign(ticket,{production:'blocked',shortage:{[kind]:1},reserved_ids:[]});
  const blocked=view(snap,ticket,stove);
  assert.equal(blocked.blocked,true);
  assert.equal(blocked.shortage,'Thiếu 1 '+kind);
  assert.match(blocked.reason,/Chưa đủ nguyên liệu/);
  assert.equal(blocked.stock,'');
  Object.assign(ticket,{production:'raw',shortage:{},reserved_ids:['raw-new']});
  const recovered=view(snap,ticket,stove);
  assert.equal(recovered.blocked,false);
  assert.equal(recovered.shortage,'');
  assert.equal(recovered.reason,'');
  assert.match(recovered.stock,/71% tươi/);
});

test('terminal or missing tickets cannot retain raw stock, shortage or schedule',()=>{
  for(const status of ['served','missed','released']){
    const {snap,ticket,stove}=fixture();
    Object.assign(ticket,{status,production:'blocked',shortage:{[kind]:1},on_time_end:3000});
    const current=view(snap,ticket,stove);
    assert.equal(current.blocked,false);
    for(const field of ['stock','shortage','schedule','onTime'])assert.equal(current[field],'',field+' for '+status);
    assert.equal(current.reason,'Vé đã kết thúc.');
    assert.equal(current.status,current.reason);
  }
  const {snap,stove}=fixture();
  for(const ticket of [undefined,null]){
    const current=view(snap,ticket,stove);
    assert.equal(current.label,'Vé đã kết thúc');
    for(const field of ['stock','shortage','schedule','onTime'])assert.equal(current[field],'',field+' for missing ticket');
    assert.equal(current.status,'Vé đã kết thúc.');
  }
});

test('started production clears raw stock and explains its current location',()=>{
  for(const [production,reason] of [['cooking','Đang nấu'],['ready','Chín · lấy ở bếp'],['hand','Đang trên tay'],['counter','Đang ở quầy']]){
    const {snap,ticket,stove}=fixture();
    ticket.production=production;
    const current=view(snap,ticket,stove);
    assert.equal(current.stock,'');
    assert.equal(current.blocked,false);
    assert.equal(current.reason,reason);
    assert.equal(current.status,reason);
  }
});

test('fallback needs no stock and requested stove upgrades change displayed duration',()=>{
  const {snap,ticket,stove}=fixture();
  Object.assign(ticket,{kind:'fallback',dish:cfg.fallback.dish,reserved_ids:[]});
  snap.stock=[];
  const fallback=view(snap,ticket,stove);
  assert.match(fallback.stock,new RegExp('thu cố định '+cfg.fallback.price+' tiền'));
  assert.match(fallback.schedule,/nấu 3 giây$/);
  assert.equal(fallback.reason,'');
  snap.active_upgrades.stove=1;
  const upgraded=cfg.upgrades.stove.id;
  snap.player.pos=[...snap.stoves.find(item=>item.id===upgraded).pos];
  assert.match(view(snap,ticket,upgraded).schedule,/nấu 2.4 giây$/);
  ticket.kind='regular';ticket.dish=dish;ticket.reserved_ids=['raw-old'];
  snap.stock=[{id:'raw-old',kind,fresh:93.9}];
  assert.match(view(snap,ticket,upgraded).schedule,/nấu 4.8 giây$/);
  const other=snap.stoves.find(item=>item.id!==upgraded);
  snap.player.pos=[...other.pos];
  assert.match(view(snap,ticket,other.id).schedule,/nấu 6 giây$/);
});

test('requested stove stays available exactly at its radius despite another interaction hint',()=>{
  const {snap,ticket}=fixture(),[first,requested]=snap.stoves,radius=snap.meta.interact_radius;
  snap.player.pos=[requested.pos[0]-radius,requested.pos[1]];
  snap.depth_v4.interaction={kind:'cook',target:first.id};
  assert.equal(Math.hypot(snap.player.pos[0]-requested.pos[0],snap.player.pos[1]-requested.pos[1]),radius);
  assert.equal(view(snap,ticket,requested.id).reason,'');
  snap.player.pos[0]-=.000001;
  assert.equal(view(snap,ticket,requested.id).reason,'Đến sát bếp '+requested.id+' để nấu.');
  snap.player.pos=[requested.pos[0]+radius,requested.pos[1]];
  assert.equal(view(snap,ticket,requested.id).reason,'');
  snap.player.pos[0]+=.000001;
  assert.equal(view(snap,ticket,requested.id).reason,'Đến sát bếp '+requested.id+' để nấu.');
});

test('paused and busy stove guards refresh without changing their inputs',()=>{
  const {snap,ticket,stove}=fixture();
  snap.paused=true;
  assert.equal(view(snap,ticket,stove).reason,'Tiếp tục game trước khi nấu.');
  snap.paused=false;snap.stoves[0].state='cooking';
  assert.equal(view(snap,ticket,stove).reason,'Bếp đang bận.');
  snap.stoves[0].state='idle';
  assert.equal(view(snap,ticket,stove).reason,'');
  assert.equal(view(snap,ticket,'missing-stove').reason,'Bếp đang bận.');
});
