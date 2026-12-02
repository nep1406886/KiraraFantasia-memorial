import * as loader from '../../../core/loader.js';
import * as actors from '../../../core/actor.js';
import { applyAuthoredMaterials, posedBounds } from '../../../core/model-presentation.js';
import { createEnemyMotion } from '../../../core/enemy-motion.js';
import { NativeVFX } from './native-vfx.js';
import { enemyActionFrame } from './enemy-presentation.js';

const WIDTH = 1440, HEIGHT = 810, WARM_BUDGET = 9, CACHE_LIMIT = 6;
const RETRY_DELAYS = [500, 1500];
const LEGACY_ENEMIES = { sprout: 10900, runner: 10000, moth: 10300, guard: 11600, mage: 10600, warden: 13600, eclipse: 8300 };

function isBody(node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (/^(Loc_[LR]|Weapon_)/.test(parent.name || '')) return false;
  }
  return true;
}

function modelId(entity) { return entity.modelId || LEGACY_ENEMIES[entity.kind]; }
function weaponMode(weapon) {
  if (!weapon || weapon === 'default') return 'default';
  if (typeof weapon === 'string') return weapon === 'none' ? 'none' : 'default';
  return weapon.resourceIds || { resourceIdL: weapon.resourceIdL, resourceIdR: weapon.resourceIdR };
}

/** A single transparent scene, composited between the world's sprites and effects. */
export class ModelStage {
  constructor(game) {
    this.game = game;
    this.records = new Map();
    this.cache = new Map();
    this.pending = new Map();
    this.failures = new WeakMap();
    this.retryTimers = new Map();
    this.queue = [];
    this.loading = 0;
    this.playerGeneration = 0;
    this.playerRecord = null;
    this.playerCharacter = null;
    this.disposed = false;
    this.error = '';
    this.revision = 0;
    this._ready = this.initialize();
  }

  async initialize() {
    try {
      const { THREE } = await loader.loadModules();
      if (this.disposed) return false;
      this.THREE = THREE;
      this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
      this.renderer.setSize(WIDTH, HEIGHT, false);
      this.renderer.setPixelRatio(1);
      this.renderer.setClearColor(0, 0);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.scene = new THREE.Scene();
      this.scene.add(new THREE.AmbientLight(0xffffff, 2));
      this.camera = new THREE.OrthographicCamera(0, WIDTH, 0, -HEIGHT, 1, 5000);
      this.camera.position.set(0, 0, 1000);
      this.camera.lookAt(0, 0, 0);
      this.nativeVFX = new NativeVFX(this);
      this.renderer.domElement.addEventListener('webglcontextlost', event => {
        event.preventDefault();
        this.error = '模型渲染暂不可用，已使用平面角色。';
        this.contextLost = true;
        this.invalidate();
      });
      this.renderer.domElement.addEventListener('webglcontextrestored', () => {
        if (this.disposed) return;
        this.contextLost = false;
        this.error = '';
        this.invalidate();
      });
      this.invalidate();
      return true;
    } catch (error) {
      this.error = error.message;
      return false;
    }
  }

  ready() { return this._ready; }
  invalidate() { this.revision++; }

  get status() {
    const failure = [...(this.desired || [])].map(entity => this.failures.get(entity)).find(Boolean);
    return { ready: !!this.renderer && !this.contextLost, loading: this.loading + Number(this.playerLoading || false), active: this.records.size + Number(!!this.playerRecord), cached: this.cache.size, error: this.error || failure?.message || '', playerReady: !!this.playerRecord };
  }

  preparePlayer(character, weapon) {
    const generation = ++this.playerGeneration;
    this.playerCharacter = character;
    this.playerLoading = true;
    if (this.playerRecord) this.destroyRecord(this.playerRecord);
    this.playerRecord = null;
    this.invalidate();
    // A rapid roster change replaces the queued request. At most one expensive
    // player parse runs at once; stale actors are disposed before mounting.
    this.playerTask = (this.playerTask || Promise.resolve()).then(async () => {
      try {
        for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
          if (this.disposed || generation !== this.playerGeneration) return false;
          if (await this.loadPlayer(character, weapon, generation)) return true;
          if (!this.renderer || this.contextLost || this.disposed || generation !== this.playerGeneration || attempt === RETRY_DELAYS.length) return false;
          await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS[attempt]));
        }
        return false;
      } finally {
        if (generation === this.playerGeneration) this.playerLoading = false;
      }
    });
    return this.playerTask;
  }

  async loadPlayer(character, weapon, generation) {
    if (!await this.ready() || this.disposed || generation !== this.playerGeneration) {
      return false;
    }
    let actor, record;
    try {
      actor = await actors.create({
        resourceId: character.resourceId, classId: character.classId || 0,
        headId: character.headId || 0, weapon: 'none',
        dedicatedWeapon: character.dedicatedWeapon,
      });
      if (this.disposed || generation !== this.playerGeneration) { actor.dispose(); return false; }
      await actor.equip(weaponMode(weapon));
      if (this.disposed || generation !== this.playerGeneration) { actor.dispose(); return false; }
      // The shared actor silently tolerates a failed default weapon download.
      // Treat an empty mount as a load failure here so the same retry can repair it.
      if (weaponMode(weapon) !== 'none' && !actor.weaponParts.length) throw new Error('武器模型未挂载');
      actor.play('idle', { fade: 0 });
      actor.update(0);
      record = this.makeRecord(actor.object, actor.mixer, actor.actionNames, 146, true, actor);
      record.characterId = character.id;
      this.playerRecord = record;
      this.invalidate();
      await this.nativeVFX.prepare(character);
      if (this.disposed || generation !== this.playerGeneration) return false;
      this.error = '';
      return true;
    } catch (error) {
      if (record) {
        if (this.playerRecord === record) this.playerRecord = null;
        this.destroyRecord(record);
        this.invalidate();
      } else actor?.dispose();
      if (generation === this.playerGeneration) this.error = `角色模型载入失败：${error.message}`;
      return false;
    }
  }

  makeRecord(root, mixer, names, height, player, actor = null, animations = []) {
    const THREE = this.THREE;
    applyAuthoredMaterials(root, THREE, Math.min(4, this.renderer.capabilities.getMaxAnisotropy()));
    // Bounds are computed once when the instance is created, never during a frame.
    const body = posedBounds(THREE, root, player ? isBody : undefined).clone();
    if (body.isEmpty()) throw new Error('模型没有可见的角色部件');
    const feet = player ? posedBounds(THREE, root, node => isBody(node) && /(^|_)(leg|foot)(_|$)/i.test(loader.resolveNodeName(node))).clone() : null;
    const scale = height / Math.max(.001, body.max.y - body.min.y);
    const group = new THREE.Group();
    const basis = new THREE.Group();
    basis.scale.setScalar(scale);
    basis.position.set(-(body.min.x + body.max.x) * .5 * scale, -(feet && !feet.isEmpty() ? feet.min.y : body.min.y) * scale, 0);
    basis.add(root);
    group.add(basis);
    this.scene.add(group);
    const roots = [], meshes = [], materials = new Map();
    root.traverse(node => {
      const name = loader.resolveNodeName(node);
      if (name.toLowerCase() === 'root') roots.push({ node, position: node.position.clone() });
      if (node.isMesh) {
        meshes.push({ node, order: node.userData.authoredRenderOrder || 0 });
        // Each loader parse owns its materials. Preserve authored face/depth/blend rules.
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
          if (material?.color && !material.userData.faceDecal && !materials.has(material)) materials.set(material, material.color.clone());
        }
      }
    });
    return { root, mixer, names, actor, animations, group, basis, roots, meshes, materials, scale, height, player, state: '', lastTime: -1, modelId: null, motion: null, presented: false };
  }

  async loadEnemy(entity, id) {
    const loaded = await loader.load(`model/enemy/model_en_${id}.muast`, { kind: 'enemy' });
    if (this.disposed) { loader.disposeObject(loaded.scene); return null; }
    const mixer = new this.THREE.AnimationMixer(loaded.scene);
    const idle = loaded.animations.find(clip => clip.name === 'idle') || loaded.animations[0];
    if (idle) mixer.clipAction(idle).play();
    mixer.update(0);
    try {
      const record = this.makeRecord(loaded.scene, mixer, loaded.animations.map(a => a.name), entity.height || (entity.boss ? 280 : 112), false, null, loaded.animations);
      record.modelId = id;
      try { record.motion = createEnemyMotion(this.THREE, loaded.scene, id, record.scale); } catch { /* Unsupported rigs retain their authored idle. */ }
      return record;
    } catch (error) {
      mixer.stopAllAction();
      loader.disposeObject(loaded.scene);
      throw error;
    }
  }

  schedule(entity) {
    const id = modelId(entity);
    if (!id || this.disposed || this.pending.has(entity) || this.records.has(entity)) return;
    const cached = this.cache.get(id);
    if (cached) {
      this.cache.delete(id);
      cached.group.visible = true;
      cached.state = '';
      cached.lastTime = -1;
      const height = entity.height || (entity.boss ? 280 : 112);
      cached.group.scale.setScalar(height / cached.height);
      this.records.set(entity, cached);
      this.failures.delete(entity);
      this.invalidate();
      return;
    }
    const failure = this.failures.get(entity);
    if (failure && (failure.attempts > RETRY_DELAYS.length || performance.now() < failure.retryAt)) return;
    const request = { entity, id };
    this.pending.set(entity, request);
    this.queue.push(request);
  }

  pump() {
    while (!this.disposed && this.loading < 2 && this.queue.length) {
      const request = this.queue.shift();
      if (!this.desired?.has(request.entity)) { this.pending.delete(request.entity); continue; }
      this.loading++;
      this.loadEnemy(request.entity, request.id).then(record => {
        if (!record) return;
        if (!this.disposed && this.desired?.has(request.entity)) {
          this.records.set(request.entity, record);
          this.failures.delete(request.entity);
          this.invalidate();
        }
        else this.release(record);
      }).catch(error => {
        if (this.disposed || !this.desired?.has(request.entity)) return;
        const attempts = (this.failures.get(request.entity)?.attempts || 0) + 1;
        const delay = RETRY_DELAYS[attempts - 1];
        const failure = { attempts, retryAt: performance.now() + (delay ?? Infinity), message: `敌人模型载入失败：${error.message}` };
        this.failures.set(request.entity, failure);
        if (delay !== undefined) {
          const timer = setTimeout(() => {
            this.retryTimers.delete(request.entity);
            if (this.disposed || !this.desired?.has(request.entity) || this.failures.get(request.entity) !== failure) return;
            failure.retryAt = 0;
            this.schedule(request.entity);
            this.pump();
          }, delay);
          this.retryTimers.set(request.entity, timer);
        }
      }).finally(() => {
        this.loading--;
        this.pending.delete(request.entity);
        this.pump();
      });
    }
  }

  release(record) {
    if (this.disposed || record.player) { this.destroyRecord(record); return; }
    record.motion?.restore();
    record.group.visible = false;
    record.presented = false;
    if (this.cache.has(record.modelId)) this.destroyRecord(this.cache.get(record.modelId));
    this.cache.delete(record.modelId);
    this.cache.set(record.modelId, record);
    while (this.cache.size > CACHE_LIMIT) {
      const key = this.cache.keys().next().value;
      this.destroyRecord(this.cache.get(key));
      this.cache.delete(key);
    }
  }

  selectAnimation(record, entity) {
    const guarding=record.player&&entity.character?.classId===3&&entity.charging&&entity.attackTime<=0;
    const state = entity.dashTime > 0 ? 'run' : guarding?'guard':record.player&&entity.charging?'charge':entity.anim || 'idle';
    const requested = record.player && state==='attack' ? entity.attackClip : entity.nativeClip;
    const native = ['attack', 'skill'].includes(state) && requested && record.names.includes(requested) ? requested : '';
    const repeatAttack = ['attack', 'skill', 'hit'].includes(state) && (entity.animTime || 0) + .015 < record.lastTime;
    record.lastTime = entity.animTime || 0;
    if (record.state === state && record.native === native && !repeatAttack) return;
    record.state = state;
    record.native = native;
    if(state==='guard'||state==='charge')record.guardPoseTime=0;
    // Dedicated cut-in clips animate the independent head rig in stage space.
    // Class skills are authored battle poses and keep body, head and weapon
    // together after stage root motion is locked to the collision position.
    const candidates = record.player
      ? { idle: ['idle'], run: ['battle_run', 'run', 'idle'], jump: ['battle_run', 'idle'], guard:['attack','idle'], charge:['class_skill_2','attack','idle'], attack: ['attack', 'class_skill_1'], hit: ['damage', 'idle'], skill: ['class_skill_3', 'class_skill_1', 'attack'] }
      : { idle: ['idle'], run: ['run', 'idle'], jump: ['idle'], attack: ['skill_0', 'attack', 'skill_1'], hit: ['damage', 'idle'], skill: ['skill_1', 'skill_0'] };
    const name = native || (candidates[state] || [state, 'idle']).find(value => record.names.includes(value)) || record.names[0];
    if (!name) return;
    const loop = ['idle', 'run', 'jump'].includes(state);
    const duration = loop ? 0 : (state==='guard'||state==='charge')?1:state === 'hit' ? .28 : record.player ? Math.max(.22, state==='attack'?entity.attackDuration||entity.attackTime||.5:entity.attackTime||.5) : Math.max(.3, entity.attackDuration || entity.aiAction?.windup || (entity.boss ? 1.05 : .7));
    if (record.actor) record.actor.play(name, { fade: .045, loop, duration });
    else {
      const clip = record.animations.find(a => a.name === name);
      record.mixer.stopAllAction();
      const action = record.mixer.clipAction(clip);
      action.reset().setLoop(loop ? this.THREE.LoopRepeat : this.THREE.LoopOnce, loop ? Infinity : 1);
      action.clampWhenFinished = !loop;
      action.setEffectiveTimeScale(duration ? clip.duration / duration : 1).play();
      record.enemyAction = action;
      record.enemyClipDuration = clip.duration;
    }
  }

  pose(record, entity, dt) {
    record.motion?.restore();
    this.selectAnimation(record, entity);
    // Hold the original attack's shield-ready preparation, before the thrust.
    // Advancing only this actor preserves pause and leaves shared clips intact.
    if(record.state==='guard'){dt=Math.min(dt,Math.max(0,.18-record.guardPoseTime));record.guardPoseTime+=dt;}
    if(record.state==='charge'){const target=.06+.20*entity.charge;dt=Math.min(dt,Math.max(0,target-record.guardPoseTime));record.guardPoseTime+=dt;}
    const actionFrame = record.player ? null : enemyActionFrame(entity);
    if (record.actor) record.actor.update(dt);
    else if (actionFrame !== null && record.enemyAction && record.state === 'attack') {
      // The simulation owns contact time. Seek this instance, never the shared clip.
      record.enemyAction.enabled = true;
      record.enemyAction.paused = false;
      record.enemyAction.time = actionFrame * record.enemyClipDuration;
      record.mixer.update(0);
    } else record.mixer.update(dt);
    // Retain head/hand offsets and bone pose; only world-travel root translation is fixed.
    for (const anchor of record.roots) anchor.node.position.copy(anchor.position);
    if (record.motion && record.state === 'run') record.motion.apply(dt * Math.min(1.4, Math.abs(entity.vx || 0) / Math.max(1, entity.speed || 1)));
    const ratio = (record.player ? 146 : entity.height || (entity.boss ? 280 : 112)) / record.height;
    const hit = Math.min(1, Math.max(0, (entity.flash || 0) / .12));
    const squash = this.game.settings?.reducedMotion || record.player ? 0 : hit * (entity.boss ? .012 : .035);
    record.group.scale.set((record.player ? -1 : 1) * (entity.facing || 1) * ratio * (1 + squash), ratio * (1 - squash), ratio);
    for (const [material, original] of record.materials) {
      material.color.copy(original);
      if (entity.slow > 0) { material.color.r *= .82; material.color.g *= .96; }
      if (entity.burn > 0) { material.color.g *= .88; material.color.b *= .82; }
      if (hit > 0) material.color.multiplyScalar(1 + hit * .65);
    }
    record.group.position.set(entity.x - (this.game.camera || 0), -entity.y + (this.game.cameraY || 0), 0);
    record.group.visible = !entity.submerged && (entity.hp > 0 || entity.flash > 0);
    const order = Math.round(entity.y * 10) + (record.player ? 30000 : 0);
    for (const mesh of record.meshes) mesh.node.renderOrder = order + mesh.order;
  }

  render(dt = 0) {
    if (!this.renderer || this.contextLost || this.disposed) return null;
    const game = this.game;
    const inView = (e, margin = 0) => {
      const x = e.x - (game.camera || 0), y = e.y - (game.cameraY || 0);
      const height = e.height || (e.boss ? 280 : 112), halfWidth = Math.max(e.radius || 0, height * .6);
      return x + halfWidth >= -margin && x - halfWidth <= WIDTH + margin && y >= -margin && y - height <= HEIGHT + margin;
    };
    const distance = e => (e.x - (game.player?.x || 0)) ** 2 + (e.y - (game.player?.y || 0)) ** 2;
    // Every on-screen enemy gets its own rig. The budget limits only off-screen
    // warmup, so dense rooms and enemies on other floors cannot hide combatants.
    const activeEnemies = [...(game.enemies || [])]
      .filter(e => (e.hp > 0 || e.flash > 0) && inView(e, 220))
      .sort((a, b) => Number(inView(b)) - Number(inView(a)) || Number(b.boss) - Number(a.boss) || distance(a) - distance(b))
      .filter((e, index) => inView(e) || index < WARM_BUDGET);
    this.desired = new Set(activeEnemies);
    for (const [entity, timer] of this.retryTimers) {
      if (!this.desired.has(entity)) { clearTimeout(timer); this.retryTimers.delete(entity); }
    }
    for (const [entity, record] of this.records) {
      if (!this.desired.has(entity)) { this.records.delete(entity); this.release(record); }
    }
    for (const entity of activeEnemies) this.schedule(entity);
    // Re-sort pending work with the camera; a newly visible enemy must not wait
    // behind a queue of models that have already left the current view.
    const priority = new Map(activeEnemies.map((entity, index) => [entity, index]));
    this.queue = this.queue.filter(request => {
      if (priority.has(request.entity)) return true;
      this.pending.delete(request.entity);
      return false;
    }).sort((a, b) => priority.get(a.entity) - priority.get(b.entity));
    this.pump();
    const step = game.mode === 'playing' && !(game.hitstop > 0) ? Math.min(.05, Math.max(0, dt)) : 0;
    for (const [entity, record] of this.records) this.pose(record, entity, step);
    if (this.playerRecord) {
      const player = game.player;
      const same = player?.character?.id === this.playerRecord.characterId;
      this.playerRecord.group.visible = !!same;
      if (same) this.pose(this.playerRecord, player, step);
    }
    this.nativeVFX?.update(step);
    this.renderer.render(this.scene, this.camera);
    for (const record of this.records.values()) record.presented = true;
    if (this.playerRecord) this.playerRecord.presented = true;
    return this.renderer.domElement;
  }

  has(entity) {
    if (!this.renderer || this.disposed || this.contextLost) return false;
    if (entity === this.game.player) return !!this.playerRecord?.presented && entity.character?.id === this.playerRecord.characterId;
    return !!this.records.get(entity)?.presented;
  }

  destroyRecord(record) {
    if (!record) return;
    record.group.removeFromParent();
    record.motion?.restore();
    if (record.actor) record.actor.dispose();
    else { record.mixer.stopAllAction(); record.mixer.uncacheRoot(record.root); loader.disposeObject(record.root); }
  }

  dispose() {
    this.disposed = true;
    this.playerGeneration++;
    this.queue.length = 0;
    for (const timer of this.retryTimers.values()) clearTimeout(timer);
    this.retryTimers.clear();
    this.desired = new Set();
    this.destroyRecord(this.playerRecord);
    this.playerRecord = null;
    for (const record of this.records.values()) this.destroyRecord(record);
    for (const record of this.cache.values()) this.destroyRecord(record);
    this.records.clear();
    this.cache.clear();
    this.nativeVFX?.dispose();
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
  }
}
