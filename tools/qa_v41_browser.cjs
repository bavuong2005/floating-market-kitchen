// Local browser regression against physically captured simulation states.
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {createInterface}=require('node:readline');
const fs=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHONOI_CHROME,args:['--enable-unsafe-swiftshader']});
  const results=[];
  try {
    for(const scene of (process.env.QA_SCENES?.split(',')||['morning-1','morning-3','river','landing','at-stove','cooking','hand','shop','finished'])){
      const server=spawn('python3',['-u','-m','tools.qa_v41_fixture_server','dist/qa/v41-fixtures/'+scene+'.json'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
      const errors=[];server.stderr.on('data',x=>errors.push(String(x)));
      let page;
      try {
        const read=createInterface({input:server.stdout});const line=(await once(read,'line'))[0];
        const url=line.trim();
        page=await browser.newPage({viewport:{width:1366,height:768}});
        page.on('pageerror',e=>errors.push(e.message));
        page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
        page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
        await page.goto(url);await page.waitForSelector('.ready',{state:'attached',timeout:20000});await page.waitForTimeout(400);
        await page.screenshot({path:'dist/qa/v41-'+scene+'.jpg',quality:88});
        if(scene==='river'){
          await page.keyboard.press('i');await page.waitForFunction(()=>document.querySelector('#modal').open);
          let a=await page.evaluate(()=>fetch('/state').then(r=>r.json()));await page.waitForTimeout(900);
          let b=await page.evaluate(()=>fetch('/state').then(r=>r.json()));assert.equal(a.sim_tick,b.sim_tick);assert.equal(a.player.oxygen_ticks,b.player.oxygen_ticks);
          assert.equal(b.paused,true);await page.screenshot({path:'dist/qa/v41-inventory-paused.jpg',quality:88});
          await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#modal').open);await page.waitForTimeout(500);
          await page.locator('#world').click({position:{x:650,y:350}});await page.keyboard.press('Space');await page.waitForTimeout(350);
          b=await page.evaluate(()=>fetch('/state').then(r=>r.json()));assert(b.events.some(e=>e.name==='v4_strike_miss'&&e.data.reason==='surface'));
        }
        if(scene==='at-stove'){
          await page.keyboard.press('e');await page.waitForFunction(()=>document.querySelector('#modal').open);
          await page.waitForTimeout(300);const before=await page.evaluate(()=>fetch('/state').then(r=>r.json()));
          await page.screenshot({path:'dist/qa/v41-cook-picker.jpg',quality:88});
          const choices=page.locator('#modal-content button[data-ticket]');
          console.log('cook buttons',await page.locator('#modal-content button').allTextContents());
          const button=page.locator('#modal-content button').filter({hasText:/Nấu/}).first();
          if(await button.count()){
            await button.click();await page.waitForTimeout(350);
            const after=await page.evaluate(()=>fetch('/state').then(r=>r.json()));assert(after.stoves.some(s=>s.state==='cooking'));
            assert(after.sim_tick>=before.sim_tick);results.push({scene,modal_command:'passed'});
          }else throw Error('Missing cooking choice');
        }
        if(['morning-1','landing','hand','shop','finished'].includes(scene)){
          await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);
          await page.screenshot({path:'dist/qa/v41-'+scene+'-mobile.jpg',quality:88});
          assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
        }
        if(scene==='finished'){
          const report=await page.evaluate(()=>fetch('/report').then(r=>r.json()));assert.equal(report.human_results,null);assert.equal(report.campaign.length,5);
          assert(report.metrics.counts.fish_caught>0);results.push({scene,report:'passed'});
        }
        assert.deepEqual(errors,[]);results.push({scene,status:'passed'});
      } catch(e) {console.log("FAILED",scene,errors,await page?.evaluate(()=>({modal:document.querySelector("#modal")?.open,text:document.body.innerText.slice(-2000),focus:document.activeElement?.outerHTML})));throw e;} finally {server.kill();await page?.close();}
    }
  } finally {await browser.close();fs.writeFileSync('dist/qa/v41-browser-results.json',JSON.stringify(results,null,2));}
  console.log(JSON.stringify(results));
})().catch(e=>{console.error(e);process.exitCode=1});
