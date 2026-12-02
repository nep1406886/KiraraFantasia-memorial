import {flaskAim} from './class-combat.js';
import {frontTarget} from './class-state.js';
import {WINTER_ART,WINTER_BATTLE_ART,WINTER_ID,frostTarget} from './winter.js';

const TAU=Math.PI*2;
function snowflake(c,x,y,r,angle=0){
  c.save();c.translate(x,y);c.rotate(angle);c.beginPath();
  for(let i=0;i<6;i++){
    c.moveTo(0,0);c.lineTo(r,0);
    for(const s of [-1,1]){c.moveTo(r*.51,0);c.lineTo(r*.75,s*r*.23);}
    c.rotate(TAU/6);
  }
  c.stroke();c.restore();
}

export function drawWinterActor(renderer,actor,height){
  const idle=renderer.load(WINTER_ART),battle=renderer.load(WINTER_BATTLE_ART);
  const attacking=actor.charging || actor.attackTime>0 || actor.state==='windup';
  const image=attacking && battle.naturalWidth ? battle : idle;
  if(!image.naturalWidth)return false;
  const c=renderer.ctx,still=renderer.g.settings.reducedMotion;
  const leaning=still?0:actor.charging?-.055*actor.charge:actor.attackTime>0?.07:Math.max(-.045,Math.min(.045,(actor.vx||0)*actor.facing/6000));
  const floating=still?0:Math.sin(actor.animTime*4)*2;
  c.save();c.translate(actor.x,actor.y+floating);c.scale(actor.facing,1);c.rotate(leaning);
  const w=height*image.naturalWidth/image.naturalHeight;
  if(actor.boss){c.shadowColor='#8860ae';c.shadowBlur=9;}
  c.drawImage(image,-w/2,-height,w,height);c.restore();return true;
}

export function drawSnowEffect(renderer,e){
  if(e.type!=='snowBud'&&e.type!=='snowBloom')return false;
  const c=renderer.ctx,t=1-e.life/e.maxLife,bud=e.type==='snowBud';
  c.save();c.strokeStyle=bud?'#d9ceff':'#eeeaff';c.fillStyle='#75629a';
  c.globalAlpha=bud?.47:Math.min(1,(1-t)*1.8);c.lineWidth=bud?2:3;
  c.beginPath();c.arc(e.x,e.y,e.r,0,TAU);c.stroke();
  c.globalAlpha*=.23;c.fill();c.globalAlpha*=4;
  snowflake(c,e.x,e.y,e.r*(bud?.18+t*.35:.68+t*.26),Math.PI/6);
  c.restore();return true;
}
export function drawSnowShot(renderer,s){
  const c=renderer.ctx;c.save();c.strokeStyle='#5a487e';c.lineWidth=5;snowflake(c,s.x,s.y,s.r,renderer.g.clock*3);
  c.strokeStyle='#eadfff';c.lineWidth=2;snowflake(c,s.x,s.y,s.r,renderer.g.clock*3);c.restore();
}

// Read the same nodes, ballistic velocity and frost footprint used on release.
export function drawCharge(renderer,p){
  const g=renderer.g,c=renderer.ctx,cls=p.character.classId,q=p.charge;
  if(cls===3)return; // The knight's live front shield already shows its facing.
  const ring=(x,y,r)=>{c.beginPath();c.arc(x,y,r,0,TAU);c.stroke();};
  c.save();c.lineWidth=q>=1?2.5:1.6;c.strokeStyle=q>=1?'#ffe6ac':'#e1dcf2';c.setLineDash([5,7]);
  if(p.character.id===WINTER_ID){
    const {x,y,r}=frostTarget(g);ring(x,y,r);c.setLineDash([]);snowflake(c,x,y,12+q*17,Math.PI/6);
  }else if(cls===0){
    const x=p.x+p.facing*40,y=p.y-62;
    c.beginPath();c.moveTo(x,y);c.lineTo(x+p.facing*(q>=1?310:130),y);c.stroke();
  }else if(cls===1){
    const e=frontTarget(g),nodes=p.job.stars.length?p.job.stars:[{x:e?.x??p.x+p.facing*240,y:(e?.y??p.y)-(e?.boss?85:50)}];
    for(const n of nodes)ring(n.x,n.y,(q>=1?175:135)+(g.mods.starLens?25:0));
  }else if(cls===2){
    const field=g.combatFields.find(f=>f.source==='prayer-skill'&&f.life>0);
    if(field){const {x,y,r}=field;c.strokeRect(x-r*1.2,y-52.5,r*2.4,105);c.strokeRect(x-52.5,y-r*1.2,105,r*2.4);}
    else ring(p.x+p.facing*110,p.y-50,q>=1?220:160);
  }else if(cls===4){
    const {vx,vy,gravity}=flaskAim(g);c.beginPath();
    for(let i=0;i<=16;i++){const t=.6*i/16,x=p.x+p.facing*42+vx*t,y=p.y-62+vy*t+gravity*t*t/2;i?c.lineTo(x,y):c.moveTo(x,y);}c.stroke();
  }
  c.setLineDash([]);c.lineWidth=3;c.beginPath();c.arc(p.x+p.facing*27,p.y-78,11,-Math.PI/2,-Math.PI/2+TAU*q);c.stroke();c.restore();
}
