// Real live server and GLB assets. Renderer lifecycle probes are reported
// separately from keyboard interactions and server state checks.
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {createInterface}=require('node:readline');
const fs=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHONOI_CHROME,args:['--enable-unsafe-swiftshader']});
 const results=[];fs.mkdirSync('dist/qa/v413',{recursive:true});
 try{for(const quality of ['high','low'])for(const mode of ['on','off','missing']){
  const server=spawn('python3',['-u','-m','tools.qa_v41_fixture_server','dist/qa/v41-fixtures/hand.json'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  let page;const errors=[];server.stderr.on('data',x=>errors.push(String(x)));
  try{
   const line=(await once(createInterface({input:server.stdout}),'line'))[0];
   page=await browser.newPage({viewport:{width:1366,height:768}});
   page.on('pageerror',e=>errors.push(e.message));
   const requests=[];page.on('request',r=>{if(r.url().includes('/students/'))requests.push(r.url())});
   page.on('response',r=>{if(r.status()>=400&&!(mode==='missing'&&r.url().includes('/students/')))errors.push(r.status()+' '+r.url())});
   await page.addInitScript(quality=>localStorage.setItem('chonoi_v4_prefs',JSON.stringify({quality})),quality);
   await page.route('**/render3d/index.js',async route=>{
    const response=await route.fetch(),text=await response.text();
    const needle='  const quan = new QuanScene3D(registry, quality === "high");';assert(text.includes(needle));
    await route.fulfill({response,body:text.replace(needle,needle+'globalThis.__qa={quan,river,registry,renderer};')});
   });
   if(mode==='missing')await page.route('**/assets3d/students/*.glb',route=>route.fulfill({status:404,body:'test missing optional actor'}));
   const url=new URL(line.trim());if(mode==='off')url.searchParams.set('students','0');
   await page.goto(url.href);await page.waitForSelector('.ready',{state:'attached',timeout:30000});
   if(mode==='on')await page.waitForFunction(()=>__qa.quan.students.pupils.length===2);
   else await page.waitForTimeout(700);
   const state=()=>page.evaluate(()=>fetch('/state').then(r=>r.json()));
   const before=await state();
   const actors=await page.evaluate(()=>__qa.quan.students.pupils.map(p=>({id:p.actor.kind,rig:!!p.actor.rig,
    joints:p.actor.model.getObjectByProperty('isSkinnedMesh',true)?.skeleton.bones.length,stage:p.stage})));
   if(mode==='on'){
    assert.equal(actors.length,2);assert(actors.every(a=>a.rig&&[20,25].includes(a.joints)));assert.equal(requests.length,2);
    await page.keyboard.press('i');await page.waitForFunction(()=>document.querySelector('#modal').open);await page.waitForTimeout(350);
    const sample=()=>page.evaluate(()=>__qa.quan.students.pupils.map(p=>({
     pos:p.feet.position.toArray(),bones:p.actor.model.getObjectByProperty('isSkinnedMesh',true).skeleton.bones.flatMap(b=>[...b.position,...b.quaternion])})));
    const first=await sample(),a=await state();await page.waitForTimeout(550);
    assert.deepEqual(await sample(),first);assert.equal((await state()).sim_tick,a.sim_tick);
    await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#modal').open);
    await page.waitForTimeout(350);
   }else{assert.equal(actors.length,0);if(mode==='off')assert.equal(requests.length,0);}
   await page.screenshot({path:'dist/qa/v413/students-'+quality+'-'+mode+'.jpg',quality:90});
   if(mode==='on'){
    const jpeg=await page.evaluate(async()=>{
     const T=await import('/vendor/three.module.min.js'),q=__qa.quan,r=__qa.renderer;
     const camera=new T.PerspectiveCamera(34,1366/768,.04,150);
     camera.position.copy(q.houseRoot.localToWorld(new T.Vector3(13.66,2.2,6.4)));
     camera.lookAt(q.houseRoot.localToWorld(new T.Vector3(13.66,.75,10.6)));
     r.setRenderTarget(null);r.render(q.scene,camera);
     return r.domElement.toDataURL('image/jpeg',.94).split(',')[1];
    });
    fs.writeFileSync('dist/qa/v413/students-'+quality+'-inspection.jpg',Buffer.from(jpeg,'base64'));
   }
   for(const viewport of [{width:390,height:844},{width:844,height:390}]){
    await page.setViewportSize(viewport);await page.waitForTimeout(300);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    await page.screenshot({path:'dist/qa/v413/students-'+quality+'-'+mode+'-'+viewport.width+'.jpg',quality:88});
   }
   if(mode==='on'){
    const probe=await page.evaluate(async()=>{
     const s=await fetch('/state').then(r=>r.json()),q=__qa.quan;
     for(let n=0;n<40;n++){q.clearDynamic();q.update({...s,run_id:s.run_id+100+n},0,{paused:true});}
     const active=q.students.cast.active.size;
     q.clearDynamic();
     return {active,afterClear:q.students.cast.active.size,pool:[...q.students.cast.pool.values()].map(p=>p.length),templates:q.students.cast.templates.size};
    });
    assert.equal(probe.active,2);assert.equal(probe.afterClear,0);assert.deepEqual(probe.pool,[1,1]);
    results.push({quality,mode,renderer_lifecycle_40_cycles:probe});
   }
   const after=await state();assert.equal(after.depth_v4.tickets.length,before.depth_v4.tickets.length);
   assert.equal(after.money,before.money);assert.deepEqual(errors,[]);
   results.push({quality,mode,actors,assetRequests:requests.length,status:'PASS'});
  }finally{await page?.close();server.kill();}
 }}finally{await browser.close();fs.writeFileSync('dist/qa/v413/students-results.json',JSON.stringify(results,null,2));}
 console.log(JSON.stringify(results));
})().catch(e=>{console.error(e);process.exitCode=1});
