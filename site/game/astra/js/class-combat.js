import {clamp} from './math.js';
import {jobState,frontTarget,REAGENTS,plantStar} from './class-state.js';

// Input and save ownership stay in Game. These kits produce the same tagged
// attacks, projectiles and temporary fields consumed by its fixed-step loop.
import {WINTER_KIT,WINTER_ID} from './winter.js';

export const CLASS_KITS = [
  {name:'战士',primary:'流樱连刃',skill:'踏风 · 拔刀',ultimate:'千瓣终舞',cooldown:[.8,2.2],chargeTime:.6,touch:'拔刀',
    desc:'终段、挑空或闪身追击命中积累剑势（最多 3 层，7 秒）。轻放 K 踏步拔刀，1.2 秒内接 J 收刀追斩；蓄满 K 消耗全部剑势，沿前方连续斩击后放出剑气。Q 终舞后补满剑势。'},
  {name:'魔法使',primary:'星针刻印',skill:'星阵 · 坍缩',ultimate:'天球交响',cooldown:[1.2,2.8],chargeTime:.95,touch:'星阵',
    desc:'J 命中在原地留下星阵，最多 3 处、持续 8 秒；同处命中加深刻印至 3 层。K 依次引爆星阵；蓄满先牵引附近普通敌人再落星。无星阵时在前方落一颗星。Q 三轮星陨重新布阵。'},
  {name:'僧侣',primary:'圣铃咏唱',skill:'祈愿 · 花庭',ultimate:'万花圣咏',cooldown:[1.1,1.4],chargeTime:.75,touch:'花庭',
    desc:'J 命中积累 3 枚圣歌，终段补盾。K 部署花庭，蓄满扩大且延长；庭内 J 命中催动花庭。再次 K 消耗圣歌，将花庭收束为十字圣光。只有花庭命中且自己在范围内才治疗；Q 展开大型圣域。'},
  {name:'骑士',primary:'枪盾协奏',skill:'迎击 · 破阵',ultimate:'誓约长城',cooldown:[1.35,3.2],chargeTime:.75,touch:'迎击',
    desc:'举盾与普攻终段命中积累决意。按住 K 正面减伤 62%；起手 0.22 秒精准格挡减伤 90%、反射弹体并立即蓄满。3 秒内接 J 反击横扫，或松开 K 冲锋。决意强化冲锋与破防；后方攻击无法格挡。'},
  {name:'炼金术士',primary:'三色药序',skill:'催化 · 连成',ultimate:'万象开花',cooldown:[1.5,3.4],chargeTime:.8,touch:'催化',
    desc:'J 依次投焰露、霜露、花露，命中附着 7 秒。K 催化药剂：焰霜爆裂、焰花蔓延、霜花禁锢，三色触发万象盛放，并连锁附近已附着敌人（最多 4 名）。蓄满留下反应区；Q 三段炼成并铺设三色药剂。'},
];
export function classKit(character) { if(character?.id===WINTER_ID)return WINTER_KIT;return CLASS_KITS[character?.classId] || CLASS_KITS[0]; }
export function gainShield(p, amount, cap=60) { p.shield=Math.max(p.shield,Math.min(cap,p.shield+amount)); }
export function chargeRate(g) { return (1+(g.mods.chargeSpeed||0)+(g.weapon?.profile?.charge||0))/classKit(g.player.character).chargeTime; }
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
export function flaskAim(g, offset=0) {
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
  const cls=p.character.classId||0,job=jobState(g);
  if(cls===0&&job.follow>0&&kind==='normal'){
    job.follow=0;p.attackCd=.36/haste(g);pose(p,p.attackCd,'class_skill_1');
    queue(g,{x:p.x+p.facing*115,y:p.y-65,r:145*reach(g),damage:38*p.character.damage,method:'blade',originX:p.x,forward:true,jobGain:'edge',force:true,
      fx:{type:'petalCut',r:145*reach(g),variant:1}});
    g.sound.play('finisher',.85);return;
  }
  if(cls===3&&p.guardCounter>0&&kind==='normal'){
    const resolve=job.resolve;job.resolve=0;p.guardCounter=0;p.charging=false;p.charge=0;p.attackCd=.48/haste(g);pose(p,p.attackCd,'class_skill_1');
    queue(g,{x:p.x+p.facing*80,y:p.y-60,r:170*reach(g),damage:(45+resolve*9)*p.character.damage,method:'blade',force:true,stagger:1.6,originX:p.x,forward:true,
      fx:{type:'shieldSweep',r:170*reach(g)}});g.sound.play('counter',.85);return;
  }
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
    queue(g,{x,y,r,damage:damage*(knight?1.08:1),method,launch,originX:p.x,forward:true,jobGain:knight?(fin?'resolve':null):(fin||launch||lunge?'edge':null),
      fx:{type:knight?'thrust':'slash',r:knight?105*scale:r,variant:launch?3:p.chain,fin},...extra});
    p.vx+=p.facing*(fin?180:80);g.sound.play(fin?'finisher':'slash',1,p.chain);
  } else if(cls===1) {
    for(let i=0;i<(fin?2:1);i++)shot(g,{vx:p.facing*780,vy:launch?-340:(i===1?35:fin?-35:0),r:12*scale,damage:damage*(fin?.52:1),procScale:fin?.5:1,method,pierce:fin?2:1,visual:'magic',jobGain:i===0?'star':null,launch,life:1.05});
    cast(g);g.sound.play('spell',.65);
  } else if(cls===2) {
    const x=p.x+p.facing*(launch?90:155),y=p.y-(launch?150:65),r=(fin?115:86)*scale;
    queue(g,{time:.09,x,y,r,damage:damage*.95,method,launch,originX:p.x,forward:true,shield:fin?4:0,shieldCap:20,jobGain:'chime',fx:{type:'bell',r}});
    g.sound.play('bell',.65);
  } else {
    const reagent=job.reagent;job.reagent=(reagent+1)%3;
    shot(g,{...flaskAim(g),...(launch?{vx:p.facing*300,vy:-470}:{}),life:1.35,r:12*scale,damage:damage*.95,method,visual:'flask',color:REAGENTS[reagent].color,reagent,splash:(fin?115:82)*scale,detonate:true,expose:fin?3:0,launch});
    g.sound.play('flask',.6,reagent);
  }
}

export function classSkill(g) {
  const p=g.player;
  if(p.skillCd>0||p.dashTime>0){p.charging=false;p.charge=0;return;}
  const cls=p.character.classId||0,charge=clamp(p.charge,0,1),full=charge>=1,job=jobState(g);
  p.charging=false;p.charge=0;
  p.guardAge=0;p.skillCd=classKit(p.character).cooldown[full?1:0]/haste(g);
  p.attackCd=Math.max(p.attackCd,.3/haste(g));pose(p,.3/haste(g),'class_skill_2');
  const base=full?[100,122,36,88,90][cls]:[30,34,26,34,40][cls];
  const damage=base*p.character.damage*(full?1+(g.mods.chargeSpeed||0)*.3:1+charge*.2);
  const extra=Math.max(0,g.mods.spellCount||0),count=1+extra,power=1+extra*.2,pierce=full?3+(g.mods.spellDamage?1:0):1;
  const procScale=full?2:1,airborne=!p.grounded;
  if(cls===0) {
    const edge=job.edge;job.edge=0;job.follow=0;
    if(full){
      const strikes=edge+(edge===3&&g.mods.swordEncore?1:0),total=damage*power*(1+edge*.16),budget=2/(strikes+1);
      for(let i=0;i<strikes;i++)queue(g,{time:.07+i*.11,x:p.x+p.facing*(100+i*55),y:p.y-65,r:150*reach(g),damage:total*.3/strikes,method:'star',procScale:budget,originX:p.x,forward:true,
        fx:{type:'petalCut',r:150*reach(g),variant:i%2},sound:'finisher'});
      // A ranged finishing edge keeps airborne and distant targets reachable.
      for(let i=0;i<count;i++)shot(g,{vx:p.facing*850,vy:(i-(count-1)/2)*65,r:20,life:1.5,damage:total*(strikes?.7:1)/count,procScale:budget/count,method:'star',pierce,visual:'blade'});
      g.effect('bladePath',p.x,p.y-65,300,'#f3b99b',.4,{dir:p.facing});
    }else{
      p.vx+=p.facing*440;job.follow=1.2+(g.mods.swordEncore?.35:0);
      queue(g,{x:p.x+p.facing*135,y:p.y-60,r:150*reach(g),damage:damage*power*(1+edge*.16),method:'star',procScale:1,originX:p.x,forward:true,fx:{type:'petalCut',r:150*reach(g)}});
    }
    g.sound.play('finisher',full?.85:.65);
  } else if(cls===1) {
    const target=frontTarget(g),fallback={x:target?.x??p.x+p.facing*240,y:(target?.y??p.y)-(target?.boss?85:50),power:1};
    const nodes=job.stars.length?job.stars.map(s=>({...s})): [fallback];job.stars=[];
    const total=damage*power*(1+(nodes.length-1)*.18),perNode=total/nodes.length;
    nodes.forEach((node,i)=>{
      const delay=(full?.48:.08)+i*.13,r=(full?175:135)+(g.mods.starLens?25:0),strength=1+(node.power-1)*.1;
      if(full)g.combatFields.push({type:'gravity',x:node.x,y:node.y,r:r+65,life:delay,maxLife:delay,pull:620,method:'star'});
      queue(g,{time:delay,x:node.x,y:node.y,r,damage:perNode*strength,method:'star',procScale:procScale/nodes.length,fx:{type:'starCollapse',r,life:.5},sound:'constellation'});
      g.effect('starTarget',node.x,node.y,r,'#bdc9f3',delay,{power:node.power});
      if(full)g.effect('starFall',node.x,node.y-240,80,'#bdc9f3',delay,{fromY:node.y-240,landingY:node.y});
      if(i>0)g.effect('constellationLink',nodes[i-1].x,nodes[i-1].y,0,'#b9caf5',delay+.2,{tx:node.x,ty:node.y});
    });
    if(g.mods.starLens)plantStar(g,p.x,p.y-60);
    cast(g,'cast',45);
  } else if(cls===2) {
    const field=g.combatFields.find(f=>f.source==='prayer-skill'&&f.life>0);
    if(field){
      const chimes=job.chimes;job.chimes=0;field.life=0;
      const total=(38+chimes*23)*p.character.damage*power*(full?1.2:1),hits=new Set();
      // The two arms share victims: the centre must not take double damage.
      for(const vertical of [false,true])queue(g,{time:.1,x:field.x,y:field.y,r:field.r,shape:'box',w:vertical?105:field.r*2.4,h:vertical?field.r*2.4:105,hitSet:hits,
        damage:total,method:'star',procScale:2,heal:chimes?3:0,fx:{type:'choirCross',r:field.r,vertical},sound:'choir'});
      p.skillCd=2.2/haste(g);g.text('圣歌收束',field.x,field.y-field.r-15,'#8bc6af');
    }else{
      const x=p.x+p.facing*110,y=p.y-50,r=full?220:160,life=full?4.2:2.4,ticks=full?6:3;
      queue(g,{time:.08,x,y,r,damage:damage*power,method:'star',procScale:full?1:.55,fx:{type:'bloom',r}});
      g.combatFields.push({type:'sanctuary',source:'prayer-skill',x,y,r,life,maxLife:life,tick:.6,interval:.6,ticksLeft:ticks,damage:damage*(full?.3:.22)*power,heal:full?2:1,
        method:'star',procScale:(full?1:.45)/ticks,airborne,dir:p.facing,color:'#a4dcca'});
      g.sound.play('choir',.6);
    }
  } else if(cls===3) {
    const counter=p.guardCounter>0,resolve=job.resolve;job.resolve=0;p.guardCounter=0;
    const powerGain=1+resolve*.08;
    p.vx=p.facing*(full?900:540);p.invuln=Math.max(p.invuln,full?.3:.15);
    queue(g,{time:.08,x:p.x+p.facing*135,y:p.y-60,r:150,shape:'box',w:280,h:110,damage:damage*(counter?1.35:1)*powerGain*power,method:'star',procScale,stagger:1+resolve*.35+(g.mods.bastionOath?.4:0),originX:p.x,forward:true,force:full||counter,shield:full?8:3,shieldCap:35,fx:{type:counter?'shieldSweep':'thrust',r:180},sound:counter?'counter':null});
    if(counter)g.text('盾卫反击',p.x,p.y-120,'#8ac8c6');
    guardEffect(g,'rush');g.sound.play('dash',.8);
  } else {
    const bottles=count+1;
    const reaction=new Set(g.enemies.filter(e=>e.hp>0&&e.exposed>0).map(e=>e.id));
    const catalysis={spent:new Set(),hits:new Set(),count:0};
    for(let i=0;i<bottles;i++)shot(g,{...flaskAim(g,(i-(bottles-1)/2)*42),method:'star',damage:damage*power/bottles,procScale:procScale*(full?.6:1)/bottles,r:15,life:1.7,visual:'flask',color:'#eac9e7',detonate:true,splash:full?135:95,field:full,reaction,expose:3,catalysis,alchemyPower:power});
  }
  if(cls===4)g.sound.play('flask',.75);if(full)g.impact(.6);
}

export function classUltimate(g) {
  const p=g.player,cls=p.character.classId||0,damage=220*p.character.damage,method='ultimate',airborne=!p.grounded,job=jobState(g);
  if(cls===0) {
    resolveAttack(g,{x:p.x+p.facing*300,y:p.y-65,r:340,w:680,h:240,shape:'box',damage:damage*.6,method,airborne,dir:p.facing,originX:p.x,forward:true,mark:false,fx:{type:'slash',r:340,ultimate:true,life:.45}});
    for(let i=0;i<3;i++)queue(g,{time:.22+i*.16,x:p.x+p.facing*(230+i*65),y:p.y-65,r:210,damage:damage*.2,method,originX:p.x,forward:true,fx:{type:'petalCut',r:210,variant:i%2,ultimate:true},sound:'finisher'});
    job.edge=3;job.edgeLife=8;
    p.hp=Math.min(p.maxHp,p.hp+12);
  } else if(cls===1) {
    const targets=g.enemies.filter(e=>e.hp>0&&Math.abs(e.x-p.x)<900&&Math.abs(e.y-p.y)<420).sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x)).slice(0,3);
    for(let i=0;i<3;i++){
      const e=targets[i%Math.max(1,targets.length)],x=e?.x??p.x+p.facing*(180+i*180),y=(e?.y??p.y)-50;
      queue(g,{time:.15+i*.24,x,y,r:165,damage:damage*.45,method,fx:{type:'meteor',r:165,ultimate:true,life:.55}});
      g.effect('spellTarget',x,y,165,tint(g),.15+i*.24);
      plantStar(g,x,y);
    }
  } else if(cls===2) {
    job.chimes=3;
    p.hp=Math.min(p.maxHp,p.hp+25);gainShield(p,24);
    resolveAttack(g,{x:p.x,y:p.y-60,r:430,damage:damage*.6,method,airborne,dir:p.facing});
    g.effect('prayer',p.x,p.y-60,350,tint(g),.6,{dir:p.facing,ultimate:true});
    g.combatFields.push({type:'sanctuary',x:p.x,y:p.y-50,r:350,life:4,maxLife:4,tick:.7,interval:.7,damage:damage*.12,heal:2,method,airborne,dir:p.facing,color:'#a4dcca'});
  } else if(cls===3) {
    job.resolve=3;
    gainShield(p,30);
    resolveAttack(g,{x:p.x+p.facing*280,y:p.y-60,r:330,w:680,h:180,shape:'box',originX:p.x,forward:true,damage:damage*.7,method,airborne,dir:p.facing,force:true,mark:false,fx:{type:'thrust',r:340,ultimate:true,life:.4}});
    for(let i=0;i<3;i++)shot(g,{y:p.y-60+(i-1)*28,vx:p.facing*1000,life:.9,damage:damage*.2,method,pierce:8,visual:'lance',r:22});
    g.combatFields.push({type:'bastion',x:p.x,y:p.y-60,r:190,life:4,maxLife:4,dir:p.facing,method});
  } else {
    for(let i=0;i<3;i++){
      const x=p.x+p.facing*(95+i*200),y=p.y-50;
      const delay=.12+i*.22;
      queue(g,{time:delay,x,y,r:180,damage:damage*.5,method,expose:4,reagent:i,fx:{type:'alchemy',r:180,ultimate:true,life:.55}});
      g.effect('spellTarget',x,y,180,tint(g),delay);
      g.combatFields.push({type:'reaction',x,y,r:160,delay,life:3,maxLife:3,tick:.6,interval:.65,damage:damage*.08,expose:3,method,airborne,dir:p.facing,color:'#d5b1e4'});
    }
  }
}

export function resolveAttack(g, a) {
  let hit=false;
  if(a.fx)g.effect(a.fx.type,a.x,a.y,a.fx.r,a.color||tint(g),a.fx.life??(a.fx.type==='thrust'?.24:.4),{dir:a.dir,...a.fx});
  if(a.sound)g.sound.play(a.sound,.8);
  for(const e of [...g.enemies]) {
    if(e.hp<=0||e.submerged||a.hitSet?.has(e.id)||a.forward&&(e.x-a.originX)*a.dir<-e.radius)continue;
    const centerY=e.y-(e.boss?85:40);
    const inside=a.shape==='box'?Math.abs(e.x-a.x)<a.w/2+e.radius&&Math.abs(centerY-a.y)<a.h/2+e.radius:Math.hypot(e.x-a.x,centerY-a.y)<a.r+e.radius;
    const reacting=a.reaction?.has(e.id)&&e.exposed>0;
    if(!inside||!g.damageEnemy(e,a.damage*(reacting?1.25:1),a.method,a.dir,!!a.secondary,false,a))continue;
    hit=true;
    a.hitSet?.add(e.id);
    if(a.catalysis)catalyze(g,e,a);
    if(reacting)g.effect('alchemy',e.x,centerY,75,'#d5b1e4',.3,{dir:a.dir});
    if(a.expose){e.exposed=Math.max(e.exposed||0,a.expose);e.slow=Math.max(e.slow||0,1.5);}
    if(a.launch&&!e.boss&&e.hp>0){g.breakImpact(e,a.damage,a.dir);e.vy=-510;e.grounded=false;e.stun=.6;}
    else if(a.force&&!e.boss&&e.hp>0)g.breakImpact(e,a.damage,a.dir);
  }
  if(hit){
    if(a.mark!==false&&a.method!=='ultimate')g.addMark(a.method==='flow'?'flow':a.method==='blade'?'blade':'star');
    if(a.shield)gainShield(g.player,a.shield,a.shieldCap??30);
    const p=g.player;
    if(a.heal&&Math.hypot(p.x-a.x,p.y-50-a.y)<a.r){p.hp=Math.min(p.maxHp,p.hp+a.heal);g.effect('heal',p.x,p.y-60,60,'#b5e6cf',.4);}
  }
  return hit;
}

function catalyze(g,first,a) {
  const circuit=a.catalysis,cap=g.mods.chainReaction?6:4,waiting=[first];
  while(waiting.length&&circuit.count<cap){
    const e=waiting.shift();
    if(circuit.spent.has(e.id)||!e.reagents||e.submerged)continue;
    const mask=e.reagents;circuit.spent.add(e.id);circuit.count++;e.reagents=0;e.reagentLife=0;
    const mixed=[3,5,6,7].includes(mask),all=mask===7;
    const names={1:'焰露闪燃',2:'霜露凝结',4:'花露绽放',3:'霜火爆裂',5:'花火蔓延',6:'霜花禁锢',7:'万象盛放'};
    const color=all?'#e3b2e7':mask===3?'#f1b991':mask===6?'#a8ddd5':'#cfccaa';
    const r=all?165:mixed?125:85,damage=(all?48:mixed?28:10)*g.player.character.damage*(a.alchemyPower||1);
    g.text(names[mask],e.x,e.y-115,color,all);
    queue(g,{time:.07+circuit.count*.08,x:e.x,y:e.y-(e.boss?85:40),r,damage,method:a.method,dir:a.dir,airborne:a.airborne,procScale:0,periodic:true,
      hitSet:circuit.hits,force:mask===6,fx:{type:'reactionBloom',r,element:mask===3?'fire':mask===6?'water':'earth',reagents:mask},color,sound:'reaction'});
    if(mask&2)e.slow=Math.max(e.slow||0,all?3:2);
    if(mask===6&&!e.boss){e.root=Math.max(e.root||0,1.2);}
    if(mixed){
      const range=mask===5?320:245;
      const neighbors=g.enemies.filter(n=>n!==e&&n.hp>0&&!n.submerged&&n.reagents&&!circuit.spent.has(n.id)&&Math.hypot(n.x-e.x,n.y-e.y)<range);
      for(const n of neighbors){waiting.push(n);g.effect('reactionLink',e.x,e.y-45,0,color,.35,{tx:n.x,ty:n.y-45});}
    }
  }
}

export function burstFlask(g, s) {
  if(s.burstDone)return;s.burstDone=true;s.life=0;
  const reagent=REAGENTS[s.reagent];
  resolveAttack(g,{...s,r:s.splash,dir:Math.sign(s.vx)||g.player.facing,fx:{type:'alchemy',r:s.splash,element:reagent?.element}});
  if(s.field)g.combatFields.push({type:'reaction',x:s.x,y:s.y,r:s.splash,life:2.6,maxLife:2.6,tick:.6,interval:.6,damage:s.damage*.16,procScale:(s.procScale??1)/6,airborne:s.airborne,expose:2.5,method:s.method,dir:Math.sign(s.vx),color:'#d5b1e4'});
}

export function stepFields(g, dt) {
  for(const f of g.combatFields){
    if(f.delay>0){f.delay-=dt;continue;}
    if(f.type==='gravity'){
      f.life-=dt;
      for(const e of g.enemies)if(e.hp>0&&!e.boss&&!e.submerged&&Math.hypot(e.x-f.x,e.y-40-f.y)<f.r){
        const dx=f.x-e.x;e.x+=Math.sign(dx)*Math.min(Math.abs(dx),f.pull*dt);e.slow=Math.max(e.slow||0,.2);
      }
      continue;
    }
    if(f.type==='bastion'){
      f.life-=dt;
      for(const s of g.projectiles)if(!s.friendly&&s.life>0&&Math.hypot(s.x-f.x,s.y-f.y)<f.r){s.life=0;g.effect('guard',s.x,s.y,45,'#b5e9e9',.2,{dir:f.dir,phase:'block'});}
      continue;
    }
    f.life-=dt;f.tick-=dt;if(f.life<=0||f.tick>0)continue;f.tick+=f.interval;
    if(f.ticksLeft!==undefined){if(f.ticksLeft<=0)continue;f.ticksLeft--;}
    resolveAttack(g,{...f,periodic:true});
    g.effect(f.type==='reaction'?'alchemy':'bloom',f.x,f.y,f.r*.7,f.color,.4);
  }
  g.combatFields=g.combatFields.filter(f=>f.life>0);
}
