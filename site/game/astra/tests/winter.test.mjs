import test from 'node:test';
import assert from 'node:assert/strict';
import {departureWinter,frostTarget,winterSkill,stepWinterBoss} from '../js/winter.js';

test('only an original-series castle departure draws the 15% guest roll',()=>{
  const original={titleId:22},never=()=>assert.fail('unexpected draw');
  assert.equal(departureWinter(original,null,()=>.149999),'bound');
  assert.equal(departureWinter(original,null,()=>.15),undefined);
  assert.equal(departureWinter({titleId:1},null,never),undefined);
  assert.equal(departureWinter(original,'strings',never),undefined);
});

test('the committed blossom hits precisely the preview footprint and spends its seals once',()=>{
  for(const dir of [-1,1])for(const charge of [.03,1]){
    const p={x:104,y:630,facing:dir,charge,charging:true,job:{snow:3}};
    const g={player:p,currentRoom:{width:1600},mods:{},pendingAttacks:[],effect(){}};
    const target=frostTarget(g);winterSkill(g);
    const [hit]=g.pendingAttacks;
    assert.deepEqual({x:hit.x,y:hit.y,r:hit.r},target);
    assert.equal(p.job.snow,0);assert.equal(p.charging,false);assert.ok(hit.time>0);
  }
});

test('the low-HP mirror frames an actual safe gap and commits before contact',()=>{
  const g={player:{x:700,y:650},threats:[]};
  const e={id:1,hp:200,maxHp:680,x:900,y:650,damage:15,pattern:2,cd:0,state:'idle'};
  stepWinterBoss(g,e,1/60);
  assert.equal(e.phase,2);assert.equal(g.threats.length,2);
  for(const t of g.threats){assert.ok(t.delay>.7);assert.ok(Math.abs(g.player.x-t.x)>t.w/2+18);}
  const centers=g.threats.map(t=>t.x);g.player.x+=90;stepWinterBoss(g,e,.1);
  assert.deepEqual(g.threats.map(t=>t.x),centers);
});
