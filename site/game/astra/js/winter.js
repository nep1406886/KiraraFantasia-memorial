import {clamp} from './math.js';
import {VISITORS,visitorArt} from './field-finds.js';

export const WINTER_ROOM='forge-steps';
export const WINTER_ID='winter-general';
export const WINTER_ART=visitorArt(VISITORS[WINTER_ROOM]);
export const WINTER_BATTLE_ART='./assets/winter/battle.webp';
export const WINTER_FIRESIDE_ART='./assets/winter/fireside.webp';
export const WINTER_KIT={name:'冬将军',primary:'飞雪令',skill:'六出霜花',ultimate:'长冬行列',touch:'霜花',chargeTime:.85,cooldown:[.65,1.65],
  desc:'飞雪命中结一枚雪印，最多三枚。按住技能键把霜花推向远处，松手消耗雪印扩大花阵。'};

export const WINTER_BOSS={name:'暗黒冬将軍 · 镜中影',hp:680,damage:15,maxStagger:190,radius:47,height:215,color:'#cab9ec',score:1800};
export const isBound=state=>state==='bound'||state==='victory'||state==='stayed';
export const eligibleForWinter=card=>card?.titleId===22;
export function departureWinter(card,part,roll=Math.random){
  return !part&&eligibleForWinter(card)&&roll()<0.15?'bound':undefined;
}
export function winterForm(card){
  return {id:WINTER_ID,name:'暗黒冬将軍',characterName:'暗黒冬将軍',classId:-1,className:'冬将军',elementName:'雪',
    hp:card.hp,speed:335,damage:1,color:'#b4a1df',portrait:WINTER_ART};
}
export function frostTarget(g){
  const p=g.player,q=p.charge,seals=p.job?.snow||0;
  return {x:clamp(p.x+p.facing*(98+q*225),24,g.currentRoom.width-24),y:p.y-57,r:66+q*42+seals*17};
}
function gesture(p,time){
  p.attackFacing=p.facing;p.anim='attack';p.animTime=0;p.attackDuration=time;p.attackTime=time;p.attackCd=time;
}
export function winterPrimary(g,kind){
  const p=g.player,dir=p.facing;
  gesture(p,.29/(1+(g.mods.haste||0)));
  const aim=kind==='launcher'?-.75:kind==='plunge'?.9:0;
  g.projectiles.push({x:p.x+dir*21,y:p.y-65,vx:dir*Math.cos(aim)*680,vy:Math.sin(aim)*680,r:15,life:.95,
    damage:22*p.character.damage,method:'blade',friendly:true,pierce:1,hit:new Set(),visual:'snowflake',color:'#c9bcf2',snowSeal:true,launch:kind==='launcher'});
  g.sound.play('spell',.45);
}
function blossom(g,target,delay,damage,method){
  g.effect('snowBud',target.x,target.y,target.r,'#b9a1d8',delay);
  g.pendingAttacks.push({...target,time:delay,dir:g.player.facing,method,damage,color:'#c4b7ec',
    fx:{type:'snowBloom',r:target.r,life:.44},sound:'choir',stagger:1.3});
}
export function winterSkill(g){
  const p=g.player,q=p.charge,seals=p.job.snow||0,target=frostTarget(g);
  p.charging=false;p.charge=0;p.job.snow=0;
  p.skillCd=(q>=1?1.65:.65)/(1+(g.mods.haste||0));gesture(p,.24);
  blossom(g,target,.11,(31+q*35+seals*16)*(1+(g.mods.spellCount||0)*.2), 'star');
}
export function winterUltimate(g){
  const p=g.player;
  for(let i=0;i<3;i++)blossom(g,{x:clamp(p.x+p.facing*(90+175*i),32,g.currentRoom.width-32),y:p.y-62,r:132},.20+.22*i,100,'ultimate');
}

// The mirror freezes each attack's footprint before it hits. A jump clears the sweep;
// walking out of the marked circle or into the gap defeats the other two patterns.
export function stepWinterBoss(g,e,dt){
  if(e.broken>0){e.broken=Math.max(0,e.broken-dt);return;}
  const p=g.player;
  e.phase=e.hp<e.maxHp*.5?2:1;
  if(e.state==='windup'){
    e.timer-=dt;if(e.timer<=0){e.state='idle';e.anim='idle';}return;
  }
  e.facing=p.x>=e.x?1:-1;
  if(e.cd>0){if(Math.abs(p.x-e.x)>240)e.x+=e.facing*85*dt;return;}
  const shape=e.pattern++%(e.phase===2?3:2),delay=e.phase===2?.76:.95;
  const warn=geometry=>g.threats.push({sourceId:e.id,damage:e.damage,delay,maxDelay:delay,life:.22,color:'#ac85d6',...geometry});
  if(shape===0)warn({shape:'circle',x:p.x,y:p.y-40,radius:91,label:'落雪印 · 离开花心'});
  else if(shape===1)warn({shape:'rect',x:e.x+e.facing*350,y:e.y,w:710,h:64,label:'霜潮 · 跃过地面'});
  else for(const side of [-1,1])warn({shape:'rect',x:p.x+side*163,y:p.y,w:236,h:340,label:'双帘 · 留在空隙'});
  e.state='windup';e.anim='attack';e.timer=delay;e.cd=delay+(e.phase===2?.95:1.3);
}
