// Presentation only: geometry never owns hit detection or consumes gameplay RNG.
import {clamp} from './math.js';
import {classKit} from './class-combat.js';
import {drawSpecialField} from './class-vfx.js';
const TAU=Math.PI*2;
const mix=(a,b,t)=>a+(b-a)*t;

function glow(c,x,y,r,color,opacity=.4){
  const g=c.createRadialGradient(x,y,0,x,y,Math.max(1,r));
  g.addColorStop(0,color);g.addColorStop(1,color+'00');
  c.save();c.globalAlpha*=opacity;c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);c.restore();
}

function rune(renderer,x,y,r,color,rotation=0,alpha=1){
  const c=renderer.ctx;c.save();c.translate(x,y);c.rotate(rotation);c.globalAlpha*=alpha;c.strokeStyle=color;c.lineWidth=1.5;c.shadowColor='#12233c';c.shadowBlur=3;
  for(const scale of [1,.86]){c.beginPath();c.arc(0,0,r*scale,0,TAU);c.stroke();}
  for(let side=0;side<2;side++){c.beginPath();for(let i=0;i<3;i++){const a=i*TAU/3+side*Math.PI/3,x=Math.cos(a)*r*.72,y=Math.sin(a)*r*.72;i?c.lineTo(x,y):c.moveTo(x,y);}c.closePath();c.stroke();}
  for(let i=0;i<8;i++){const a=i*TAU/8;renderer.star(Math.cos(a)*r,Math.sin(a)*r,4,color,a);}
  c.restore();
}

export function drawEffect(renderer,f){
  const c=renderer.ctx,g=renderer.g,p=clamp(1-f.life/f.maxLife,0,1),fade=1-p,color=f.color||'#ffe4b0';
  const types=['slash','enemySlash','hit','shatter','break','resonance','ultimate','cast','aegis','parry','dash','trail','bolt','pillar','guard','wardLink'];
  if(!types.includes(f.type))return false;
  c.save();c.globalAlpha=Math.min(1,fade*4);c.lineCap='round';
  if(f.type==='wardLink'){
    c.strokeStyle='#95c6ae';c.lineWidth=2;c.globalAlpha=.7;c.setLineDash([5,6]);c.lineDashOffset=-g.clock*30;
    c.beginPath();c.moveTo(f.x,f.y);c.quadraticCurveTo((f.x+f.tx)/2,Math.min(f.y,f.ty)-55,f.tx,f.ty);c.stroke();c.setLineDash([]);
    rune(renderer,f.tx,f.ty,44,'#b0dec8',g.clock*.2,.8);
  }else if(f.type==='guard'){
    const held=f.phase==='hold',strength=held?.45+.35*(f.charge||0):fade;
    c.translate(f.x,f.y);c.scale(f.dir||1,1);c.globalAlpha=strength;
    glow(c,10,0,66,'#b5e9e9',.18);
    // Solid cells face the threat; smaller trailing motes stay near the body.
    for(const [x,y] of [[17,0],[17,-28],[17,28],[-3,-14],[-3,14],[37,-14],[37,14]]){
      c.beginPath();for(let i=0;i<6;i++){const a=i*TAU/6,px=x+Math.cos(a)*11,py=y+Math.sin(a)*15;i?c.lineTo(px,py):c.moveTo(px,py);}c.closePath();
      c.fillStyle='#b5e9e970';c.strokeStyle=f.charge>=1?'#fff0bf':'#e7fff8';c.lineWidth=2;c.fill();c.stroke();
    }
    for(const y of [-32,0,32])renderer.star(-25,y,3,'#e5fff9',0);
    if(f.phase==='block'){c.strokeStyle='#fff5cc';c.lineWidth=3*fade;c.beginPath();c.ellipse(32,0,12+p*20,48+p*18,0,-Math.PI/2,Math.PI/2);c.stroke();}
  }else if(['slash','enemySlash'].includes(f.type)){
    c.translate(f.x,f.y);c.scale(f.dir||1,1);c.rotate(f.variant===3?-1.15:f.variant===1?-.6:.3);
    const r=f.r*(.72+.28*Math.sin(p*Math.PI/2)),sweep=p*.8;
    // A translucent ribbon surrounds a crisp core, following the direction of the cut.
    for(let layer=0;layer<3;layer++){
      c.globalAlpha=(layer===0?.18:layer===1?.55:.95)*Math.min(1,fade*3);c.fillStyle=layer===2?'#fffbea':color;
      const outer=r*(1.08-layer*.065),inner=outer-r*(layer===0?.35:layer===1?.19:.045);
      c.beginPath();c.arc(0,0,outer,-2.05+sweep,.85+sweep);c.arc(-8,5,inner,.85+sweep,-2.05+sweep,true);c.closePath();c.fill();
    }
    c.globalAlpha=fade*.8;
    for(let i=0;i<7;i++){const a=-2+i*.45+sweep;renderer.star(Math.cos(a)*r,Math.sin(a)*r,2+(f.fin?5:3)*fade,'#fff0c9',a);}
  }else if(['hit','shatter','break','parry'].includes(f.type)){
    c.translate(f.x,f.y);c.rotate((f.dir||1)*.35);glow(c,0,0,f.r*1.7,color,.55*fade);
    const rays=f.type==='hit'?6:12;
    for(let i=0;i<rays;i++){
      const a=i*TAU/rays+.2,inner=f.r*p*.5,outer=f.r*(.35+p)*(.65+(i%3)*.22);
      c.strokeStyle=i%2?color:'#fff9df';c.lineWidth=(i%2?2:4)*fade;c.beginPath();c.moveTo(Math.cos(a)*inner,Math.sin(a)*inner);c.lineTo(Math.cos(a)*outer,Math.sin(a)*outer);c.stroke();
      if(f.type!=='hit')renderer.star(Math.cos(a)*outer,Math.sin(a)*outer,5*fade,color,a);
    }
    renderer.star(0,0,f.r*.7*fade,'#fffdf0',p*.2);
    c.strokeStyle=color;c.lineWidth=2*fade;c.beginPath();c.arc(0,0,Math.max(1,f.r*p),0,TAU);c.stroke();
  }else if(['resonance','ultimate','cast','aegis'].includes(f.type)){
    const big=f.type==='ultimate',r=big?Math.min(330,f.r)*(.55+p*.65):f.r*(.5+p*.5);
    if(big){
      const veil=c.createRadialGradient(f.x,f.y,r*.15,f.x,f.y,r*1.2);veil.addColorStop(0,'#172b4c08');veil.addColorStop(.7,'#24345135');veil.addColorStop(1,'#24345100');
      c.fillStyle=veil;c.fillRect(f.x-r*1.2,f.y-r*1.2,r*2.4,r*2.4);
      c.strokeStyle=color;c.lineWidth=4*fade;c.beginPath();c.arc(f.x,f.y,r,-Math.PI*.35+p,Math.PI*.35+p);c.stroke();
      c.beginPath();c.arc(f.x,f.y,r,Math.PI*.65+p,Math.PI*1.35+p);c.stroke();
    }
    glow(c,f.x,f.y,r*1.25,color,(big?.23:.3)*fade);
    rune(renderer,f.x,f.y,r,color,p*(big?.35:-.7),fade*.8);
    c.save();c.translate(f.x,f.y);c.scale(1,.3);rune(renderer,0,130,r*.9,'#fff3c4',-p,fade);c.restore();
    const count=big?12:8;
    for(let i=0;i<count;i++){
      const a=i*TAU/count+p*.25,d=r*(big?1.2:1);renderer.star(f.x+Math.cos(a)*d,f.y+Math.sin(a)*d,3+9*fade,color,a);
      if(big){c.strokeStyle=color;c.globalAlpha=fade*.5;c.lineWidth=1;c.beginPath();c.moveTo(f.x+Math.cos(a)*r*.55,f.y+Math.sin(a)*r*.55);c.lineTo(f.x+Math.cos(a)*r*1.9,f.y+Math.sin(a)*r*1.9);c.stroke();}
    }
  }else if(f.type==='dash'||f.type==='trail'){
    const dir=f.dir||1;c.translate(f.x,f.y);c.scale(dir,1);
    const gradient=c.createLinearGradient(-f.r,0,f.r*.3,0);gradient.addColorStop(0,color+'00');gradient.addColorStop(.75,color+'90');gradient.addColorStop(1,'#fffaf4');
    c.strokeStyle=gradient;
    for(let i=-1;i<=1;i++){c.lineWidth=(i===0?10:2)*fade;c.beginPath();c.moveTo(-f.r*(1+p*.5),i*20);c.quadraticCurveTo(-f.r*.4,i*6,f.r*p*.4,0);c.stroke();}
    for(let i=0;i<4;i++)renderer.star(-f.r*(i/4+p*.3),Math.sin(i*2)*18,4*fade,'#fff4db',p);
  }else if(f.type==='bolt'){
    const tx=Number.isFinite(f.tx)?f.tx:f.x,ty=Number.isFinite(f.ty)?f.ty:f.y;
    for(const [width,alpha,tint] of [[10,.13,color],[3,.8,color],[1,1,'#fff7e6']]){c.lineWidth=width;c.globalAlpha=alpha*fade;c.strokeStyle=tint;c.beginPath();c.moveTo(f.x,f.y);for(let i=1;i<=7;i++){const t=i/7,offset=i===7?0:Math.sin(i*21.17)*17;c.lineTo(mix(f.x,tx,t)+offset*.4,mix(f.y,ty,t)+offset);}c.stroke();}
  }else if(f.type==='pillar'){
    const top=f.y-650,gradient=c.createLinearGradient(f.x,top,f.x,f.y);gradient.addColorStop(0,color+'00');gradient.addColorStop(.8,color+'90');gradient.addColorStop(1,'#fff9dd');
    c.globalAlpha=fade;c.fillStyle=gradient;c.fillRect(f.x-f.r*.6,top,f.r*1.2,650);c.fillStyle='#fff9ed';c.fillRect(f.x-3,top+100,6,550);
    c.save();c.translate(f.x,f.y);c.scale(1,.23);rune(renderer,0,0,f.r*(1+p),color,p,fade);c.restore();
  }
  c.restore();return true;
}

export function drawThreat(renderer,t){
  if(t.life<=0)return;
  const c=renderer.ctx,g=renderer.g,active=t.delay<=0,color=t.color||'#e5a18d';
  const progress=active?1:clamp(1-t.delay/(t.maxDelay||t.delay),0,1);
  c.save();c.strokeStyle=active?'#fff0d5':color;c.lineWidth=active?2.5:1.5;
  c.fillStyle=color+(active?'55':'20');c.beginPath();
  if(t.shape==='circle')c.arc(t.x,t.y,t.radius,0,TAU);else c.rect(t.x-t.w/2,t.y-t.h,t.w,t.h);
  c.fill();c.stroke();
  // Clip all ornamental fill to the exact collider boundary.
  c.save();c.clip();c.globalAlpha=active?.5:.12+progress*.2;c.strokeStyle=color;c.lineWidth=1;
  const left=t.shape==='circle'?t.x-t.radius:t.x-t.w/2,right=t.shape==='circle'?t.x+t.radius:t.x+t.w/2;
  const top=t.shape==='circle'?t.y-t.radius:t.y-t.h,bottom=t.shape==='circle'?t.y+t.radius:t.y;
  for(let x=left-(bottom-top);x<right;x+=32){c.beginPath();c.moveTo(x,bottom);c.lineTo(x+bottom-top,top);c.stroke();}
  const gradient=c.createLinearGradient(0,top,0,bottom);gradient.addColorStop(0,color+'00');gradient.addColorStop(1,color);c.fillStyle=gradient;c.globalAlpha=active?.45:.12;c.fillRect(left,top,right-left,bottom-top);
  c.restore();
  if(t.shape==='circle'){
    c.beginPath();c.lineWidth=4;c.arc(t.x,t.y,Math.max(1,t.radius-4),-Math.PI/2,-Math.PI/2+TAU*progress);c.stroke();
    rune(renderer,t.x,t.y,Math.min(36,t.radius*.42),color,0,.55);
  }else{
    c.fillStyle=color;c.fillRect(left,bottom-3,(right-left)*progress,3);
    for(const x of [left,right]){c.beginPath();c.moveTo(x,top+12);c.lineTo(x,top);c.lineTo(x+(x===left?12:-12),top);c.stroke();renderer.star(x,bottom,4,color);}
    if(active&&t.shape==='beam'){c.fillStyle='#fff3dc80';c.fillRect(t.x-2,top,4,t.h);}
  }
  const labelKey=`${t.sourceId}:${t.label}`;
  if(!active&&t.label&&t.x>g.camera+65&&t.x<g.camera+1375&&top>g.cameraY+80&&top<g.cameraY+790&&!renderer.threatLabels?.has(labelKey)){
    renderer.threatLabels?.add(labelKey);let y=top-18;
    if(g.player&&Math.abs(t.x-g.player.x)<110&&y>g.player.y-178&&y<g.player.y-15)y=g.player.y-178;
    c.font='600 14px "Microsoft YaHei",sans-serif';c.textAlign='center';c.lineJoin='round';c.lineWidth=3;
    c.strokeStyle='#362e2b';c.strokeText(t.label,t.x,y);c.fillStyle='#fff1d7';c.fillText(t.label,t.x,y);
  }
  c.restore();
}

export function drawProjectile(renderer,s){
  const c=renderer.ctx,color=s.color||'#d6ffed',speed=Math.hypot(s.vx,s.vy),a=Math.atan2(s.vy,s.vx);
  if(s.visual==='flask'){
    c.save();c.translate(s.x,s.y);c.rotate(renderer.g.clock*5*Math.sign(s.vx));
    c.shadowColor='#ddb4e4';c.shadowBlur=8;c.fillStyle='#fffcf3';c.strokeStyle='#aa7eae';c.lineWidth=2;
    c.beginPath();c.moveTo(-5,-12);c.lineTo(5,-12);c.lineTo(5,-5);c.bezierCurveTo(18,4,15,15,0,15);c.bezierCurveTo(-15,15,-18,4,-5,-5);c.closePath();c.fill();c.stroke();
    c.shadowBlur=0;c.fillStyle=color;c.beginPath();c.ellipse(0,7,10,6,0,0,Math.PI*2);c.fill();c.fillStyle='#bc91ad';c.fillRect(-6,-15,12,5);c.fillStyle='#ffffff';c.fillRect(-6,0,2,7);c.restore();return;
  }
  c.save();c.translate(s.x,s.y);c.rotate(a);
  const length=Math.min(95,speed*.08),tail=c.createLinearGradient(-length,0,s.r,0);tail.addColorStop(0,color+'00');tail.addColorStop(.75,color+'99');tail.addColorStop(1,'#fff9e7');
  c.fillStyle=tail;c.beginPath();c.moveTo(-length,0);c.quadraticCurveTo(-s.r,-s.r*.8,s.r,0);c.quadraticCurveTo(-s.r,s.r*.8,-length,0);c.fill();
  glow(c,0,0,s.r*2,color,.3);renderer.star(0,0,s.r,color,renderer.g.clock*.7);renderer.star(0,0,s.r*.45,'#fffcee',0);c.restore();
}

export function drawCombatFields(renderer){
  const c=renderer.ctx,g=renderer.g;
  for(const f of g.combatFields||[]){
    if(f.delay>0||f.life<=0||Math.abs(f.x-g.camera-720)>720+f.r||Math.abs(f.y-g.cameraY-405)>405+f.r)continue;
    if(drawSpecialField(renderer,f))continue;
    const alpha=Math.min(1,f.life/.4),holy=f.type==='sanctuary';
    c.save();c.globalAlpha=alpha;c.translate(f.x,f.y);
    const fill=c.createRadialGradient(0,0,10,0,0,f.r);fill.addColorStop(0,holy?'#e5fff633':'#ebcaff44');fill.addColorStop(1,'#ffffff00');c.fillStyle=fill;c.beginPath();c.arc(0,0,f.r,0,Math.PI*2);c.fill();
    c.strokeStyle=holy?'#84c9b8':'#bc8acb';c.lineWidth=2;c.setLineDash([5,9]);c.lineDashOffset=-g.clock*12;c.beginPath();c.arc(0,0,f.r,0,Math.PI*2);c.stroke();c.setLineDash([]);
    for(let i=0;i<6;i++){const a=i*Math.PI/3+g.clock*.18;renderer.star(Math.cos(a)*f.r,Math.sin(a)*f.r,6,holy?'#dbfff0':'#e3bcf0',a);}
    renderer.text(holy?(f.source==='prayer-skill'?'花庭 · K 收束':'圣域 · 圣歌'):'反应 · 易伤',0,f.r-15,13,holy?'#4d9e8b':'#9a65b1');c.restore();
  }
}

export function drawCutin(renderer){
  const g=renderer.g,cut=g.cinematic;if(!cut||cut.life<=0)return;
  const c=renderer.ctx,p=1-cut.life/cut.maxLife,fade=Math.min(1,p*9,(1-p)*5),character=g.player.character;
  c.save();c.globalAlpha=fade;c.translate(g.settings.reducedMotion?0:-35*(1-Math.min(1,p*6)),0);
  const y=165,gradient=c.createLinearGradient(0,0,500,0);gradient.addColorStop(0,'#14283bf5');gradient.addColorStop(.8,'#233c55e8');gradient.addColorStop(1,'#233c5500');c.fillStyle=gradient;c.fillRect(0,y,500,145);
  c.strokeStyle='#e6ce9588';c.lineWidth=1;c.beginPath();c.moveTo(0,y);c.lineTo(420,y);c.moveTo(0,y+145);c.lineTo(380,y+145);c.stroke();
  const src=character.cardArt||character.portrait,im=src?renderer.load(src):null;
  if(im?.complete&&im.naturalWidth){c.save();c.beginPath();c.roundRect(25,y+12,115,120,6);c.clip();const scale=Math.max(115/im.naturalWidth,120/im.naturalHeight);const w=im.naturalWidth*scale,h=im.naturalHeight*scale;c.drawImage(im,25+(115-w)/2,y+12+(120-h)*.18,w,h);c.restore();}
  renderer.text('星 之 共 鸣',165,y+40,13,'#d9c58f','left');renderer.text(character.characterName||character.name,165,y+79,25,'#fff5dd','left');renderer.text(classKit(character).ultimate,165,y+109,14,'#afd9da','left');
  c.restore();
}
