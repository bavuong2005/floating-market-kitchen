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
    for(const scene of (process.env.QA_SCENES?.split(',')||['morning-1','morning-2','morning-3','morning-4','morning-5','river','landing','landing-4','at-stove','cooking','hand','shop','finished'])){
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
        if(scene.startsWith('morning-')){
          const more=page.getByText('Thêm lời nhắn ở bến',{exact:true});
          if(await more.count()){await more.click();assert.equal(await more.evaluate(n=>n.parentElement.open),true);await more.click();}
          const rules=page.getByText('Tiền boa và chi duy trì',{exact:true});
          await rules.click();assert.equal(await rules.evaluate(n=>n.parentElement.open),true);await rules.click();
          assert.equal(await page.getByRole('combobox',{name:'Chọn lối đi'}).count(),1);
        }
        if(scene==='river'){
          await page.keyboard.press('i');await page.waitForFunction(()=>document.querySelector('#modal').open);
          let a=await page.evaluate(()=>fetch('/state').then(r=>r.json()));await page.waitForTimeout(900);
          let b=await page.evaluate(()=>fetch('/state').then(r=>r.json()));assert.equal(a.sim_tick,b.sim_tick);assert.equal(a.player.oxygen_ticks,b.player.oxygen_ticks);
          assert.equal(b.paused,true);await page.screenshot({path:'dist/qa/v41-inventory-paused.jpg',quality:88});
          await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#modal').open);await page.waitForTimeout(500);
          await page.locator('#world').click({position:{x:650,y:350}});await page.keyboard.press('Space');await page.waitForTimeout(350);
          b=await page.evaluate(()=>fetch('/state').then(r=>r.json()));assert(b.events.some(e=>e.name==='v4_strike_miss'&&e.data.reason==='surface'));
        }
        if(scene==='landing-4'){
          const state=await page.evaluate(()=>fetch('/state').then(r=>r.json()));
          const fish=state.depth_v4.dock_receipt.items.filter(i=>i.kind==='ca_loc'&&i.u>=state.meta.depth_v4.market.minimum_raw_u).length;
          for(const input of await page.getByRole('spinbutton',{name:/Số phần/}).all())await input.fill('0');
          const grill=page.getByRole('spinbutton',{name:/^Số phần cá lóc nướng trui$/i});
          const soup=page.getByRole('spinbutton',{name:/^Số phần canh chua cá lóc$/i});
          await grill.fill('2');await soup.fill('2');
          const warning=page.locator('.plan-warnings');
          const shortage=4-fish;assert(shortage>0,'Fixture must exercise a real shared-ingredient shortage');
          assert.match(await warning.textContent(),new RegExp('Thiếu '+shortage+' cá lóc'));assert.equal(await warning.isVisible(),true);
          await warning.scrollIntoViewIfNeeded();
          await page.screenshot({path:'dist/qa/v41-landing-shared-stock.jpg',quality:90});
          await soup.fill('0');await grill.fill('0');
          assert(!/Thiếu.*cá lóc/.test(await warning.textContent()));
          results.push({scene,shared_stock:{fish,shortage,status:'combined recipes update shortage before preview'}});
        }
        if(scene==='landing'){
          const inputs=page.getByRole('spinbutton',{name:/Số phần/});
          const close=page.getByRole('radio',{name:'Nghỉ bán hôm nay',exact:true});
          const porridge=page.getByRole('radio',{name:'Bán một phần cháo trắng',exact:true});
          const menu=page.getByRole('radio',{name:'Dùng thực đơn trên',exact:true});
          const commit=page.locator('.sheet-footer button.primary');
          await close.check();assert.equal(await close.isChecked(),true);
          for(const input of await inputs.all())assert.equal(await input.inputValue(),'0');
          assert.equal(await commit.textContent(),'Nghỉ bán');assert.equal(await commit.isDisabled(),true);
          for(const check of await page.getByRole('checkbox',{name:/Hủy hẹn/}).all())await check.check();
          let response=page.waitForResponse(r=>r.url().endsWith('/v4/preview'));
          await page.getByRole('button',{name:'Xem trước',exact:true}).click();
          let preview=await (await response).json();assert.equal(preview.empty_shift,'close');assert.equal(preview.ok,true);
          assert.equal(await commit.isEnabled(),true);
          await porridge.check();assert.equal(await commit.isDisabled(),true);assert.equal(await commit.textContent(),'Mở quán');
          response=page.waitForResponse(r=>r.url().endsWith('/v4/preview'));
          await page.getByRole('button',{name:'Xem trước',exact:true}).click();
          preview=await(await response).json();assert.equal(preview.empty_shift,'porridge');assert.equal(preview.ok,true);
          assert.equal(preview.tickets.length,1);assert.equal(await commit.isEnabled(),true);
          await close.check();await inputs.first().fill('1');
          assert.equal(await menu.isChecked(),true);assert.equal(await commit.textContent(),'Mở quán');assert.equal(await commit.isDisabled(),true);
          await menu.focus();await page.keyboard.press('ArrowDown');assert.equal(await porridge.isChecked(),true);
          await page.keyboard.press('ArrowDown');assert.equal(await close.isChecked(),true);
          await page.keyboard.press('ArrowUp');assert.equal(await porridge.isChecked(),true);
          await page.waitForTimeout(700);assert.equal(await porridge.isChecked(),true);
          await page.screenshot({path:'dist/qa/v41-landing-choices.jpg',quality:90,fullPage:true});
          results.push({scene,plan_choices:'radio, keyboard, count, preview and commit state passed'});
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
        if(['shop','finished'].includes(scene)){
          const state=await page.evaluate(()=>fetch('/state').then(r=>r.json()));
          const values=Object.values(state.v41_results[scene==='finished'?'campaign':'daily']);
          const listed=await page.locator('.appointment-results strong').allTextContents();
          assert.equal(listed.reduce((sum,n)=>sum+Number(n),0),values.reduce((sum,n)=>sum+n,0));
          if(scene==='finished'){
            assert.match(await page.locator('.v41-economy').innerText(),/Kết quả chiến dịch/);
            assert(!/duy trì hôm nay|ngày mai/.test(await page.locator('.v41-economy').innerText()));
          }
          results.push({scene,appointment_summary:'UI totals match server, final context checked'});
        }
        if(scene.startsWith('morning-')||['landing','landing-4','hand','shop','finished'].includes(scene)){
          await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);
          await page.screenshot({path:'dist/qa/v41-'+scene+'-mobile.jpg',quality:88});
          assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
        }
        if(scene==='landing'){
          const response=page.waitForResponse(r=>r.url().endsWith('/v4/preview'));
          await page.getByRole('button',{name:'Xem trước',exact:true}).click();
          assert.equal((await(await response).json()).ok,true);
          const sent=page.waitForRequest(r=>r.url().endsWith('/v4/command')&&r.postDataJSON()?.command==='landing.commit');
          await page.locator('.sheet-footer button.primary').click();
          const data=(await sent).postDataJSON().data;
          assert.equal(data.empty_shift,'porridge');assert.deepEqual(data.servings,[]);
          await page.waitForSelector('#gate-layer',{state:'hidden'});
          const state=await page.evaluate(()=>fetch('/state').then(r=>r.json()));
          assert.equal(state.depth_v4.gate,null);assert.equal(state.depth_v4.tickets.length,1);
          results.push({scene,committed_plan:'porridge with no stale menu portions'});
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
