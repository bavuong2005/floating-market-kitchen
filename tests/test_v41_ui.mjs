import test from 'node:test';
import assert from 'node:assert/strict';
import {fishPrompt,feedbackForEvent,tipView,deliveryTargets,isV41,landingStockView} from '../chonoi/web/v41-ui.js';
import {createGameplayAudio} from '../chonoi/web/v41-audio.js';

test('authoritative fishing hint takes precedence over inferred presentation',()=>{
  assert.equal(fishPrompt({fishing:{hint:'Cá còn cảnh giác'}}),'Cá còn cảnh giác');
  assert.match(feedbackForEvent({name:'v4_strike_miss',data:{reason:'surface'}}).text,/lặn/);
  assert.match(feedbackForEvent({name:'v4_strike_miss',data:{reason:'not_calm'}}).text,/cảnh giác/);
});
test('timely and late appointments produce distinct settlement feedback',()=>{
  const base={name:'v4_ticket_settled',data:{status:'served',kind:'appointment',credit:100}};
  assert.match(feedbackForEvent({...base,data:{...base.data,on_time:true}}).text,/Đúng hẹn/);
  assert.match(feedbackForEvent({...base,data:{...base.data,on_time:false}}).text,/trễ/);
  assert.equal(feedbackForEvent({name:'v4_monster_warn'}).sound,'monster');
  assert.equal(feedbackForEvent({name:'v4_fish_warn'}).sound,'alert');
});
test('server delivery targets and finance are used without mutating state',()=>{
  const s={meta:{depth_v4:{edition:'4.1'}},hand:{dish_id:'fish'},depth_v4:{rep_u:350,finance:{tip_bonus_bp:400,next_tip_step:[375,800]}},serve_targets:[{ref:'T2'}]};
  const copy=structuredClone(s);
  assert.equal(isV41(s),true);
  assert.equal(tipView(s).bonus,400);
  assert.deepEqual(deliveryTargets(s),[{ref:'T2'}]);
  assert.deepEqual(s,copy);
});
test('effects respect unlock, mute, hidden page and per-cue throttling',async()=>{
  let muted=false,shown=true,time=0,bells=0;
  const node=()=>({gain:{value:0,setTargetAtTime(){},setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},frequency:{setValueAtTime(){}},connect(){},disconnect(){},start(){},stop(){}});
  class Context {constructor(){this.state='running';this.currentTime=0;this.destination={};}createGain(){return node()}createOscillator(){return node()}async resume(){this.state='running'}async suspend(){this.state='suspended'}}
  const audio=createGameplayAudio(()=>({muted,volume:.5}),{AudioContext:Context,visible:()=>shown,now:()=>time,bell:()=>bells++});
  assert.equal(audio.play('ready'),false);
  await audio.unlock();assert.equal(audio.play('ready'),true);assert.equal(bells,1);
  assert.equal(audio.play('ready'),false);time=200;
  muted=true;assert.equal(audio.play('ready'),false);muted=false;
  shown=false;assert.equal(audio.play('ready'),false);shown=true;
  assert.equal(audio.play('ready'),true);assert.equal(bells,2);
  assert.equal(audio.play('monster'),true);time=1000;assert.equal(audio.play('monster'),false);
});

test('landing estimate counts shared ingredients, sales and freshness without mutation',()=>{
  const s={meta:{depth_v4:{market:{minimum_raw_u:5000},fresh_scale:100}},depth_v4:{
    dock_receipt:{items:[{kind:'fish',u:9000},{kind:'fish',u:8000},{kind:'fish',u:4900},{kind:'leaf',u:6000}]},
    demand:{menu:{grill:{recipe:{fish:1}},soup:{recipe:{fish:1,leaf:1}},absent:{recipe:{shrimp:2}}},caps:{grill:3,soup:2,absent:2}}}};
  const counts={grill:2,soup:1,absent:0},sales={fish:1};
  const before=structuredClone({s,counts,sales});
  const view=landingStockView(s,counts,sales);
  assert.deepEqual(view.stock.fish,{available:2,needed:3,sold:1,left:-2,shortage:2,fresh:[90,80]});
  assert.equal(view.capacities.grill,0);assert.equal(view.capacities.soup,0);assert.equal(view.capacities.absent,0);
  assert.equal(view.stock.leaf.shortage,0);
  const adjusted=landingStockView(s,{grill:1,soup:1},{fish:0});
  assert.equal(adjusted.capacities.grill,1);assert.equal(adjusted.capacities.soup,1);
  assert.equal(adjusted.stock.fish.shortage,0);
  assert.deepEqual({s,counts,sales},before);
});
