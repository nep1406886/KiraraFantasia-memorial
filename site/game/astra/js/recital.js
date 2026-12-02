import {BOONS} from './data.js';

import {gainShield} from './class-combat.js';

// A performance is a single sitting. Only the high score goes into preferences.
export const PARTS = {
  ribbon: {name:'弓弦横扫', tag:'贯穿 · 直线', color:'#ffba9f', glyph:'≋', detail:'向面前挥出一道长弦，贯穿一整列敌人。'},
  bell: {name:'花钟合鸣', tag:'护身 · 近战', color:'#a2e5d0', glyph:'❀', detail:'敲响身边的花钟，震击四周，并获得 8 点护盾。'},
  rain: {name:'星雨拨奏', tag:'锁定 · 远程', color:'#d6c3ff', glyph:'✧', detail:'在最近敌人的位置标下三颗落星，依次落下。'},
};
export const ARRANGEMENTS = [
  {id:'echo',name:'延迟重奏', boon:'ember-petal',detail:'乐句在原处重演，追加 45% 威力。'},
  {id:'relay',name:'交替织音', boon:'linked-stars',detail:'切换命中方式时，多点亮一枚音符。'},
  {id:'veil',name:'绒音护幕', boon:'gentle-rain',detail:'每次演奏再获得 12 点护盾。'},
];
const CODAS=['frost-letter','constellation','small-moon'];
export const ACTS = [
  {id:'recital-bower', name:'风起花台', biome:'forest', background:'scene_field.webp', hint:'击败两组守卫。跳上花台可抢先截击投手。',
    platforms:[{x:430,y:558,w:255},{x:850,y:496,w:220}], waves:[[['runner',525],['bomber',960,496]],[['lancer',720],['moth',510],['rabbit',1210]]]},
  {id:'recital-tide', name:'潮汐间奏', biome:'water', background:'scene_sea.webp', hint:'泉眼亮起后登上浮台，越过震波，先打断结界妖精。',
    platforms:[{x:290,y:552,w:205},{x:592,y:487,w:206,moving:true,rangeX:100,speed:.95},{x:1030,y:558,w:212}],
    hazards:[{type:'geyser',x:780,w:105,y:690,period:5,duration:1.05}], waves:[[['shell',690],['fairy',930],['runner',430]],[['hammer',1100],['rabbit',600],['bomber',1160,558]]]},
  {id:'recital-finale', name:'断弦大圣堂', biome:'astral',background:'scene_library.webp', hint:'弦碑吟唱长音时，用 R 命中它，抢回独奏。',
    platforms:[{x:345,y:554,w:190},{x:1235,y:554,w:150}], boss:'lyre', waves:[]},
].map(act=>({width:1500,height:810,ground:690,doors:[],reward:false,pace:act.boss?'boss':'patrol',spawns:[],...act,subtitle:act.hint}));

export const LYRE={name:'失弦的指挥者',sourceName:'弦乐器之石碑',modelId:3100,height:232,hp:1500,maxStagger:370,damage:16,radius:66,speed:0,score:2200,color:'#e8a6a1'};
export function createRecital(part){
  if(!Object.hasOwn(PARTS,part))throw new RangeError('未知乐句');
  return {part,act:0,wave:0,notes:3,lastNote:-Infinity,lastMethod:null,casts:0,breaks:0,arrangement:null};
}
function spawnWave(g){
  const run=g.recital,act=ACTS[run.act];
  for(const [kind,x,y] of act.waves[run.wave])g.spawnEnemy(kind,x,y??act.ground);
}
export function enterAct(g){
  const run=g.recital,act=ACTS[run.act];
  run.wave=0;run.lastMethod=null;run.lastNote=-Infinity;run.notes=Math.max(1,run.notes);
  g.loadRoom(act.id,null,act);
  if(!act.boss)spawnWave(g);
  else {
    // Open with the interrupt while the three entrance notes are guaranteed.
    const lyre=g.enemies.find(e=>e.kind==='lyre');lyre.pattern=2;lyre.cd=1.8;
  }
  g.ui.toast(act.name,act.hint);
}
export function advanceRecital(g,dt){
  const run=g.recital,act=ACTS[run.act];
  if(g.enemies.some(e=>e.hp>0)){g.clearTimer=0;return;}
  g.clearTimer+=dt;
  if(g.clearTimer<1)return;
  if(act.boss){g.finish(true);return;}
  if(run.wave+1<act.waves.length){
    run.wave++;g.clearTimer=0;spawnWave(g);g.ui.toast('第二组守卫入场',act.hint);return;
  }
  g.mode='intermission';g.input.clear();g.sound.play('recitalCadence',.8);g.sound.pause(true);g.ui.intermission();
}
export function draftOptions(g){
  if(g.recital.act===0)return ARRANGEMENTS;
  return CODAS.map(id=>{const b=BOONS.find(item=>item.id===id);return {id,boon:id,name:b.name,detail:b.desc};});
}
export function chooseArrangement(g,id){
  if(g.mode!=='intermission')return false;
  const choice=draftOptions(g).find(c=>c.id===id);if(!choice)return false;
  if(g.recital.act===0)g.recital.arrangement=choice.id;
  g.grantBoon(BOONS.find(b=>b.id===choice.boon));
  g.player.hp=Math.min(g.player.maxHp,g.player.hp+Math.round(g.player.maxHp*.28));
  g.player.energy=Math.min(100,g.player.energy+20);g.recital.notes=3;
  g.recital.act++;g.sound.play('reward');enterAct(g);return true;
}
export function recordNote(g,method){
  const run=g.recital,now=g.stats.time;
  if(run.notes>=3||now-run.lastNote<.36)return;
  const alternate=run.arrangement==='relay'&&run.lastMethod&&run.lastMethod!==method;
  run.notes=Math.min(3,run.notes+(alternate?2:1));run.lastNote=now;run.lastMethod=method;
  if(run.notes===3){g.sound.play('recitalReady',.65);g.effect('tuning',g.player.x,g.player.y-64,63,PARTS[run.part].color,.36);}
}
export function perform(g){
  const run=g.recital;if(!run||g.mode!=='playing'||run.notes<3)return false;
  const p=g.player,part=PARTS[run.part],dir=p.facing;
  run.notes=0;run.casts++;run.lastNote=g.stats.time;
  const attacks=[];
  const base={method:'resonance',dir,color:part.color,mark:false,recitalStrike:true,airborne:!p.grounded};
  if(run.part==='ribbon'){
    attacks.push({time:.09,x:p.x+dir*285,y:p.y-68,r:285,shape:'box',w:570,h:147,damage:96,fx:{type:'bowStroke',r:285,life:.36}});
  }else if(run.part==='bell'){
    gainShield(p,8,45);
    attacks.push({time:.08,x:p.x,y:p.y-60,r:245,damage:83,fx:{type:'flowerChord',r:245,life:.48}});
  }else{
    const near=g.enemies.filter(e=>e.hp>0&&!e.submerged&&Math.abs(e.x-p.x)<750).sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0];
    const x=near?.x??p.x+dir*285,y=(near?.y??p.y)-(near?.boss?85:45);
    for(let i=0;i<3;i++){
      const tx=x+(i-1)*65,time=.18+i*.14;
      attacks.push({time,x:tx,y,r:111,damage:36,procScale:1/3,fx:{type:'fallingNote',r:111,life:.34}});
      g.effect('spellTarget',tx,y,66,part.color,time);
    }
  }
  if(run.arrangement==='veil')gainShield(p,12,45);
  for(const attack of attacks){
    const hit={...base,...attack,damage:attack.damage*p.character.damage};g.pendingAttacks.push(hit);
    if(run.arrangement==='echo')g.pendingAttacks.push({...hit,secondary:true,time:hit.time+.56,damage:hit.damage*.45});
  }
  g.sound.play('recitalCast',1,['ribbon','bell','rain'].indexOf(run.part));
  g.effect('tuning',p.x,p.y-65,80,part.color,.33);return true;
}
