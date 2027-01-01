import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../chonoi/web/vendor/three.module.min.js';
import { guestLooks } from '../chonoi/web/render3d/quan-scene.js';
import { StudentCast } from '../chonoi/web/render3d/student-cast.js';
import { StudentGroup } from '../chonoi/web/render3d/student-group.js';
import { StudentVisit, boatPose, landingPose, yieldStep } from '../chonoi/web/render3d/student-visit.js';
import { createVisualEventFeed } from '../chonoi/web/v4-events.js';

const guests = [{ id: 'bay', sprite: 'guest_man', from_day: 2 }, { id: 'sau', sprite: 'guest_woman', from_day: 3 }];
const c1 = { id: 'C1', table_id: 'T1', state: 'waiting', dish_id: 'goi', patience_ticks_left: 2600, patience_max_ticks: 3600, order_tick: 120 };
const c2 = { ...c1, id: 'C2', table_id: 'T2', order_tick: 1020 };
const ticket = { id: 'K1', customer_id: 'C1', table_id: 'T1', kind: 'regular', status: 'pending', location:'seated', arrival_tick: 600, deadline_tick: 3300 };
const snap = (tick, fields = {}) => ({ run_id: 1, phase: 'quan', phase_tick: tick, time_left_ticks: 10800 - tick,
  started: true, customers: [c1], meta: { tick_hz: 60 }, ...fields });
const tables = () => new Map(['T1','T2'].map((t, i) => [t, {
  guestKind: i ? 'guest_girl_mai' : 'guest_young_woman', customerId: 'C' + (i+1),
  mesh: { position: { x: 9 + i*4, z: 8 } },
}]));
const pose = (i, t, vy, leaving = false) => landingPose(i, t, boatPose(t), leaving, vy);
test('v4.1 follows the authoritative same-dish recipient after a different ticket cooked the plate',()=>{
  const visit=new StudentVisit(snap(0));
  const diner={...c1,ticket_id:'K1'};
  const state=snap(900,{ruleset_version:'cho-noi-v4.1',customers:[diner],hand:{dish_id:'goi',ticket_id:'K99'},
    serve_targets:[{ticket_id:'K1',table_id:'T1'}],
    depth_v4:{interaction:{kind:'wrong_table',target:'T1'},tickets:[{...ticket,dish:'goi'}]}});
  assert.equal(step(visit,state),'redirect');assert.equal(visit.signal.table,'T1');
  const stale=new StudentVisit(snap(0));
  assert.equal(step(stale,{...state,serve_targets:[]}),undefined);
  const legacy=new StudentVisit(snap(0));
  assert.equal(step(legacy,{...state,ruleset_version:'cho-noi-v4'}),undefined);
});
function step(v, s, visible = tables()) {
  v.advance(s, 1 / 60, false);
  v.notice(s, visible);
  return v.signal?.reason;
}

test('guest identity is stable under permutations even when ordinary offsets collide', () => {
  const crowd = [c1, c2, { ...c1, id: 'C6', table_id: 'T3' }, { ...c1, id: 'C11', table_id: 'T4' }];
  const first = guestLooks(crowd, new Map(), null, guests, 1);
  assert.equal(first.size, 4);
  assert.equal(new Set(first.values()).size, 4);
  assert.deepEqual(first, guestLooks([...crowd].reverse(), new Map(), null, guests, 1));
  const old = new Map(crowd.map(c => [c.table_id, { guestKind: first.get(c.table_id), customerId: c.id }]));
  assert.deepEqual(first, guestLooks([...crowd].reverse(), old, null, guests, 1));
  assert.deepEqual(crowd.map(c => c.id), ['C1','C2','C6','C11']);
});

test('v4 buyer overrides an ordinary offset before from_day, named sprites and boat keep priority', () => {
  const future = { ...ticket, buyer: 'sau', kind: 'appointment' };
  const other = { ...c2, id: 'C5' };
  const ordinary = guestLooks([other], new Map(), null, guests, 1, [future]);
  assert.ok(![...ordinary.values()].includes('guest_woman'));
  const old = new Map([['T2', { guestKind: ordinary.get('T2'), customerId: 'C5' }]]);
  const booking = guestLooks([other, { ...c1, guest_id: 'sau' }], old, null, guests, 1, [future]);
  assert.equal(booking.get('T1'), 'guest_woman');
  assert.equal(booking.get('T2'), ordinary.get('T2'));
  const day3 = guestLooks([c1, c2, { id: 'C3', table_id: 'T3', guest_sprite: 'guest_man' }], tables(), {}, guests, 3);
  assert.equal(day3.get('T3'), 'guest_man');
  assert.equal(day3.get('T2'), 'guest_girl_mai');
  assert.ok(![...day3.values()].includes('guest_woman'));
});

test('the group waits for the visible Mai, never a queue, and acknowledges each visit once', () => {
  const v = new StudentVisit(snap(0));
  assert.equal(step(v, snap(630, { queue: [c2] })), undefined);
  const s = snap(1020, { customers: [c1, c2] });
  const before = structuredClone(s);
  assert.equal(step(v, s), 'mai');
  for (let i=0; i<50; i++) step(v, s);
  assert.equal(v.signal.start, 17);
  assert.deepEqual(s, before);
  const poseA = pose(0, 17.65), poseB = pose(1, 17.65);
  step(v, { ...s, phase_tick: 1059 });
  assert.equal(v.intent(0, poseA, tables()).action, 'react');
  assert.equal(v.intent(1, poseB, tables()).action, 'look');
  assert.equal(step(v, snap(1065)), undefined);
  assert.equal(step(v, { ...s, phase_tick: 1250 }), undefined);
  const resumed = new StudentVisit({ ...s, phase_tick: 1500 });
  assert.equal(step(resumed, { ...s, phase_tick: 1500 }), undefined);
});

for (const version of ['v2','v4']) test(version + ' distinguishes identical dishes, redirects once and reacts only to the actual served order', () => {
  const v = new StudentVisit(snap(0));
  const isV4 = version === 'v4';
  const guest = isV4 ? { ...c1, ticket_id: 'K1' } : c1;
  const hand = isV4 ? { dish_id: 'goi', ticket_id: 'K1' } : { dish_id: 'goi', order_id: 'C1' };
  const hint = { kind: 'wrong_table', target: 'T1' };
  const s = snap(1200, { customers: [c2, guest], hand,
    ...(isV4 ? { depth_v4: { interaction: hint, tickets: [ticket] } } : { service_action: hint }) });
  const events = createVisualEventFeed();
  events.read(s);
  assert.equal(step(v, s), 'redirect');
  assert.equal(v.signal.id, 'C1');
  assert.equal(v.signal.table, 'T1');
  const unchanged = structuredClone(v.signal);
  assert.equal(step(v, { ...s, phase_tick: 1281 }), 'redirect');
  assert.deepEqual(v.signal, unchanged);
  const delivered = { ...s, phase_tick: 1290, customers: [{ ...guest, state: 'eating' }, c2], hand: null,
    events: isV4 ? [{ name: 'v4_ticket_settled', tick: 1410, data: { ticket_id: 'K1', status: 'served', event_seq: 8 } }]
      : [{ name: 'served', tick: 1290, data: { order_id: 'C1', table_id: 'T1' } }] };
  const d = (isV4 ? events.read(delivered) : delivered.events)[0].data;
  v.served({ table_id: 'T1', order_id: 'C2', ticket_id: 'K2' }, delivered);
  assert.deepEqual(v.signal, unchanged);
  v.served(d, delivered);
  assert.equal(step(v, delivered), 'served');
  assert.deepEqual(events.read(delivered), []); // no additional v4 effect on a repeated poll or a v2 event
  const start = v.signal.start;
  v.served(d, { ...delivered, phase_tick: 1310 });
  assert.equal(v.signal.start, start);
  assert.equal(step(v, { ...delivered, phase_tick: 1460, customers: [delivered.customers[0]] }), undefined);
  v.served(d, { ...delivered, phase_tick: 1460 });
  assert.ok(!v.signal);
});

test('never suggests a missing, unassigned, stale, queued or wrong ticket', () => {
  const v = new StudentVisit(snap(0));
  for (const hand of [{ dish_id: 'goi' }, { dish_id: 'goi', order_id: 'C4' },
      { dish_id: 'ca', order_id: 'C1' }, { ticket_id: 'K3', dish_id: 'goi', order_id: 'C1' }]) {
    assert.equal(step(v, snap(540, { hand, depth_v4: { tickets: [{ ...ticket, location: 'queued' }] } })), undefined);
  }
  const s = snap(560, { hand: { dish_id: 'goi', order_id: 'C1' } });
  assert.equal(step(v, s), 'tray');
  assert.equal(step(v, snap(575)), undefined);
});

test('patience comes from the real denominator or v4 deadline, ends on departure', () => {
  const v = new StudentVisit(snap(0));
  assert.equal(step(v, snap(500, { customers: [{ ...c1, patience_ticks_left: 901 }] })), undefined);
  assert.equal(step(v, snap(501, { customers: [{ ...c1, patience_ticks_left: 900 }] })), 'waiting');
  assert.equal(step(v, snap(502, { customers: [] })), undefined);
  const visit = new StudentVisit(snap(0));
  const fields = { customers: [{ ...c1, ticket_id: 'K1', patience_ticks_left: 1 }], depth_v4: { tickets: [ticket] } };
  assert.equal(step(visit, snap(2624, fields)), undefined);
  assert.equal(step(visit, snap(2625, fields)), 'waiting');
  assert.equal(step(visit, snap(2630, { ...fields, depth_v4: { tickets: [{ ...ticket, status: 'missed' }] } })), undefined);
});

test('boat and staggered treads keep physical separation and a reversible path', () => {
  let previous;
  for (let j = 0; j <= 480; j++) {
    const t = j / 60;
    const positions = [pose(0, t), pose(1, t)];
    const [a,b] = positions;
    assert.ok(Math.hypot(a.x-b.x, a.z-b.z) > 1.45);
    for (const [index,p] of positions.entries()) {
      if (p.stage === 'aboard') continue;
      assert.ok(p.x > 12.65 && p.x < 14.95);
      assert.ok(Math.hypot(13.98 - p.x, 10.45 - p.z) > .43);
      const reverse = pose(index, t, null, true);
      for (const key of ['x','y','z']) assert.equal(p[key], reverse[key]);
      if (previous) assert.ok(Math.hypot(p.x-previous[index].x,p.y-previous[index].y,p.z-previous[index].z)<.035);
      for (const x of [12,12.91,13.6,14.41,15]) {
        const vy = { x, z: 9.55 };
        const aside = pose(index, t, vy);
        assert.ok(Math.hypot(vy.x-aside.x,vy.z-aside.z)>1.27);
      }
    }
    previous = positions;
  }
  assert.equal(pose(0, 3.6).stage, 'steps');
  assert.equal(pose(1, 3.6).stage, 'aboard');
  assert.ok(pose(1, 8).speed === 0 && pose(0, 8).speed === 0);
});

test('paused and stale polls freeze time, end of shift and v4 early settlement leave once', () => {
  const v = new StudentVisit(snap(0));
  step(v, snap(610));
  const time = v.time;
  v.advance(snap(610), 12, true);
  assert.equal(v.time, time);
  for (let n=0;n<100;n++) step(v, snap(610));
  assert.ok(v.time <= time + .25);
  assert.ok(!v.matches(snap(500)) && !v.matches(snap(700, { day: 2 })) && !v.matches(snap(700, { run_id: 2 })));
  step(v,snap(10500)); assert.ok(v.leaving && !v.done);
  step(v,snap(10799)); assert.ok(v.done);
  const e = new StudentVisit(snap(900));
  const fields = { can_close_early: true, events: [{ day: 1, name: 'v4_ticket_settled', data: { phase_tick: 910 } }] };
  step(e, snap(910, fields)); assert.ok(!e.leaving);
  step(e, snap(1100, fields)); assert.ok(e.leaving && !e.done);
  step(e, snap(1460, fields)); assert.ok(e.done);
  const restored = new StudentVisit(snap(1510, fields));
  step(restored, snap(1510, fields)); assert.ok(restored.done);
});

function source() {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  return root;
}
function fixture() {
  const scene = { houseRoot: new THREE.Group(), tableEntries: tables(), boundsZ: 10,
    registry: { create: () => new THREE.Group() }, playerState: { x: 8, z: 5, initialized: true },
    _addContactAO: root => { const mesh = new THREE.Group(); root.add(mesh); return mesh; } };
  const group = new StudentGroup(scene, 1.24);
  const requests = [];
  group.cast = new StudentCast({ loader: { loadAsync: async url => { requests.push(url); return { scene: source() }; } } });
  return { group, requests, scene };
}

test('independent same-kind clones share assets, bounded pool, no load for disabled or showcase', async () => {
  const { group, requests } = fixture();
  group.enabled = false;
  group.update(snap(700),.01,{});
  group.enabled = true;
  group.update(snap(700),.01,{ showcase:true });
  group.update({phase:'quan'},.01,{});
  assert.equal(requests.length, 0);
  const cache = group.cast;
  assert.equal(cache.load(), cache.load());
  await cache.ready;
  assert.equal(requests.length,2);
  for (const kind of ['hoc_sinh_nam','hoc_sinh_nu']) {
    const clones = Array.from({ length: 10 }, (_, i) => cache.take(kind + i, kind));
    assert.equal(new Set(clones.map(c => c.root)).size,10);
    assert.equal(new Set(clones.map(c => c.model.children[0].geometry)).size,1);
    clones[1].root.rotation.y = 1;
    assert.equal(clones[0].root.rotation.y,0);
    for (const clone of clones) cache.release(clone);
    assert.equal(cache.active.size, 0);
    assert.equal(cache.pool.get(kind).length, 2);
  }
  group.dispose();
  assert.equal(cache.templates.size, 0);
  assert.equal(cache.take('again','hoc_sinh_nam'), null);
});

test('repeated rounds do not accumulate roots, leases, clocks or effects', async () => {
  const { group, requests, scene } = fixture();
  group.update(snap(1),.01,{});
  await group.ready;
  for (let day=1;day<=20;day++) {
    const s=snap(630,{day});
    group.update(s,.02,{});
    const [a,b]=group.pupils;
    assert.notEqual(a.actor.id,b.actor.id);
    assert.notEqual(a.state,b.state);
    assert.notEqual(a.state.phase,b.state.phase);
    const before = [a.feet.position.toArray(),a.actor.root.rotation.toArray(),a.state.time];
    group.update(s,.1,{ paused:true });
    assert.deepEqual([a.feet.position.toArray(),a.actor.root.rotation.toArray(),a.state.time],before);
    group.update(s,.1,{ reducedMotion:true });
    assert.equal(a.state.blink,0);
    assert.equal(a.actor.root.rotation.x,0);
    const pos = a.feet.position.toArray();
    group.update(snap(1190,{day}),.1,{reducedMotion:true});
    assert.deepEqual(a.feet.position.toArray(),pos);
    group.update(snap(1300,{day,phase:'shop'}),.01,{});
    assert.equal(scene.houseRoot.children.length,0);
    assert.equal(group.cast.active.size,0);
    assert.equal(group.pupils.length,0);
    assert.equal(group.visit,null);
  }
  assert.equal(requests.length,2);
  group.dispose();
});

test('async completion after dispose releases both sources without attaching a clone',async () => {
  const { group,scene } = fixture();
  const waiting = [];
  let disposed = 0;
  group.cast.loader.loadAsync = () => new Promise(resolve=>waiting.push(resolve));
  group.update(snap(1000),.01,{});
  group.dispose();
  for (const resolve of waiting) {
    const root = source();
    root.children[0].geometry.addEventListener('dispose',()=>disposed++);
    resolve({scene:root});
  }
  await group.ready;
  assert.equal(disposed,2);
  assert.equal(group.cast.loaded,false);
  assert.equal(scene.houseRoot.children.length,0);
});

test('v4 empty landing is a preload, not an early end of service', async () => {
  const { group, requests } = fixture();
  const landing = snap(0, { started:false, can_close_early:true, customers:[], depth_v4:{ gate:'landing', tickets:[] } });
  group.update(landing, 0, {paused:true});
  await group.ready;
  for(let i=0;i<10;i++)group.update(landing,.1,{paused:true});
  assert.equal(group.pupils.length,0);
  assert.ok(!group.visit);
  for(const tick of [0,50,352,451,601,848]){
    group.update(snap(tick,{can_close_early:false,depth_v4:{gate:null,tickets:[ticket]}}),.03,{});
    assert.ok(!group.visit.leaving && !group.visit.done);
  }
  assert.equal(group.pupils.length,2);
  assert.equal(requests.length,2);
  assert.equal(group.cast.active.size,2);
  group.dispose();
});

test('only the seated friend turns back, with a delay and a smooth release', () => {
  const v = new StudentVisit(snap(0));
  const s = snap(1020, { customers:[c1,c2] });
  step(v,s);
  assert.equal(v.friendGaze(c2,13,8),0);
  for(const [ticks, expected] of [[10,0],[52,.39],[92,.39],[144,0]]){
    step(v,{...s,phase_tick:s.phase_tick+ticks});
    assert.equal(v.friendGaze(c1,9,8),0);
    assert.equal(v.friendGaze(c2,13,8),expected);
  }
});

test('movement near the boundary holds the retreat until Vy moves away', () => {
  const pupil={};
  const distance = d => ({ x:12.91, z:10.605-d });
  assert.equal(yieldStep(pupil,0,distance(4),0,true),0);
  for(let i=0;i<25;i++)yieldStep(pupil,0,distance(2.6),1/60,false);
  assert.equal(pupil.retreat,1);
  for(let i=0;i<60;i++)yieldStep(pupil,0,distance(i%2?2.8:2.73),1/60,false);
  assert.equal(pupil.retreat,1);
  for(let i=0;i<25;i++)yieldStep(pupil,0,distance(3.4),1/60,false);
  assert.equal(pupil.retreat,0);
});

test('a v4 plate cannot redirect a queue, a replaced diner or a closed ticket',()=>{
  const v=new StudentVisit(snap(0));
  const diner={...c1,ticket_id:'K1'};
  const hand={ticket_id:'K1',dish_id:'goi'};
  for(const change of [{location:'queued'},{status:'missed'},{customer_id:'C5'},{table_id:'T3'}]){
    const s=snap(740,{customers:[diner],hand,depth_v4:{tickets:[{...ticket,...change}]}});
    assert.equal(step(v,s),undefined);
  }
  const current=snap(772,{customers:[diner],hand,depth_v4:{tickets:[ticket]}});
  assert.equal(step(v,current,new Map()),undefined);
  assert.equal(step(v,current),'tray');
  assert.equal(step(v,current,new Map()),undefined);
});

test('a real walk-up defers departure only until a decision and the new tickets settle',()=>{
  const v=new StudentVisit(snap(0));
  const offer={depth_v4:{walkup:{status:'offered'}},can_close_early:true};
  step(v,snap(900));
  step(v,snap(972,{can_close_early:true}));
  step(v,snap(1000,offer));
  step(v,snap(1230,offer));assert.ok(!v.leaving);
  step(v,snap(1420,{can_close_early:false}));assert.ok(!v.leaving);
  step(v,snap(1600,{can_close_early:true}));assert.ok(!v.leaving);
  step(v,snap(1780,{can_close_early:true}));assert.ok(v.leaving);
  assert.equal(v.intent(0,pose(0,6),tables()).action,'look');
  assert.equal(v.intent(1,pose(1,6),tables()).action,'turn');
  step(v,snap(1840,offer));assert.ok(v.leaving);
  step(v,snap(2240));assert.ok(v.done);
});

test('the conversation changes leaders and the glance at Vy ends while she stays',()=>{
  const v=new StudentVisit(snap(0));
  const player={x:12.92,z:9.55}, standing=pose(0,7,player);
  step(v,snap(420));
  assert.equal(v.intent(0,standing,tables(),player,8).reason,'yield');
  assert.equal(v.intent(0,standing,tables(),player,6).action,'talk');
  step(v,snap(1380));
  assert.equal(v.intent(0,standing,tables(),player,8).action,'idle');
  assert.equal(v.intent(1,pose(1,23),tables()).action,'talk');
});

for (const first of [0,1]) test('a voluntary stop gets one reply, nearest pupil first on lane ' + first, async () => {
  const {group, scene}=fixture();
  group.update(snap(300),.02,{});
  await group.ready;
  const move=(t,x,z,moving,fields={},opts={})=>{
    Object.assign(scene.playerState,{x,z,moving});
    group.update(snap(t,fields),1/60,opts);
    return group.pupils.map(p=>p.reason==='hello' ? p.state.action : null);
  };
  const x=first ? 14.4 : 12.9;
  const stop=(t,...args)=>move(t,x,.45,false,...args);
  move(370,8,4,true);
  move(400,x,.5,true);
  assert.deepEqual(move(445,x,.5,true),[null,null]);
  stop(460);
  for(let j=0;j<60;j++) assert.deepEqual(stop(460),[null,null]); // stale poll
  assert.deepEqual(stop(490),[null,null]);
  assert.equal(stop(500)[first],'look');
  const early=stop(525);
  assert.equal(early[first],'react');
  assert.equal(early[1-first],null);
  assert.deepEqual(stop(525,{}, {paused:true}),early);
  assert.equal(stop(555)[1-first],'react');
  assert.deepEqual(stop(580,{hand:{dish_id:'other'}}),[null,null]);
  move(645,7,3,true); stop(680);
  assert.deepEqual(stop(745),[null,null]);
  assert.deepEqual(stop(800, {run_id:2}),[null,null]); // resume already standing here
  assert.deepEqual(stop(850, {run_id:2}),[null,null]);
  group.dispose();
});

test('a stop cannot interrupt an order, a greeting to Mai or a critical table',()=>{
  const vy={x:14.4,z:9.5,moving:false};
  for(const fields of [{hand:{dish_id:'other'}},{service_action:{kind:'clean'}},
    {depth_v4:{interaction:{kind:'cook'}}},{customers:[c1,c2]},
    {customers:[{...c1,patience_ticks_left:500}]}]){
    const visit=new StudentVisit(snap(400));
    visit.stopBy(snap(400),{x:8,z:5});
    for(const t of [420,450,490,510]){
      const s=snap(t,fields);step(visit,s);visit.stopBy(s,vy);
      assert.ok(!visit.hello);
    }
  }
});

test('the stationary reduced-motion pose does not resubmit bones, and resume updates once',async()=>{
  const {group}=fixture();
  group.update(snap(0),.02,{});await group.ready;
  group.update(snap(420),.02,{});
  let updates=0;
  for(const {actor} of group.pupils)actor.rig={update:()=>updates++,reset(){},dispose(){}};
  for(let i=0;i<80;i++)group.update(snap(421+i),.02,{reducedMotion:true});
  assert.equal(updates,2);
  for(let i=0;i<30;i++)group.update(snap(500),.02,{reducedMotion:true,paused:true});
  assert.equal(updates,4);
  group.update(snap(510),.02,{reducedMotion:true});
  assert.equal(updates,6);
  group.update(snap(511),.02,{});assert.equal(updates,8);
  assert.ok(group.pupils.every(p=>!p.state.reducedMotion&&!p.state.paused));
  group.dispose();
});
