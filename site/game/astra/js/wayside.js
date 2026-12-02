import {seeded} from './math.js';

const stone = ['#798575','#8c927b','#9b9d81','#747e70','#959880'];
const moss = ['#7c9557','#91a663','#b6bf80','#687f50'];

function polygon(c, fill, points) {
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(...points[0]);
  for (const point of points.slice(1)) c.lineTo(...point);
  c.closePath();
  c.fill();
}

// Top of each coping stone is exactly on the collision line. All broken
// masonry hangs below it. The larger abutments are in the scenery layer.
export function drawWaysideDeck(c,x,y,w,ground,depth,seed,texture,lichen) {
  const rand = seeded(seed), h = ground ? (depth ?? 100) : 23;
  c.save(); c.translate(x,y);
  c.fillStyle = '#525e53'; c.fillRect(0,0,w,h);
  for (let row=0; row<h; row+=24) {
    for (let left=0; left<w;) {
      const span = Math.min(w-left, 36+Math.floor(rand()*69));
      const low = Math.min(h,row+23) + (ground ? 0 : rand()*11);
      polygon(c,stone[Math.floor(rand()*stone.length)],[[left+1,row],[left+span-2,row],[left+span,low-5],[left+span-7,low],[left+3,low-2]]);
      c.fillStyle = row ? '#c3c4a130' : '#d6caa4';
      c.fillRect(left+2,row,Math.max(0,span-4),row ? 1 : 3);
      left+=span;
    }
  }
  if(texture.naturalWidth) {
    c.save(); c.globalAlpha=.85; c.fillStyle=c.createPattern(texture,'repeat');c.fillRect(0,0,w,h);c.restore();
  }
  for(let at=0;at<w;) {
    const length=Math.min(w-at,12+rand()*45), fall=4+rand()*8;
    polygon(c,moss[Math.floor(rand()*moss.length)],[[at,0],[at+length,0],[at+length-4,3],[at+length*.4,fall],[at+3,5]]);
    at+=length+rand()*21;
  }
  if(lichen.naturalWidth) {
    c.save();c.beginPath();c.rect(0,-2,w,28);c.clip();
    for(let at=-(seed%120);at<w;at+=215)c.drawImage(lichen,at,-2,216,16);
    c.restore();
  }
  c.restore();
}

// Open spandrels leave the low road visible while the coping carries the high road.
function arcade(c,p,floor,seed,texture) {
  const rand=seeded(seed), y=p.y+18, height=floor-y;
  if(height<50)return;
  const count=Math.max(1,Math.round(p.w/175)), bay=p.w/count;
  const spring=y+Math.min(95,height*.8), radius=bay*.39, rise=spring-y-10;
  c.save();
  for(let i=0;i<count;i++) {
    const left=p.x+i*bay, mid=left+bay/2;
    c.beginPath();c.moveTo(left,y);c.lineTo(left+bay,y);c.lineTo(left+bay,floor);
    c.lineTo(mid+radius,floor);c.lineTo(mid+radius,spring);
    c.ellipse(mid,spring,radius,rise,0,0,Math.PI,true);
    c.lineTo(mid-radius,floor);c.lineTo(left,floor);c.closePath();
    c.fillStyle='#556558';c.fill();
    c.save();c.clip();
    for(const side of [-1,1]) {
      const pier=side===-1?left:mid+radius, width=bay*.11;
      for(let yy=spring;yy<floor;yy+=22){
        c.fillStyle=stone[Math.floor(rand()*stone.length)];c.fillRect(pier+1,yy,width-2,Math.min(20,floor-yy));
        c.fillStyle='#414e4740';c.fillRect(pier+width-5,yy,4,Math.min(21,floor-yy));
      }
    }
    for(let block=0;block<13;block++) {
      const a=Math.PI+block*Math.PI/13+.006, b=Math.PI+(block+1)*Math.PI/13-.006;
      const point=(angle,add)=>[mid+Math.cos(angle)*(radius+add),spring+Math.sin(angle)*(rise+add)];
      polygon(c,stone[Math.floor(rand()*stone.length)],[point(a,0),point(a,13),point(b,13),point(b,0)]);
    }
    if(texture.naturalWidth) {
      c.globalAlpha=.65;c.fillStyle=c.createPattern(texture,'repeat');c.fillRect(left,y,bay,height);
    }
    c.globalAlpha=1;
    const shade=c.createLinearGradient(left,0,left+bay,0);
    shade.addColorStop(0,'#293e345c');shade.addColorStop(.32,'#d3c9a52b');shade.addColorStop(1,'#3544374b');
    c.fillStyle=shade;c.fillRect(left,y,bay,height);c.restore();
  }
  c.restore();
}

function camp(c,x,y) {
  // A faded canvas lean-to, with the lamp and the actor painted in front of it.
  c.save();c.translate(x,y);
  polygon(c,'#51483c',[[-126,-140],[-119,-140],[-114,0],[-122,0]]);
  polygon(c,'#65523d',[[39,-116],[44,-116],[49,0],[43,0]]);
  c.strokeStyle='#867653';c.lineWidth=2;c.beginPath();c.moveTo(-162,-1);c.lineTo(-119,-137);c.lineTo(43,-115);c.lineTo(77,-1);c.stroke();
  polygon(c,'#744842',[[-124,-138],[-31,-122],[48,-116],[29,-86],[-56,-93],[-145,-105]]);
  for(let i=0;i<5;i++){
    const a=i/5,b=(i+1)/5;
    polygon(c,i%2?'#b66e55':'#c9986c',[[-125+173*a,-139+22*a],[-125+173*b,-139+22*b],[-144+174*b,-105+20*b],[-148+174*(a+b)*.5,-102+19*a],[-144+174*a,-105+20*a]]);
  }
  c.fillStyle='#75654a';c.fillRect(-100,-21,35,21);c.fillStyle='#49483b';c.fillRect(-103,-25,40,5);
  c.restore();
}

function hoist(c,p) {
  const x=p.x+65, y=p.y;
  c.save();c.translate(x,y);
  polygon(c,'#665744',[[-24,0],[-17,-139],[-9,-142],[-13,0]]);
  polygon(c,'#65513f',[[-18,-131],[91,-155],[96,-149],[-18,-119]]);
  c.strokeStyle='#79745a';c.lineWidth=3;c.beginPath();c.moveTo(-13,-85);c.lineTo(47,-141);c.moveTo(86,-149);c.lineTo(86,16);c.stroke();
  c.translate(86,-149);c.strokeStyle='#5f5642';c.lineWidth=4;c.beginPath();c.arc(0,0,16,0,2*Math.PI);c.stroke();
  for(let i=0;i<6;i++){c.rotate(Math.PI/3);c.beginPath();c.moveTo(0,0);c.lineTo(15,0);c.stroke();}
  c.restore();
}

// A rope belongs to the far edge of a walk. Its posts stop at the real deck.
function lineWalk(c,left,right,y,flags) {
  c.save();c.translate(left,y);
  const spans=Math.max(1,Math.ceil((right-left)/220)),span=(right-left)/spans;
  for(let i=0;i<=spans;i++){
    const x=i*span;c.fillStyle='#5e5850';c.fillRect(x-3,-50,6,50);
    c.fillStyle='#bcab87';c.fillRect(x-4,-48,8,5);
    if(i===spans)break;
    c.strokeStyle='#675d51';c.lineWidth=2.3;c.beginPath();c.moveTo(x,-43);c.quadraticCurveTo(x+span*.5,-22,x+span,-43);c.stroke();
    if(flags){
      for(const [j,color] of ['#a56d64','#c0a36a','#8b9b96'].entries()){
        const t=(j+1)/4,at=x+t*span,h=-43+42*t*(1-t);
        polygon(c,color,[[at-5,h],[at+7,h+1],[at+2,h+15+j*3],[at-5,h+12]]);
      }
    }
  }
  c.restore();
}

function pointedScreen(c,x,y) {
  c.save();c.translate(x,y);
  for(const [i,h] of [105,155,105].entries()){
    const l=i*63;
    c.beginPath();c.moveTo(l,0);c.lineTo(l,-h+37);c.quadraticCurveTo(l,-h+20,l+29,-h);
    c.quadraticCurveTo(l+58,-h+20,l+58,-h+37);c.lineTo(l+58,0);c.closePath();
    c.fillStyle=['#879aa077','#c49d9670','#879aa077'][i];c.fill();c.strokeStyle='#8f846d';c.lineWidth=4;c.stroke();
    c.lineWidth=1.5;c.beginPath();c.moveTo(l+29,-h+6);c.lineTo(l+29,0);c.moveTo(l,-44);c.lineTo(l+58,-44);c.stroke();
  }
  c.restore();
}

export function drawChamberWorks(c,room,art,stoneTexture) {
  if(!room.district)return;
  const kind=room.layout;
  if(kind==='vault'){
    // Light the actual prize shelf, so its location is legible from below.
    const {x,y}=room.treasure;
    const wash=c.createRadialGradient(x,y-18,4,x,y-24,103);
    wash.addColorStop(0,'#f4dca44a');wash.addColorStop(1,'#f4dca400');
    c.fillStyle=wash;c.fillRect(x-108,y-130,216,140);
  }
  if(!['gallery','entry','sanctum','vault'].includes(kind))return;
  const span=room.platforms.filter(p=>!p.moving).reduce((a,b)=>a.w>b.w?a:b);
  const x=span.x+20,right=span.x+span.w-20,y=span.y;
  switch(room.district){
    case 'rose':{
      const bay={x,y,w:Math.min(span.w-40,520)};
      arcade(c,bay,room.ground,143,stoneTexture);lineWalk(c,x,x+bay.w,y,true);break;
    }
    case 'script':{
      // Place the bookpress against one end, leaving the sightline through the stacks open.
      const landmarks=[...room.doors,room.treasure,room.seal,room.switch].filter(p=>p&&Math.abs(p.y-y)<120);
      const desk=[x+105,right-105,(x+right)/2].find(at=>landmarks.every(p=>Math.abs(at-p.x)>156));
      if(desk===undefined)break;
      c.fillStyle='#604b40';c.fillRect(desk-66,y-57,132,8);
      for(const leg of [-55,50])c.fillRect(desk+leg,y-49,7,49);
      art.sprite(c,'book',desk-14,y-57,36);art.sprite(c,'lantern',desk+46,y-57,53);
      break;
    }
    case 'clock':hoist(c,{x:right-200,y});break;
    case 'tide':{
      const gate=x+72;c.save();c.translate(gate,y);
      c.fillStyle='#445551';c.fillRect(-11,-100,22,100);c.fillStyle='#d2c6a8';c.fillRect(-7,-94,14,86);
      c.fillStyle='#677d78';for(let i=0;i<8;i++)c.fillRect(-7,-16-i*10,i%2?7:12,2);
      c.restore();lineWalk(c,gate+25,Math.min(right,gate+410),y,false);break;
    }
    case 'moon':lineWalk(c,x,Math.min(right,x+690),y,true);break;
    case 'crown':pointedScreen(c,right-225,y);break;
  }
}

export function drawRoadworks(c,room,texture) {
  const ledges=room.platforms;
  if(room.id==='dawn-gate') {
    camp(c,room.rest.x,room.ground);
    arcade(c,ledges[0],room.ground,17,texture);
    arcade(c,ledges[1],room.ground,49,texture);
    arcade(c,{x:ledges[2].x+8,y:ledges[2].y,w:202},room.ground,96,texture);
    hoist(c,{x:ledges[2].x+185,y:ledges[2].y});
    lineWalk(c,ledges[0].x+15,ledges[0].x+ledges[0].w-20,ledges[0].y,true);
  } else if(room.id==='moss-gallery') {
    arcade(c,ledges[0],room.ground,25,texture);
    arcade(c,ledges[2],ledges[5].y,43,texture);
    arcade(c,ledges[4],room.ground,76,texture);
  } else if(room.id==='bough-spire') {
    hoist(c,ledges[3]);hoist(c,ledges[7]);
  }
}
