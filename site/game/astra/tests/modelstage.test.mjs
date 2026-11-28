import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { location: { protocol: 'http:' } };
const { ModelStage } = await import('../js/modelstage.js');
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const enemy = id => ({ id, modelId: 10000 + id, x: 400, y: 650, hp: 50, height: 112, anim: 'idle' });
const record = id => ({ modelId: id, group: { visible: true, scale: { setScalar() {} } }, height: 112, presented: false });

class BudgetStage extends ModelStage {
  async initialize() {
    this.loads = [];
    this.destroyed = [];
    this.renderer = { render() {}, dispose() {}, forceContextLoss() {}, domElement: {} };
    return true;
  }
  loadEnemy(entity, id) { return new Promise((resolve, reject) => this.loads.push({ entity, id, resolve, reject })); }
  destroyRecord(value) { if (value) this.destroyed.push(value); }
  pose() {}
}

test('Dense visible groups retain every model while parse concurrency remains bounded', async () => {
  const game = { mode: 'playing', camera: 0, enemies: Array.from({ length: 20 }, (_, i) => enemy(i)) };
  const stage = new BudgetStage(game);
  stage.render(.016);
  assert.equal(stage.desired.size, 20);
  assert.equal(stage.loading, 2);
  assert.equal(stage.queue.length, 18);
  const first = stage.loads[0];
  first.resolve(record(first.id));
  await flush();
  assert.equal(stage.loading, 2);
  assert.equal(stage.records.size, 1);
  assert.equal(stage.loads.length, 3);
  stage.dispose();
  stage.loads.slice(1).forEach(job => job.resolve(record(job.id)));
  await flush();
  assert.equal(stage.records.size, 0);
  assert.equal(stage.loading, 0);
});

test('Leaving the room before a load finishes cannot mount a stale enemy', async () => {
  const entity = enemy(1);
  const game = { mode: 'playing', enemies: [entity] };
  const stage = new BudgetStage(game);
  stage.render(.016);
  game.enemies = [];
  stage.render(.016);
  stage.loads[0].resolve(record(entity.modelId));
  await flush();
  assert.equal(stage.records.size, 0);
  assert.equal(stage.cache.size, 1);
  assert.equal(stage.has(entity), false);
  assert.equal([...stage.cache.values()][0].group.visible, false);
  stage.dispose();
});

test('Idle enemy pool keeps at most six unique rigs and disposes evicted instances', () => {
  const stage = new BudgetStage({ enemies: [] });
  for (let i = 0; i < 12; i++) stage.release(record(i));
  assert.equal(stage.cache.size, 6);
  assert.equal(stage.destroyed.length, 6);
  stage.release(record(11));
  assert.equal(stage.cache.size, 6);
  assert.equal(stage.destroyed.length, 7);
  stage.dispose();
  assert.equal(stage.cache.size, 0);
  assert.equal(stage.destroyed.length, 13);
});

test('Context loss sends all entities back to the canvas fallback', () => {
  const entity = enemy(1);
  const stage = new BudgetStage({ enemies: [entity] });
  stage.records.set(entity, record(1));
  stage.render(0);
  assert.equal(stage.has(entity), true);
  stage.contextLost = true;
  assert.equal(stage.has(entity), false);
  assert.equal(stage.render(.016), null);
  assert.equal(stage.status.ready, false);
  stage.dispose();
});

test('Vertical culling and bounded warmup give visible enemies priority over other floors', () => {
  const offscreen = Array.from({ length: 14 }, (_, i) => ({ ...enemy(i), x: -160, y: 600 }));
  const below = { ...enemy(20), x: 500, y: 1800, boss: true };
  const visible = { ...enemy(21), x: 1300, y: 600 };
  const stage = new BudgetStage({ camera: 0, cameraY: 0, player: { x: 500, y: 650 }, enemies: [...offscreen, below, visible] });
  stage.render(0);
  assert.equal(stage.desired.size, 9);
  assert.equal(stage.loads[0].entity, visible);
  assert.equal(stage.desired.has(below), false);
  assert.equal(stage.desired.has(visible), true);
  stage.dispose();
});

test('Camera movement reprioritizes queued models without exceeding two active parses', async () => {
  const old = Array.from({ length: 9 }, (_, i) => ({ ...enemy(i), x: 100 + i * 70 }));
  const next = { ...enemy(30), x: 3700 };
  const game = { enemies: [...old, next], camera: 0 };
  const stage = new BudgetStage(game);
  stage.render(0);
  game.camera = 3000;
  stage.render(0);
  assert.deepEqual(stage.queue.map(job => job.entity), [next]);
  stage.loads[0].resolve(record(stage.loads[0].id));
  await flush();
  assert.equal(stage.loads[2].entity, next);
  assert.equal(stage.loading, 2);
  assert.equal(stage.records.size, 0);
  stage.dispose();
  stage.loads.slice(1).forEach(job => job.resolve(record(job.id)));
  await flush();
});

test('Asynchronous arrivals request a repaint and only replace the fallback after rendering', async () => {
  const entity = enemy(1), stage = new BudgetStage({ mode: 'paused', enemies: [entity] });
  stage.render(0);
  const revision = stage.revision;
  stage.loads[0].resolve(record(entity.modelId));
  await flush();
  assert.ok(stage.revision > revision);
  assert.equal(stage.has(entity), false);
  stage.render(0);
  assert.equal(stage.has(entity), true);
  stage.game.enemies = [];
  stage.render(0);
  assert.equal(stage.cache.get(entity.modelId).presented, false);
  stage.dispose();
});

test('A transient failure retries while paused and clears the failure after success', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const entity = enemy(1), stage = new BudgetStage({ mode: 'paused', enemies: [entity] });
  stage.render(0);
  stage.loads[0].reject(new Error('temporary transfer failure'));
  await flush();
  assert.match(stage.status.error, /temporary transfer failure/);
  t.mock.timers.tick(499);
  assert.equal(stage.loads.length, 1);
  t.mock.timers.tick(1);
  assert.equal(stage.loads.length, 2);
  stage.loads[1].resolve(record(entity.modelId));
  await flush();
  stage.render(0);
  assert.equal(stage.has(entity), true);
  assert.equal(stage.status.error, '');
  assert.equal(stage.retryTimers.size, 0);
  stage.dispose();
});

test('Persistent failures stop after three attempts and never flood the loader', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const stage = new BudgetStage({ enemies: [enemy(1)] });
  stage.render(0);
  for (const [index, delay] of [500, 1500, 60000].entries()) {
    stage.loads[index].reject(new Error('missing asset'));
    await flush();
    t.mock.timers.tick(delay);
  }
  for (let i = 0; i < 100; i++) stage.render(0);
  assert.equal(stage.loads.length, 3);
  assert.equal(stage.loading, 0);
  assert.equal(stage.retryTimers.size, 0);
  stage.dispose();
});

test('Leaving a room cancels its retry timer and a disposed stage cannot restart work', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const game = { enemies: [enemy(1)] }, stage = new BudgetStage(game);
  stage.render(0);
  stage.loads[0].reject(new Error('temporary failure'));
  await flush();
  game.enemies = [];
  stage.render(0);
  assert.equal(stage.retryTimers.size, 0);
  t.mock.timers.tick(1000);
  assert.equal(stage.loads.length, 1);
  game.enemies = [enemy(2)];
  stage.render(0);
  stage.loads[1].reject(new Error('temporary failure'));
  await flush();
  stage.dispose();
  t.mock.timers.tick(1000);
  assert.equal(stage.loads.length, 2);
  assert.equal(stage.retryTimers.size, 0);
});

test('Player preparation retries a temporary failure without leaving the loading state early', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const stage = new BudgetStage({ enemies: [] });
  let calls = 0;
  stage.loadPlayer = async () => ++calls > 1;
  const task = stage.preparePlayer({ id: 'traveler' });
  await flush();
  assert.equal(calls, 1);
  assert.equal(stage.playerLoading, true);
  t.mock.timers.tick(500);
  assert.equal(await task, true);
  assert.equal(calls, 2);
  assert.equal(stage.playerLoading, false);
  stage.dispose();
});

test('A newer roster selection supersedes an older player retry', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const stage = new BudgetStage({ enemies: [] }), loaded = [];
  stage.loadPlayer = async character => { loaded.push(character.id); return character.id === 'new'; };
  const old = stage.preparePlayer({ id: 'old' });
  await flush();
  const latest = stage.preparePlayer({ id: 'new' });
  t.mock.timers.tick(500);
  assert.equal(await old, false);
  assert.equal(await latest, true);
  assert.deepEqual(loaded, ['old', 'new']);
  assert.equal(stage.playerLoading, false);
  stage.dispose();
});

test('Battle ultimate uses a coherent class pose instead of a split-rig cut-in', () => {
  const stage = new BudgetStage({ enemies: [] });
  let played;
  const actor = { play(name, options) { played = { name, options }; } };
  const value = { player: true, actor, names: ['idle', 'skill', 'chara_skill_1', 'class_skill_3'], state: 'idle', lastTime: 0 };
  stage.selectAnimation(value, { anim: 'skill', animTime: 0, attackTime: 1.2 });
  assert.equal(played.name, 'class_skill_3');
  assert.equal(played.options.duration, 1.2);
  assert.equal(played.options.loop, false);
  stage.dispose();
});

test('knight guard holds the authored preparation, then releases to the skill animation',()=>{
  const stage=new BudgetStage({settings:{},camera:0,cameraY:0,enemies:[]});
  const plays=[];let time=0;
  const rec={player:true,actor:{play(name,options){plays.push({name,options});},update(dt){time+=dt;}},names:['idle','attack','class_skill_2'],state:'',lastTime:0,roots:[],materials:[],meshes:[],height:146,group:{scale:{set(){}},position:{set(){}}}};
  const entity={character:{classId:3},charging:true,attackTime:0,anim:'idle',animTime:0,x:700,y:700,hp:100};
  for(let i=0;i<60;i++)ModelStage.prototype.pose.call(stage,rec,entity,1/60);
  assert.equal(rec.state,'guard');assert.equal(plays.length,1);assert.equal(plays[0].name,'attack');assert.ok(Math.abs(time-.18)<1e-9);
  Object.assign(entity,{charging:false,anim:'attack',attackTime:.38,attackDuration:.38,attackClip:'class_skill_2'});
  ModelStage.prototype.pose.call(stage,rec,entity,.02);
  assert.equal(rec.state,'attack');assert.equal(plays.at(-1).name,'class_skill_2');assert.ok(time>.18);
  stage.dispose();
});

test('enemy mixer seeks an instance action from combat phases and does not advance during pause',()=>{
  const stage=new BudgetStage({settings:{},camera:0,cameraY:0,enemies:[]});
  stage.THREE={LoopRepeat:1,LoopOnce:2};const updates=[];
  const action={time:0,reset(){return this;},setLoop(){return this;},setEffectiveTimeScale(){return this;},play(){return this;}};
  const rec={player:false,names:['idle','skill_0','damage'],animations:[{name:'skill_0',duration:2},{name:'idle',duration:1},{name:'damage',duration:.5}],mixer:{stopAllAction(){},clipAction(){return action;},update(dt){updates.push(dt);}},state:'',lastTime:0,roots:[],materials:[],meshes:[],height:112,group:{scale:{set(){}},position:{set(){}}}};
  const e={role:'lancer',x:700,y:650,hp:100,state:'windup',anim:'attack',nativeClip:'skill_0',aiAction:{windup:.6},timer:.3};
  ModelStage.prototype.pose.call(stage,rec,e,.016);assert.ok(Math.abs(action.time-.42)<1e-9);assert.equal(updates.at(-1),0);
  const time=action.time;for(let i=0;i<60;i++)ModelStage.prototype.pose.call(stage,rec,e,0);assert.equal(action.time,time);assert.equal(e.timer,.3);
  e.state='active';e.timer=.24;e.activeDuration=.24;ModelStage.prototype.pose.call(stage,rec,e,.016);assert.ok(Math.abs(action.time-.84)<1e-9);
  e.state='recover';e.recoveryAction=e.aiAction;e.aiAction=null;e.recoveryDuration=.6;e.timer=.3;ModelStage.prototype.pose.call(stage,rec,e,.016);assert.ok(action.time>1.28);assert.equal(rec.state,'attack');
  e.stun=.1;e.anim='hit';ModelStage.prototype.pose.call(stage,rec,e,.016);assert.equal(rec.state,'hit');assert.equal(updates.at(-1),.016);
  stage.dispose();
});
