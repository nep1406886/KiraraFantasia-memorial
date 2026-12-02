import {clamp,seeded} from './math.js';
import {drawWinterActor,drawCharge,drawSnowEffect,drawSnowShot} from './charge-art.js';
import {WINTER_ID,isBound} from './winter.js';
import {Scenery} from './scenery.js';
import {VISITORS,visitorArt,ARMORIES} from './field-finds.js';
import {drawRecitalEffect} from './recital-art.js';
import {doorStatus,getRoom} from './world.js';
import {drawEffect,drawThreat,drawProjectile,drawCutin,drawCombatFields} from './vfx.js';
import {drawClassEffect,drawClassState} from './class-vfx.js';
const W=1440,H=810,TAU=Math.PI*2;
const THEMES={
  forest:{sky:['#c6ddd3','#eef0cf','#96b7a0'],sun:'#ffedb7',far:'#8caf9f',mid:'#557d6e',near:'#315a4d',ground:'#263f36',edge:'#a6c493',flower:'#e7b896'},
  ruins:{sky:['#bdd1cc','#efe6c6','#a3b2a3'],sun:'#fff0c5',far:'#9aafa4',mid:'#758b7d',near:'#4b6558',ground:'#3e5145',edge:'#cfcc9e',flower:'#efd1a5'},
  astral:{sky:['#243f50','#667a83','#b9b7a6'],sun:'#ffebbd',far:'#617e86',mid:'#3a626d',near:'#25464d',ground:'#1e343b',edge:'#95cdc7',flower:'#f0d4b3'},
};
export class Renderer {
  constructor(canvas,game){this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false});this.g=game;this.images=new Map();this.sprites={};this.spriteReady=false;this.dpr=1;this.overlay=document.createElement('canvas');this.overlay.className='battle-layer';this.overlay.setAttribute('aria-hidden','true');canvas.after(this.overlay);this.overlayContext=this.overlay.getContext('2d');this.resize();window.addEventListener('resize',()=>this.resize());this.decor=Array.from({length:100},(_,i)=>{const r=seeded(i*713+87);return{x:r()*2800,y:r()*650,s:r(),phase:r()*TAU};});this.scene=new Scenery(this);this.loadSprites();}
  resize(){this.dpr=Math.min(window.devicePixelRatio||1,1.5);for(const canvas of [this.canvas,this.overlay]){canvas.width=W*this.dpr;canvas.height=H*this.dpr;}this.ctx.imageSmoothingEnabled=true;this.overlayContext.imageSmoothingEnabled=true;this.needsRender=true;}
  load(src){if(!this.images.has(src)){const im=new Image();im.decoding='async';im.onload=()=>{if(src.includes('/ui/scene_'))this.backgrounds?.clear();this.needsRender=true;};im.src=src;this.images.set(src,im);}return this.images.get(src);}
  async loadSprites(){try{const r=await fetch('./assets/manifest.json');if(!r.ok)return;const data=await r.json();this.sprites=data.sprites||data;for(const def of Object.values(this.sprites)){if(def.src||def.file)this.load(def.src||'./assets/'+def.file);}this.spriteReady=true;}catch{}}
  round(x,y,w,h,r,fill,stroke){const c=this.ctx;c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.stroke();}}
  ellipse(x,y,rx,ry,color){const c=this.ctx;c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);c.fill();}
  star(x,y,r,color,rotation=0){const c=this.ctx;c.save();c.translate(x,y);c.rotate(rotation);c.fillStyle=color;c.beginPath();for(let i=0;i<8;i++){const a=i*Math.PI/4- Math.PI/2,rr=i%2?r*.28:r;c.lineTo(Math.cos(a)*rr,Math.sin(a)*rr);}c.closePath();c.fill();c.restore();}
  text(s,x,y,size=16,color='#f7edcd',align='center'){const c=this.ctx;c.fillStyle=color;c.font=`${size>=26?'600':'500'} ${size}px "Microsoft YaHei",sans-serif`;c.textAlign=align;c.fillText(s,x,y);}
  render(dt=0){
    this.needsRender=false;
    const base=this.ctx,g=this.g;let c=base;c.setTransform(this.dpr,0,0,this.dpr,0,0);c.globalAlpha=1;
    this.overlayContext.setTransform(1,0,0,1,0,0);this.overlayContext.clearRect(0,0,this.overlay.width,this.overlay.height);
    const join=g.player&&g.mode!=='title'&&g.currentRoom.doors.find(d=>d.walk && (d.walk.side>0?g.camera+W>d.walk.edge:g.camera<d.walk.edge) && (g.canWalk(d)||g.camera<0||g.camera+W>g.currentRoom.width));
    const next=join&&getRoom(join.to);
    this.scene.background();
    if(next){
      const {edge,side,dx,dy}=join.walk;
      const share=clamp(side>0?(g.camera+W-edge)/W:(edge-g.camera)/W,0,1);
      c.save();c.globalAlpha=share;this.scene.background(next,g.camera-dx,g.cameraY-dy);c.restore();
    }
    if(g.mode==='title'||!g.player){if(this.modelLayer)this.modelLayer.hidden=true;return;}
    const cutinArt=g.player.character.cardArt||g.player.character.portrait;if(cutinArt)this.load(cutinArt);
    const modelCanvas=g.stage?.render(dt);this.nativeAvailable=!!modelCanvas;
    if(modelCanvas){
      if(this.modelLayer!==modelCanvas){this.modelLayer?.remove();this.modelLayer=modelCanvas;modelCanvas.className='battle-layer';modelCanvas.setAttribute('aria-hidden','true');this.overlay.before(modelCanvas);}
      modelCanvas.hidden=false;
      const sx=g.shake>0&&!g.settings.reducedMotion?Math.sin(g.clock*97)*g.shake:0,sy=g.shake>0&&!g.settings.reducedMotion?Math.cos(g.clock*83)*g.shake*.55:0;
      const zoom=!g.settings.reducedMotion?1+(g.impactZoom||0):1;
      modelCanvas.style.transform=`translate(${sx/W*100}%,${sy/H*100}%) scale(${zoom})`;
    }else if(this.modelLayer)this.modelLayer.hidden=true;
    c.save();if(g.shake>0&&!g.settings.reducedMotion)c.translate(Math.sin(g.clock*97)*g.shake,Math.cos(g.clock*83)*g.shake*.55);
    if(g.impactZoom&&!g.settings.reducedMotion){c.translate(W/2,H/2);c.scale(1+g.impactZoom,1+g.impactZoom);c.translate(-W/2,-H/2);}
    c.translate(-g.camera,-g.cameraY);
    if(next){
      const {edge,side,dx,dy}=join.walk;
      const slice=(x)=>{c.beginPath();c.rect(x,g.cameraY-64,W+128,H+128);c.clip();};
      c.save();slice(side>0?edge-W-128:edge);this.scene.terrain();c.restore();
      c.save();slice(side>0?edge:edge-W-128);c.translate(dx,dy);
      this.scene.terrain(next,g.camera-dx,g.cameraY-dy);
      this.portals(next);this.landmarkObjects(next,g.exploration.rooms[next.id]);c.restore();
    }else this.scene.terrain();
    this.portals();this.objects();drawCombatFields(this);
    this.threatLabels||=new Set();this.threatLabels.clear();
    for(const t of g.threats||[])this.threat(t);
    for(const fx of g.effects)if(['danger','warning','spawn','afterimage'].includes(fx.type))this.fx(fx);
    for(const r of g.relics||[])if(!r.collected){c.save();c.shadowColor='#ffe5a8';c.shadowBlur=16;this.star(r.x,r.y+Math.sin(g.clock*2+r.phase)*6,12,'#fff2b4',g.clock*.3);c.restore();}
    for(const a of g.pickups)this.star(a.x,a.y,6,'#ffdd8e',g.clock*2);
    const actors=[...g.enemies.filter(e=>e.hp>0),g.player].sort((a,b)=>a.y-b.y);
    for(const a of actors)this.actor(a,a===g.player);
    // Let the browser composite WebGL directly. Copying it into Canvas2D forces
    // a synchronous full-frame GPU readback, especially costly in dense battles.
    const worldTransform=c.getTransform();c.restore();c=this.overlayContext;this.ctx=c;
    c.setTransform(this.dpr,0,0,this.dpr,0,0);c.globalAlpha=1;c.save();c.setTransform(worldTransform);
    for(const shot of g.projectiles){
      if(shot.visual==='snowflake')drawSnowShot(this,shot);
      else if(!shot.nativeReady||!this.nativeAvailable)drawProjectile(this,shot);
    }
    for(const fx of g.effects)if(!['danger','warning','spawn','afterimage'].includes(fx.type))this.fx(fx);
    drawClassState(this);
    for(const p of g.particles){c.globalAlpha=Math.min(1,p.life/.2);this.star(p.x,p.y,p.size,p.color,p.life*4);}c.globalAlpha=1;
    for(const f of g.floaters){c.save();c.globalAlpha=clamp(f.life/.2,0,1);c.shadowColor='#243b34';c.shadowBlur=5;c.lineWidth=3;c.strokeStyle='#223449bb';c.font=`700 ${f.big?26:20}px "Microsoft YaHei",sans-serif`;c.textAlign='center';c.strokeText(f.text,f.x,f.y);c.fillStyle=f.color;c.fillText(f.text,f.x,f.y);c.restore();}
    c.restore();this.scene.foreground();drawCutin(this);
    if(g.flash>0&&!g.settings.reducedMotion){c.fillStyle=`rgba(255,244,218,${Math.min(.28,g.flash)})`;c.fillRect(0,0,W,H);}
    this.ctx=base;
  }
  portals(room=this.g.currentRoom){
    const g=this.g,c=this.ctx;
    for(const d of room.doors){
      const open=doorStatus(d,g.exploration).open&&(!room.boss||g.exploration.rooms[room.id]?.cleared),color=open?'#fce5ae':'#ada5c5';
      if(d.walk && open){
        // A single wayside sign on the approach, rather than two facing gates.
        if(d.walk.side>0){
          c.save();c.translate(d.x,d.y);c.fillStyle='#665342';c.fillRect(-3,-55,7,55);
          c.fillStyle='#eee3bf';c.strokeStyle='#665342';c.lineWidth=2;c.beginPath();c.moveTo(-22,-59);c.lineTo(17,-59);c.lineTo(28,-49);c.lineTo(17,-39);c.lineTo(-22,-39);c.closePath();c.fill();c.stroke();
          c.beginPath();c.moveTo(-10,-49);c.lineTo(13,-49);c.lineTo(7,-54);c.moveTo(13,-49);c.lineTo(7,-44);c.stroke();c.restore();
        }
        continue;
      }
      const original=this.scene.nativeArt.portal(c,d,open);
      if(!original)this.scene.garden.portal(c,d,g.currentRoom.biome);
      c.save();c.translate(d.x,d.y-66);
      const glow=c.createRadialGradient(0,0,4,0,0,90);glow.addColorStop(0,open?'#ffe9aa65':'#b9a5d32a');glow.addColorStop(1,'#ffffff00');c.fillStyle=glow;c.fillRect(-90,-100,180,200);
      if(!original){c.strokeStyle=color;c.lineWidth=5;c.beginPath();c.ellipse(0,0,34,62,0,0,TAU);c.stroke();c.lineWidth=1;c.beginPath();c.ellipse(0,0,44,73,0,0,TAU);c.stroke();}
      if(open&&!original)this.star(0,0,18,'#fff1c6',g.clock*.2);
      else if(!open){c.strokeStyle='#c6bad9';c.lineWidth=3;c.beginPath();c.moveTo(-21,-32);c.lineTo(21,32);c.moveTo(21,-32);c.lineTo(-21,32);c.stroke();}
      c.restore();
    }
  }
  landmarkObjects(r,state){
    const g=this.g,c=this.ctx;
    const badge=(obj,color,kind)=>{
      if(!obj)return;c.save();c.translate(obj.x,obj.y);
      const glow=c.createRadialGradient(0,-25,2,0,-25,90);glow.addColorStop(0,color+'65');glow.addColorStop(1,color+'00');c.fillStyle=glow;c.fillRect(-90,-115,180,180);
      if(!this.scene.nativeArt.object(c,{x:0,y:0},kind)){this.round(-25,-18,50,18,5,'#d5d9ce','#f6edc9');this.round(-14,-45,28,29,4,'#536b7a','#e5d9b3');this.star(0,-70,20,color);}
      c.restore();
    };
    badge(r.rest,'#9ce8cd','rest');
    if(r.seal)badge(r.seal,'#f2cc92','seal');
    if(r.switch)badge(r.switch,g.exploration.flags[r.switch.flag]?'#98dbc4':'#f3cf85','switch');
    if(r.treasure&&!state?.treasureClaimed)badge(r.treasure,'#dfb7ed','treasure');
    if(!isBound(g.exploration.winter)&&ARMORIES[r.id]&&!state?.gearClaimed)badge({x:ARMORIES[r.id],y:r.ground},'#dfb66e','treasure');
    const guest=VISITORS[r.id];
    if(guest && state?.cleared){
      const image=this.load(visitorArt(guest));
      if(image.naturalWidth){
        const h=155,w=h*image.naturalWidth/image.naturalHeight;
        this.ellipse(guest.x,r.ground-2,27,5,'#142b315c');
        c.drawImage(image,guest.x-w/2,r.ground-h,w,h);
      }
    }
    if(r===g.currentRoom&&r.reward!==false&&g.roomClear&&!state.rewardClaimed&&r.boss!=='eclipse')badge(g.altar(),'#ffe2a3','seal');
  }
  objects(){
    const g=this.g,c=this.ctx,r=g.currentRoom;
    this.landmarkObjects(r,g.roomState);
    for(const e of g.enemies)if(e.hp>0&&e.weakpoint){c.strokeStyle=e.weakpoint==='mirror'?'#d6b5ff':'#b7f3a4';c.lineWidth=2;c.beginPath();c.ellipse(e.x,e.y-55,50,70,0,0,TAU);c.stroke();this.text(e.weakpoint==='mirror'?'镜像弱点':'根系花种',e.x,e.y-e.height-24,13,c.strokeStyle);}
    for(const e of g.enemies)if(e.submerged){this.ellipse(e.x,e.y,38,8,'#d7b47688');this.star(e.x,e.y-12,8,'#f2c890',g.clock);}
  }
  threat(t){
    drawThreat(this,t);
  }
  sprite(key,anim,time,x,y,height,facing=1,alpha=1){
    const def=this.sprites[key];if(!def)return false;const src=def.src||'./assets/'+def.file,im=this.load(src);if(!im.complete||!im.naturalWidth)return false;
    const fw=def.frameW||def.frameWidth||384,fh=def.frameH||def.frameHeight||320;
    const state=anim==='jump'?'skill':anim;
    const a=def.animations?.[state]||def.animations?.idle||{row:0,frames:8,fps:10};
    const frames=a.frames||8,player=['kirara','kanna','raine'].includes(key);
    const fps=player&&state==='attack'?frames/.30:a.fps||10;
    const step=Math.max(0,Math.floor(time*fps));
    const frame=state==='idle'||state==='run'?step%frames:Math.min(frames-1,step);
    const scale=height/(def.bodyHeight||224),ax=def.anchorX??fw/2,ay=def.anchorY??fh*.925;
    const c=this.ctx;c.save();c.translate(x,y);c.scale(facing*(def.facing||1),1);c.globalAlpha*=alpha;
    c.drawImage(im,frame*fw,(a.row||0)*fh,fw,fh,-ax*scale,-ay*scale,fw*scale,fh*scale);c.restore();return true;
  }
  actor(a,player){const c=this.ctx,g=this.g;const h=player?146:a.height||100;const bob=a.grounded===false?0:Math.sin(a.animTime*5)*2;
    this.ellipse(a.x,a.y+3,player?31:a.boss?95:29,player?7:a.boss?15:6,'#172f3430');
    c.save();if(player&&a.invuln>0&&Math.floor(g.clock*22)%2)c.globalAlpha=.65;
    if(a.flash>0){c.shadowColor='#fff4ca';c.shadowBlur=20;}
    const key=player?a.character.id:a.kind;let ok=key===WINTER_ID?drawWinterActor(this,a,h):g.stage?.has(a)||false;if(!ok&&!a.modelId&&!a.character?.resourceId)ok=this.sprite(key,a.anim,a.animTime,a.x,a.y+bob,h,a.facing);
    if(!ok&&player){const im=this.load(a.character.portrait);if(im.complete&&im.naturalWidth){c.save();c.translate(a.x,a.y);c.scale(a.facing,1);const iw=h*im.naturalWidth/im.naturalHeight;c.drawImage(im,-iw/2,-h,iw,h);c.restore();}}
    if(!ok&&!player){c.globalAlpha=.55;this.ellipse(a.x,a.y-h*.4,h*.3,h*.4,a.color);this.star(a.x,a.y-h*.6,20,'#fff1c7',g.clock);c.globalAlpha=1;}
    c.restore();
    if(!player&&a.alerted&&['windup','active'].includes(a.state)){
      const hint={shell:'潮壳 · 跳过震波',quake:'落锤 · 留意余震',ward:'护持 · 打断连线',returner:'回星 · 留意折返'}[a.role];
      if(hint){this.round(a.x-65,a.y-h-58,130,22,9,'#fffbf0e8',a.color);this.text(hint,a.x,a.y-h-43,11,'#986e89');}
    }
    if(!player){if(!a.boss&&a.hp<a.maxHp){this.round(a.x-25,a.y-h-12,50,4,2,'#293e3b60');this.round(a.x-25,a.y-h-12,50*clamp(a.hp/a.maxHp,0,1),4,2,a.color);}if(a.state==='windup'){this.text(a.committed?'◇':'!',a.x,a.y-h-23,26,a.committed?'#cf8b43':'#db7199');}if(a.broken>0){for(let k=0;k<3;k++)this.star(a.x+Math.cos(g.clock*3+k*TAU/3)*50,a.y-h-5+Math.sin(g.clock*3+k*TAU/3)*8,6,'#ffe8a5',g.clock);}}
    else{
      if(a.charging)drawCharge(this,a);
      if(a.shield>0){c.strokeStyle='#b9edda88';c.lineWidth=2;c.beginPath();c.ellipse(a.x,a.y-60,48,71,0,0,TAU);c.stroke();}
      if(g.mods.orbit){const orb=g.orbitPose();this.star(orb.x,orb.y,15,'#ffe49e',g.clock*2);}
    }
  }
  fx(f){if(drawSnowEffect(this,f)||drawRecitalEffect(this,f)||drawClassEffect(this,f))return;if(f.nativeReady&&this.nativeAvailable)return;if(drawEffect(this,f))return;const c=this.ctx,g=this.g,p=1-f.life/f.maxLife,alpha=Math.min(1,f.life/.13);c.save();c.globalAlpha=alpha;
    if(f.type==='thrust'){c.translate(f.x,f.y);c.scale(f.dir||1,1);if(f.variant===3)c.rotate(-.55);c.fillStyle=f.color;c.beginPath();c.moveTo(-f.r,0);c.lineTo(f.r*.45,-12*(1-p));c.lineTo(f.r,0);c.lineTo(f.r*.45,12*(1-p));c.closePath();c.fill();c.restore();return;}
    if(f.type==='spellTarget'){c.strokeStyle=f.color;c.lineWidth=2;c.setLineDash([4,7]);c.beginPath();c.arc(f.x,f.y,f.r*(.8+p*.2),0,TAU);c.stroke();c.restore();return;}
    if(f.type==='afterimage'){if(!this.sprite(f.key,'run',g.clock,f.x,f.y,133,f.facing,.18*(1-p))){c.globalAlpha=.23*(1-p);c.strokeStyle='#d9c5ff';c.lineWidth=5;c.beginPath();c.ellipse(f.x,f.y-68,22,65,-(f.facing||1)*.25,0,TAU);c.stroke();this.star(f.x,f.y-75,18,'#f9e4ff',g.clock);}c.restore();return;}
    if(f.type==='danger'){const beat=.25+Math.sin(g.clock*15)*.08;c.fillStyle=`rgba(226,113,91,${beat})`;c.strokeStyle='#f5ba8f';c.lineWidth=2;c.setLineDash([7,6]);if(f.shape==='rect'){c.fillRect(f.x-f.w/2,f.y-f.h,f.w,f.h);c.strokeRect(f.x-f.w/2,f.y-f.h,f.w,f.h);}else if(f.shape==='column'){c.fillRect(f.x-f.w/2,f.y-f.h,f.w,f.h);this.ellipse(f.x,f.y,f.w/2,10,'#ffd2a7');}else{c.beginPath();c.ellipse(f.x,f.y,f.r,f.r*.3,0,0,TAU);c.fill();c.stroke();}c.restore();return;}
    if(f.type==='warning'){this.text('!',f.x,f.y,28,'#e7a475');c.restore();return;}
    c.globalCompositeOperation='lighter';c.shadowColor=f.color;c.shadowBlur=12;
    if(['slash','enemySlash'].includes(f.type)){
      c.translate(f.x,f.y);c.scale(f.dir||1,1);c.rotate((f.variant===1?-.3:f.variant===3?-1.2:.35));const r=f.r*(.7+p*.4);c.fillStyle=f.color;c.beginPath();c.moveTo(-r*.65,-r*.7);c.quadraticCurveTo(r*1.1,-r*.9,r*.9,r*.4);c.quadraticCurveTo(r*.3,r*.86,-r*.4,r*.6);c.quadraticCurveTo(r*.86,r*.3,r*.35,-r*.36);c.quadraticCurveTo(-r*.1,-r*.62,-r*.65,-r*.7);c.fill();c.strokeStyle='#fffbe5';c.lineWidth=2;c.beginPath();c.moveTo(-r*.6,-r*.7);c.quadraticCurveTo(r*1.1,-r*.9,r*.9,r*.4);c.stroke();
    }else if(f.type==='bolt'){c.strokeStyle=f.color;c.lineWidth=3;c.beginPath();c.moveTo(f.x,f.y);c.lineTo((f.x+f.tx)/2-15,(f.y+f.ty)/2-20);c.lineTo((f.x+f.tx)/2+10,(f.y+f.ty)/2+10);c.lineTo(f.tx,f.ty);c.stroke();}
    else if(f.type==='pillar'){const gd=c.createLinearGradient(f.x,80,f.x,f.y);gd.addColorStop(0,f.color+'00');gd.addColorStop(1,f.color+'bb');c.fillStyle=gd;c.fillRect(f.x-f.r*.6,50,f.r*1.2,f.y-50);this.ellipse(f.x,f.y,f.r,12,f.color);}
    else if(f.type==='dash'||f.type==='trail'){c.strokeStyle=f.color;c.lineWidth=7*(1-p);c.beginPath();c.moveTo(f.x-(f.dir||1)*f.r,f.y);c.lineTo(f.x+(f.dir||1)*f.r*p,f.y);c.stroke();}
    else if(f.type==='ultimate'){for(let j=0;j<7;j++){const a=j*TAU/7+g.clock*.4;this.star(f.x+Math.cos(a)*f.r*p,f.y+Math.sin(a)*f.r*p,22*(1-p)+4,f.color,a);}c.strokeStyle=f.color;c.lineWidth=12*(1-p);c.beginPath();c.arc(f.x,f.y,Math.max(1,f.r*p),0,TAU);c.stroke();c.lineWidth=2;c.beginPath();c.arc(f.x,f.y,Math.max(1,f.r*p*.8),0,TAU);c.stroke();}
    else{const r=Math.max(1,f.r*(.2+p*.8));c.strokeStyle=f.color;c.lineWidth=(f.type==='nova'?7:3)*(1-p)+1;c.beginPath();c.ellipse(f.x,f.y,r,f.type==='dust'?r*.2:r,0,0,TAU);c.stroke();if(f.type==='nova'){for(let j=0;j<8;j++){const a=j*TAU/8;this.star(f.x+Math.cos(a)*r,f.y+Math.sin(a)*r,9*(1-p)+2,f.color,a);}}}
    c.restore();
  }
  atmosphere(t){const c=this.ctx,g=this.g;for(let i=0;i<23;i++){const d=this.decor[i],x=(d.x-g.camera*.4+g.clock*(4+d.s*8)+3000)%1600-80,y=(d.y+Math.sin(g.clock*.7+d.phase)*20)%620;c.globalAlpha=.15+Math.sin(g.clock+d.phase)*.12;this.star(x,y,2+d.s*3,t.sun,g.clock*.15);}c.globalAlpha=1;const grad=c.createLinearGradient(0,660,0,810);grad.addColorStop(0,'#112e2b00');grad.addColorStop(1,'#112e2b66');c.fillStyle=grad;c.fillRect(0,660,W,150);}
}
