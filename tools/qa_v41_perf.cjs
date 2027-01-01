// Repeatable local browser measurements. Generate dist/qa/v41-fixtures first.
// QA_BASELINE=1 serves the committed v4.1 client for the same test.
const {chromium}=require('playwright');
const {spawn,execFileSync}=require('node:child_process');
const {once}=require('node:events');
const {createInterface}=require('node:readline');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const baseline=process.env.QA_BASELINE==='1';
const sourceRef=process.env.QA_SOURCE_REF||null;
const sourceFiles=sourceRef?new Set(execFileSync('git',['ls-tree','-r','--name-only',sourceRef,'chonoi/web'],{encoding:'utf-8'}).trim().split('\n')):null;
const sourceCache=new Map();
function sourceText(file,fallback){
 if(!sourceRef||!sourceFiles.has(file))return fallback;
 if(!sourceCache.has(file))sourceCache.set(file,execFileSync('git',['show',sourceRef+':'+file],{encoding:'utf-8'}));
 return sourceCache.get(file);
}
const quant=(v,p)=>v.sort((x,y)=>x-y)[Math.min(v.length-1,Math.floor(v.length*p))];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHONOI_CHROME,args:['--enable-unsafe-swiftshader']});
 const results=[];
 try{for(const scene of (process.env.QA_SCENES?.split(',')||['river','hand']))for(let trial=0;trial<3;trial++){
  const server=spawn('python3',['-u','-m','tools.qa_v41_fixture_server','dist/qa/v41-fixtures/'+scene+'.json'],{windowsHide:true,stdio:['ignore','pipe','inherit']});
  let page;
  try{
   const line=(await once(createInterface({input:server.stdout}),'line'))[0];
   page=await browser.newPage({viewport:{width:1280,height:720}});
   await page.addInitScript(quality=>localStorage.setItem('chonoi_v4_prefs',JSON.stringify({quality})),process.env.QA_QUALITY||'high');
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   if(sourceRef)await page.route('**/*',async route=>{
    const file='chonoi/web'+new URL(route.request().url()).pathname;
    if(!sourceFiles.has(file)||!/[.](js|css|json)$/.test(file))return route.continue();
    await route.fulfill({contentType:file.endsWith('.json')?'application/json':file.endsWith('.css')?'text/css':'application/javascript',body:sourceText(file,'')});
   });
   await page.route('**/v4.js',async route=>{
    const response=await route.fetch();
    let s=baseline?execFileSync('git',['show','e0cfddc:chonoi/web/v4.js'],{encoding:'utf-8'}):await response.text();
    s=sourceText('chonoi/web/v4.js',s);
    s=s.replace('if(!world.supported)','window.__world=world;if(!world.supported)')
     .replace('function frame(now){','function frame(now){const started=performance.now();')
     .replace('requestAnimationFrame(frame);\n  }','if(window.__sample)window.__sample.push({work:performance.now()-started,at:now});requestAnimationFrame(frame);\n  }');
    await route.fulfill({response,body:s});
   });
   const url=new URL(line.trim());if(process.env.QA_STUDENTS)url.searchParams.set('students',process.env.QA_STUDENTS);
   await page.goto(url.href);await page.waitForSelector('.ready',{state:'attached',timeout:25000});
   const state=()=>page.evaluate(()=>fetch('/state').then(r=>r.json()));
   if((await state()).paused){await page.keyboard.press('p');await page.waitForTimeout(400);}
   assert.equal((await state()).paused,false);
   await page.waitForTimeout(1800);
   for(const mode of ['active','inventory']){
    if(mode==='inventory'){await page.keyboard.press('i');await page.waitForFunction(()=>document.querySelector('#modal').open);await page.waitForTimeout(400);}
    const startState=await state();assert.equal(startState.paused,mode==='inventory');
    const responses=[],pending=new Set();let maxPending=0;
    const begin=r=>{if(new URL(r.url()).pathname==='/state'){pending.add(r);maxPending=Math.max(maxPending,pending.size)}};
    const end=r=>{if(pending.delete(r))responses.push(Date.now())};
    page.on('request',begin);page.on('requestfinished',end);
    await page.evaluate(()=>window.__sample=[]);await page.waitForTimeout(3500);
    page.off('request',begin);page.off('requestfinished',end);
    const data=await page.evaluate(()=>{
     const a=window.__sample,canvas=document.querySelector('#world'),gl=canvas.getContext('webgl2'),info=gl.getExtension('WEBGL_debug_renderer_info');
     return {samples:a,metrics:window.__world.getMetrics(),gpu:info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL),buffer:[canvas.width,canvas.height]};
    });
    const endState=await state(),a=data.samples;delete data.samples;
    const deltas=a.slice(1).map((f,i)=>f.at-a[i].at),polls=responses.slice(1).map((t,i)=>t-responses[i]);
    assert(a.length>0);assert.equal(endState.paused,mode==='inventory');
    if(mode==='inventory')assert.equal(endState.sim_tick,startState.sim_tick);else assert(endState.sim_tick>startState.sim_tick);
    results.push({baseline,sourceRef,quality:process.env.QA_QUALITY||'high',scene,mode,trial,frames:a.length,workMedian:quant(a.map(x=>x.work),.5),workP95:quant(a.map(x=>x.work),.95),frameMedian:quant(deltas,.5),frameP95:quant(deltas,.95),pollMedian:quant(polls,.5),pollP95:quant(polls,.95),maxPending,...data,errors});
    assert.deepEqual(errors,[]);console.log(JSON.stringify(results.at(-1)));
   }
  }finally{await page?.close();server.kill();}
 }}finally{await browser.close();fs.writeFileSync('dist/qa/v411-perf-'+(baseline?'before':'after')+'.json',JSON.stringify(results,null,2));}
})().catch(e=>{console.error(e);process.exitCode=1});
