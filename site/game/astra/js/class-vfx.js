import {REAGENTS} from './class-state.js';
const TAU=Math.PI*2;
const visible=(g,x,y,r=100)=>x+r>g.camera&&x-r<g.camera+1440&&y+r>g.cameraY&&y-r<g.cameraY+810;

function flower(c,x,y,r,color,t=0) {
  c.save();c.translate(x,y);c.rotate(t);c.fillStyle=color;
  for(let i=0;i<5;i++){c.rotate(TAU/5);c.beginPath();c.ellipse(0,-r*.5,r*.28,r*.54,0,0,TAU);c.fill();}
  c.fillStyle='#fff7d5';c.beginPath();c.arc(0,0,r*.22,0,TAU);c.fill();c.restore();
}
function seal(r,x,y,size,power=1,alpha=1) {
  const c=r.ctx;c.save();c.globalAlpha*=alpha;c.strokeStyle='#9aabda';c.lineWidth=1.5;
  c.beginPath();c.arc(x,y,size,0,TAU);c.stroke();
  for(let i=0;i<3;i++)r.star(x+Math.cos(i*TAU/3-Math.PI/2)*size,y+Math.sin(i*TAU/3-Math.PI/2)*size,4,'#f8e4b6',0);
  r.star(x,y,8+power*3,'#c5d4fc',Math.PI/4);r.star(x,y,5,'#fffcec',0);c.restore();
}

// These small overlays communicate resources and exact attack shapes. Authored
// native scenes still supply the strike, bloom and explosion at impact time.
export function drawClassEffect(r,f) {
  const types=['petalCut','edgeReady','bladePath','starSeed','starTarget','starFall','starCollapse','constellationLink','bell','bloom','choirCross','shieldSweep','reactionBloom','reactionLink'];
  if(!types.includes(f.type))return false;
  const c=r.ctx,g=r.g,t=1-f.life/f.maxLife,fade=Math.min(1,f.life/.16),native=f.nativeReady&&r.nativeAvailable;
  c.save();c.globalAlpha=fade;c.lineCap='round';
  if(f.type==='petalCut'||f.type==='bladePath'){
    c.translate(f.x,f.y);c.scale(f.dir||1,1);c.rotate(f.type==='petalCut'?(f.variant===1?-.45:.45):0);
    if(!native){c.strokeStyle='#f3b7a2';c.lineWidth=14*(1-t)+1;c.beginPath();c.ellipse(0,0,f.r,f.r*.5,0,-Math.PI*.65,Math.PI*.4);c.stroke();c.strokeStyle='#fff6e3';c.lineWidth=2;c.stroke();}
    for(let i=0;i<7;i++){const x=(i/7-.3)*f.r*1.8,y=Math.sin(i*2)*24*(1+t);flower(c,x,y,4+2*(1-t),'#f7c5cc',t+i);}
  }else if(f.type==='edgeReady'){
    for(let i=0;i<3;i++)r.star(f.x+(i-1)*24,f.y-48-t*14,5,'#ffe8b3',Math.PI/4);
  }else if(f.type==='starSeed'||f.type==='starTarget'){
    seal(r,f.x,f.y,f.type==='starSeed'?24+t*14:f.r*(1-.3*t),f.power||1,.8);
    if(f.type==='starTarget'){c.setLineDash([3,9]);c.strokeStyle='#adbbe1';c.lineWidth=1;c.beginPath();c.arc(f.x,f.y,f.r,0,TAU);c.stroke();c.setLineDash([]);}
  }else if(f.type==='constellationLink'||f.type==='reactionLink'){
    c.strokeStyle=f.color;c.lineWidth=2;c.beginPath();c.moveTo(f.x,f.y);c.quadraticCurveTo((f.x+f.tx)/2,Math.min(f.y,f.ty)-35,f.tx,f.ty);c.stroke();
    const x=f.x+(f.tx-f.x)*t,y=f.y+(f.ty-f.y)*t;r.star(x,y,7,'#fff7d5',0);
  }else if(f.type==='starFall'){
    if(!native){c.strokeStyle='#d2dafa';c.lineWidth=8;c.beginPath();c.moveTo(f.x,f.y-90);c.lineTo(f.x,f.y);c.stroke();r.star(f.x,f.y,24,'#ffefc5',0);}
  }else if(f.type==='starCollapse'){
    if(!native){seal(r,f.x,f.y,f.r*(1-t),3);r.star(f.x,f.y,f.r*.65*(1-t),'#e3e8ff',Math.PI/4);}
    c.strokeStyle='#aebced';c.lineWidth=2;c.beginPath();c.arc(f.x,f.y,f.r*(.4+t*.6),0,TAU);c.stroke();
  }else if(f.type==='choirCross'){
    c.translate(f.x,f.y);if(f.vertical)c.rotate(Math.PI/2);
    const length=f.r*1.2,gradient=c.createLinearGradient(-length,0,length,0);
    gradient.addColorStop(0,'#b6e2cf00');gradient.addColorStop(.35,'#c6f1dfb0');gradient.addColorStop(.5,'#fff9d9');gradient.addColorStop(.65,'#c6f1dfb0');gradient.addColorStop(1,'#b6e2cf00');
    c.fillStyle=gradient;c.fillRect(-length,-52.5*(1-t),length*2,105*(1-t));c.fillStyle='#fffceb';c.fillRect(-length,-2,length*2,4);
    for(let i=-2;i<=2;i++)flower(c,i*length/2,0,10*(1-t)+3,'#f8cee0',i+t);
  }else if(f.type==='bell'||f.type==='bloom'){
    if(!native){c.strokeStyle='#aedac5';c.lineWidth=3;c.beginPath();c.arc(f.x,f.y,f.r*(.5+t*.5),0,TAU);c.stroke();}
    for(let i=0;i<5;i++){const a=i*TAU/5;flower(c,f.x+Math.cos(a)*f.r*(.3+t*.5),f.y+Math.sin(a)*f.r*(.3+t*.5),7,'#f7d8e5',a+t);}
  }else if(f.type==='shieldSweep'){
    c.translate(f.x,f.y);c.scale(f.dir||1,1);c.strokeStyle='#a7d6dc';c.lineWidth=native?2:10;c.beginPath();c.ellipse(0,0,f.r*(.65+t*.35),f.r*.65,0,-Math.PI*.65,Math.PI*.6);c.stroke();
    for(let i=0;i<5;i++)r.star(i*f.r/5,Math.sin(i*3)*40,6,'#fff0c4',0);
  }else if(f.type==='reactionBloom'){
    if(!native){c.strokeStyle=f.color;c.lineWidth=5;c.beginPath();c.arc(f.x,f.y,f.r*(.25+t*.75),0,TAU);c.stroke();}
    for(let i=0;i<8;i++){const a=i*TAU/8;flower(c,f.x+Math.cos(a)*f.r*t,f.y+Math.sin(a)*f.r*t,6,REAGENTS[i%3].color,a);}
  }
  c.restore();return true;
}

export function drawClassState(r) {
  const g=r.g,c=r.ctx,p=g.player,j=p?.job;if(!j)return;
  const time=g.settings.reducedMotion?0:g.clock;
  for(const s of j.stars)if(visible(g,s.x,s.y)){
    seal(r,s.x,s.y,30+s.power*4,s.power,Math.min(1,s.life));
    r.round(s.x-26,s.y+46,52,19,9,'#fff9f0e8','#cfcee3');r.text('刻印 '+s.power,s.x,s.y+59,11,'#8f8db5');
  }
  const cls=p.character.classId||0,n=cls===0?j.edge:cls===2?j.chimes:cls===3?j.resolve:0;
  for(let i=0;i<n;i++){
    const x=p.x+(i-(n-1)/2)*18,y=p.y-112+Math.sin(time*2+i)*3;
    if(cls===2)flower(c,x,y,7,'#eec2d6',0);else r.star(x,y,6,cls===3?'#b7e1e6':'#f5c8b4',Math.PI/4);
  }
  for(const e of g.enemies)if(e.hp>0&&e.reagents&&visible(g,e.x,e.y)){
    const y=e.y-(e.boss?185:106);r.round(e.x-27,y-10,54,20,9,'#fff9f0ed','#dfcad6');
    REAGENTS.forEach((reagent,i)=>{const active=!!(e.reagents&reagent.bit);c.globalAlpha=active?1:.22;r.star(e.x+(i-1)*16,y,5,reagent.color,i*Math.PI/8);});c.globalAlpha=1;
  }
}

export function drawSpecialField(r,f) {
  const c=r.ctx,g=r.g;if(!['gravity','bastion'].includes(f.type))return false;
  c.save();c.globalAlpha=Math.min(.7,f.life/.2);c.strokeStyle=f.type==='gravity'?'#acbbe2':'#92cdd3';c.lineWidth=2;
  if(f.type==='gravity'){
    for(let i=0;i<3;i++){const t=((g.settings.reducedMotion?0:g.clock)*1.5+i/3)%1;c.beginPath();c.arc(f.x,f.y,f.r*(1-t),0,TAU);c.stroke();}
  }else{
    c.fillStyle='#b5e8dc18';c.beginPath();c.arc(f.x,f.y,f.r,0,TAU);c.fill();c.setLineDash([10,6]);c.stroke();c.setLineDash([]);r.text('誓约 · 阻挡弹体',f.x,f.y+f.r-20,13,'#74a6ad');
  }
  c.restore();return true;
}
