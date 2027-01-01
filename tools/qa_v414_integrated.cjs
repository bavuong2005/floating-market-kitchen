// Exercise the integrated legacy UI against real isolated live servers.
const {chromium}=require("playwright");
const {spawn}=require("node:child_process");
const {createInterface}=require("node:readline");
const {once}=require("node:events");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const output="docs/proof/v414";
const packageRoot=process.env.QA_PACKAGE;
(async()=>{
 fs.mkdirSync(output,{recursive:true});
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHONOI_CHROME,args:["--enable-unsafe-swiftshader"]});
 const results=[];
 try {
  for(const version of (process.env.QA_ALBUM_ONLY?[]:["v2","v3","v4"]))for(const quality of ["high","low"]){
   const code="import tempfile,time;from pathlib import Path;from chonoi.contract import load_contract;from chonoi.live import LiveGame,LiveServer;from chonoi.rulesets import load_features;tmp=tempfile.TemporaryDirectory();c=load_contract();g=LiveGame('day',c['tuning'],{},1,days=5,contract=c,features=load_features('cho-noi-"+version+"'),save_path=str(Path(tmp.name)/'save.json'));s=LiveServer(g,port=0);s.start();print(s.url,flush=True);time.sleep(600)";
   const server=spawn(packageRoot?path.resolve(packageRoot,"runtime/python.exe"):"python3",["-u","-c",code],{cwd:packageRoot?path.resolve(packageRoot):process.cwd(),windowsHide:true,stdio:["ignore","pipe","pipe"]});
   const errors=[];server.stderr.on("data",v=>errors.push(String(v)));let page;
   try{
    const line=(await Promise.race([once(createInterface({input:server.stdout}),"line"),once(server,"exit").then(([n])=>{throw Error("server exit "+n+errors.join(""))})]))[0];
    page=await browser.newPage({viewport:{width:1280,height:720}});
    page.on("pageerror",e=>errors.push(e.message));
    page.on("response",r=>{if(r.status()>=400)errors.push(r.status()+" "+r.url())});
    await page.addInitScript(q=>localStorage.setItem("chonoi_quality_3d",q),quality);
    await page.goto(line.trim());
    if(version==="v4"){
     await page.waitForSelector("body.ready",{state:"attached",timeout:30000});
     assert.equal((await page.evaluate(()=>fetch("/state").then(r=>r.json()))).ruleset_version,"cho-noi-v4");
    }else{
     await page.waitForFunction(()=>window.__CHONOI_3D__?.state.snap,{timeout:30000});
     assert.equal(await page.evaluate(()=>__CHONOI_3D__.state.snap.ruleset_version),"cho-noi-"+version);
     assert(await page.locator("#canvas-controls button").count()>0);
     await page.keyboard.press("Tab");
     assert.equal(await page.evaluate(()=>document.activeElement.tagName),"BUTTON");
     for(let i=0;i<14;i++){
      if(await page.evaluate(()=>__CHONOI_3D__.state.uiScreen==="play"))break;
      await page.keyboard.press("Enter");await page.waitForTimeout(160);
     }
     await page.waitForFunction(()=>__CHONOI_3D__.state.uiScreen==="play"&&__CHONOI_3D__.state.snap.started);
     if(version==="v3"){
      await page.keyboard.press("l");await page.waitForFunction(()=>document.querySelector("#commitment-ui dialog")?.open);
      await page.keyboard.press("Escape");await page.waitForFunction(()=>!document.querySelector("#commitment-ui dialog")?.open);
     }
     await page.keyboard.press("v");await page.waitForFunction(()=>__CHONOI_3D__.state.audioSettings&&__CHONOI_3D__.state.paused);
     const tick=await page.evaluate(()=>__CHONOI_3D__.state.snap.sim_tick);await page.waitForTimeout(350);
     assert.equal(await page.evaluate(()=>__CHONOI_3D__.state.snap.sim_tick),tick);
     await page.locator("[data-control=largeType]").focus();await page.keyboard.press("Enter");
     assert.equal(await page.evaluate(()=>localStorage.getItem("chonoi_large_type")),"1");
     await page.keyboard.press("Escape");await page.waitForFunction(()=>!__CHONOI_3D__.state.audioSettings&&!__CHONOI_3D__.state.paused);
     await page.setViewportSize({width:390,height:844});
     await page.evaluate(()=>{__CHONOI_3D__.state.touchUi=true});
     await page.waitForFunction(()=>__CHONOI_3D__.state.stickArea);
     await page.evaluate(()=>{const s=__CHONOI_3D__.state,a=s.stickArea,c=document.querySelector("#hud2d");
      // Synthetic pointer cancellation exercises the touch handler on desktop.
      c.setPointerCapture=()=>{};
      c.dispatchEvent(new PointerEvent("pointerdown",{pointerType:"touch",pointerId:77,clientX:a.x+a.w*.85,clientY:a.y+a.h*.5,bubbles:true,cancelable:true}));
     });
     assert.equal(await page.evaluate(()=>__CHONOI_3D__.state.stickX),1);
     await page.evaluate(()=>document.querySelector("#hud2d").dispatchEvent(new PointerEvent("pointercancel",{pointerType:"touch",pointerId:77,bubbles:true})));
     assert.equal(await page.evaluate(()=>__CHONOI_3D__.state.stickX),0);
     await page.keyboard.press("v");await page.waitForFunction(()=>__CHONOI_3D__.state.paused);
    }
    await page.screenshot({path:output+"/"+version+"-"+quality+".jpg",quality:86});
    assert.deepEqual(errors,[]);results.push({version,quality,result:"PASS",packaged:!!packageRoot});
   }catch(e){console.error(version,quality,errors,await page?.evaluate(()=>({text:document.body.innerText,screen:window.__CHONOI_3D__?.state.uiScreen})));throw e;}
   finally{await page?.close();server.kill();}
  }
  const page=await browser.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
  const album=path.resolve(packageRoot||".","docs/evolution/index.html");
  await page.goto(pathToFileURL(album).href);await page.waitForTimeout(800);
  const manifest=JSON.parse(fs.readFileSync(path.join(path.dirname(album),"manifest.json"),"utf-8"));
  const images=await page.evaluate(paths=>Promise.all(paths.map(async src=>{const n=new Image();n.src=new URL(src,location.href).href;try{await n.decode();return {src,loaded:true}}catch{return {src,loaded:false}}})),manifest.photos.flatMap(p=>[p.file,p.thumb]));
  assert(images.length>0);assert(images.every(i=>i.loaded),JSON.stringify(images.filter(i=>!i.loaded)));assert.deepEqual(errors,[]);
  results.push({album:"offline",images:images.length,result:"PASS"});await page.close();
 }finally{await browser.close();fs.writeFileSync(output+(packageRoot?"/package-integrated.json":"/source-integrated.json"),JSON.stringify(results,null,2));}
 console.log(JSON.stringify(results,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
