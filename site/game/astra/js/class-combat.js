import {clamp} from './math.js';

// Input and save ownership stay in Game. These kits produce the same tagged
// attacks, projectiles and temporary fields consumed by its fixed-step loop.
export const CLASS_KITS = [
  {name:'战士', primary:'三段连斩', skill:'裂风剑气', ultimate:'星刃终舞', cooldown:[.7,1.8], desc:'第三段普攻命中获得 3 秒剑势，下次剑气增伤 25%。轻放快斩，蓄满贯穿敌阵；终结释放前方宽幅星刃。'},
  {name:'魔法使', primary:'星芒连射', skill:'追星彗弹', ultimate:'群星落幕', cooldown:[.85,2.4], desc:'远程连射，终段双弹。轻放星弹，蓄满释放高威力追踪彗弹；终结锁定敌阵降下三轮星陨。'},
  {name:'僧侣', primary:'圣铃脉冲', skill:'祈愿花庭', ultimate:'晨光圣域', cooldown:[2.2,5.2], desc:'第三段普攻命中补盾。轻放圣光，蓄满附加 3 秒花庭；圣光命中且身处范围内才回复生命。终结立即治疗并展开圣域。'},
  {name:'骑士', primary:'长枪突刺', skill:'盾卫冲锋', ultimate:'誓约贯星', cooldown:[1.35,3.2], desc:'突刺命中积累破防。按住 K 正面减伤 62%；举盾后的前 0.22 秒精准格挡减伤 90%，获得 3 秒反击，冲锋增伤 35%。冲锋命中才补盾。'},
  {name:'炼金术士', primary:'星露投瓶', skill:'反应花雨', ultimate:'万象炼成', cooldown:[1.5,3.4], desc:'投瓶瞄准前方目标；普攻终段令其易伤。技能引爆易伤目标额外增伤 25%；蓄满留下减速反应区。终结连续炼成。'},
];
export function classKit(character) { return CLASS_KITS[character?.classId] || CLASS_KITS[0]; }
export function gainShield(p, amount, cap=60) { p.shield=Math.max(p.shield,Math.min(cap,p.shield+amount)); }
export function chargeRate(g) { return (1+(g.mods.chargeSpeed||0)+(g.weapon?.profile?.charge||0))/.75; }
const haste = g => 1+(g.mods.haste||0)+(g.weapon?.profile?.haste||0);
const reach = g => (g.weapon?.profile?.reach||1)*(g.mods.meleeDamage?1.12:1);
const tint = g => g.player.character.color || '#f4c6a7';

function pose(p, seconds, clip='attack') {
  p.attackTime=seconds;p.attackDuration=seconds;p.animTime=0;p.anim='attack';p.attackClip=clip;p.attackFacing=p.facing;
}
function queue(g, a) { g.pendingAttacks.push({time:.055,dir:g.player.facing,airborne:!g.player.grounded,method:'blade',...a}); }
function shot(g, config) {
  const p=g.player;
  const value={x:p.x+p.facing*42,y:p.y-62,vx:p.facing*660,vy:0,r:12,life:1.1,damage:18*p.character.damage,method:'blade',color:tint(g),friendly:true,pierce:1,hit:new Set(),airborne:!p.grounded,...config};
  g.projectiles.push(value);return value;
}
function cast(g, kind='cast', radius=40) { const p=g.player;g.effect(kind,p.x+p.facing*38,p.y-62,radius,tint(g),.28,{dir:p.facing}); }

// Commit a ballistic landing point at release; moving enemies can still evade it.
function flaskAim(g, offset=0) {
  const p=g.player,x=p.x+p.facing*42,y=p.y-62,gravity=780,time=.6;
  const target=g.enemies.filter(e=>e.hp>0&&!e.submerged&&(e.x-x)*p.facing>0&&Math.abs(e.x-x)<620&&Math.abs(e.y-p.y)<360)
    .sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];
  const dx=target?target.x-x:p.facing*285,dy=target?target.y-(target.boss?85:40)-y:57;
  return {vx:(dx+p.facing*offset)/time,vy:(dy-gravity*time*time/2)/time,gravity};
}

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
    queue(g,{x,y,r,damage:damage*(knight?1.08:1),method,launch,originX:p.x,forward:true,momentum:!knight&&fin,
      fx:{type:knight?'thrust':'slash',r:knight?105*scale:r,variant:launch?3:p.chain,fin},...extra});
    p.vx+=p.facing*(fin?180:80);g.sound.play(fin?'finisher':'slash',1,p.chain);
  } else if(cls===1) {
    for(let i=0;i<(fin?2:1);i++)shot(g,{vx:p.facing*780,vy:launch?-340:(i===1?35:fin?-35:0),r:12*scale,damage:damage*(fin?.52:1),procScale:fin?.5:1,method,pierce:fin?2:1,visual:'magic',launch,life:1.05});
    cast(g);g.sound.play('spell',.65);
  } else if(cls===2) {
    const x=p.x+p.facing*(launch?90:155),y=p.y-(launch?150:65),r=(fin?115:86)*scale;
    queue(g,{time:.09,x,y,r,damage:damage*.95,method,launch,originX:p.x,forward:true,shield:fin?4:0,shieldCap:20,fx:{type:'prayer',r}});
    g.sound.play('spell',.65);
  } else {
    shot(g,{...flaskAim(g),...(launch?{vx:p.facing*300,vy:-470}:{}),life:1.35,r:12*scale,damage:damage*.95,method,visual:'flask',splash:(fin?115:82)*scale,detonate:true,expose:fin?3:0,launch});
    g.sound.play('spell',.6);
  }
}

export function classSkill(g) {
  const p=g.player;
  if(p.skillCd>0||p.dashTime>0){p.charging=false;p.charge=0;return;}
  const cls=p.character.classId||0,charge=clamp(p.charge,0,1),full=charge>=1;
  p.charging=false;p.charge=0;
  p.guardAge=0;p.skillCd=classKit(p.character).cooldown[full?1:0]/haste(g);
  p.attackCd=Math.max(p.attackCd,.3/haste(g));pose(p,.3/haste(g),'class_skill_2');
  const base=full?[100,122,36,88,90][cls]:[30,34,30,34,40][cls];
  const damage=base*p.character.damage*(full?1+(g.mods.chargeSpeed||0)*.3:1+charge*.2);
  const extra=Math.max(0,g.mods.spellCount||0),count=1+extra,power=1+extra*.2,pierce=full?3+(g.mods.spellDamage?1:0):1;
  const procScale=full?2:1,airborne=!p.grounded;
  if(cls===0||cls===1) {
    const momentum=cls===0&&p.swordTime>0;p.swordTime=0;
    for(let i=0;i<count;i++)shot(g,{vx:p.facing*(full?850:700),vy:(i-(count-1)/2)*65,r:full?20:12,life:1.5,damage:damage*power/count*(momentum?1.25:1),procScale:procScale/count,method:'star',pierce,homing:full&&cls===1,visual:cls===0?'blade':'magic'});
    if(momentum)g.text('剑势释放',p.x,p.y-120,'#e6b87e');
    cast(g,cls===0?'slash':'cast',full?80:45);
  } else if(cls===2) {
    const x=p.x+p.facing*110,y=p.y-50,r=full?210:155;
    queue(g,{time:.08,x,y,r,damage:damage*power,method:'star',procScale:1,heal:full?2:3,fx:{type:'prayer',r}});
    if(full){
      g.combatFields=g.combatFields.filter(f=>f.source!=='prayer-skill');
      g.combatFields.push({type:'sanctuary',source:'prayer-skill',x,y,r,life:3.1,maxLife:3.1,tick:.6,interval:.6,damage:damage*.34*power,heal:2,method:'star',procScale:.2,airborne,dir:p.facing,color:'#a4dcca'});
    }
    cast(g,'heal',120);
  } else if(cls===3) {
    const counter=p.guardCounter>0;p.guardCounter=0;
    p.vx=p.facing*(full?900:540);p.invuln=Math.max(p.invuln,full?.3:.15);
    queue(g,{time:.08,x:p.x+p.facing*135,y:p.y-60,r:150,shape:'box',w:280,h:110,damage:damage*(counter?1.35:1),method:'star',procScale:procScale/power,originX:p.x,forward:true,force:full||counter,shield:full?8:3,shieldCap:35,fx:{type:'thrust',r:180}});
    for(let i=1;i<count;i++)shot(g,{method:'star',damage:damage*.2*(counter?1.35:1),procScale:procScale*.2/power,visual:'lance',vy:(i-count/2)*45,pierce,r:14});
    if(counter)g.text('盾卫反击',p.x,p.y-120,'#8ac8c6');
    guardEffect(g,'rush');g.sound.play('dash',.8);
  } else {
    const bottles=count+1;
    const reaction=new Set(g.enemies.filter(e=>e.hp>0&&e.exposed>0).map(e=>e.id));
    for(let i=0;i<bottles;i++)shot(g,{...flaskAim(g,(i-(bottles-1)/2)*42),method:'star',damage:damage*power/bottles,procScale:procScale*(full?.6:1)/bottles,r:15,life:1.7,visual:'flask',detonate:true,splash:full?135:95,field:full,reaction,expose:3});
  }
  g.sound.play('spell',full?1.1:.7);if(full)g.impact(.6);
}

export function classUltimate(g) {
  const p=g.player,cls=p.character.classId||0,damage=220*p.character.damage,method='ultimate',airborne=!p.grounded;
  if(cls===0) {
    resolveAttack(g,{x:p.x+p.facing*300,y:p.y-65,r:340,w:680,h:240,shape:'box',damage:damage*1.2,method,airborne,dir:p.facing,originX:p.x,forward:true,mark:false,fx:{type:'slash',r:340,ultimate:true,life:.45}});
    g.effect('slash',p.x+p.facing*300,p.y-65,330,tint(g),.25,{dir:p.facing,variant:2});
    p.hp=Math.min(p.maxHp,p.hp+12);
  } else if(cls===1) {
    const targets=g.enemies.filter(e=>e.hp>0&&Math.abs(e.x-p.x)<900&&Math.abs(e.y-p.y)<420).sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x)).slice(0,3);
    for(let i=0;i<3;i++){
      const e=targets[i%Math.max(1,targets.length)],x=e?.x??p.x+p.facing*(180+i*180),y=(e?.y??p.y)-50;
      queue(g,{time:.15+i*.24,x,y,r:165,damage:damage*.45,method,fx:{type:'meteor',r:165,ultimate:true,life:.55}});
      g.effect('spellTarget',x,y,165,tint(g),.15+i*.24);
    }
  } else if(cls===2) {
    p.hp=Math.min(p.maxHp,p.hp+25);gainShield(p,24);
    resolveAttack(g,{x:p.x,y:p.y-60,r:430,damage:damage*.6,method,airborne,dir:p.facing});
    g.effect('prayer',p.x,p.y-60,350,tint(g),.6,{dir:p.facing,ultimate:true});
    g.combatFields.push({type:'sanctuary',x:p.x,y:p.y-50,r:350,life:4,maxLife:4,tick:.7,interval:.7,damage:damage*.12,heal:2,method,airborne,dir:p.facing,color:'#a4dcca'});
  } else if(cls===3) {
    gainShield(p,30);
    resolveAttack(g,{x:p.x+p.facing*280,y:p.y-60,r:330,w:680,h:180,shape:'box',originX:p.x,forward:true,damage:damage*.7,method,airborne,dir:p.facing,force:true,mark:false,fx:{type:'thrust',r:340,ultimate:true,life:.4}});
    for(let i=0;i<3;i++)shot(g,{y:p.y-60+(i-1)*28,vx:p.facing*1000,life:.9,damage:damage*.2,method,pierce:8,visual:'lance',r:22});
  } else {
    for(let i=0;i<3;i++){
      const x=p.x+p.facing*(95+i*200),y=p.y-50;
      const delay=.12+i*.22;
      queue(g,{time:delay,x,y,r:180,damage:damage*.5,method,expose:4,fx:{type:'alchemy',r:180,ultimate:true,life:.55}});
      g.effect('spellTarget',x,y,180,tint(g),delay);
      g.combatFields.push({type:'reaction',x,y,r:160,delay,life:3,maxLife:3,tick:.6,interval:.65,damage:damage*.08,expose:3,method,airborne,dir:p.facing,color:'#d5b1e4'});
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
    const reacting=a.reaction?.has(e.id)&&e.exposed>0;
    if(!inside||!g.damageEnemy(e,a.damage*(reacting?1.25:1),a.method,a.dir,!!a.secondary,false,a))continue;
    hit=true;
    if(reacting)g.effect('alchemy',e.x,centerY,75,'#d5b1e4',.3,{dir:a.dir});
    if(a.expose){e.exposed=Math.max(e.exposed||0,a.expose);e.slow=Math.max(e.slow||0,1.5);}
    if(a.launch&&!e.boss&&e.hp>0){g.breakImpact(e,a.damage,a.dir);e.vy=-510;e.grounded=false;e.stun=.6;}
    else if(a.force&&!e.boss&&e.hp>0)g.breakImpact(e,a.damage,a.dir);
  }
  if(hit){
    if(a.mark!==false&&a.method!=='ultimate')g.addMark(a.method==='flow'?'flow':a.method==='blade'?'blade':'star');
    if(a.shield)gainShield(g.player,a.shield,a.shieldCap??30);
    if(a.momentum){g.player.swordTime=3;g.text('剑势就绪',g.player.x,g.player.y-120,'#e6b87e');}
    const p=g.player;
    if(a.heal&&Math.hypot(p.x-a.x,p.y-50-a.y)<a.r){p.hp=Math.min(p.maxHp,p.hp+a.heal);g.effect('heal',p.x,p.y-60,60,'#b5e6cf',.4);}
  }
  return hit;
}

export function burstFlask(g, s) {
  if(s.burstDone)return;s.burstDone=true;s.life=0;
  resolveAttack(g,{...s,r:s.splash,dir:Math.sign(s.vx),fx:{type:'alchemy',r:s.splash}});
  if(s.field)g.combatFields.push({type:'reaction',x:s.x,y:s.y,r:s.splash,life:2.6,maxLife:2.6,tick:.6,interval:.6,damage:s.damage*.16,procScale:(s.procScale??1)/6,airborne:s.airborne,expose:2.5,method:s.method,dir:Math.sign(s.vx),color:'#d5b1e4'});
}

export function stepFields(g, dt) {
  for(const f of g.combatFields){
    if(f.delay>0){f.delay-=dt;continue;}
    f.life-=dt;f.tick-=dt;if(f.life<=0||f.tick>0)continue;f.tick+=f.interval;
    resolveAttack(g,{...f,periodic:true});
    g.effect(f.type==='reaction'?'alchemy':'heal',f.x,f.y,f.r*.7,f.color,.4);
  }
  g.combatFields=g.combatFields.filter(f=>f.life>0);
}
