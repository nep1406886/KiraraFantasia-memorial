import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
globalThis.window={location:{protocol:'http:'}};
const {NativeVFX,nativeEffectFor,projectilePose}=await import('../js/native-vfx.js');
const index=JSON.parse(readFileSync(new URL('../../../asset/rl/native/index.json',import.meta.url)));
const enemy=JSON.parse(readFileSync(new URL('../../../asset/rl/native/enemy-attacks.json',import.meta.url)));

test('all six elements and five jobs map to real original effect scenes and timelines',()=>{
  for(let classId=0;classId<5;classId++)for(let elementId=0;elementId<6;elementId++){
    for(const type of ['slash','thrust','prayer','alchemy','meteor','hit','cast','ultimate','nova','resonance','aegis','parry','guard','break','heal','death','enemySlash','enemyImpact','projectile','petalCut','shieldSweep','starFall','starCollapse','bell','bloom','choirCross','reactionBloom']){
      const spec=nativeEffectFor({type,r:100,dir:1,friendly:true,maxLife:.34},{classId,elementId});
      const entry=(spec.enemy?enemy:index).effects[spec.key];assert.ok(entry,spec.key);
      assert.ok(existsSync(new URL('../../../'+entry.file,import.meta.url)));
      assert.ok(existsSync(new URL('../../../'+entry.timeline,import.meta.url)));
    }
  }
});

test('sustained shield reuses its resource across turns, respects pause, and retires on release',()=>{
  const {fx}=harness(),event={type:'guard',phase:'hold',r:76,life:.2,maxLife:.2,dir:1,charge:.5,x:650,y:500};
  const g=fx.stage.game;Object.assign(g,{effects:[event],projectiles:[],camera:40,cameraY:100,currentRoom:{}});fx.room=g.currentRoom;fx.seen.add(event);
  let seeks=[],paused=0;const pos=[];
  const resource={wrapper:{scale:{x:2},position:{set(...v){pos.splice(0,3,...v);}}},timeline:{seek:f=>seeks.push(f),pause:()=>paused++}};
  const record={event,spec:nativeEffectFor(event),age:0,resource};fx.active.add(record);
  for(let i=0;i<120;i++)fx.update(1/60);
  assert.equal(fx.active.size,1);assert.equal(resource.wrapper.scale.x,-2);assert.deepEqual(pos,[610,-400,20]);
  assert.equal(seeks.length,1,'unchanged charge does not resample all native materials each frame');
  event.dir=-1;event.x=850;event.charge=1;const age=record.age;fx.update(0);
  assert.equal(record.age,age);assert.equal(resource.wrapper.scale.x,2);assert.deepEqual(pos,[810,-400,20]);assert.equal(seeks.at(-1),30);assert.ok(paused>0);
  event.life=0;g.effects=[];fx.update(.01);assert.equal(fx.active.size,0);assert.equal(fx.idle.length,1);
});

test('directional and generic barriers share calibration but generic buffs remain unoriented',()=>{
  const hold=nativeEffectFor({type:'guard',phase:'hold',r:76,dir:1,maxLife:.2});
  const buff=nativeEffectFor({type:'aegis'});
  assert.equal(hold.key,buff.key);assert.equal(hold.sampleFrame,buff.sampleFrame);
  assert.equal(hold.sustain,true);assert.equal(buff.sustain,undefined);assert.equal(buff.mirror,undefined);
});

function harness(){
  const fx=new NativeVFX({THREE:{},game:{}});let released=0;
  fx.destroy=()=>released++;
  fx.cache=r=>fx.idle.push(r);
  return {fx,released:()=>released};
}
test('a load completed after changing rooms is cached and never mounted as an old hit',async()=>{
  const {fx}=harness();let resolve;
  fx.make=()=>new Promise(done=>resolve=done);
  const event={type:'hit',life:1};fx.emit(event,nativeEffectFor(event));fx.clear();
  resolve({key:'hit'});await new Promise(done=>setImmediate(done));
  assert.equal(fx.active.size,0);assert.equal(fx.idle.length,1);assert.equal(event.nativeReady,undefined);
});
test('pending decode is bounded and late completion after disposal releases ownership',async()=>{
  const {fx,released}=harness(),pending=[];
  fx.make=()=>new Promise(done=>pending.push(done));
  for(let i=0;i<30;i++)fx.emit({type:'hit',life:1},nativeEffectFor({type:'hit'}));
  assert.equal(fx.pending,2);assert.equal(fx.active.size,2);
  fx.dispose();pending.forEach(done=>done({key:'hit'}));await new Promise(done=>setImmediate(done));
  assert.equal(released(),2);assert.equal(fx.active.size,0);assert.equal(fx.pending,0);
});

test('native projectile axes match all velocity quadrants and can reverse after reflection',()=>{
  for(const authored of [-1,1])for(const [vx,vy] of [[700,0],[-700,0],[700,-340],[-700,-340],[700,240],[-700,240],[0,-400],[0,400]]){
    const {mirror,turn}=projectilePose({vx,vy},authored);
    const x=authored*(mirror?-1:1)*Math.cos(turn),y=authored*(mirror?-1:1)*Math.sin(turn),speed=Math.hypot(vx,vy);
    assert.ok(Math.abs(x-vx/speed)<1e-8);assert.ok(Math.abs(y+vy/speed)<1e-8);
  }
});
test('live homing and returning projectile transforms update even with a pooled resource',()=>{
  const {fx}=harness();fx.stage.game={camera:0,cameraY:0};
  const event={x:700,y:400,vx:600,vy:-300};
  const resource={wrapper:{scale:{x:2},rotation:{z:0},position:{set(){}}}};
  const record={event,resource,spec:{projectile:true,authoredDirection:-1},age:0,nextCenter:10};
  fx.place(record);assert.equal(resource.wrapper.scale.x,-2);assert.ok(resource.wrapper.rotation.z>0);
  event.vx=-600;event.vy=300;fx.place(record);assert.equal(resource.wrapper.scale.x,2);assert.ok(resource.wrapper.rotation.z>0);
  event.vy=-300;fx.place(record);assert.ok(resource.wrapper.rotation.z<0);
});
