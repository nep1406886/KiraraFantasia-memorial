// All coordinates are world coordinates. Reading an effect never advances combat.
const TAU=Math.PI*2;
const types=new Set(['bowStroke','flowerChord','fallingNote','lyreCharge','restLane','tuning']);
// Paint the side wings once into the distant scenery cache, behind actors and cues.
const WINGS = {
  'recital-bower': {cloth:'#325b4f', seam:'#ead59e', light:'#fff1bd31'},
  'recital-tide': {cloth:'#345969', seam:'#cce5d7', light:'#93e2e523'},
  'recital-finale': {cloth:'#48415a', seam:'#e0c599', light:'#c0a6de2e'},
};

export function drawRecitalWings(c,roomId,width,height) {
  const ink = WINGS[roomId];
  if (!ink) return;
  c.save();
  const light = c.createLinearGradient(0,0,width*.8,height);
  light.addColorStop(0,ink.light);
  light.addColorStop(.72,'transparent');
  c.fillStyle=light;
  c.fillRect(0,0,width,height);
  for (const side of [0,1]) {
    c.save();
    if (side) { c.translate(width,0); c.scale(-1,1); }
    // A shallow swag leaves the centre of the stage open to high jumps.
    c.beginPath();
    c.moveTo(0,0); c.lineTo(355,0); c.bezierCurveTo(282,42,142,56,0,177); c.closePath();
    c.fillStyle=ink.cloth; c.fill();
    c.strokeStyle=ink.seam;
    for (const inset of [0,6]) {
      c.beginPath(); c.moveTo(0,162-inset); c.bezierCurveTo(124,58-inset,250,43-inset,342,0);
      c.lineWidth=inset?1:2.5; c.stroke();
    }
    const tassels = [[94,95],[149,66],[201,46]];
    for (const [x,y] of tassels) {
      c.strokeStyle=ink.seam; c.fillStyle=ink.cloth; c.lineWidth=1.5;
      c.beginPath(); c.moveTo(x,y-3); c.lineTo(x,y+16); c.stroke();
      c.translate(x,y+23);
      c.beginPath();
      if (roomId==='recital-bower') {
        c.moveTo(0,-7); c.bezierCurveTo(12,-4,10,7,0,12); c.bezierCurveTo(-9,5,-9,-3,0,-7);
      } else if (roomId==='recital-tide') {
        c.moveTo(0,-7); c.bezierCurveTo(2,0,10,5,5,11); c.bezierCurveTo(-5,20,-12,7,0,-7);
      } else {
        c.moveTo(0,-8); c.lineTo(6,2); c.lineTo(0,13); c.lineTo(-6,2);
      }
      c.closePath(); c.fill(); c.stroke(); c.translate(-x,-y-23);
    }
    c.restore();
  }
  c.restore();
}

export function drawRecitalEffect(renderer,f){
  if(!types.has(f.type))return false;
  const c=renderer.ctx,progress=Math.max(0,Math.min(1,1-f.life/f.maxLife));
  const still=renderer.g.settings.reducedMotion,t=still ? .5 : progress;
  if(f.type==='lyreCharge'&&!renderer.g.enemies.some(e=>e.id===f.owner&&e.hp>0&&e.state==='windup'&&e.moveId==='cadenza'))return true;
  c.save();c.translate(f.x,f.y);c.lineCap='round';c.lineJoin='round';c.strokeStyle=f.color;c.fillStyle=f.color;
  c.globalAlpha=Math.min(1,f.life/.1);
  if(f.type==='bowStroke'){
    c.scale(f.dir,1);const r=f.r;
    for(let i=-2;i<=2;i++){
      c.beginPath();c.moveTo(-r,i*7+24);c.bezierCurveTo(-r*.35,-85+32*t+i*14,r*.3,80-110*t+i*10,r,-22+i*4);
      c.lineWidth=i===0?14:4;c.strokeStyle='#67405a';c.stroke();c.lineWidth=i===0?8:2;c.strokeStyle=i===0?'#fff4c8':f.color;c.stroke();
    }
    for(let j=1;j<=5;j++)renderer.star(-r+2*r*j/5,Math.sin(j)*16,8+(j%2)*7,'#fff4d5',.22);
  }else if(f.type==='flowerChord'){
    const r=f.r*(.76+.24*t);
    c.fillStyle='#91d7bd35';c.beginPath();c.arc(0,0,r,0,TAU);c.fill();
    for(let i=0;i<8;i++){
      c.save();c.rotate(i*TAU/8+.1*t);c.beginPath();c.moveTo(0,-r*.1);c.quadraticCurveTo(r*.41,-r*.64,0,-r);c.quadraticCurveTo(-r*.41,-r*.64,0,-r*.1);c.lineWidth=4;c.strokeStyle='#487e78';c.stroke();c.lineWidth=2;c.strokeStyle='#fffad5';c.stroke();renderer.star(0,-r,9,f.color,.15);c.restore();
    }
    c.strokeStyle='#fffbe3';c.lineWidth=2;c.beginPath();c.arc(0,0,r*.86,0,TAU);c.stroke();
  }else if(f.type==='fallingNote'){
    c.beginPath();c.moveTo(62,-220);c.quadraticCurveTo(25,-45,0,0);c.lineWidth=12*(1-t)+3;c.stroke();c.strokeStyle='#fff8dc';c.lineWidth=2;c.stroke();
    renderer.star(0,0,27*(1-t)+9,'#fff8dc',.2);c.strokeStyle=f.color;c.beginPath();c.ellipse(0,8,f.r*(.55+.45*t),16,0,0,TAU);c.stroke();
  }else if(f.type==='restLane'){
    const r=f.r;c.fillStyle='#68ccae32';c.fillRect(-r,-240,r*2,240);c.fillStyle='#e6ffdc';c.fillRect(-r,-6,r*2,6);
    renderer.round(-41,-161,82,26,10,'#244742ec',f.color);renderer.text('休止区',0,-143,15,'#ecffdc');
  }else{
    const charge=f.type==='lyreCharge',r=f.r*(charge?1:.82+.18*t);
    c.lineWidth=charge?4:2;c.setLineDash([r*.3,r*.085]);c.lineDashOffset=t*r;c.beginPath();c.arc(0,0,r,0,TAU);c.stroke();c.setLineDash([]);
    for(let i=0;i<3;i++){
      const a=-Math.PI/2+i*TAU/3+(charge?0:t*.3);renderer.star(Math.cos(a)*r,Math.sin(a)*r,8+(charge?5:0),f.color,a);
    }
    if(charge){c.strokeStyle='#fff6d7';c.lineWidth=5;c.beginPath();c.arc(0,0,r*.91,-Math.PI/2,-Math.PI/2+TAU*progress);c.stroke();}
  }
  c.restore();return true;
}
