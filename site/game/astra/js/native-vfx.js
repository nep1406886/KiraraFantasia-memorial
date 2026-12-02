import { acquireNative, acquireEnemyAttack } from '../../../core/native-assets.js';
import { createPlayer } from '../../../core/uniqueskill.js';
import { createEmitters } from '../../../core/usparticle.js';

const ELEMENTS = ['fire', 'water', 'earth', 'wind', 'moon', 'sun'];
const CLASSES = ['fighter', 'magician', 'priest', 'knight', 'alchemist'];
const CAP = 20, CACHE = 14;

// Canvas uses downward Y; the native scene uses upward Y. Mirror the authored
// horizontal axis first, then rotate it onto the current simulation velocity.
export function projectilePose(event, authoredDirection = 1) {
  const dir=event.vx<0?-1:1;
  return {mirror:dir!==authoredDirection,turn:Math.atan2(-event.vy*dir,Math.abs(event.vx))||0};
}

// Spatial delivery is original to Astra; geometry, UV animation and emitters
// come from the shared original battle assets in site/asset.
export function nativeEffectFor(event, character = {}) {
  const element = ELEMENTS.includes(event.element)?event.element:ELEMENTS[character.elementId] || 'sun';
  const job = CLASSES[character.classId] || 'fighter';
  const impact = `ef_btl_dmg_all_${element}_00`;
  const type = event.type;
  if(type==='petalCut'&&!event.ultimate)return {key:`ef_btl_fighter_skill_01_${element}_01_00`,size:event.r*2,frame:30,endFrame:43,sampleFrame:34,duration:.28,centered:true,mirror:event.dir>0,turn:(event.variant===1?.55:-.4)*(event.dir||1)};
  if(type==='shieldSweep')return {key:`ef_btl_knight_skill_01_${element}_01_00`,size:event.r*2.2,frame:48,endFrame:67,sampleFrame:55,duration:.32,centered:true,mirror:event.dir>0};
  if(type==='starFall')return {key:`ef_btl_magician_skill_02_${element}_02_01`,size:180,frame:3,endFrame:18,sampleFrame:9,duration:event.maxLife,turn:Math.PI/2,centered:true,attachedLife:true};
  if(type==='starCollapse')return {key:impact,size:event.r*1.8,frame:3,duration:.5,centered:true};
  if(type==='bell'||type==='bloom')return {key:`ef_btl_priest_skill_01_${element}_00_01`,size:Math.min(420,event.r*(type==='bell'?1.1:1.6)),frame:3,endFrame:28,sampleFrame:13,duration:.45,centered:true};
  if(type==='choirCross')return {key:`ef_btl_priest_skill_02_${element}_02_01`,size:Math.min(400,event.r*1.5),frame:8,endFrame:27,sampleFrame:13,duration:.4,centered:true};
  if(type==='reactionBloom')return {key:`ef_btl_dmg_all_${element}_00`,size:event.r*1.7,frame:3,duration:.5,centered:true};
  if(event.ultimate||type==='ultimate'){
    if(character.classId===-1)return null;
    const cls=character.classId||0;
    const [frame,endFrame,sampleFrame,duration]=[[38,51,40,.4],[20,43,24,.5],[20,39,24,.5],[38,51,40,.4],[35,52,40,.5]][cls];
    return {key:`ef_btl_${job}_skill_02_${element}_02_00`,size:(event.r||250)*2,frame,endFrame,sampleFrame,duration,centered:true,mirror:[0,3].includes(cls)&&event.dir>0};
  }
  // Authored slash and lance point left. Mirror once for a right-facing attack;
  // use their visible strike window instead of stretching the full empty tail.
  if (type === 'slash') return { key: `ef_btl_fighter_attack_${element}_00`, size: event.r * 1.9, frame: 11, endFrame: 17, sampleFrame: 12, duration: .21, mirror: event.dir > 0, turn: event.variant === 3 ? (event.dir||1)*.65 : (event.variant===1?.16:-.12)*(event.dir||1) };
  if (type === 'thrust') return { key: `ef_btl_knight_attack_${element}_00`, size: event.r*2, frame: 11, endFrame:24, sampleFrame:16, duration:.24, mirror:event.dir>0,turn:event.variant===3?(event.dir||1)*.55:0 };
  if (type === 'prayer') return {key:'ef_btl_dmg_all_sun_00',size:event.r*1.5,frame:5,duration:.4};
  if (type === 'alchemy') return {key:`ef_btl_alchemist_attack_${element}_00`,size:event.r*1.8,frame:28,endFrame:38,sampleFrame:32,duration:.36};
  if (type === 'meteor') return {key:impact,size:event.r*2,frame:3,duration:.55};
  if (type === 'hit') return { key: event.crit ? impact : 'ef_btl_dmg_single_00', size: event.crit ? 150 : 80, frame: 1, duration: .34 };
  if (type === 'cast') return { key: `ef_btl_magician_attack_${element}_00`, size: event.r > 50 ? 140 : 70, duration: .3 };
  if (['nova', 'resonance', 'shatter', 'pillar'].includes(type)) return { key: impact, size: Math.min(440, event.r * 1.8), duration: .65 };
  // The native honeycomb's solid face is left of its trailing shards. Keep it
  // upright; mirror the right-facing guard, rather than rotating the 2D planes.
  if (type === 'guard') return {key:'ef_btl_barrier_00',size:event.r*2,frame:event.phase==='block'?20:12,endFrame:55,sampleFrame:20,duration:event.maxLife,mirror:event.dir>0,attached:true,sustain:event.phase==='hold'};
  if (['aegis', 'parry'].includes(type)) return { key: 'ef_btl_barrier_00', size: 190, sampleFrame:20, duration: .65 };
  if (type === 'heal') return { key: 'ef_btl_recover_00', size: Math.max(80,(event.r||100)*1.6), duration: .6 };
  if (type === 'break') return { key: 'ef_btl_stun_occur', size: 230, duration: .8 };
  if (type === 'death') return { key: 'ef_btl_common_dead', size: 180, duration: .6 };
  if (type === 'enemySlash') return { key: `ef_btl_dmg_enemy_attack_${event.attackKind || 'claw'}_01`, enemy: true, size: event.r * 1.7, mirror: event.dir < 0, duration: .4 };
  if (type === 'enemyImpact') return { key: `ef_btl_dmg_all_${event.element || 'earth'}_00`, size: Math.min(320, event.r * 1.8), duration: .55 };
  if (type === 'projectile') {
    if(event.visual==='flask'||event.visual==='snowflake')return null;
    if(event.visual==='blade')return {key:`ef_btl_fighter_attack_${element}_00`,size:event.r*4,frame:11,endFrame:17,sampleFrame:12,projectile:true,duration:.3,authoredDirection:-1,...projectilePose(event,-1)};
    if(event.visual==='lance')return {key:`ef_btl_knight_attack_${element}_00`,size:event.r*5,frame:12,endFrame:23,sampleFrame:16,projectile:true,duration:.3,authoredDirection:-1,...projectilePose(event,-1)};
    return { key: `ef_btl_magician_attack_${event.friendly ? element : 'moon'}_01`, size: event.r * 3.3, frame: 20, projectile: true, duration: .7, authoredDirection:1,...projectilePose(event) };
  }
  return null;
}

export class NativeVFX {
  constructor(stage) {
    this.stage = stage;
    this.T = stage.THREE;
    this.active = new Set();
    this.idle = [];
    this.seen = new WeakSet();
    this.errors = [];
    this.history = [];
    this.generation = 0;
    this.pending = 0;
    this.disposed = false;
  }

  get status() { return { active: this.active.size, cached: this.idle.length, pending: this.pending, played: this.history.length, errors: [...this.errors] }; }

  async make(spec) {
    const instance = await (spec.enemy ? acquireEnemyAttack(spec.key) : acquireNative('effects', spec.key));
    try {
      const T = this.T, root = instance.root, wrapper = new T.Group(), pivot = new T.Group();
      wrapper.add(pivot); pivot.add(root);
      root.traverse(node => {
        if (node.userData.msb?.billboard === 1) node.userData.msb.billboard = 0;
        if (!node.isMesh) return;
        node.frustumCulled = false;
        node.renderOrder = 900000000 + (node.renderOrder % 10000);
        for (const m of Array.isArray(node.material) ? node.material : [node.material]) {
          m.depthTest = false; m.depthWrite = false; m.toneMapped = false;
        }
      });
      const particles = createEmitters({ THREE: T, root });
      const timeline = createPlayer({ THREE: T, root, timeline: instance.timeline, audio: null,
        onEmitter: (name, enabled) => particles?.setActive(name, enabled) });
      // Measure an active authored pose, not an empty initial animation frame.
      const sample = spec.sampleFrame ?? spec.frame ?? Math.min(12, (instance.timeline.frames || 30) * .3);
      timeline.seek(sample); root.updateMatrixWorld(true);
      const bounds = new T.Box3().setFromObject(root), center = bounds.getCenter(new T.Vector3());
      const size = bounds.getSize(new T.Vector3());
      pivot.position.copy(center).multiplyScalar(-1);
      const extent = Math.max(size.x, size.y, .2);
      timeline.pause(); particles?.reset();
      return { key: spec.key, instance, wrapper, pivot, basePivot: pivot.position.clone(), timeline, particles, extent };
    } catch (error) { instance.dispose(); throw error; }
  }

  async prepare(character) {
    const token = this.generation;
    const primary=['slash','cast','prayer','thrust','alchemy'][character.classId||0];
    const special=['petalCut','starCollapse','bloom','shieldSweep','reactionBloom'][character.classId||0];
    const events = [{type:primary,r:95},{type:special,r:140},{type:'hit'},{type:'cast',r:40},{type:'projectile',friendly:true,r:12},{type:'ultimate'},{type:'resonance',r:150},{type:'enemySlash',r:100},{type:'aegis'},{type:'heal'}];
    if(character.classId===1)events.push({type:'starFall',r:80,maxLife:.5});
    if(character.classId===2)events.push({type:'choirCross',r:180});
    // Two workers bound GLTF decoding and particle allocation during loading.
    let next = 0;
    const work = async () => {
      while (next < events.length && !this.disposed && token === this.generation) {
        const spec = nativeEffectFor(events[next++], character);
        if (this.idle.some(r => r.key === spec.key)) continue;
        try {
          const resource = await this.make(spec);
          if (this.disposed || token !== this.generation) this.destroy(resource);
          else this.cache(resource);
        } catch (error) { this.fail(spec.key, error); }
      }
    };
    await Promise.all([work(), work()]);
  }

  fail(key, error) {
    const message = `${key}: ${error.message}`;
    if (!this.errors.includes(message)) this.errors.push(message);
    if (this.errors.length > 12) this.errors.shift();
  }

  emit(event, spec) {
    if (!spec || this.disposed || this.active.size >= CAP || this.seen.has(event)) return;
    const at = this.idle.findIndex(r => r.key === spec.key);
    if (at < 0 && this.pending >= 2) return;
    this.seen.add(event);
    const record = { event, spec, age: 0, token: this.generation, resource: null };
    this.active.add(record);
    const mount = resource => {
      // A slow load never replays an old impact in the next room or after expiry.
      if (this.disposed || record.token !== this.generation || event.life <= 0 || !this.active.has(record)) {
        if (this.disposed) this.destroy(resource); else this.cache(resource);
        this.active.delete(record); return;
      }
      record.resource = resource;
      const {wrapper,timeline,particles,extent} = resource;
      resource.pivot.position.copy(resource.basePivot);
      particles?.reset(); timeline.restart(); timeline.seek(spec.frame || 0); timeline.play();
      wrapper.scale.setScalar(spec.size / extent);
      wrapper.scale.x *= spec.mirror ? -1 : 1;
      wrapper.rotation.set(0,0,spec.turn || 0);
      this.stage.scene.add(wrapper);
      event.nativeReady = true;
      this.place(record);
      this.history.push(spec.key); if (this.history.length > 120) this.history.shift();
    };
    if (at >= 0) mount(this.idle.splice(at,1)[0]);
    else {
      this.pending++;
      this.make(spec).then(mount).catch(error => { this.fail(spec.key,error); this.active.delete(record); }).finally(()=>this.pending--);
    }
  }

  place(record) {
    const {event,resource} = record, g = this.stage.game;
    if(record.spec.attached)resource.wrapper.scale.x=Math.abs(resource.wrapper.scale.x)*(event.dir>0?-1:1);
    if(record.spec.projectile){
      const pose=projectilePose(event,record.spec.authoredDirection);
      resource.wrapper.scale.x=Math.abs(resource.wrapper.scale.x)*(pose.mirror?-1:1);
      resource.wrapper.rotation.z=pose.turn;
    }
    // Projectile art must stay on its contact core even when its authored
    // local animation travels. Recenter at 30 Hz, with the same bounded pool.
    if ((record.spec.projectile||record.spec.centered) && (record.nextCenter || 0) <= record.age) {
      resource.wrapper.updateMatrixWorld(true);
      resource.pivot.position.set(0,0,0);
      resource.wrapper.updateMatrixWorld(true);
      const center=new this.T.Box3().setFromObject(resource.instance.root).getCenter(new this.T.Vector3());
      resource.wrapper.worldToLocal(center);
      resource.pivot.position.copy(center).multiplyScalar(-1);
      record.nextCenter=record.age+1/30;
    }
    resource.wrapper.position.set(event.x - g.camera, -event.y + g.cameraY, 20);
  }

  update(dt) {
    const g = this.stage.game;
    if (this.room !== g.currentRoom) { this.clear(); this.room = g.currentRoom; }
    for (const event of g.effects || []) {
      if (event.life <= 0 || Math.abs(event.x - g.camera - 720) > 1000) continue;
      const spec = nativeEffectFor(event, g.player?.character);
      if (spec) this.emit(event,spec);
    }
    for (const event of g.projectiles || []) {
      if (event.life <= 0 || event.cosmetic || Math.abs(event.x-g.camera-720)>900) continue;
      this.emit(event,nativeEffectFor({...event,type:'projectile'},g.player?.character));
    }
    for (const record of this.active) {
      const r = record.resource;
      if (!r) continue;
      const {event,spec} = record;
      record.age += dt;
      const ended=spec.projectile?event.life<=0||!g.projectiles.includes(event):spec.sustain?event.life<=0||!g.effects.includes(event):record.age>=spec.duration||((spec.attached||spec.attachedLife)&&event.life<=0);
      if (ended) { this.retire(record); continue; }
      if(spec.sustain){
        const frame=12+Math.min(1,event.charge||0)*18;
        if(record.heldFrame!==frame){r.timeline.seek(frame);r.timeline.pause();record.heldFrame=frame;}
        this.place(record);continue;
      }
      const authored = r.instance.timeline;
      const lastFrame=spec.endFrame??authored.frames-1;
      const rate = Math.max(.1, ((lastFrame-(spec.frame||0))/(authored.fps||30)) / spec.duration);
      r.timeline.update(dt * rate);
      r.particles?.update(dt);
      if (spec.projectile && (r.timeline.finished || record.age>=(record.nextLoop||spec.duration))) { r.particles?.reset(); r.timeline.seek(spec.frame); r.timeline.play();record.nextLoop=record.age+spec.duration; }
      this.place(record);
    }
  }

  cache(resource) {
    resource.wrapper.removeFromParent(); resource.timeline.pause(); resource.particles?.reset();
    this.idle.push(resource);
    while (this.idle.length > CACHE) this.destroy(this.idle.shift());
  }
  retire(record) { this.active.delete(record); if (record.resource) this.cache(record.resource); }
  clear() { this.generation++; for (const record of this.active) this.retire(record); this.seen = new WeakSet(); }
  destroy(r) { r.wrapper.removeFromParent(); r.timeline.pause(); r.particles?.dispose(); r.instance.dispose(); }
  dispose() { this.disposed = true; this.clear(); this.idle.forEach(r=>this.destroy(r)); this.idle.length=0; }
}
