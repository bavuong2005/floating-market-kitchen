import test from 'node:test';
import assert from 'node:assert/strict';
import {SceneDissolve} from '../chonoi/web/render3d/scene-dissolve.js';

function fixture(){
  const pass=new SceneDissolve();
  const renderer={autoClear:true,target:{name:'original'},draws:[],
    getRenderTarget(){return this.target;},
    setRenderTarget(value){this.target=value;},
    render(mesh){this.draws.push({target:this.target,map:mesh.material.map,opacity:mesh.material.opacity,autoClear:this.autoClear});}
  };
  const readBuffer={texture:{image:{width:1920,height:1080}}};
  return {pass,renderer,readBuffer};
}

test('first-frame negative or invalid deltas never blend an uncaptured texture',()=>{
  for(const dt of [-.001,-100,undefined,NaN,Infinity,0,1/60]){
    const {pass,renderer,readBuffer}=fixture();
    try{
      pass.prepare(renderer,'gather',dt,false);
      assert.doesNotThrow(()=>pass.render(renderer,null,readBuffer));
      assert.equal(pass.elapsed,pass.duration);
      assert.equal(pass.still,undefined);
      assert.equal(renderer.draws.length,0);
      assert.equal(pass.last,readBuffer.texture);
    }finally{pass.dispose();}
  }
});

test('a camera cut captures the previous frame then blends and finishes normally',()=>{
  const {pass,renderer,readBuffer}=fixture();
  try{
    pass.prepare(renderer,'gather',0,false);
    pass.render(renderer,null,readBuffer);
    const prior=renderer.target;
    pass.prepare(renderer,'quan',.01,false);
    assert.equal(renderer.draws.length,1);
    assert.equal(renderer.draws[0].map,readBuffer.texture);
    assert.equal(renderer.target,prior);
    assert.equal(pass.still.width,1080);
    assert.equal(pass.still.height,608);
    pass.render(renderer,null,readBuffer);
    assert.equal(renderer.draws.length,2);
    assert.equal(renderer.draws[1].map,pass.still.texture);
    assert.ok(renderer.draws[1].opacity>0&&renderer.draws[1].opacity<1);
    assert.equal(renderer.draws[1].autoClear,false);
    assert.equal(renderer.autoClear,true);
    pass.prepare(renderer,'quan',10,false);
    pass.render(renderer,null,readBuffer);
    assert.equal(renderer.draws.length,2);
  }finally{pass.dispose();}
});

test('reset and reduced motion skip old-frame blends, even with negative delta',()=>{
  const {pass,renderer,readBuffer}=fixture();
  try{
    pass.render(renderer,null,readBuffer);
    pass.prepare(renderer,'quan',0,false);
    pass.render(renderer,null,readBuffer);
    const drawCount=renderer.draws.length;
    pass.prepare(renderer,'gather',-.005,true);
    pass.render(renderer,null,readBuffer);
    assert.equal(renderer.draws.length,drawCount);
    assert.equal(pass.elapsed,pass.duration);
    pass.reset();
    pass.render(renderer,null,readBuffer);
    assert.equal(renderer.draws.length,drawCount);
  }finally{pass.dispose();}
});

test('a failed GPU capture restores the caller render target',()=>{
  const {pass,renderer,readBuffer}=fixture();
  try{
    pass.render(renderer,null,readBuffer);
    const prior=renderer.target;
    renderer.render=()=>{throw new Error('GPU failure');};
    assert.throws(()=>pass.prepare(renderer,'quan',0,false),/GPU failure/);
    assert.equal(renderer.target,prior);
  }finally{pass.dispose();}
});

test('a failed blend restores renderer autoClear',()=>{
  const {pass,renderer,readBuffer}=fixture();
  try{
    pass.render(renderer,null,readBuffer);
    pass.prepare(renderer,'quan',0,false);
    renderer.render=()=>{throw new Error('GPU failure');};
    assert.throws(()=>pass.render(renderer,null,readBuffer),/GPU failure/);
    assert.equal(renderer.autoClear,true);
  }finally{pass.dispose();}
});
