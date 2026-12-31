// Presentation adapter only. It never produces payment, inventory or customer
// mutations; the existing renderer receives gestures for authoritative events.
const RIVER_EVENTS=new Set(['fish_caught','catch_missed','gather','dive','surface','monster_hit','choke','faint']);
const seq=event=>Number.isSafeInteger(event.data?.event_seq)?event.data.event_seq:0;
const tick=event=>Number.isSafeInteger(event.tick)?event.tick:-1;
const bareName=event=>event.name?.startsWith('v4_')?event.name.slice(3):event.name;

export function visualEvents(events,snap,context=events){
  const tickets=snap.depth_v4?.tickets||[],stoveByTicket=new Map();
  // A pickup may already have emptied its stove in this snapshot. A recent
  // cook_started still identifies the correct source without guessing one.
  for(const event of context||[]){const d=event.data||{};if(bareName(event)==='cook_started'&&d.ticket_id&&d.stove)stoveByTicket.set(d.ticket_id,d.stove);}
  for(const stove of snap.stoves||[])if(stove.dish?.ticket_id)stoveByTicket.set(stove.dish.ticket_id,stove.id);
  const result=[];
  for(const event of events||[]){
    const phase=event.phase||event.data?.phase||snap.phase;if(phase!==snap.phase)continue;
    const d=event.data||{},name=bareName(event);
    if(phase==='gather'){
      if(RIVER_EVENTS.has(name))result.push({name,data:structuredClone(d)});
      else if(name==='strike_miss')result.push({name:'catch_missed',data:structuredClone(d)});
      continue;
    }
    if(phase!=='quan')continue;
    const ticket=tickets.find(t=>t.id===d.ticket_id),stove=d.stove||stoveByTicket.get(d.ticket_id);
    const source={};if(d.ticket_id)source.ticket_id=d.ticket_id;if(stove)source.stove_id=stove;
    if(name==='cook_started')result.push({name:'cook_started',data:source});
    else if(name==='cook_ready')result.push({name:'dish_ready',data:source});
    else if(name==='dish_picked'||name==='fish_turned')result.push({name,data:source});
    else if(name==='counter_taken'||name==='counter_placed')result.push({name:name==='counter_taken'?'counter_picked':'counter_placed',data:{ticket_id:d.ticket_id,slot:d.slot}});
    else if(name==='table_cleaned')result.push({name:'table_cleaned',data:{table_id:d.table_id}});
    else if(name==='raw_spoiled')result.push({name:'spoiled',data:{item_id:d.item_id,location:'stock'}});
    else if(name==='ticket_settled'&&d.status==='served'&&ticket?.table_id)result.push({name:'served',data:{ticket_id:d.ticket_id,table_id:ticket.table_id}});
  }
  return result;
}

export function createVisualEventFeed(){
  let initialized=false,run,lastSeq=0,lastTick=-1;
  return {
    read(snap){
      const events=snap.events||[],highestSeq=Math.max(0,...events.map(seq)),highestTick=Math.max(-1,...events.map(tick));
      if(!initialized||snap.run_id!==run){
        initialized=true;run=snap.run_id;lastSeq=highestSeq;lastTick=highestTick;
        return []; // Loading/resuming does not replay historical effects.
      }
      const fresh=events.filter(event=>seq(event)?seq(event)>lastSeq:tick(event)>lastTick);
      lastSeq=Math.max(lastSeq,highestSeq);lastTick=Math.max(lastTick,highestTick);
      // Use the whole recent buffer to recover stove identity, then retain
      // only fresh rows for effects. The optional context never emits effects.
      return visualEvents(fresh,snap,events);
    },
    reset(){initialized=false;run=undefined;lastSeq=0;lastTick=-1;},
  };
}
