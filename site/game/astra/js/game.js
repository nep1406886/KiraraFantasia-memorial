import {CHARACTERS,BOONS,activeSynergies,canEquip} from './data.js';
import {createRecital, enterAct, advanceRecital, perform, recordNote, LYRE} from './recital.js';
import {stepLyre, severLyre} from './recital-boss.js';
import {ENEMY_TYPES,BOSS_TYPES} from './enemy-data.js';
import {updateEnemy,updateBoss,mitigateEnemyHit,applyEnemyImpact} from './enemy-ai.js';
import {WORLD_ROOMS,START_ROOM,getRoom,createExploration,enterRoomState,doorStatus,unlockBoss,migrateExploration} from './world.js';
import {surveyRoom} from './atlas.js';
import {WINTER_ROOM,WINTER_ID,WINTER_BOSS,departureWinter,isBound,winterForm,winterPrimary,winterSkill,winterUltimate,stepWinterBoss} from './winter.js';
import {VISITORS,ARMORIES,weaponFinds} from './field-finds.js';
import {initialForm,nextForm,EVOLUTION_BOONS} from './card-progression.js';
import {migrateChambers} from './room-craft.js';
import {RUN_KEY,CHECKPOINT_KEY,isJourney,savedTraveler,saveWinterDecision} from './journey-backup.js';
import {clamp,lerp,seeded,damageValue,landOnPlatforms,distance,saveFooting,resumePosition} from './math.js';
import {primaryAttack,classSkill,classUltimate,resolveAttack,burstFlask,stepFields,guardEffect,stepGuard,gainShield,chargeRate} from './class-combat.js';
import {relicValue, hazardPhase, applyUpdraft} from './encounters.js';
import {resetClassState,stepClassState,onClassHit,onGuard} from './class-state.js';

const MARK_COLORS={blade:'#ffbd79',star:'#83dcd6',flow:'#e8a8b8'};
const SAVE_KEY='asterism.v1';
export class Game {
  constructor(input,sound,rollForGuest=Math.random){
    this.rollForGuest=rollForGuest;
    this.input=input;this.sound=sound;this.mode='title';this.player=null;this.rooms=WORLD_ROOMS;this.roomIndex=0;this.currentRoom=getRoom(START_ROOM);this.enemies=[];this.threats=[];this.projectiles=[];this.effects=[];this.particles=[];this.floaters=[];this.pickups=[];this.boons=[];this.mods={};this.camera=0;this.cameraY=0;this.clock=0;this.shake=0;this.hitstop=0;this.flash=0;this.best={score:0,wins:0};this.settings={volume:.45,reducedMotion:false};this.exploration=createExploration();this.startGeneration=0;
    try{const s=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');if(s){this.best={...this.best,...s.best};this.settings={...this.settings,...s.settings};}}catch{}
    this.sound.setVolume(this.settings.volume);this.stats={kills:0,damage:0,maxCombo:0,time:0,score:0};this.seed=0;this.uid=0;
  }
  save(){try{localStorage.setItem(SAVE_KEY,JSON.stringify({best:this.best,settings:this.settings}));}catch{}}
  setVolume(n){this.settings.volume=clamp(Number(n),0,1);this.sound.setVolume(this.settings.volume);this.save();}
  setReducedMotion(v){this.settings.reducedMotion=!!v;this.save();}
  synergy(id){return activeSynergies(this.boons).some(s=>s.id===id);}
  orbitPose(){const wide=this.synergy('crimson-tide'),speed=wide?4.5:3;return {x:this.player.x+Math.cos(this.clock*speed)*(wide?112:80),y:this.player.y-60+Math.sin(this.clock*speed)*(wide?60:45)};}
  energyGain(base){return base*(1+(this.mods.energyGain||0)+(this.weapon?.profile?.energy||0));}
  async start(characterId='kirara',hard=false,weapon=null,part=null,{restoring=false,winterState}={}){
    const generation=++this.startGeneration;
    const requested=typeof characterId==='object'?characterId:(this.catalog?.characters||CHARACTERS).find(x=>x.id===characterId)||CHARACTERS[0];
    const card=restoring?requested:initialForm(this.catalog,requested);
    if(!card)return false;
    const winter=restoring?winterState:departureWinter(card,part,this.rollForGuest);
    const c=isBound(winter)?winterForm(card):card;
    if(!restoring || !canEquip(c,weapon))weapon=null;
    this.sound.unlock();this.input.clear();
    if(this.stage&&c.resourceId){
      this.mode='loading';this.ui.loading?.('正在准备旅人和武器模型');
      const ready=await this.stage.preparePlayer(c,weapon);
      if(generation!==this.startGeneration)return false;
      if(!ready)this.ui.toast('模型载入失败，使用角色图像继续','可返回图鉴重新选择，或检查浏览器图形加速');
    }
    this.recital=part?createRecital(part):null;
    this.hard=hard;this.seed=Date.now()>>>0;this.random=seeded(this.seed);this.characterId=card.id;this.weapon=weapon;
    this.player={id:0,kind:'player',x:170,y:650,vx:0,vy:0,facing:1,hp:c.hp,maxHp:c.hp,character:c,energy:0,shield:0,combo:0,comboTimer:0,chain:0,chainTimer:0,attackCd:0,dashCd:0,skillCd:0,dashTime:0,invuln:0,charge:0,charging:false,jumps:0,grounded:true,coyote:.1,jumpBuffer:0,marks:{blade:0,star:0,flow:0},anim:'idle',animTime:0,attackTime:0,plunging:false,perfect:false};
    this.boons=[];this.mods={};this.stats={kills:0,damage:0,maxCombo:0,time:0,score:0};this.hitCount=0;this.risk=false;this.exploration=createExploration();this.roomIndex=0;
    if(winter)this.exploration.winter=winter;
    if(this.recital)enterAct(this);else if(!restoring){this.loadRoom(START_ROOM);this.saveRun(true);
      if(isBound(winter))this.ui.toast('雪落在了别人的影子里','你化身为暗黒冬将軍。前往沉炉长阶，找回原旅人。');}
    return true;
  }
  restart(){return this.start(this.characterId||'kirara',this.hard,null,this.recital?.part);}
  toTitle(page){this.startGeneration++;if(this.player&&this.player.hp>0&&['playing','paused','map'].includes(this.mode))this.saveRun();this.recital=null;this.mode='title';this.input.clear();this.sound.pause(true);this.ui.title(page);}
  pause(){if(this.mode!=='playing')return;this.saveRun();this.mode='paused';this.input.clear();this.sound.pause(true);this.ui.pause();}
  resume(){if(!['paused','map'].includes(this.mode))return;this.mode='playing';this.player.bufferedPrimary=null;this.input.clear();this.sound.pause(false);this.ui.hideOverlay();}
  toggleMap(){if(this.recital)return;if(this.mode==='map'){this.resume();return;}if(this.mode!=='playing')return;this.mode='map';this.input.clear();this.sound.pause(true);this.ui.map();}
  rememberRoom(){
    const state=this.exploration.rooms[this.currentRoom.id];if(!state||!this.player)return;
    state.relics=(this.relics||[]).map(r=>r.collected);
    state.spawnCount=this.currentRoom.spawns.length;
    state.enemies=this.enemies.filter(e=>e.hp>0&&e.spawnKey).map(e=>({spawnKey:e.spawnKey,kind:e.kind,boss:e.boss,x:e.x,y:e.y,baseY:e.baseY,hp:e.hp,maxHp:e.maxHp}));
  }
  loadRoom(id=this.rooms[this.roomIndex]?.id||START_ROOM,arrival=null,arena=null,walk=null){
    let template=arena||getRoom(id);if(!template)return false;
    if(id===WINTER_ROOM && this.exploration.winter==='bound')template={...template,boss:WINTER_ID,spawns:[]};
    // Moving platforms and encounter state belong to this visit, never to shared map data.
    this.currentRoom={...template,sceneryTemplate:template,platforms:template.platforms.map(p=>({...p,baseX:p.x,baseY:p.y}))};
    this.roomIndex=this.rooms.findIndex(r=>r.id===id);const state=arena?{cleared:false,relics:[],defeated:[]}:enterRoomState(this.exploration,id);this.roomState=state;
    const shots=walk?this.projectiles.filter(shot=>shot.friendly):[];
    const attacks=walk?this.pendingAttacks:[];
    if(walk){
      for(const attack of [...shots,...attacks]){
        attack.x-=walk.dx;attack.y-=walk.dy;
        if(Number.isFinite(attack.originX))attack.originX-=walk.dx;
      }
    }
    this.mode='playing';this.enemies=[];this.projectiles=shots;this.threats=[];this.effects=[];this.particles=[];this.floaters=[];this.pickups=[];this.pendingAttacks=attacks;this.combatFields=[];
    this.relics=this.currentRoom.platforms.filter(p=>!p.moving&&!p.walkway).map((p,i)=>({x:p.x+p.w/2,y:p.y-48,collected:!!state.relics?.[i],phase:i*2}));
    this.relicReward=relicValue(this.currentRoom);this.nextEnemyCommitAt=this.clock;
    this.roomClear=state.cleared;this.clearTimer=0;this.roomTime=0;this.hitstop=0;this.shake=0;this.flash=0;this.interaction=null;this.risk=!!template.risk;
    const entry=arrival==='lamp'?template.rest:template.doors.find(d=>d.id===arrival);const x=entry?.x??170,y=entry?.y??template.ground;
    if(walk){
      this.player.x-=walk.dx;this.player.y-=walk.dy;
      this.camera-=walk.dx;this.cameraY-=walk.dy;
      if(this.player.dropTime>0)this.player.dropY-=walk.dy;
      // Planted stars belong to their floor; carried charges belong to the player.
      if(this.player.job)this.player.job.stars=[];
    }else{
      Object.assign(this.player,{x,y,vx:0,vy:0,jumps:0,grounded:true,invuln:1.4,dashTime:0,dashFollow:0,counterTime:0,windTime:0,guardCounter:0,guardAge:0,guardReady:true,plunging:false,charging:false,charge:0,attackCd:0,attackTime:0,skillCd:0,dashCd:0,anim:'idle',animTime:0,shield:Math.max(this.player.shield,this.mods.shield||0),marks:{blade:0,star:0,flow:0}});
      this.cinematic=null;this.impactZoom=0;this.player.dropTime=0;this.player.bufferedPrimary=null;this.player.attackClip='attack';this.player.attackFacing=this.player.facing;
      resetClassState(this);
      this.camera=clamp(x-500,0,template.width-1440);this.cameraY=clamp(y-560,0,template.height-810);
      this.input.clear();this.ui.hideOverlay();this.sound.pause(false);
    }
    this.sound.music(template.boss&&!state.cleared?'boss_'+template.boss:template.biome);
    const addSpawn=(s,i)=>{
      const e=this.spawnEnemy(s.kind,s.x,s.y);e.spawnKey=String(i);
      if(template.seal?.guardians.includes(e.spawnKey)){e.hp*=1.35;e.maxHp=e.hp;e.damage=Math.round(e.damage*1.1);}
      return e;
    };
    if(!state.cleared){
      if(state.enemies){
        for(const saved of state.enemies){const e=saved.boss?this.spawnBoss(saved.kind):this.spawnEnemy(saved.kind,saved.x,saved.y);Object.assign(e,saved);if(e.flying)e.baseY=saved.baseY??saved.y;}
        const knownCount=Number.isInteger(state.spawnCount)?state.spawnCount:template.legacySpawnCount;
        template.spawns.forEach((s,i)=>{if(i<knownCount||state.defeated.includes(String(i))||this.enemies.some(e=>e.spawnKey===String(i)))return;addSpawn(s,i);});
      }
      else if(template.boss){const e=this.spawnBoss(template.boss);e.spawnKey='boss';}
      else template.spawns.forEach((s,i)=>{if(state.defeated.includes(String(i)))return;addSpawn(s,i);});
    }
    state.spawnCount=template.spawns.length;
    this.surveyTimer=0;surveyRoom(state,this.currentRoom,this.camera,this.cameraY);this.findInteraction();return true;
  }
  spawnEnemy(kind,x,y){
    const def=ENEMY_TYPES[kind]||ENEMY_TYPES.sprout;const tier={forest:0,ruins:1,water:1,astral:2}[this.currentRoom.biome]||0;const factor=(1+tier*.17)*(this.risk?1.15:1)*(this.hard?1.3:1);
    const e={...def,id:++this.uid,kind,x:x??Math.min(this.currentRoom.width-200,this.player.x+480+this.random()*620),y:y??this.currentRoom.ground,vx:0,vy:0,hp:def.hp*factor,maxHp:def.hp*factor,damage:Math.round(def.damage*(1+tier*.12)*(this.hard?1.15:1)),radius:def.radius||30,facing:-1,cd:.45+this.random()*.55,state:'idle',timer:0,anim:'idle',animTime:0,flash:0,stun:0,slow:0,burn:0,burnTick:0,grounded:true,boss:false};
    if(def.flying){e.y-=135;e.baseY=e.y;}this.enemies.push(e);this.effect('spawn',e.x,e.y-35,65,e.color,.7);return e;
  }
  spawnBoss(kind){
    const def=kind===WINTER_ID?WINTER_BOSS:kind==='lyre'?LYRE:BOSS_TYPES[kind]||BOSS_TYPES.warden,hp=def.hp*(this.hard?1.3:1);
    const e={...def,id:++this.uid,kind,boss:true,x:Math.min(this.currentRoom.width-360,1190),y:this.currentRoom.ground,vx:0,vy:0,hp,maxHp:hp,facing:-1,phase:1,stagger:0,broken:0,cd:2,state:'idle',timer:0,pattern:0,flash:0,stun:0,slow:0,burn:0,burnTick:0,anim:'idle',animTime:0,grounded:true};this.enemies.push(e);return e;
  }
  effect(type,x,y,r=100,color='#ffe7b0',life=.4,extra={}){this.effects.push({type,x,y,r,color,life,maxLife:life,...extra});}
  burst(x,y,color,n=14,speed=220){for(let i=0;i<n;i++){let a=this.random()*Math.PI*2,v=speed*(.3+this.random()*.7);this.particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-30,color,life:.3+this.random()*.5,maxLife:.8,size:2+this.random()*4});}if(this.particles.length>350)this.particles.splice(0,this.particles.length-350);}
  text(text,x,y,color='#fff4d0',big=false){this.floaters.push({text,x,y,color,big,life:big?1.1:.7,maxLife:big?1.1:.7});}
  impact(power=1){this.hitstop=Math.max(this.hitstop,Math.min(.075,.025*power));this.shake=Math.max(this.shake,Math.min(12,3*power));this.impactZoom=Math.max(this.impactZoom||0,Math.min(.018,power*.006));}
  addMark(mark){
    const p=this.player;if(!Object.hasOwn(p.marks,mark))return;p.marks[mark]=5;
    if(!Object.values(p.marks).every(v=>v>0))return;
    p.marks={blade:0,star:0,flow:0};p.energy=clamp(p.energy+this.energyGain(20),0,100);
    const trait=p.character.elementTrait?.id,radius=trait==='sun'?295:245;
    if(trait==='sun')p.hp=Math.min(p.maxHp,p.hp+5);
    if(trait==='wind'){p.dashCd=0;p.windTime=3;}
    if(this.mods.shieldPulse){gainShield(p,this.mods.shieldPulse);this.effect('aegis',p.x,p.y-60,100,'#a0e9dd',.6);}
    this.effect('resonance',p.x,p.y-55,radius,'#a4efe2',.7);this.burst(p.x,p.y-55,'#d5fff1',30,430);
    this.text('三重连奏',p.x,p.y-150,'#b6fff0',true);this.sound.play('resonance');this.impact(2);
    this.areaHit(p.x,p.y-50,radius,(48+(this.mods.shieldPulse||0))*(1+(this.mods.resonance||0)),'resonance',0,true);
    if(this.synergy('tempest-chain'))for(const e of [...this.enemies])if(e.hp>0){this.effect('bolt',p.x,p.y-55,0,'#b7ddff',.35,{tx:e.x,ty:e.y-65});this.damageEnemy(e,32,'resonance',0,true);}
  }
  damageEnemy(e,base,method='blade',direction=1,secondary=false,fixed=false,attack={}){
    if(e.hp<=0)return false;const p=this.player,trait=p.character.elementTrait?.id;
    const counter=!secondary&&!fixed&&!attack.periodic&&p.counterTime>0;
    const elemental=['star','ultimate','resonance'].includes(method),procScale=attack.procScale??1;
    const crit=!fixed&&(counter||this.random()<.07+(this.mods.crit||0)+(this.weapon?.profile?.crit||0)+(trait==='moon'&&elemental?.08:0));
    const bonus=method==='blade'?(this.mods.meleeDamage||0):method==='star'?(this.mods.spellDamage||0):method==='ultimate'?(this.mods.ultPower||0):method==='flow'?(this.mods.dashStrike||0):0;
    let amount=fixed?Math.max(1,Math.round(base)):damageValue(base*(1+bonus)*(this.weapon?.profile?.damage||1),this.mods,{air:attack.airborne??!p.grounded,low:e.hp/e.maxHp<.3,crit,broken:e.broken>0});
    const armorMethod=method==='flow'&&this.exploration.flags.break?'plunge':method==='ultimate'||method==='blade'&&[1,2,4].includes(p.character.classId)?'star':method;
    if(!fixed&&e.exposed>0)amount=Math.round(amount*1.15);
    amount=mitigateEnemyHit(this,e,amount,armorMethod,direction);if(amount<=0)return false;
    if(counter)p.counterTime=0;
    if(armorMethod==='plunge'&&method==='flow'&&!fixed){amount=Math.round(amount*1.35);this.effect('ring',e.x,e.y-55,65,'#bcd9ff',.25);}
    e.hp-=amount;e.flash=.12;
    if(this.recital){
      if(attack.recitalStrike&&e.kind==='lyre')severLyre(this,e);
      if(!fixed&&method!=='burn'&&(!secondary||method==='resonance')&&!attack.recitalStrike)recordNote(this,method);
    }
    if(!e.boss){applyEnemyImpact(this,e,amount,method,direction,secondary||attack.periodic,counter);}else if(!e.broken){e.stagger+=amount*.55*((e.staggerWardUntil||0)>this.clock?.22:1)*(1+(this.mods.staggerGain||0)+(p.character.classId===3?.2:0))*(attack.stagger||1)*(counter?2:1)*(trait==='earth'&&elemental?1.25:1);if(e.stagger>=e.maxStagger){e.broken=2.4;e.staggerWardUntil=this.clock+5.6;e.stagger=0;e.state='idle';e.cd=3.4;for(const t of this.threats)if(t.sourceId===e.id&&t.delay>0)t.life=0;if(this.mods.staggerGain&&method!=='ultimate')p.energy=Math.min(100,p.energy+15);this.text('星核破绽',e.x,e.y-240,'#ffe0a5',true);this.effect('break',e.x,e.y-100,180,'#ffe0a5',.6);this.sound.play('break');this.impact(3);}}
    if(attack.recitalStrike&&!attack.accented){
      attack.accented=true;
      this.impact(secondary?1.15:2.1);
      this.sound.play('recitalDownbeat',secondary ? .45 : .76);
      this.effect('tuning',e.x,e.y-(e.boss?85:42),secondary?36:55,attack.color,.24);
    }
    if(!secondary&&!fixed){
      onClassHit(this,e,attack);
      if(attack.snowSeal && !attack.sealGranted){attack.sealGranted=true;p.job.snow=Math.min(3,(p.job.snow||0)+1);}
    }
    this.stats.damage+=amount;this.stats.score+=Math.round(amount*.5);this.text(String(amount)+(crit?'!':''),e.x+(this.random()-.5)*30,e.y-(e.boss?160:75),crit?'#ffe69e':'#fff8e6',crit);
    this.effect('hit',e.x,e.y-(e.boss?125:65),crit?68:40,MARK_COLORS[method]||'#e7f5c6',crit?.28:.18,{dir:direction,crit});this.burst(e.x,e.y-45,MARK_COLORS[method]||'#e7f5c6',crit?10:4,160);this.sound.play(crit?'crit':'hit',crit?1.1:.7,p.chain);this.impact(crit?1.5:.7);
    if(!fixed&&method!=='burn'){
      const alchemy=p.character.classId===4?1.25:1;
      if(this.mods.burn||elemental&&trait==='fire'){e.burn=3;e.burnDamage=Math.min(30,(e.burnDamage||0)+(this.mods.burn||2)*p.character.damage*alchemy*procScale);}
      if(this.mods.frost||elemental&&trait==='water')e.slow=2;
      if(elemental&&trait==='water'&&method!=='ultimate')p.energy=Math.min(100,p.energy+.5*procScale);
      if(elemental&&trait==='earth')gainShield(p,procScale,20);
    }
    if(!secondary){
      p.combo++;p.comboTimer=3.5;this.stats.maxCombo=Math.max(this.stats.maxCombo,p.combo);if(method!=='ultimate')p.energy=clamp(p.energy+this.energyGain((method==='star'?3:2)*procScale),0,100);this.hitCount++;
      if(this.mods.leech)p.hp=Math.min(p.maxHp,p.hp+amount*this.mods.leech);
      if(this.mods.chain){const near=this.enemies.find(n=>n!==e&&n.hp>0&&Math.abs(n.x-e.x)<250);if(near){this.effect('bolt',e.x,e.y-50,0,'#9fe8ef',.22,{tx:near.x,ty:near.y-50});this.damageEnemy(near,amount*this.mods.chain,method,direction,true,true);}}
      if(this.mods.echo&&this.hitCount%(this.synergy('gale-echo')?4:5)===0){this.damageEnemy(e,amount*this.mods.echo,method,direction,true,true);this.effect('ring',e.x,e.y-50,75,'#eab6de',.35);if(!e.boss&&this.synergy('gale-echo'))e.vx=direction*320;}
      if(e.burn>0&&e.slow>0&&this.synergy('thermal-shatter')){this.damageEnemy(e,amount*.25,method,direction,true,true);this.effect('shatter',e.x,e.y-60,80,'#ffb5c0',.4);}
    }
    if(e.hp<=0&&!e.dead){e.dead=true;this.stats.kills++;this.stats.score+=e.score||100;this.burst(e.x,e.y-40,e.color,e.boss?60:22,e.boss?420:200);this.effect('death',e.x,e.y-45,e.boss?240:70,e.color,.6);this.sound.play('death');if(e.boss){this.impact(4);this.flash=.3;}p.hp=Math.min(p.maxHp,p.hp+(this.mods.healOnKill||0));for(let i=0;i<(e.boss?12:3);i++)this.pickups.push({x:e.x+(this.random()-.5)*65,y:e.y-35-this.random()*35,vx:(this.random()-.5)*180,vy:-180-this.random()*120,life:12});}
    if(e.dead&&e.spawnKey&&!this.roomState.defeated.includes(e.spawnKey))this.roomState.defeated.push(e.spawnKey);
    if(e.dead)for(const t of this.threats)if(t.sourceId===e.id&&t.delay>0)t.life=0;
    if(e.dead&&e.boss){for(const n of this.enemies)if(n.supportBossId===e.id){n.hp=0;n.flash=.2;}if(!this.recital){const unlock=unlockBoss(this.exploration,e.kind);if(unlock?.newlyUnlocked)this.ui.toast(unlock.title,unlock.description);}}
    return true;
  }
  areaHit(x,y,r,damage,method,dir=1,secondary=false){let hit=false;for(const e of [...this.enemies])if(e.hp>0&&Math.hypot(e.x-x,e.y-(e.boss?85:35)-y)<r+e.radius){hit=this.damageEnemy(e,damage,method,dir,secondary)||hit;}return hit;}
  slash(kind='normal'){if(this.player.character.id===WINTER_ID)winterPrimary(this,kind);else primaryAttack(this,kind);}
  castSpell(){if(this.player.character.id===WINTER_ID)winterSkill(this);else classSkill(this);}
  breakImpact(e,damage,dir){applyEnemyImpact(this,e,damage,'blade',dir,false,true);}
  dash(){const p=this.player;if(p.dashCd>0)return;p.dashCd=.85;p.dashTime=.22;p.dashFollow=.7;p.invuln=.25;p.perfect=false;p.dashHits=new Set();if(p.charging)p.spellCanceled=true;p.charging=false;p.charge=0;p.vy=0;p.attackCd=0;this.sound.play('dash');this.effect('dash',p.x,p.y-50,130,'#b5dbe9',.28,{dir:p.facing});if(this.synergy('comet-volley'))for(const dy of [-24,24])this.projectiles.push({x:p.x,y:p.y-60+dy,vx:p.facing*650,vy:0,r:12,life:1.8,damage:18*p.character.damage,method:'star',color:'#b3eee5',friendly:true,pierce:1,homing:true,hit:new Set()});}
  hurt(amount,x){const p=this.player;if(this.mode!=='playing'||p.hp<=0)return;
    if(p.dashTime>.06&&!p.perfect){p.perfect=true;p.energy=clamp(p.energy+12,0,100);p.dashCd=.15;if(this.synergy('dawn-counter'))p.counterTime=3;this.addMark('flow');this.text('完美闪身',p.x,p.y-135,'#f9c6dc',true);this.sound.play('parry');this.impact(2);this.effect('parry',p.x,p.y-50,100,'#ffd1e7',.45);if(this.mods.dodgeNova)this.areaHit(p.x,p.y-45,190,this.mods.dodgeNova,'flow',p.facing,true);return;}
    if(p.invuln>0)return;
    const guarding=p.character.classId===3&&p.charging&&(x-p.x)*p.facing>0;
    if(guarding){
      const precise=p.guardReady&&(p.guardAge||0)<=.22;
      amount*=precise?.1:.38;guardEffect(this,'block');this.sound.play('parry',.55);
      onGuard(this,precise);
      if(precise){p.guardReady=false;p.guardCounter=3;this.text('精准格挡 · J 反击 / K 冲锋',p.x,p.y-130,'#8ac8c6',true);}
    }
    p.bufferedPrimary=null;
    const block=Math.min(p.shield,amount);p.shield-=block;p.hp-=amount-block;p.invuln=.8;p.flash=.16;p.vx=(p.x<x?-1:1)*(guarding?60:260);p.vy=guarding?0:-170;p.combo=0;p.comboTimer=0;if(!guarding){if(p.charging)p.spellCanceled=true;p.charging=false;p.charge=0;}this.shake=guarding?3:9;this.flash=.14;this.sound.play('hurt');this.text('-'+Math.round(amount-block),p.x,p.y-105,'#ffb0a3',true);if(p.hp<=0){p.hp=0;this.finish(false);}
  }
  ultimate(){const p=this.player;if(p.energy<100)return;p.energy=this.mods.ultPower?20:0;if(p.charging)p.spellCanceled=true;p.charging=false;p.charge=0;p.guardAge=0;p.invuln=1.7;p.anim='skill';p.animTime=0;p.attackFacing=p.facing;p.attackTime=1.1;p.attackCd=1.1;p.skillCd=Math.max(p.skillCd,1.1);this.flash=.18;this.impact(3);this.cinematic={life:1.1,maxLife:1.1};this.sound.play('ultimate');this.sound.playCharacterVoice?.(p.character.resourceId);if(p.character.id===WINTER_ID)winterUltimate(this);else classUltimate(this);this.projectiles=this.projectiles.filter(s=>s.friendly);if(this.synergy('finale-aria')){p.dashCd=0;p.skillCd=0;const targets=this.enemies.filter(e=>e.hp>0).sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x)).slice(0,3);for(let i=0;i<3;i++){const target=targets[i%Math.max(1,targets.length)],x=target?.x??p.x+p.facing*(180+i*160),y=target?.y??p.y;this.effect('pillar',x,y,65,'#ead0ff',.7);this.areaHit(x,y-80,105,35*p.character.damage,'ultimate',p.facing,true);}}}
  update(dt){
    this.clock+=dt;
    if(this.input.tap('pause')){if(this.mode==='playing')this.pause();else if(this.mode==='paused'||this.mode==='map')this.resume();}
    if(this.input.tap('map'))this.toggleMap();
    if(this.mode!=='playing'){this.input.end();return;}
    if(this.hitstop>0){this.hitstop-=dt;return;}
    this.stats.time+=dt;this.roomTime+=dt;const p=this.player;this.shake=Math.max(0,this.shake-dt*35);this.flash=Math.max(0,this.flash-dt);this.impactZoom=Math.max(0,(this.impactZoom||0)-dt*.075);if(this.cinematic)this.cinematic.life=Math.max(0,this.cinematic.life-dt);this.movePlatforms(dt);this.playerStep(dt);
    for(const a of this.pendingAttacks){a.time-=dt;if(a.time<=0&&!a.done){a.done=true;resolveAttack(this,a);}}
    this.pendingAttacks=this.pendingAttacks.filter(a=>!a.done);
    stepFields(this,dt);
    for(const e of this.enemies){if(e.hp>0)this.enemyStep(e,dt);else e.flash=Math.max(0,e.flash-dt);if(this.mode!=='playing'){this.input.end();return;}}
    this.threatStep(dt);if(this.mode!=='playing'){this.input.end();return;}
    this.projectileStep(dt);if(this.mode!=='playing'){this.input.end();return;}this.fxStep(dt);
    this.enemies=this.enemies.filter(e=>e.hp>0||e.flash>0);
    this.terrainStep(dt);if(this.mode!=='playing'){this.input.end();return;}
    if(this.recital){advanceRecital(this,dt);if(this.mode!=='playing'){this.input.end();return;}}
    else if(!this.enemies.some(e=>e.hp>0)&&!this.roomClear)this.clearRoom();
    if(this.mode!=='playing'){this.input.end();return;}
    if(this.roomClear){this.clearTimer+=dt;if(this.currentRoom.boss==='eclipse'&&this.clearTimer>2.5){this.finish(true);this.input.end();return;}}
    if(!this.crossRoad()){
      this.findInteraction();if(this.input.tap('interact'))this.interact();
    }
    const boss=this.enemies.find(e=>e.boss&&e.hp>0);
    const focus=boss?clamp((p.x+boss.x)*.5-720,p.x-1160,p.x-220):p.x-500;
    let left=0,right=this.currentRoom.width-1440;
    for(const d of this.currentRoom.doors){
      if(!this.canWalk(d))continue;
      if(d.walk.side<0)left=d.walk.edge-720;else right=d.walk.edge-500;
    }
    this.camera=lerp(this.camera,clamp(focus,left,right),1-Math.exp(-dt*6));this.cameraY=lerp(this.cameraY,clamp(p.y-550,0,this.currentRoom.height-810),1-Math.exp(-dt*5));
    this.surveyTimer=(this.surveyTimer||0)-dt;if(this.surveyTimer<=0){surveyRoom(this.roomState,this.currentRoom,this.camera,this.cameraY);this.surveyTimer=.25;}this.input.end();
  }
  playerStep(dt){
    stepClassState(this,dt);
    const p=this.player,i=this.input;for(const k of ['attackCd','dashCd','skillCd','invuln','chainTimer','comboTimer','attackTime'])p[k]=Math.max(0,p[k]-dt);for(const k of Object.keys(p.marks))p.marks[k]=Math.max(0,p.marks[k]-dt);if(!p.comboTimer)p.combo=0;
    for(const key of ['dashFollow','counterTime','windTime','guardCounter','flash'])p[key]=Math.max(0,(p[key]||0)-dt);
    p.animTime+=dt;const jumpPressed=i.tap('jump');if(jumpPressed)p.jumpBuffer=.13;else p.jumpBuffer=Math.max(0,p.jumpBuffer-dt);p.coyote=p.grounded?.1:Math.max(0,p.coyote-dt);
    p.dropTime=Math.max(0,(p.dropTime||0)-dt);
    if(((i.has('down')&&jumpPressed)||i.tap('drop'))&&p.grounded&&p.y<this.currentRoom.ground-4){
      p.dropY=p.y;p.dropTime=.24;p.y+=8;p.vy=90;p.grounded=false;p.coyote=0;p.jumpBuffer=0;p.jumps=1;
    }
    // Keep a short, directional tap made just before recovery ends. Held input still repeats.
    const primaryKind=()=>i.has('down')&&!p.grounded?'plunge':i.has('up')?'launcher':'normal';
    if(i.tap('attack'))p.bufferedPrimary={kind:primaryKind(),left:.12};
    else if(p.bufferedPrimary&&(p.bufferedPrimary.left-=dt)<=0)p.bufferedPrimary=null;
    const move=Number(i.has('right'))-Number(i.has('left'));if(move&&p.attackTime<=0)p.facing=move;
    if(!i.has('spell')||i.tap('spell'))p.spellCanceled=false;
    if(this.recital&&i.tap('perform'))perform(this);
    if(i.tap('dash'))this.dash();if(i.tap('ultimate'))this.ultimate();
    if(p.dashTime>0){p.dashTime-=dt;p.vx=p.facing*1040;p.vy=0;this.effect('afterimage',p.x,p.y,0,'#f5b6ce',.18,{facing:p.facing,key:p.character.id});for(const e of this.enemies)if(e.hp>0&&!p.dashHits.has(e.id)&&distance(p,e)<e.radius+65){p.dashHits.add(e.id);this.damageEnemy(e,(14+(this.mods.dashDamage||0))*p.character.damage,'flow',p.facing);this.addMark('flow');}}
    else{
      p.vx=lerp(p.vx,move*p.character.speed*(p.charging?.65:1)*(p.windTime>0?1.12:1),1-Math.exp(-dt*(p.grounded?18:10)));p.vy+=1800*dt;
      if(p.jumpBuffer>0&&(p.coyote>0||p.jumps<(this.exploration.flags.wind?3:2))){p.vy=p.jumps>0?-620:-700;p.jumps++;p.grounded=false;p.coyote=0;p.jumpBuffer=0;p.plunging=false;this.sound.play('jump',.7);this.effect('ring',p.x,p.y,40,'#e7e5bd',.3);}
      if(!p.spellCanceled&&(i.has('spell')||i.tap('spell'))&&p.skillCd<=0&&(p.charging||p.attackCd<=0)){
        if(!p.charging){p.guardAge=0;p.guardReady=true;}
        p.charging=true;p.guardAge+=dt;const previous=p.charge;p.charge=Math.min(1,p.charge+dt*chargeRate(this));
        if(previous<1&&p.charge>=1)this.sound.play('chargeReady');
      }
      if(p.attackCd<=0&&(p.bufferedPrimary||i.has('attack'))&&p.character.classId===3&&p.guardCounter>0){p.bufferedPrimary=null;this.slash();}
      else if(p.attackCd<=0&&(p.bufferedPrimary||i.has('attack'))&&!p.charging&&!(i.has('spell')&&p.skillCd<=0)){
        const kind=p.bufferedPrimary?.kind??primaryKind();p.bufferedPrimary=null;
        this.slash(kind==='plunge'&&p.grounded?'normal':kind);
      }
      if((i.up('spell')||(!i.has('spell')&&p.charging))&&p.charging)this.castSpell();
    }
    const oldY=p.y;p.x=clamp(p.x+p.vx*dt,32,this.currentRoom.width-40);p.y+=p.vy*dt;const wasGround=p.grounded;
    landOnPlatforms(p,oldY,p.dropTime>0?this.currentRoom.platforms.filter(s=>s.y>p.dropY+2):this.currentRoom.platforms,this.currentRoom.ground||650,dt);
    if(p.grounded){p.jumps=0;if(!wasGround){this.effect('dust',p.x,p.y,50,'#e5dbc1',.3);this.sound.play('land',.65);if(p.plunging){p.plunging=false;const meteor=this.synergy('starfall-meteor'),radius=meteor?285:170;this.effect(meteor?'resonance':'nova',p.x,p.y,radius,'#ffe3b3',.55);this.sound.play('heavy');this.impact(2);if(this.areaHit(p.x,p.y-30,radius,45*p.character.damage*(1+(this.mods.plungeDamage||0)),'plunge',p.facing))this.addMark('blade');if(this.mods.plungeDamage)this.addMark('star');if(meteor)this.addMark('flow');}}}
    if(p.attackTime<=0)p.anim=!p.grounded?'jump':Math.abs(p.vx)>50?'run':'idle';
    if(this.mods.orbit){this.orbitCd=Math.max(0,(this.orbitCd||0)-dt);if(!this.orbitCd){const orb=this.orbitPose();for(const e of this.enemies)if(e.hp>0&&Math.hypot(e.x-orb.x,e.y-45-orb.y)<e.radius+22){this.damageEnemy(e,this.mods.orbit,'star',p.facing);this.addMark('star');if(this.synergy('crimson-tide')){p.hp=Math.min(p.maxHp,p.hp+1);p.energy=Math.min(100,p.energy+2);}this.orbitCd=.55;break;}}}
  }
  enemyStep(e,dt){
    e.animTime+=dt;e.flash=Math.max(0,e.flash-dt);e.stun=Math.max(0,e.stun-dt);e.slow=Math.max(0,e.slow-dt);e.exposed=Math.max(0,(e.exposed||0)-dt);e.cd-=dt;
    if(e.burn>0){e.burn-=dt;e.burnTick+=dt;if(e.burnTick>=1){e.burnTick=0;this.damageEnemy(e,e.burnDamage,'burn',0,true);}}
    if(e.hp<=0)return;
    const rootX=e.x;
    if(e.kind===WINTER_ID)stepWinterBoss(this,e,dt);else if(e.kind==='lyre')stepLyre(this,e,dt);else if(e.boss)updateBoss(this,e,dt);else updateEnemy(this,e,dt);
    if(e.root>0&&!e.boss){e.root=Math.max(0,e.root-dt);e.x=rootX;e.vx=0;}
  }
  enemyShot(e,a,speed=300){this.projectiles.push({x:e.x,y:e.y-50,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,r:12,life:5,damage:e.damage,color:e.color,friendly:false,sourceId:e.id});}
  threatStep(dt){
    const p=this.player;
    for(const t of this.threats){
      if(t.life<=0)continue;
      const source=this.enemies.find(e=>e.id===t.sourceId);
      if(t.delay>0&&(!source||source.hp<=0)){t.life=0;continue;}
      if(t.delay>0){t.maxDelay??=t.delay;t.delay-=dt;if(t.delay>0)continue;this.effect('enemyImpact',t.x,t.shape==='circle'?t.y:t.y-Math.min(100,t.h*.5),Math.min(160,t.radius||t.w*.5),t.color,.5,{element:this.currentRoom.biome==='astral'?'moon':this.currentRoom.biome==='water'?'earth':'wind'});}
      t.life-=dt;if(t.life<=0||t.damage<=0)continue;
      const left=p.x-18,right=p.x+18,top=p.y-94,bottom=p.y-3;
      let touching;
      if(t.shape==='circle'){
        const nx=clamp(t.x,left,right),ny=clamp(t.y,top,bottom);
        touching=Math.hypot(t.x-nx,t.y-ny)<t.radius;
      }else touching=right>t.x-t.w/2&&left<t.x+t.w/2&&bottom>t.y-t.h&&top<t.y;
      if(touching)this.hurt(t.damage,t.x);
      if(this.mode!=='playing')break;
    }
    this.threats=this.threats.filter(t=>t.life>0);
  }
  projectileStep(dt){
    const p=this.player;for(const s of this.projectiles){if(this.mode!=='playing')break;if(s.life<=0)continue;const oldY=s.y;s.life-=dt;
      if(s.returnAfter&&!s.friendly&&!s.turned){s.age=(s.age||0)+dt;if(s.age>=s.returnAfter){s.vx*=-1;s.vy*=-1;s.turned=true;this.effect('ring',s.x,s.y,30,s.color,.2);}}
      if(s.homing){const target=this.enemies.find(e=>e.hp>0&&!s.hit.has(e.id)&&(e.x-s.x)*s.vx>0&&Math.abs(e.x-s.x)<650);if(target)s.vy=lerp(s.vy,clamp((target.y-55-s.y)*5,-260,260),dt*5);}if(s.gravity)s.vy+=s.gravity*dt;s.x+=s.vx*dt;s.y+=s.vy*dt;
      if(s.detonate){const ground=this.currentRoom.ground,platform=(this.currentRoom.platforms||[]).find(a=>s.vy>0&&oldY<=a.y&&s.y>=a.y&&s.x>=a.x&&s.x<=a.x+a.w);if(s.life<=0||s.y>=ground||platform){s.y=Math.min(s.y,platform?.y??ground)-5;burstFlask(this,s);continue;}const target=this.enemies.find(e=>e.hp>0&&!e.submerged&&Math.hypot(s.x-e.x,s.y-e.y+(e.boss?90:40))<s.r+e.radius);if(target){burstFlask(this,s);continue;}}
      if(s.cosmetic||s.life<=0)continue;
      if(s.friendly){for(const e of this.enemies)if(e.hp>0&&!s.hit.has(e.id)&&Math.hypot(s.x-e.x,s.y-e.y+(e.boss?90:40))<s.r+e.radius){s.hit.add(e.id);if(this.damageEnemy(e,s.damage,s.method,Math.sign(s.vx),false,false,s)){if(s.method!=='ultimate')this.addMark(s.method==='flow'?'flow':s.method==='blade'?'blade':'star');if(s.launch&&!e.boss){this.breakImpact(e,s.damage,Math.sign(s.vx));e.vy=-510;e.grounded=false;}}if(s.splash){this.effect('nova',s.x,s.y,s.splash,s.color,.3);for(const n of this.enemies)if(n!==e&&n.hp>0&&Math.hypot(n.x-s.x,n.y-45-s.y)<s.splash)this.damageEnemy(n,s.damage*.6,s.method,Math.sign(s.vx),true,false,s);}s.pierce--;if(s.pierce<=0){s.life=0;break;}}}
      else if(Math.hypot(s.x-p.x,s.y-p.y+50)<s.r+25){
        const parry=p.character.classId===3&&p.charging&&p.guardReady&&p.guardAge<=.22&&p.invuln<=0&&(s.x-p.x)*p.facing>0;
        if(p.dashTime>.06||parry){
          this.hurt(s.damage,s.x);
          if(this.mode!=='playing'||p.hp<=0){s.life=0;break;}
          s.friendly=true;s.vx=-s.vx*1.6;s.vy=-s.vy;s.damage=(parry?36:40)*p.character.damage;s.method=parry?'flow':'star';s.pierce=2;s.hit=new Set();s.color='#c0ffe8';s.visual=parry?'lance':'magic';s.procScale=1;s.life=Math.max(s.life,.8);
        }else{this.hurt(s.damage,s.x);s.life=0;}
      }
    }this.projectiles=this.projectiles.filter(s=>s.life>0&&s.x>-100&&s.x<this.currentRoom.width+100&&s.y>-100&&s.y<this.currentRoom.height+100);
  }
  terrainStep(dt=1/60){
    const p=this.player,value=this.relicReward||relicValue(this.currentRoom);
    for(const r of this.relics||[])if(!r.collected&&Math.hypot(p.x-r.x,p.y-55-r.y)<48){
      r.collected=true;p.energy=Math.min(100,p.energy+value.energy);p.hp=Math.min(p.maxHp,p.hp+value.heal);this.stats.score+=value.score;
      this.burst(r.x,r.y,'#ffe7aa',18,150);this.text(`星屑 +${value.score} · 回复 +${value.heal} · 星力 +${value.energy}`,r.x,r.y-20,'#ffe4a4');this.sound.play('pickup');
    }
    applyUpdraft(p,this.currentRoom,dt);
    for(const h of this.currentRoom.hazards||[]){
      const active=h.type==='geyser'?hazardPhase(h,this.roomTime).active:true;
      const y=h.y??this.currentRoom.ground??650;
      if(active&&p.x>h.x&&p.x<h.x+h.w&&p.y>y-(h.type==='geyser'?130:20)&&p.y-70<y+12)this.hurt(h.type==='geyser'?12:8,h.x+h.w/2);
    }
  }
  fxStep(dt){
    stepGuard(this);
    for(const e of this.effects){e.life-=dt;if(e.type==='starFall')e.y=lerp(e.fromY,e.landingY,clamp(1-e.life/e.maxLife,0,1));}this.effects=this.effects.filter(e=>e.life>0);
    for(const f of this.floaters){f.life-=dt;f.y-=dt*(f.big?20:50);}this.floaters=this.floaters.filter(f=>f.life>0);
    for(const a of this.particles){a.life-=dt;a.x+=a.vx*dt;a.y+=a.vy*dt;a.vy+=260*dt;a.vx*=.98;}this.particles=this.particles.filter(a=>a.life>0);
    const p=this.player;for(const a of this.pickups){a.life-=dt;let dx=p.x-a.x,dy=p.y-45-a.y;if(Math.hypot(dx,dy)<260||this.roomClear){a.vx=lerp(a.vx,dx*8,dt*8);a.vy=lerp(a.vy,dy*8,dt*8);}else a.vy+=500*dt;a.x+=a.vx*dt;a.y=Math.min(this.currentRoom.ground-12,a.y+a.vy*dt);if(Math.hypot(dx,dy)<25){a.life=0;p.energy=Math.min(100,p.energy+1);this.stats.score+=15;this.sound.play('pickup',.5);}}this.pickups=this.pickups.filter(a=>a.life>0);
  }
  clearRoom(){
    if(this.roomState.cleared)return;
    this.roomClear=true;this.roomState.cleared=true;this.clearTimer=0;
    this.projectiles=this.projectiles.filter(s=>s.friendly);this.threats=[];
    this.player.hp=Math.min(this.player.maxHp,this.player.hp+8);
    this.sound.play('reward');
    if(!this.currentRoom.boss)this.ui.toast('星路已净化',this.currentRoom.reward===false?'此处已经安全 · 继续探索高层与支路':'星坛已显现 · 可领取祝福，也可以继续探索');
    if(this.currentRoom.boss===WINTER_ID && this.roomState.defeated.includes('boss')){
      this.exploration.winter='victory';this.saveRun();this.openWinterChoice();
    }else this.saveRun();
  }
  openWinterChoice(){
    if(this.exploration.winter!=='victory'||this.mode!=='playing')return;
    this.mode='winterChoice';this.input.clear();this.ui.winterChoice(savedTraveler(this.catalog,this.characterId));
  }
  chooseWinter(returnTraveler){
    if(this.mode!=='winterChoice'||this.exploration.winter!=='victory')return;
    const card=savedTraveler(this.catalog,this.characterId);
    const decision=returnTraveler?'returned':'stayed';
    if(returnTraveler){
      if(!card)return;
      this.player.character=card;
      this.player.charge=0;this.player.charging=false;this.player.bufferedPrimary=null;resetClassState(this);
      this.stage?.preparePlayer(card,null);
    }
    this.exploration.winter=decision;
    this.input.clear();this.mode='playing';this.ui.hideOverlay();this.sound.pause(false);
    try{saveWinterDecision(localStorage,this.seed,this.characterId,decision);}
    catch{this.ui.toast('本次选择暂未保存','请在下一盏归航灯旁休息并保存。');}
  }
  movePlatforms(dt){
    const p=this.player;
    for(const platform of this.currentRoom.platforms){
      if(!platform.moving)continue;
      const oldX=platform.x,oldY=platform.y;
      const t=this.roomTime*(platform.speed||.7)+(platform.phase||0);
      platform.x=platform.baseX+Math.sin(t)*(platform.rangeX??90);
      platform.y=platform.baseY+Math.sin(t)*(platform.rangeY||0);
      if(p.grounded&&Math.abs(p.y-oldY)<4&&p.x>=oldX-12&&p.x<=oldX+platform.w+12){p.x+=platform.x-oldX;p.y+=platform.y-oldY;}
    }
  }
  altar(){return {x:this.currentRoom.width*.5,y:this.currentRoom.ground};}
  sealGuardians(){return this.enemies.filter(e=>e.hp>0&&this.currentRoom.seal?.guardians.includes(e.spawnKey));}
  canWalk(door){
    const rise=door.y-this.player.y;
    return door.walk && rise>=-4 && rise<270 && (!this.currentRoom.boss||this.roomClear) && doorStatus(door,this.exploration).open;
  }
  crossRoad(){
    const dir=Number(this.input.has('right'))-Number(this.input.has('left'));
    if(!dir||this.player.vx*dir<=0)return false;
    const door=this.currentRoom.doors.find(d=>d.walk?.side===dir && (this.player.x-d.walk.edge)*dir>=0 && this.canWalk(d));
    if(!door)return false;
    this.rememberRoom();this.loadRoom(door.to,door.arrival,null,door.walk);this.saveRun();return true;
  }
  travelStatus(id){
    const target=getRoom(id),lamp=this.currentRoom.rest;
    if(!['map','playing'].includes(this.mode))return '当前无法传送';
    if(!lamp||!this.exploration.lamps?.includes(this.currentRoom.id)||Math.hypot(this.player.x-lamp.x,this.player.y-lamp.y)>130)return '靠近已点亮的归航灯，才能传送';
    if(this.enemies.some(e=>e.hp>0&&Math.hypot(e.x-lamp.x,e.y-lamp.y)<450)||this.threats.some(t=>t.life>0&&Math.hypot(t.x-lamp.x,t.y-lamp.y)<450))return '先击退灯火附近的敌人';
    if(!target?.rest||!this.exploration.lamps.includes(id))return '目的地的归航灯尚未点亮';
    if(id===this.currentRoom.id)return '已经在这盏灯旁';
    return '';
  }
  travelTo(id){
    const reason=this.travelStatus(id);if(reason){this.ui.toast('暂时无法传送',reason);return false;}
    this.rememberRoom();this.loadRoom(id,'lamp');this.saveRun();this.effect('nova',this.player.x,this.player.y-45,140,'#b6eadb',.8);return true;
  }
  findInteraction(){
    if(this.recital){this.interaction=null;return null;}
    const r=this.currentRoom,p=this.player,state=this.roomState,options=[];
    const add=(type,target,label,detail='')=>{const d=Math.hypot(p.x-target.x,p.y-target.y);if(d<110)options.push({type,target,label,detail,d});};
    const visitor=VISITORS[r.id];
    if(visitor && this.roomClear)add('visitor',{x:visitor.x,y:r.ground},visitor.name,state.metVisitor?'再次交谈':'交谈');
    if(!isBound(this.exploration.winter) && ARMORIES[r.id] && !state.gearClaimed)add('armory',{x:ARMORIES[r.id],y:r.ground},'打开武器箱',this.roomClear?'挑选一件武器':'先击退本区敌人');
    for(const d of r.doors){
      const status=doorStatus(d,this.exploration);
      add('door',d,status.open?'前往 '+getRoom(d.to).name:'封印 · '+getRoom(d.to).name,r.boss&&!this.roomClear?'先击败首领':status.reason);
    }
    if(r.rest){
      const ready=nextForm(this.catalog,p.character) && this.boons.length>=EVOLUTION_BOONS;
      add('rest',r.rest,ready?'归航灯 · 可进化':'在灯旁休息',ready?'休息后选择是否进化':'回复生命并记录位置');
    }
    if(r.seal&&!this.exploration.flags[r.seal.flag])add('seal',r.seal,'唤醒 '+r.seal.name,this.sealGuardians().length?`还剩 ${this.sealGuardians().length} 名纹章守卫`:'解开主路封印 · 点亮归途');
    if(r.switch&&!this.exploration.flags[r.switch.flag])add('switch',r.switch,'启动 '+r.switch.name,'打开永久捷径');
    if(r.treasure&&!state.treasureClaimed)add('treasure',r.treasure,r.treasure.name,this.roomClear?'领取隐藏祝福':'净化此处的敌人后开启');
    if(r.reward!==false&&this.roomClear&&!state.rewardClaimed&&r.boss!=='eclipse')add('reward',this.altar(),'星坛 · 选择祝福',r.risk?'风险支路 · 两次选择':'本房间仅可领取一次');
    options.sort((a,b)=>a.d-b.d);this.interaction=options[0]||null;return this.interaction;
  }
  interact(){
    if(this.mode!=='playing')return false;
    const action=this.findInteraction();if(!action)return false;
    const {type,target}=action;
    if(type==='visitor'){
      const guest=VISITORS[this.currentRoom.id];
      this.mode='visitor';this.input.clear();this.roomState.metVisitor=true;
      this.saveRun();this.ui.visitor(guest);return true;
    }
    if(type==='armory'){
      if(!this.roomClear){this.ui.toast('武器箱被敌人守着','清空本区后再来领取');return false;}
      const choices=weaponFinds(this);
      if(!choices.length){this.ui.toast('没有新的适配武器','已获得的武器可在暂停菜单中查看');return false;}
      this.mode='armory';this.input.clear();this.ui.weapons(choices);return true;
    }
    if(type==='door'){
      const status=doorStatus(target,this.exploration);
      if(this.currentRoom.boss&&!this.roomClear){this.ui.toast('星门暂时封闭','击破首领星核后再继续');return false;}
      if(!status.open){this.ui.toast('还无法穿过这里',status.reason);return false;}
      this.rememberRoom();this.loadRoom(target.to,target.arrival);this.saveRun();return true;
    }
    if(type==='rest'){
      if(this.enemies.some(e=>e.hp>0&&Math.hypot(e.x-target.x,e.y-target.y)<350)){this.ui.toast('灯火周围仍有敌人','先让附近安静下来');return false;}
      this.player.hp=this.player.maxHp;this.player.shield=this.mods.shield||0;this.exploration.checkpoint=this.currentRoom.id;
      this.exploration.lamps||=[];if(!this.exploration.lamps.includes(this.currentRoom.id))this.exploration.lamps.push(this.currentRoom.id);
      this.effect('nova',target.x,target.y-50,150,'#aeeed9',.8);this.sound.play('reward');this.saveRun(true);
      const evolved=nextForm(this.catalog,this.player.character);
      if(evolved && this.boons.length>=EVOLUTION_BOONS){
        this.mode='evolution';this.input.clear();this.ui.evolution(this.player.character,evolved);
      }else this.ui.toast('归航灯已点亮',evolved?`已获 ${this.boons.length}/${EVOLUTION_BOONS} 项祝福，集齐后可在灯旁进化`:'生命已回复，进度已保存');
      return true;
    }
    if(type==='seal'){
      if(this.sealGuardians().length){this.ui.toast('纹章仍被守护',`击退 ${this.sealGuardians().length} 名纹章守卫后唤醒`);return false;}
      this.exploration.flags[target.flag]=true;this.exploration.flags[this.currentRoom.district+'Return']=true;
      this.stats.score+=600;this.player.hp=Math.min(this.player.maxHp,this.player.hp+20);this.player.energy=Math.min(100,this.player.energy+25);
      this.effect('resonance',target.x,target.y-60,170,'#f6dfac',.8);this.sound.play('reward');this.saveRun();
      this.ui.toast(target.name+'已唤醒','主路封印解除 · 右侧归途已连通 · M 查看纹章进度');return true;
    }
    if(type==='switch'){
      if(this.currentRoom.seal&&!this.exploration.flags[this.currentRoom.seal.flag]){this.ui.toast('归途尚未响应','先击退守卫，唤醒旁边的纹章');return false;}
      this.exploration.flags[target.flag]=true;this.effect('nova',target.x,target.y-40,140,'#e3cc8c',.65);
      this.sound.play('reward');this.saveRun();this.ui.toast('捷径已经连接','按 M 查看新打开的通路');return true;
    }
    if(type==='treasure'&&!this.roomClear){this.ui.toast('秘藏仍被守护','先击退这个房间的所有敌人');return false;}
    if(type==='reward'||type==='treasure'){this.openReward(type==='treasure'?'treasure':'room');return true;}
    return false;
  }
  closeFind(){
    if(!['armory','visitor'].includes(this.mode))return;
    this.mode='playing';this.input.clear();this.ui.hideOverlay();
  }
  equipWeapon(id){
    const claiming=this.mode==='armory';
    if(isBound(this.exploration.winter) || this.recital || (!claiming && this.mode!=='paused'))return false;
    const owned=this.exploration.gearIds||[];
    const weapon=id==null?null:this.catalog?.weapons.find(w=>w.id===id);
    if(id!=null && !canEquip(this.player.character,weapon))return false;
    if(claiming){
      if(!this.roomClear || !ARMORIES[this.currentRoom.id] || this.roomState.gearClaimed || !weaponFinds(this).some(w=>w.id===id))return false;
      this.exploration.gearIds=[...owned,id];this.roomState.gearClaimed=true;
    }else if(id!=null && !owned.includes(id))return false;
    if(this.weapon!==weapon){
      this.weapon=weapon;this.stage?.preparePlayer(this.player.character,weapon);
    }
    this.saveRun();
    if(claiming){this.closeFind();this.sound.play('reward');this.ui.toast('已获得并装备',weapon.name);}
    return true;
  }
  finishEvolution(accept){
    if(this.mode!=='evolution')return false;
    const player=this.player;
    const evolved=nextForm(this.catalog,player.character);
    this.mode='playing';this.input.clear();this.ui.hideOverlay();
    if(!accept || !evolved || this.boons.length<EVOLUTION_BOONS)return false;
    player.maxHp+=evolved.hp-player.character.hp;
    player.hp=player.maxHp;
    player.character=evolved;this.characterId=evolved.id;
    this.saveRun(true);
    // The stage uses the new portrait while its matching model is loading.
    this.stage?.preparePlayer(evolved,this.weapon);
    this.effect('resonance',player.x,player.y-60,180,evolved.color,.8);
    this.sound.play('reward');this.ui.toast('进化完成',`${evolved.characterName} · 生命上限 ${player.maxHp}`);
    return true;
  }
  openReward(source='room'){
    if(!this.roomClear||this.mode!=='playing')return;
    if(source==='room'&&this.currentRoom.reward===false)return;
    if(source==='treasure'?this.roomState.treasureClaimed:this.roomState.rewardClaimed)return;
    this.mode='reward';this.input.clear();this.rewardSource=source;this.rewardLeft=source==='treasure'?1:this.currentRoom.risk?2:1;this.rollReward();
  }
  rollReward(){
    const owned=new Set(this.boons.map(b=>b.id)),eligible=BOONS.filter(b=>b.classId===undefined||b.classId===this.player.character.classId);
    let pool=eligible.filter(b=>!owned.has(b.id));if(pool.length<3)pool=[...eligible];const choices=[];
    // Offer the job's transformative blessing early, while retaining two general builds.
    const signature=pool.find(b=>b.classId!==undefined&&!owned.has(b.id));
    if(signature){choices.push(signature);pool=pool.filter(b=>b!==signature);}
    while(choices.length<3&&pool.length)choices.push(pool.splice(Math.floor(this.random()*pool.length),1)[0]);
    this.rewardChoices=choices;this.ui.reward(choices);
  }
  grantBoon(b){
    this.boons.push(b);this.mods[b.stat]=(this.mods[b.stat]||0)+b.value;
    if(b.stat==='maxHp'){this.player.maxHp+=b.value;this.player.hp=Math.min(this.player.maxHp,this.player.hp+b.value);}
    if(b.stat==='shield')this.player.shield+=b.value;
    if(b.stat==='shieldPulse')gainShield(this.player,10);
  }
  chooseBoon(id){
    if(this.mode!=='reward')return;const b=this.rewardChoices.find(b=>b.id===id);if(!b)return;
    this.grantBoon(b);
    this.sound.play('reward');this.rewardLeft--;if(this.rewardLeft>0){this.rollReward();return;}
    if(this.rewardSource==='treasure'){this.roomState.treasureClaimed=true;this.stats.score+=this.currentRoom.treasure?.score||400;}
    else this.roomState.rewardClaimed=true;
    this.mode='playing';this.input.clear();this.ui.hideOverlay();this.effect('resonance',this.player.x,this.player.y-50,145,b.color,.65);const linked=activeSynergies(this.boons).find(s=>s.pair.includes(b.id));this.ui.toast(linked?'双星连携 · '+linked.name:'获得祝福 · '+b.name,linked?linked.desc:b.desc);this.saveRun();
  }
  savedJourney(checkpoint=false){
    for(const key of checkpoint?[CHECKPOINT_KEY]:[RUN_KEY,CHECKPOINT_KEY]){
      try{
        const saved=JSON.parse(localStorage.getItem(key));
        if(isJourney(saved))return saved;
      }catch{ /* A damaged autosave can still have a readable lamp record. */ }
    }
    return null;
  }
  hasRun(){
    try{return [RUN_KEY,CHECKPOINT_KEY].some(key=>localStorage.getItem(key)!==null);}
    catch{return false;}
  }
  saveRun(checkpoint=false){
    if(this.recital)return;
    if(!this.player||this.player.hp<=0)return;
    this.rememberRoom();
    const p=this.player;
    const data={version:1,savedAt:Date.now(),characterId:this.characterId,weaponId:this.weapon?.id||null,hard:this.hard,seed:this.seed,
      roomId:this.currentRoom.id,exploration:this.exploration,boons:this.boons.map(b=>b.id),stats:this.stats,
      player:{hp:p.hp,energy:p.energy,shield:p.shield,x:p.x,y:p.y,footing:saveFooting(this.currentRoom,p)}};
    try{const value=JSON.stringify(data);localStorage.setItem(RUN_KEY,value);if(checkpoint)localStorage.setItem(CHECKPOINT_KEY,value);}catch{}
  }
  async continueRun(checkpoint=false){
    const saved=this.savedJourney(checkpoint);
    if(!saved){
      this.ui.toast('存档无法读取','可以重新启程');return false;
    }
    const c=savedTraveler(this.catalog,saved.characterId);
    if(!c){this.ui.toast('存档中的角色暂不可用','请等待角色目录加载完成');return false;}
    const weapon=this.catalog?.weapons.find(w=>w.id===saved.weaponId)||null;
    for(const [id,state] of Object.entries(saved.exploration.rooms)){
      if(!getRoom(id)){delete saved.exploration.rooms[id];continue;}
      if(!state||typeof state!=='object'){delete saved.exploration.rooms[id];continue;}
      state.defeated=Array.isArray(state.defeated)?state.defeated.filter(x=>typeof x==='string'):[];
      state.relics=Array.isArray(state.relics)?state.relics.map(Boolean):[];
      if(state.enemies!==undefined){state.enemies=Array.isArray(state.enemies)?state.enemies.filter(e=>e&&typeof e.spawnKey==='string'&&(ENEMY_TYPES[e.kind]||BOSS_TYPES[e.kind]||e.kind===WINTER_ID)&&[e.x,e.y,e.hp,e.maxHp].every(Number.isFinite)&&e.hp>0):undefined;}
    }
    migrateChambers(saved);
    if(!await this.start(c,!!saved.hard,weapon,null,{restoring:true,winterState:saved.exploration.winter}))return false;
    // start prepares the chosen model. Restore only data, never serialized actor objects.
    this.exploration=migrateExploration(saved.exploration);this.exploration.visited=(this.exploration.visited||[]).filter(id=>getRoom(id));
    const acquired=Array.isArray(this.exploration.gearIds)?this.exploration.gearIds:[];
    const available=new Set(this.catalog?.weapons.filter(w=>canEquip(c,w)).map(w=>w.id));
    this.exploration.gearIds=[...new Set([...acquired,this.weapon?.id].filter(id=>available.has(id)))];
    this.exploration.flags||={};this.boons=[];this.mods={};
    for(const id of saved.boons){const b=BOONS.find(b=>b.id===id);if(b){this.boons.push(b);this.mods[b.stat]=(this.mods[b.stat]||0)+b.value;}}
    this.player.maxHp=c.hp+(this.mods.maxHp||0);
    this.player.hp=clamp(Number(saved.player.hp)||c.hp,1,this.player.maxHp);
    this.player.energy=clamp(Number(saved.player.energy)||0,0,100);this.player.shield=clamp(Number(saved.player.shield)||0,0,100);
    this.stats={...this.stats,...saved.stats};this.seed=saved.seed>>>0;this.random=seeded(this.seed);
    this.loadRoom(saved.roomId);
    Object.assign(this.player,resumePosition(this.currentRoom,saved.player));
    this.camera=clamp(this.player.x-500,0,this.currentRoom.width-1440);this.cameraY=clamp(this.player.y-550,0,this.currentRoom.height-810);
    this.saveRun();
    if(this.exploration.winter==='victory')this.openWinterChoice();
    return true;
  }
  resumeCheckpoint(){return this.continueRun(true);}
  finish(victory){
    if(this.mode==='over')return;this.mode='over';this.input.clear();
    if(this.recital){
      if(victory)this.stats.score+=1500+Math.ceil(this.player.hp)*5;
      this.stats.score=Math.round(this.stats.score*(this.hard?1.35:1));
      this.best.recital=Math.max(this.best.recital||0,this.stats.score);this.save();
      this.sound.play(victory?'recitalCadence':'death');if(victory)this.sound.music('victory');
      this.ui.recitalEnd(victory);return;
    }
    if(victory){this.stats.score+=Math.max(0,Math.round(3000-this.stats.time*2))+this.player.hp*10;this.best.wins++;try{localStorage.removeItem(RUN_KEY);localStorage.removeItem(CHECKPOINT_KEY);}catch{}}
    else{try{const cp=localStorage.getItem(CHECKPOINT_KEY);if(cp)localStorage.setItem(RUN_KEY,cp);}catch{}}
    this.stats.score=Math.round(this.stats.score*(this.hard?1.35:1));this.best.score=Math.max(this.best.score,this.stats.score);
    this.save();this.sound.play(victory?'reward':'death');if(victory)this.sound.music('victory');this.ui.end(victory);
  }
}
