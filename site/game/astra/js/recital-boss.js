import {clamp} from './math.js';

const MOVES=['sweep','silence','cadenza'];
const DIRECTIONS={sweep:'低音扫弦 · 跳过地面',silence:'休止符 · 进入留白',cadenza:'失谐长音 · 用乐句打断'};
export function lyreCue(e){return e.broken>0?'断弦 · 集中攻击':e.state==='windup'?DIRECTIONS[e.moveId]:'收弦 · 靠近出手';}
function band(g,e,x,y,w,h,delay,label){
  if(w<=0)return;
  g.threats.push({shape:'rect',x,y,w,h,delay,maxDelay:delay,life:.24,damage:e.damage,
    sourceId:e.id,color:'#db857f',label});
}
function startMove(g,e){
  const room=g.currentRoom,p=g.player;
  const move=MOVES[e.pattern++%MOVES.length];
  const windup=move==='cadenza'?2.15:move==='silence'?1.38:1.05;
  e.state='windup';e.moveId=move;e.timer=windup;e.aiAction={windup};e.anim='skill';e.animTime=0;e.nativeClip=move==='cadenza'?'charge_skill':'skill_1';
  const floor=room.ground,w=room.width;
  if(move==='sweep'){
    band(g,e,w/2,floor,w,70,windup,'低弦 · 起跳');
    if(e.phase===2)band(g,e,w/2,floor,w,70,windup+.93,'回弦 · 再跳');
  }else if(move==='silence'){
    const gap=e.phase===2?175:235;
    // From either wall the gap can still be reached on foot in the warning time.
    const center=clamp(p.x+(p.x<e.x?175:-175),gap/2+12,w-gap/2-12);
    const left=center-gap/2,right=center+gap/2;
    band(g,e,left/2,floor,left,floor,windup,'禁奏区');
    band(g,e,(w+right)/2,floor,w-right,floor,windup,'禁奏区');
    g.effect('restLane',center,floor,gap/2,'#bff3d9',windup);
  }else{
    band(g,e,w/2,floor,w,124,windup,'重音 · 打断或跳跃');
    g.effect('lyreCharge',e.x,e.y-116,107,'#ffe8ad',windup,{owner:e.id});
    g.sound.play('recitalReady',.8);
  }
}
export function severLyre(g,e){
  if(e.state!=='windup'||e.moveId!=='cadenza'||e.broken>0||e.hp<=0)return;
  e.broken=2.4;e.stagger=0;e.staggerWardUntil=g.clock+5.4;e.state='idle';e.cd=1.1;e.anim='hit';e.aiAction=null;
  for(const t of g.threats)if(t.sourceId===e.id&&t.delay>0)t.life=0;
  g.recital.breaks++;g.stats.score+=300;g.player.energy=Math.min(100,g.player.energy+18);
  g.effect('break',e.x,e.y-110,175,'#ffe1a4',.55);g.impact(2.4);g.sound.play('break');
  g.text('断弦独奏',e.x,e.y-e.height-18,'#fff0b7',true);
}
export function stepLyre(g,e,dt){
  e.facing=g.player.x<e.x?-1:1;
  if(e.hp<=e.maxHp*.5&&e.phase===1){e.phase=2;g.ui.toast('变奏 · 回弦','低弦现在会折返，再跳一次。');}
  if(e.broken>0){e.anim='hit';e.broken=Math.max(0,e.broken-dt);e.cd=Math.max(.8,e.cd);e.aiAction=null;return;}
  if(e.state==='windup'){
    e.timer-=dt;
    if(e.timer<=0){e.state='recover';e.aiAction=null;e.timer=e.moveId==='sweep'&&e.phase===2?1.55:.8;e.anim='attack';e.animTime=0;g.sound.play('recitalDownbeat');}
    return;
  }
  if(e.state==='recover'){e.timer-=dt;if(e.timer<=0){e.state='idle';e.cd=e.phase===2?.75:1.05;}return;}
  e.anim='idle';if(e.cd<=0)startMove(g,e);
}
