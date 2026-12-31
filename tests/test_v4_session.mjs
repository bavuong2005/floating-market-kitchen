import test from 'node:test';
import assert from 'node:assert/strict';
import {createStatePoller,createPauseController,createCommandSender,createPreviewDraft,createPostQueue,statePollDelay} from '../chonoi/web/v4-session.js';

function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};}

test('input down/up and focus release keep their order across slow requests',async()=>{
  const first=deferred(),calls=[],held={pause:true};
  const request=createPostQueue(async(path,data,run)=>{
    calls.push({path,data,run});
    if(calls.length===1)await first.promise;
  });
  const down=request('/input',held,7);
  held.pause=false;
  const up=request('/input',held,7),focus=request('/focus',{},7);
  await Promise.resolve();await Promise.resolve();assert.equal(calls.length,1);
  first.resolve();await Promise.all([down,up,focus]);
  assert.deepEqual(calls.map(c=>[c.path,c.data.pause,c.run]),[['/input',true,7],['/input',false,7],['/focus',undefined,7]]);
});

test('background input cannot reclaim control after blur, and a rejected post does not block the queue',async()=>{
  const first=deferred(),calls=[];let active=true;
  const request=createPostQueue(async(path)=>{
    calls.push(path);if(calls.length===1)return first.promise;return 'ok';
  },path=>!['/input','/heartbeat'].includes(path)||active);
  const command=request('/v4/command',{},1);
  await Promise.resolve();await Promise.resolve();
  const input=request('/input',{move:[1,0]},1),focus=request('/focus',{},1),heartbeat=request('/heartbeat',{},1);
  active=false;first.reject(new Error('offline'));
  await assert.rejects(command,/offline/);await Promise.all([input,focus,heartbeat]);
  assert.deepEqual(calls,['/v4/command','/focus']);
  active=true;assert.equal(await request('/input',{move:[0,0]},2),'ok');
});

test('command retry preserves captured ID, run, revision and mutable draft payload',async()=>{
  const data={appointments:['safe'],route:'shore'},first=deferred(),calls=[];
  let state={day:2,run_id:7,depth_v4:{gate:'morning',revision:3}};
  const send=createCommandSender(()=>state,async(path,envelope,run)=>{
    calls.push(structuredClone({path,envelope,run}));
    if(calls.length===1)return first.promise;
    return {ok:true};
  },()=> 'same-id');
  const result=send('morning.start',data);
  data.appointments.push('opportunity');state={day:3,run_id:8};
  first.reject(new TypeError('Failed to fetch'));
  assert.deepEqual(await result,{ok:true});
  assert.equal(calls.length,2);assert.deepEqual(calls[0],calls[1]);
  assert.deepEqual(calls[1].envelope.data.appointments,['safe']);
  assert.equal(calls[1].envelope.expected_revision,3);assert.equal(calls[1].run,7);
});

test('validation failures are not retried and standalone commands use day one',async()=>{
  let calls=0;
  const send=createCommandSender(()=>({run_id:2}),async(_,envelope)=>{
    calls++;assert.equal(envelope.day,1);assert.equal(envelope.expected_revision,null);
    throw new Error('v4: stock');
  },()=> 'id');
  await assert.rejects(send('inventory.discard',{item_id:'I1'}),/stock/);
  assert.equal(calls,1);
});

test('an edited landing draft cannot accept an old successful preview',()=>{
  const draft=createPreviewDraft(),data={servings:[{dish:'a',count:1}]};
  const old=draft.begin(data,4);data.servings[0].count=2;draft.invalidate();
  assert.equal(draft.accept(old,true),false);assert.equal(draft.approved(),null);
  const current=draft.begin(data,4);assert.equal(draft.accept(current,true),true);
  const approved=draft.approved();approved.data.servings[0].count=99;
  assert.equal(draft.approved().data.servings[0].count,2);
  draft.invalidate();assert.equal(draft.approved(),null);
});

test('a failed preview revokes any prior successful approval',()=>{
  const draft=createPreviewDraft();draft.accept(draft.begin({},1),true);
  assert.ok(draft.approved());assert.equal(draft.accept(draft.begin({},1),false),true);
  assert.equal(draft.approved(),null);
});

test('concurrent polls share a request while a post-action read waits for a fresh one',async()=>{
  const loads=[deferred(),deferred()],seen=[];let count=0;
  const poll=createStatePoller(()=>loads[count++].promise,s=>seen.push(s));
  const initial=poll(),shared=poll(),fresh=poll({fresh:true});
  assert.equal(count,1);loads[0].resolve({revision:1});await initial;await shared;
  assert.equal(count,2);assert.deepEqual(seen,[{revision:1}]);
  loads[1].resolve({revision:2});await fresh;
  assert.deepEqual(seen,[{revision:1},{revision:2}]);
});

test('a failed poll releases the request slot for reconnect',async()=>{
  let count=0,accepted;
  const poll=createStatePoller(async()=>{if(!count++)throw new Error('offline');return 'online';},s=>accepted=s);
  await assert.rejects(poll(),/offline/);await poll();assert.equal(accepted,'online');
});

test('a post-action fresh read recovers even when the preceding poll fails',async()=>{
  const first=deferred(),seen=[];let count=0;
  const poll=createStatePoller(()=>++count===1?first.promise:Promise.resolve({revision:2}),s=>seen.push(s));
  const initial=poll(),shared=poll();
  const failedInitial=assert.rejects(initial,/offline/),failedShared=assert.rejects(shared,/offline/);
  const fresh=poll({fresh:true}),alsoFresh=poll({fresh:true});
  first.reject(new Error('offline'));
  await Promise.all([failedInitial,failedShared,fresh,alsoFresh]);
  assert.equal(count,2);assert.deepEqual(seen,[{revision:2}]);
});

test('queued pause/resume reads authoritative state before toggling',async()=>{
  let server={paused:false},state={paused:true},toggles=0;
  const pause=createPauseController(()=>state,async()=>{state={...server};},async()=>{toggles++;server.paused=!server.paused;});
  await Promise.all([pause(true),pause(true),pause(false)]);
  assert.equal(toggles,2);assert.equal(state.paused,false);
});

test('pause does not toggle at gates and detects a rejected toggle',async()=>{
  let state={paused:false,depth_v4:{gate:'landing'}},toggles=0;
  const pause=createPauseController(()=>state,async()=>{},async()=>toggles++);
  await pause(true);assert.equal(toggles,0);
  state={paused:false};await assert.rejects(pause(true),/pause state/);
  assert.equal(toggles,1);
});

test('state polling stays responsive in play and backs off while idle or hidden',()=>{
  assert.equal(statePollDelay({paused:false}),50);
  for(const state of [null,{paused:true},{finished:true},{depth_v4:{gate:'landing'}}])assert.equal(statePollDelay(state),250);
  assert.equal(statePollDelay({paused:false},true),1000);
});
