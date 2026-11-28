import {clamp} from './math.js';

// Input and save ownership stay in Game. These kits produce the same tagged
// attacks, projectiles and temporary fields consumed by its fixed-step loop.
export const CLASS_KITS = [
  {name:'战士', primary:'三段连斩', skill:'裂风剑气', ultimate:'星刃终舞', desc:'近身三段斩与挑空追击；蓄力释放穿透剑气，终结向前方斩出宽幅星刃。'},
  {name:'魔法使', primary:'星芒连射', skill:'追星彗弹', ultimate:'群星落幕', desc:'三段远程法弹，终段双射；蓄力追踪彗弹，终结锁定敌阵降下三轮星陨。'},
  {name:'僧侣', primary:'圣铃脉冲', skill:'祈愿花庭', ultimate:'晨光圣域', desc:'中距离圣光连击，第三段命中织盾；蓄力铺下回复领域，终结展开持续圣域。'},
  {name:'骑士', primary:'长枪突刺', skill:'盾卫冲锋', ultimate:'誓约贯星', desc:'狭长突刺与第三段盾击；按住技能抵御正面伤害，松开突进，终结以贯穿长枪突破敌阵。'},
  {name:'炼金术士', primary:'星露投瓶', skill:'反应花雨', ultimate:'万象炼成', desc:'抛瓶遇敌或落地爆裂；蓄力瓶留下反应区域，减速并令敌人易伤，终结引发连续炼成。'},
];
export function classKit(character) { return CLASS_KITS[character?.classId] || CLASS_KITS[0]; }
const haste = g => 1+(g.mods.haste||0)+(g.weapon?.profile?.haste||0);
const reach = g => (g.weapon?.profile?.reach||1)*(g.mods.meleeDamage?1.12:1);
const tint = g => g.player.character.color || '#f4c6a7';

function pose(p, seconds, clip='attack') {
  p.attackTime=seconds;p.attackDuration=seconds;p.animTime=0;p.anim='attack';p.attackClip=clip;p.attackFacing=p.facing;
}
function queue(g, a) { g.pendingAttacks.push({time:.055,dir:g.player.facing,method:'blade',...a}); }
function shot(g, config) {
  const p=g.player;
  const value={x:p.x+p.facing*42,y:p.y-62,vx:p.facing*660,vy:0,r:12,life:1.1,damage:18*p.character.damage,method:'blade',color:tint(g),friendly:true,pierce:1,hit:new Set(),...config};
  g.projectiles.push(value);return value;
}
function cast(g, kind='cast', radius=40) { const p=g.player;g.effect(kind,p.x+p.facing*38,p.y-62,radius,tint(g),.28,{dir:p.facing}); }

export function guardEffect(g, phase) {
  const p=g.player,life=phase==='hold'?.2:phase==='block'?.26:.34;
  g.effect('guard',p.x+p.facing*48,p.y-64,76,'#b5e9e9',life,{phase,dir:p.facing,charge:p.charge});
}

// One sustained effect represents the actual front guard. It is refreshed in
// the simulation, so native and fallback renderers share position and expiry.
export function stepGuard(g) {
  const p=g.player,holding=p.hp>0&&p.character.classId===3&&p.charging&&p.dashTime<=0;
  if(holding&&!g.effects.some(f=>f.type==='guard'&&f.phase==='hold'&&f.life>0))guardEffect(g,'hold');
  for(const f of g.effects)if(f.type==='guard'){
    if(f.phase==='hold'){
      if(!holding){f.life=0;continue;}
      f.life=f.maxLife;f.dir=p.facing;f.charge=p.charge;
    }
    f.x=p.x+f.dir*48;f.y=p.y-64;
    if(p.hp<=0)f.life=0;
  }
}

export function primaryAttack(g, kind='normal') {
  const p=g.player;if(p.attackCd>0||p.dashTime>0)return;
  const cls=p.character.classId||0;
  p.chain=p.chainTimer>0?(p.chain+1)%3:0;p.chainTimer=1.15;
  const fin=p.chain===2, launch=kind==='launcher', scale=reach(g);
  const duration=([fin?.4:.25,fin?.46:.29,fin?.51:.34,fin?.57:.32,fin?.51:.37][cls]||.3)/haste(g);
  p.attackCd=duration;pose(p,duration,fin?'class_skill_1':'attack');
  if(kind==='plunge') { p.plunging=true;p.vy=1000;p.attackCd=.4;g.effect('trail',p.x,p.y-60,80,tint(g),.3);g.sound.play('heavy');return; }
  if(launch){p.vy=-460;p.grounded=false;p.attackCd=Math.max(.45,p.attackCd);}
  const lunge=p.dashFollow>0&&!launch;
  if(lunge){p.dashFollow=0;p.vx+=p.facing*360;}
  const method=lunge?'flow':'blade';
  const damage=18*p.character.damage*(fin?1.8:1)*(launch?1.2*(1+(g.mods.plungeDamage||0)):1)*(lunge?1.25:1);
  if(cls===0||cls===3) {
    const knight=cls===3,r=(launch?115:fin?125:90)*scale;
    const x=p.x+p.facing*(knight?110:launch?50:lunge?112:80), y=p.y-(launch?100:62);
    const extra=knight?{shape:'box',w:(fin?230:195)*scale,h:launch?150:84}:{};
    queue(g,{x,y,r,damage:damage*(knight?1.22:1),method,launch,originX:p.x,forward:true,shield:knight&&fin?7:0,
      fx:{type:knight?'thrust':'slash',r:knight?105*scale:r,variant:launch?3:p.chain,fin},...extra});
    p.vx+=p.facing*(fin?180:80);g.sound.play(fin?'finisher':'slash',1,p.chain);
  } else if(cls===1) {
    for(let i=0;i<(fin?2:1);i++)shot(g,{vx:p.facing*780,vy:launch?-340:(i===1?55:fin?-55:0),r:12*scale,damage:damage*(fin?.52:1),method,pierce:fin?2:1,visual:'magic',launch,life:1.05});
    cast(g);g.sound.play('spell',.65);
  } else if(cls===2) {
    const x=p.x+p.facing*(launch?90:155),y=p.y-(launch?150:65),r=(fin?115:86)*scale;
    queue(g,{time:.09,x,y,r,damage:damage*.95,method,launch,originX:p.x,forward:true,shield:fin?6:0,fx:{type:'prayer',r}});
    g.sound.play('spell',.65);
  } else {
    shot(g,{vx:p.facing*(launch?300:440),vy:launch?-470:-220,gravity:800,life:1.35,r:12*scale,damage:damage*.95,method,visual:'flask',splash:(fin?115:82)*scale,detonate:true,expose:fin?3:0,launch});
    g.sound.play('spell',.6);
  }
}

export function classSkill(g) {
  const p=g.player;
  if(p.skillCd>0||p.dashTime>0){p.charging=false;p.charge=0;return;}
  const cls=p.character.classId||0,charge=clamp(p.charge,0,1),full=charge>=.75;
  p.charging=false;p.charge=0;
  p.skillCd=([full?.85:.36,full?1.1:.42,full?3.8:1.7,full?1.7:.8,full?1.8:.7][cls]||.6)/haste(g);
  p.attackCd=Math.max(p.attackCd,.2/haste(g));pose(p,.38/haste(g),'class_skill_2');
  const damage=(full?52:22)*p.character.damage*(1+charge*.25)*(full?1+(g.mods.chargeSpeed||0)*.3:1);
  const count=1+(g.mods.spellCount||0),pierce=full?3+(g.mods.spellDamage?1:0):1;
  if(cls===0||cls===1) {
    for(let i=0;i<count;i++)shot(g,{vx:p.facing*(full?850:700),vy:(i-(count-1)/2)*115,r:full?20:12,life:1.5,damage:damage*(cls===1?1.15:1),method:'star',pierce,homing:full&&cls===1,visual:cls===0?'blade':'magic'});
    cast(g,cls===0?'slash':'cast',full?80:45);
  } else if(cls===2) {
    const x=p.x+p.facing*145,y=p.y-45,r=full?210:145;
    g.combatFields.push({type:'sanctuary',x,y,r,life:full?3:1.6,maxLife:full?3:1.6,tick:0,interval:.6,damage:damage*.24*(1+(count-1)*.2),heal:full?3:1,method:'star',dir:p.facing,color:'#a4dcca'});
    cast(g,'heal',120);
  } else if(cls===3) {
    p.vx=p.facing*(full?900:540);p.invuln=Math.max(p.invuln,full?.4:.22);p.shield=Math.min(35,p.shield+(full?8:3));
    queue(g,{time:.08,x:p.x+p.facing*135,y:p.y-60,r:150,shape:'box',w:280,h:110,damage:damage*1.3,method:'star',originX:p.x,forward:true,force:true,fx:{type:'thrust',r:180}});
    for(let i=1;i<count;i++)shot(g,{method:'star',damage:damage*.4,visual:'lance',vy:(i-count/2)*70,pierce,r:14});
    guardEffect(g,'rush');g.sound.play('dash',.8);
  } else {
    for(let i=0;i<count+1;i++)shot(g,{method:'star',damage:damage*.58,vx:p.facing*(340+i*95),vy:-290-i*22,gravity:780,r:15,life:1.7,visual:'flask',detonate:true,splash:full?135:95,field:full,expose:3});
  }
  g.sound.play('spell',full?1.1:.7);if(full)g.impact(.6);
}

export function classUltimate(g) {
  const p=g.player,cls=p.character.classId||0,damage=220*p.character.damage*(1+(g.mods.ultPower||0));
  if(cls===0) {
    resolveAttack(g,{x:p.x+p.facing*300,y:p.y-65,r:340,w:680,h:240,shape:'box',damage,method:'star',dir:p.facing,originX:p.x,forward:true,mark:false,fx:{type:'slash',r:340,ultimate:true,life:.45}});
    g.effect('slash',p.x+p.facing*300,p.y-65,330,tint(g),.25,{dir:p.facing,variant:2});
    p.hp=Math.min(p.maxHp,p.hp+12);
  } else if(cls===1) {
    const targets=g.enemies.filter(e=>e.hp>0&&Math.abs(e.x-p.x)<900&&Math.abs(e.y-p.y)<420).sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x)).slice(0,3);
    for(let i=0;i<3;i++){
      const e=targets[i%Math.max(1,targets.length)],x=e?.x??p.x+p.facing*(180+i*180),y=(e?.y??p.y)-50;
      queue(g,{time:.15+i*.24,x,y,r:165,damage:damage*.48,method:'star',fx:{type:'meteor',r:165,ultimate:true,life:.55}});
      g.effect('spellTarget',x,y,165,tint(g),.15+i*.24);
    }
  } else if(cls===2) {
    p.hp=Math.min(p.maxHp,p.hp+25);p.shield=Math.min(60,p.shield+24);
    g.areaHit(p.x,p.y-60,430,damage*.6,'star',p.facing);
    g.effect('prayer',p.x,p.y-60,350,tint(g),.6,{dir:p.facing,ultimate:true});
    g.combatFields.push({type:'sanctuary',x:p.x,y:p.y-50,r:350,life:4,maxLife:4,tick:.7,interval:.7,damage:damage*.12,heal:2,method:'star',dir:p.facing,color:'#a4dcca'});
  } else if(cls===3) {
    p.shield=Math.min(60,p.shield+30);
    resolveAttack(g,{x:p.x+p.facing*280,y:p.y-60,r:330,w:680,h:180,shape:'box',originX:p.x,forward:true,damage:damage*.7,method:'star',dir:p.facing,force:true,mark:false,fx:{type:'thrust',r:340,ultimate:true,life:.4}});
    for(let i=0;i<3;i++)shot(g,{y:p.y-60+(i-1)*38,vx:p.facing*1000,life:.9,damage:damage*.2,method:'star',pierce:8,visual:'lance',r:22});
  } else {
    for(let i=0;i<3;i++){
      const x=p.x+p.facing*(95+i*200),y=p.y-50;
      const delay=.12+i*.22;
      queue(g,{time:delay,x,y,r:180,damage:damage*.5,method:'star',expose:4,fx:{type:'alchemy',r:180,ultimate:true,life:.55}});
      g.effect('spellTarget',x,y,180,tint(g),delay);
      g.combatFields.push({type:'reaction',x,y,r:160,delay,life:3,maxLife:3,tick:.6,interval:.65,damage:damage*.08,expose:3,method:'star',dir:p.facing,color:'#d5b1e4'});
    }
  }
}

export function resolveAttack(g, a) {
  let hit=false;
  if(a.fx)g.effect(a.fx.type,a.x,a.y,a.fx.r,tint(g),a.fx.life??(a.fx.type==='thrust'?.24:.4),{dir:a.dir,...a.fx});
  for(const e of [...g.enemies]) {
    if(e.hp<=0||e.submerged||a.forward&&(e.x-a.originX)*a.dir<-e.radius)continue;
    const centerY=e.y-(e.boss?85:40);
    const inside=a.shape==='box'?Math.abs(e.x-a.x)<a.w/2+e.radius&&Math.abs(centerY-a.y)<a.h/2+e.radius:Math.hypot(e.x-a.x,centerY-a.y)<a.r+e.radius;
    if(!inside||!g.damageEnemy(e,a.damage,a.method,a.dir,!!a.secondary))continue;
    hit=true;
    if(a.expose){e.exposed=Math.max(e.exposed||0,a.expose);e.slow=Math.max(e.slow||0,1.5);}
    if(a.launch&&!e.boss&&e.hp>0){g.breakImpact(e,a.damage,a.dir);e.vy=-510;e.grounded=false;e.stun=.6;}
    else if(a.force&&!e.boss&&e.hp>0)g.breakImpact(e,a.damage,a.dir);
  }
  if(hit){if(a.mark!==false)g.addMark(a.method==='flow'?'flow':a.method==='blade'?'blade':'star');if(a.shield)g.player.shield=Math.min(30,g.player.shield+a.shield);}
  return hit;
}

export function burstFlask(g, s) {
  if(s.burstDone)return;s.burstDone=true;s.life=0;
  resolveAttack(g,{x:s.x,y:s.y,r:s.splash,damage:s.damage,method:s.method,dir:Math.sign(s.vx),expose:s.expose,launch:s.launch,fx:{type:'alchemy',r:s.splash}});
  if(s.field)g.combatFields.push({type:'reaction',x:s.x,y:s.y,r:s.splash,life:2.6,maxLife:2.6,tick:.6,interval:.6,damage:s.damage*.22,expose:2.5,method:s.method,dir:Math.sign(s.vx),color:'#d5b1e4'});
}

export function stepFields(g, dt) {
  for(const f of g.combatFields){
    if(f.delay>0){f.delay-=dt;continue;}
    f.life-=dt;f.tick-=dt;if(f.life<=0||f.tick>0)continue;f.tick+=f.interval;
    resolveAttack(g,{...f,secondary:true});
    const p=g.player;
    if(f.heal&&Math.hypot(p.x-f.x,p.y-50-f.y)<f.r){p.hp=Math.min(p.maxHp,p.hp+f.heal);g.effect('heal',p.x,p.y-60,60,'#b5e6cf',.4);}
    g.effect(f.type==='reaction'?'alchemy':'heal',f.x,f.y,f.r*.7,f.color,.4);
  }
  g.combatFields=g.combatFields.filter(f=>f.life>0);
}
