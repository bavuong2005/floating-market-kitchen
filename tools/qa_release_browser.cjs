// Launch an extracted Windows package using its own interpreter and isolated save.
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {createInterface}=require('node:readline');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
  const root=path.resolve(process.argv[2]||'dist/ChoNoi-Gameplay-v4.1.2');
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'chonoi-browser-'));
  const output=path.resolve(process.env.QA_OUTPUT||'dist/qa/v412-release-browser.jpg');
  const errors=[];let browser,server,page;
  try{
    const code="import webbrowser;webbrowser.open=lambda *a,**k:True;from chonoi.launcher import main;main(['--ruleset','v4.1'])";
    server=spawn(path.join(root,'runtime/python.exe'),['-u','-c',code],{cwd:root,windowsHide:true,
      env:{...process.env,LOCALAPPDATA:folder,PYTHONUTF8:'1'},stdio:['ignore','pipe','pipe']});
    server.stderr.on('data',data=>errors.push(String(data)));
    const read=createInterface({input:server.stdout});
    const line=(await Promise.race([once(read,'line'),once(server,'exit').then(([code])=>{throw Error('Server exited '+code)})]))[0];
    assert(line.includes('http://'));const url=line.slice(line.indexOf('http://')).trim();
    browser=await chromium.launch({headless:true,executablePath:process.env.CHONOI_CHROME,args:['--enable-unsafe-swiftshader']});
    page=await browser.newPage({viewport:{width:1366,height:768}});
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
    await page.goto(url);await page.waitForSelector('.ready',{state:'attached',timeout:30000});
    let state=await page.evaluate(()=>fetch('/state').then(r=>r.json()));
    assert.equal(state.ruleset_version,'cho-noi-v4.1');assert.equal(state.depth_v4.gate,'morning');
    assert(state.v41_results);
    await page.getByRole('button',{name:/Xuống sông/}).click();
    await page.waitForSelector('#gate-layer',{state:'hidden'});
    await page.keyboard.press('i');await page.waitForFunction(()=>document.querySelector('#modal').open);
    state=await page.evaluate(()=>fetch('/state').then(r=>r.json()));
    const before=state.sim_tick;await page.waitForTimeout(400);
    state=await page.evaluate(()=>fetch('/state').then(r=>r.json()));
    assert.equal(state.sim_tick,before);assert.equal(state.paused,true);
    await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#modal').open);
    await page.screenshot({path:output,quality:90});
    assert(fs.existsSync(path.join(folder,'ChoNoi/campaign-v41.json')));
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({result:'PASS',runtime:'bundled CPython 3.11',ruleset:state.ruleset_version,
      checks:['actual WebGL page','new result projection','morning to river','inventory pause','isolated save','no JS or HTTP errors'],screenshot:output},null,2));
  }finally{
    await page?.close();await browser?.close();
    if(server&&server.exitCode===null){const closed=once(server,'exit');server.kill();await closed;}
    // This temporary directory was created above for this test alone.
    assert.equal(path.dirname(path.resolve(folder)),path.resolve(os.tmpdir()));
    assert(path.basename(folder).startsWith('chonoi-browser-'));
    fs.rmSync(folder,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1});
