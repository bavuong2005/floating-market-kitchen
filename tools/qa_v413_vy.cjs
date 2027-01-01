// Real game render followed by isolated, sequential prop-contact inspection.
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {createInterface}=require('node:readline');
const fs=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHONOI_CHROME,args:['--enable-unsafe-swiftshader']});
 const results=[];fs.mkdirSync('dist/qa/v413-vy',{recursive:true});
 try{for(const quality of ['high','low']){
  const server=spawn('python3',['-u','-m','tools.qa_v41_fixture_server','dist/qa/v41-fixtures/hand.json'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  const errors=[];server.stderr.on('data',x=>errors.push(String(x)));let page,gamePage;
  try{
   const line=(await once(createInterface({input:server.stdout}),'line'))[0];
   page=await browser.newPage({viewport:{width:1366,height:768}});
   page.on('pageerror',e=>errors.push(e.message));
   page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
   page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
   await page.addInitScript(quality=>localStorage.setItem('chonoi_v4_prefs',JSON.stringify({quality})),quality);
   await page.route('**/render3d/index.js',async route=>{
    const response=await route.fetch(),text=await response.text();
    const needle='  const quan = new QuanScene3D(registry, quality === "high");';assert(text.includes(needle));
    await route.fulfill({response,body:text.replace(needle,needle+'globalThis.__qa={quan,river,registry,renderer};')});
   });
   await page.goto(line.trim());await page.waitForSelector('.ready',{state:'attached',timeout:30000});
   await page.waitForTimeout(1000);
   const rig=await page.evaluate(()=>{
    const p=__qa.quan.playerMesh.userData.parts;
    return {errors:[...__qa.registry.errors.keys()],joints:p.rig.mesh.skeleton.bones.length,
     hash:p.rig.metadata.asset.sha256,sockets:Object.keys(p.rig.sockets).length,
     fingers:p.rig.fingerBones.length,hand:!!p.handAnchor.children.length};
   });
   assert.deepEqual(rig.errors,[]);assert.equal(rig.joints,47);assert.equal(rig.fingers,30);assert(rig.hand);
   assert.equal(rig.hash,'acdc0d6b0a1617ac091a2dff26bca7337b657e1480b14ccc654b09c1f965bc74');
   await page.keyboard.press('i');await page.waitForFunction(()=>document.querySelector('#modal').open);await page.waitForTimeout(300);
   const snapshot=()=>page.evaluate(()=>{const p=__qa.quan.playerMesh.userData.parts;return p.rig.mesh.skeleton.bones.flatMap(b=>[...b.position,...b.quaternion])});
   const before=await snapshot();await page.waitForTimeout(500);assert.deepEqual(await snapshot(),before);
   await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#modal').open);
   await page.screenshot({path:'dist/qa/v413-vy/game-'+quality+'.jpg',quality:90});
   const image=await page.evaluate(async()=>{
    const T=await import('/vendor/three.module.min.js'),q=__qa.quan,r=__qa.renderer,a=q.playerMesh;
    const center=a.getWorldPosition(new T.Vector3()).add(new T.Vector3(0,.95,0));
    const cam=new T.PerspectiveCamera(33,1366/768,.02,150);
    cam.position.copy(center).add(new T.Vector3(.4,.15,2.8).applyAxisAngle(new T.Vector3(0,1,0),a.rotation.y));
    cam.lookAt(center);r.setRenderTarget(null);r.render(q.scene,cam);
    return r.domElement.toDataURL('image/jpeg',.94).split(',')[1];
   });
   fs.writeFileSync('dist/qa/v413-vy/inspection-'+quality+'.jpg',Buffer.from(image,'base64'));
   // This second page uses actual exported props and QuanScene3D methods.
   // It is a visual/controller fixture, not a played simulation campaign.
   // Keep the live page open so switching to the fixture cannot abort a poll.
   gamePage=page;page=await browser.newPage({viewport:{width:1366,height:768}});
   page.on('pageerror',e=>errors.push(e.message));
   page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
   page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
   await page.route('**/rig-inspection.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><canvas id="world"></canvas>'}));
   await page.route('**/qa-contact-sequence.mjs',r=>r.fulfill({contentType:'application/javascript',body:fs.readFileSync('tests/fixtures/character-rig/contact-sequence.mjs')}));
   await page.goto(new URL('rig-inspection.html',line.trim()).href);
   await page.evaluate(async()=>{
    globalThis.c=await(await import('/qa-contact-sequence.mjs')).setup();
    const {T,scene}=c,r=globalThis.r=new T.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true,preserveDrawingBuffer:true});
    r.setSize(1366,768);r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.04;r.setClearColor(0xe6e5d8);
    const key=new T.DirectionalLight(0xfff0d6,1.65);key.position.set(1.2,2,3.2);
    scene.add(new T.HemisphereLight(0xfff9ee,0x5c7f7c,1.55),key);
   });
   const contacts=[];
   for(const action of ['counter','stove','dining'])for(const recipe of ['ca_keo_nuong','lau_mam']){
    const frames=await page.evaluate(([a,id])=>c.start(a,id).frames,[action,recipe]);
    const trace=await page.evaluate(frames=>{const rows=[];for(let i=0;i<frames;i++)rows.push(c.step(i,false));return rows},frames);
    assert(trace.every(row=>Object.values(row).every(v=>typeof v!=='number'||Number.isFinite(v))));
    const carry=trace.filter(row=>row.phase==='carry');
    if(carry.length)assert(Math.max(...carry.map(row=>row.dishTilt))<.001);
    const peak=trace.slice(1).reduce((a,b)=>a.step>b.step?a:b);
    contacts.push({action,recipe,frames,maxJointStep:peak.step,peakFrame:peak.i,peakPhase:peak.phase,peakBone:peak.stepBone,
     carryTiltMax:carry.length?Math.max(...carry.map(row=>row.dishTilt)):null,
     minBiteLipGap:action==='dining'?Math.min(...trace.filter(row=>row.phase==='bite'&&row.spoon).map(row=>row.lipGap)):null});
    // Rewind through every sequential frame before the inspection pose.
    const shot=await page.evaluate(([action,recipe])=>{
     c.start(action,recipe);const frame=action==='dining'?95:105;for(let i=0;i<=frame;i++)c.step(i,false);
     const {T,scene}=c,a=action==='dining'?c.diner:c.host,p=a.userData.parts;
     const center=p.handAnchor.getWorldPosition(new T.Vector3());
     if(action==='dining')center.copy(p.spoon.grip.getWorldPosition(new T.Vector3()));
     const cam=new T.PerspectiveCamera(30,1366/768,.01,20);
     cam.position.copy(center).add(new T.Vector3(.55,.38,.9));cam.lookAt(center);r.render(scene,cam);
     return r.domElement.toDataURL('image/jpeg',.94).split(',')[1];
    },[action,recipe]);
    fs.writeFileSync('dist/qa/v413-vy/'+action+'-'+recipe+'-'+quality+'.jpg',Buffer.from(shot,'base64'));
   }
   assert.deepEqual(errors,[]);results.push({quality,rig,pause:'PASS',contacts,status:'PASS'});
  }finally{server.kill();await page?.close();await gamePage?.close();}
 }}finally{await browser.close();fs.writeFileSync('dist/qa/v413-vy/results.json',JSON.stringify(results,null,2));}
 console.log(JSON.stringify(results,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
