import test from 'node:test';
import assert from 'node:assert/strict';
import {visualEvents,createVisualEventFeed} from '../chonoi/web/v4-events.js';

const event=(name,data={},eventSeq=1,phase='quan',tick=1)=>({name:'v4_'+name,phase,tick,data:{event_seq:eventSeq,...data}});
const snapshot=(events=[],more={})=>({run_id:1,phase:'quan',events,stoves:[],depth_v4:{tickets:[{id:'K1',table_id:'T2'}]},...more});

test('renderer events map stove identity using current snapshot or recent cook source',()=>{
  const events=[event('cook_started',{ticket_id:'K1',stove:'B2'},1),event('cook_ready',{ticket_id:'K1'},2),event('dish_picked',{ticket_id:'K1'},3),event('fish_turned',{ticket_id:'K1'},4)];
  assert.deepEqual(visualEvents(events,snapshot()),[
    {name:'cook_started',data:{ticket_id:'K1',stove_id:'B2'}},
    {name:'dish_ready',data:{ticket_id:'K1',stove_id:'B2'}},
    {name:'dish_picked',data:{ticket_id:'K1',stove_id:'B2'}},
    {name:'fish_turned',data:{ticket_id:'K1',stove_id:'B2'}},
  ]);
  assert.deepEqual(visualEvents([events[1]],snapshot([],{stoves:[{id:'B1',dish:{ticket_id:'K1'}}]})),[{name:'dish_ready',data:{ticket_id:'K1',stove_id:'B1'}}]);
  assert.deepEqual(visualEvents([events[1]],snapshot()),[{name:'dish_ready',data:{ticket_id:'K1'}}]);
});

test('only authoritative served settlement generates delivery gesture, never payment or customer spawn',()=>{
  const events=['served','released','missed'].map((status,i)=>event('ticket_settled',{ticket_id:'K1',status,credit:999},i+1));
  events.push(event('ticket_arrived',{ticket_id:'K1'},4),event('walkup_responded',{accept:true},5));
  assert.deepEqual(visualEvents(events,snapshot()),[{name:'served',data:{ticket_id:'K1',table_id:'T2'}}]);
  assert.deepEqual(visualEvents(events,snapshot([],{depth_v4:{tickets:[]}})),[]);
});

test('counter, cleanup and spoil feedback keep only required renderer targets',()=>{
  const events=[event('counter_taken',{ticket_id:'K1',slot:1}),event('counter_placed',{ticket_id:'K1',slot:0}),event('table_cleaned',{table_id:'T3'}),event('raw_spoiled',{item_id:'I4'})];
  assert.deepEqual(visualEvents(events,snapshot()),[
    {name:'counter_picked',data:{ticket_id:'K1',slot:1}},
    {name:'counter_placed',data:{ticket_id:'K1',slot:0}},
    {name:'table_cleaned',data:{table_id:'T3'}},
    {name:'spoiled',data:{item_id:'I4',location:'stock'}},
  ]);
});

test('gather feedback handles v4 campaign and standalone names while excluding old phase effects',()=>{
  const campaign=event('fish_caught',{fish_id:'F1'},1,'gather');
  const standalone={name:'gather',phase:'gather',tick:2,data:{node_id:'N1'}};
  const events=[campaign,standalone,event('strike_miss',{reason:'too_far'},2,'gather'),event('cook_ready',{ticket_id:'K1'},3)];
  assert.deepEqual(visualEvents(events,snapshot([],{phase:'gather'})),[
    {name:'fish_caught',data:campaign.data},
    {name:'gather',data:standalone.data},
    {name:'catch_missed',data:events[2].data},
  ]);
});

test('mapping is pure and never aliases event data',()=>{
  const events=[event('fish_caught',{fish_id:'F1',nested:{n:1}},1,'gather')],s=snapshot([],{phase:'gather'}),before=structuredClone({events,s});
  const result=visualEvents(events,s);result[0].data.nested.n=9;
  assert.deepEqual({events,s},before);
});

test('feed starts at current cursor, emits each new v4 row once and skips epoch history',()=>{
  const feed=createVisualEventFeed(),start=event('cook_started',{ticket_id:'K1',stove:'B2'},10);
  assert.deepEqual(feed.read(snapshot([start])),[]);
  const ready=event('cook_ready',{ticket_id:'K1'},11);
  assert.deepEqual(feed.read(snapshot([start,ready])),[{name:'dish_ready',data:{ticket_id:'K1',stove_id:'B2'}}]);
  assert.deepEqual(feed.read(snapshot([start,ready])),[]);
  assert.deepEqual(feed.read(snapshot([start,ready],{run_id:2})),[]);
  const picked=event('dish_picked',{ticket_id:'K1'},12);
  assert.deepEqual(feed.read(snapshot([start,ready,picked],{run_id:2})),[{name:'dish_picked',data:{ticket_id:'K1',stove_id:'B2'}}]);
  feed.reset();assert.deepEqual(feed.read(snapshot([picked],{run_id:2})),[]);
});

test('standalone gather feed deduplicates whole simulation ticks without sequence metadata',()=>{
  const feed=createVisualEventFeed(),base={name:'gather',phase:'gather',tick:7,data:{kind:'bong_sung'}};
  assert.deepEqual(feed.read(snapshot([base],{phase:'gather'})),[]);
  const newer=[{name:'dive',phase:'gather',tick:8,data:{}},{name:'catch_missed',phase:'gather',tick:8,data:{}}];
  assert.deepEqual(feed.read(snapshot([base,...newer],{phase:'gather'})),newer.map(({name,data})=>({name,data})));
  assert.deepEqual(feed.read(snapshot(newer,{phase:'gather'})),[]);
});
