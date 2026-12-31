import test from 'node:test';
import assert from 'node:assert/strict';
import {checkpointLabel,saveStatusView,renderSaveStatus} from '../chonoi/web/v4-save-status.js';

class Node {
  constructor(tag='section',doc){this.tagName=tag;this.ownerDocument=doc;this.children=[];this.dataset={};this.attrs={};this.hidden=false;this.textContent='';this.classes=new Set();this.classList={toggle:(name,on)=>on?this.classes.add(name):this.classes.delete(name)};}
  append(child){this.children.push(child);}
  setAttribute(name,value){this.attrs[name]=value;}
}
function root(){const doc={createElement:tag=>new Node(tag,doc)};return new Node('section',doc);}
function snap(kind='ok',context=null,checkpoint={day:1,phase:'gather',finished:false}){
  return{run_id:1,day:1,depth_v4:{gate:'landing',revision:2},save_status:{kind,context,
    message:kind==='write_failed'?(context==='autosave'?'Tiến độ hiện tại chưa được lưu. Đóng game sẽ trở về checkpoint gần nhất.':'Chưa lưu được. Lựa chọn chưa được xác nhận; hãy thử lại.'):kind==='profile_blocked'?'Hồ sơ chưa xác thực được. Game không tự ghi đè.':kind==='recovered'?'Đã khôi phục bản dự phòng.':null,
    checkpoint,can_resume:!!checkpoint}};
}

test('checkpoint labels include saved day/phase, finished, legacy string and no checkpoint',()=>{
  assert.equal(checkpointLabel(null),'Chưa có checkpoint');
  assert.match(checkpointLabel({day:2,phase:'quan'}),/ngày 2 · Bếp nhà nổi/);
  assert.match(checkpointLabel({day:5,phase:'shop',finished:true}),/Đã kết thúc/);
  assert.equal(checkpointLabel('Ngày một'),'Checkpoint: Ngày một');
});
test('same gate/revision poll updates failure and label without replacing focused button',()=>{
  const r=root(),first=snap();renderSaveStatus(r,first,()=>{});assert.equal(r.hidden,true);
  const button=r._saveNodes.button;
  for(const context of ['gate','autosave']){
    const next=snap('write_failed',context),before=structuredClone(next);
    renderSaveStatus(r,next,()=>{});
    assert.equal(r.hidden,false);assert.equal(r.dataset.kind,'write_failed');
    assert.equal(r._saveNodes.message.attrs.role,'alert');
    assert.equal(r._saveNodes.message.textContent,next.save_status.message);
    assert.match(r._saveNodes.label.textContent,/ngày 1/);
    assert.equal(r._saveNodes.button,button);assert.deepEqual(next,before);
  }
  const committed=snap('ok',null,{day:2,phase:'shop'});
  renderSaveStatus(r,committed,()=>{},{always:true});
  assert.equal(r.hidden,false);assert.equal(r.classes.has('warning'),false);
  assert.equal(r._saveNodes.message.attrs.role,'status');assert.match(r._saveNodes.label.textContent,/ngày 2/);
});
test('no checkpoint disables recovery; profile protection and recovered stay distinct',()=>{
  const r=root();let recoveries=0;
  for(const kind of ['write_failed','profile_blocked','recovered']){
    const s=snap(kind,'load',null);renderSaveStatus(r,s,()=>recoveries++);
    assert.equal(r._saveNodes.button.disabled,true);
    assert.equal(r._saveNodes.button.type,'button');
    assert.match(r._saveNodes.label.textContent,/Chưa có checkpoint/);
    assert.match(r._saveNodes.hint.textContent,/Chưa có checkpoint/);
    assert.equal(r.classes.has('warning'),kind!=='recovered');
    assert.equal(saveStatusView(s).warning,kind!=='recovered');
  }
  renderSaveStatus(r,snap('recovered','load'),()=>recoveries++);
  assert.equal(r._saveNodes.button.disabled,false);r._saveNodes.button.onclick();assert.equal(recoveries,1);
  assert.equal(r._saveNodes.message.attrs.role,'status');
});
test('runtime commands that retain save_status cannot dismiss warning; standalone has no fake save',()=>{
  const r=root(),s=snap('write_failed','autosave');
  renderSaveStatus(r,s,()=>{});
  s.depth_v4.revision++;s.phase_tick=123;
  renderSaveStatus(r,s,()=>{});assert.equal(r.hidden,false);assert.equal(r.dataset.kind,'write_failed');
  renderSaveStatus(r,{mode:'gather'},()=>{});assert.equal(r.hidden,true);
});
