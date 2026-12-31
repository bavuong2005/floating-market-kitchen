// Event effects only. The existing warm kitchen bell is reused without starting music.
export function createGameplayAudio(getPrefs,{AudioContext=globalThis.AudioContext||globalThis.webkitAudioContext,visible=()=>!globalThis.document?.hidden,now=()=>globalThis.performance?.now()||Date.now(),bell=(...args)=>globalThis.playWarmBell?.(...args)}={}){
  let context=null,master=null,active=0,starts=[];
  const last=new Map();
  const gain=()=>{const p=getPrefs();return p.muted?0:Math.min(1,Math.max(0,Number(p.volume??.65)))**2;};
  function apply(){if(master)master.gain.setTargetAtTime(gain(),context.currentTime,.02);}
  async function unlock(){
    if(!AudioContext||!visible())return;
    if(!context){context=new AudioContext();master=context.createGain();master.gain.value=gain();master.connect(context.destination);}
    if(context.state==='suspended')await context.resume();
    apply();
  }
  function tone(freq,length,type='sine',volume=.045,delay=0){
    const osc=context.createOscillator(),amp=context.createGain(),start=context.currentTime+delay;
    osc.type=type;osc.frequency.setValueAtTime(freq,start);
    amp.gain.setValueAtTime(.0001,start);amp.gain.linearRampToValueAtTime(volume,start+.008);amp.gain.exponentialRampToValueAtTime(.0001,start+length);
    osc.connect(amp);amp.connect(master);active++;
    osc.onended=()=>{active--;osc.disconnect();amp.disconnect();};osc.start(start);osc.stop(start+length+.02);
  }
  function play(kind,{stove='B1'}={}){
    if(!context||context.state!=='running'||!visible()||gain()===0||active>=8)return false;
    const t=now(),gap={monster:2000,warning:1600,alert:1400,miss:650,ready:180}[kind]??220;
    if(t-(last.get(kind)??-Infinity)<gap)return false;
    starts=starts.filter(at=>t-at<1000);if(starts.length>=5)return false;
    last.set(kind,t);starts.push(t);apply();
    if(kind==='ready'){bell(context,master,stove==='B2'?830.3:659,0);return true;}
    if(kind==='monster'){tone(165,.14,'triangle',.05);return true;}
    if(kind==='warning'){tone(440,.1,'sine',.045);tone(392,.14,'sine',.045,.1);return true;}
    const specs={catch:[640,.09,'sine',.045],serve:[720,.12,'sine',.04],flip:[560,.08,'triangle',.035],offer:[520,.13,'triangle',.04],miss:[190,.07,'triangle',.025],alert:[300,.09,'triangle',.025],hit:[100,.16,'triangle',.05],late:[250,.12,'sine',.03]};
    const cue=specs[kind];if(!cue)return false;tone(...cue);return true;
  }
  function suspend(){if(context?.state==='running')context.suspend().catch(()=>{});}
  return {unlock,apply,play,suspend,reset(){last.clear();starts=[];},get context(){return context;},get output(){return master;}};
}
