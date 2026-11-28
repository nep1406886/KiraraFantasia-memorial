// Original map icons stay small. Large silhouettes use crisp cached paths.
const ROOT='./assets/garden/';
const KITS={forest:['1011_0-flowerBed'],ruins:['1011_0-flowerBed'],water:['1018_0-SeaShell','1018_1-StarFish'],astral:['1075_7-flower_0']};
function oval(c,x,y,rx,ry,color){c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fill();}
function line(c,points,color,width){c.strokeStyle=color;c.lineWidth=width;c.lineCap='round';c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke();}
function flower(c,x,y,r,color){for(let i=0;i<5;i++){const a=i*Math.PI*2/5;oval(c,x+Math.cos(a)*r*.65,y+Math.sin(a)*r*.65,r*.42,r*.5,color);}oval(c,x,y,r*.26,r*.26,'#f7d681');}

export class GardenArt {
  constructor(scenery){this.scenery=scenery;this.images=new Map();}
  load(key){
    if(!this.images.has(key)){const image=this.scenery.renderer.load(ROOT+key+'.webp');if(!image.complete)image.addEventListener('load',()=>this.scenery.assetRevision++,{once:true});this.images.set(key,image);}
    return this.images.get(key);
  }
  prepare(biome){for(const key of KITS[biome]||KITS.forest)this.load(key);}
  prop(c,key,x,y,height){
    const image=this.load(key);if(!image.complete||!image.naturalWidth)return;
    const h=Math.min(48,height),w=h*image.naturalWidth/image.naturalHeight;c.drawImage(image,x-w/2,y-h,w,h);
  }
  tree(c,x,y,size,pink=false){
    c.save();c.translate(x,y);c.scale(size/280,size/280);
    const trunk=c.createLinearGradient(-15,0,18,0);trunk.addColorStop(0,'#b18b77');trunk.addColorStop(.55,'#dfbea0');trunk.addColorStop(1,'#ad8777');
    c.fillStyle=trunk;c.beginPath();c.moveTo(-20,0);c.bezierCurveTo(-9,-50,-8,-106,-23,-172);c.lineTo(7,-177);c.bezierCurveTo(4,-100,9,-40,24,0);c.closePath();c.fill();
    line(c,[[-1,-90],[-36,-133],[-65,-150]],'#b28f7b',10);line(c,[[3,-120],[40,-161],[69,-177]],'#b28f7b',8);
    const colors=pink?['#e3aabe','#f2c4d3','#f8dbe2']:['#8cba9e','#b4d6ae','#d3e5bd'];
    const clusters=[[-68,-170,48,42],[-24,-217,57,48],[40,-206,60,43],[83,-166,43,36],[8,-163,80,48]];
    clusters.forEach(([xx,yy,rx,ry])=>{oval(c,xx,yy+8,rx,ry,colors[0]);oval(c,xx-2,yy-4,rx*.96,ry*.92,colors[1]);oval(c,xx-rx*.2,yy-ry*.27,rx*.57,ry*.4,colors[2]);});
    for(let i=0;i<18;i++){const xx=Math.sin(i*2.4)*92,yy=-160-(i%4)*20;flower(c,xx,yy,pink?4:3,pink?'#fff0ee':'#f8f3d2');}c.restore();
  }
  shrub(c,x,y,pink=false){
    oval(c,x,y-10,33,16,'#8bb49b');oval(c,x-13,y-18,20,18,'#a4cdb0');oval(c,x+15,y-20,22,20,'#b5d5b2');
    for(let i=0;i<5;i++)flower(c,x-23+i*11,y-15-(i%2)*13,4,pink?'#efb1cb':'#fff1cf');
  }
  arch(c,x,y,w,h,palette){
    if(h<60)return;
    c.save();c.fillStyle=palette.night?'#c6c3df99':'#fff3e8ad';c.strokeStyle=palette.night?'#c6badb':'#d9c5bd';c.lineWidth=1.5;
    c.beginPath();c.moveTo(x,y);c.lineTo(x+w,y);c.lineTo(x+w,y+h);c.lineTo(x+w-16,y+h);c.lineTo(x+w-16,y+55);c.bezierCurveTo(x+w-16,y+8,x+16,y+8,x+16,y+55);c.lineTo(x+16,y+h);c.lineTo(x,y+h);c.closePath();c.fill();c.stroke();
    line(c,[[x+6,y+10],[x+w-6,y+10]],'#fdf6ea',3);c.restore();
  }
  railing(c,x,y,w){
    c.save();for(let xx=x+8;xx<x+w;xx+=26){line(c,[[xx,y],[xx,y-38]],'#e7d7bf',3);oval(c,xx,y-40,3,3,'#f9e8bd');}
    line(c,[[x,y-31],[x+w,y-31]],'#f8ebd1',4);c.restore();
  }
  coral(c,x,y,scale){
    c.save();c.translate(x,y);c.scale(scale,scale);
    const branches=[[[0,0],[-4,-55],[13,-100]],[[0,-30],[-28,-53],[-40,-88]],[[-25,-52],[-52,-62],[-67,-83]],[[0,-45],[28,-65],[40,-98]],[[28,-65],[55,-70],[66,-91]]];
    for(const points of branches)line(c,points,'#d9a9c8',8);
    for(const points of branches){const [xx,yy]=points.at(-1);oval(c,xx,yy,6,7,'#f7d4df');}c.restore();
  }
  draw(c,room,palette){
    const g=room.ground,forest=room.biome==='forest',water=room.biome==='water';
    if(room.architecture){
      // Castle facades own their columns and railings. Retain the small original
      // props without drawing a second oversized arch over the same corridor.
      for(const [i,p] of room.platforms.entries()){
        if(p.moving||i%3!==0)continue;
        if(forest){this.shrub(c,p.x+p.w-40,p.y,true);this.prop(c,'1011_0-flowerBed',p.x+27,p.y,30);}
        else if(water){this.coral(c,p.x+p.w-28,p.y,.28);this.prop(c,'1018_1-StarFish',p.x+24,p.y,23);}
        else this.prop(c,room.biome==='astral'?'1075_7-flower_0':'1011_0-flowerBed',p.x+27,p.y,32);
      }
      return;
    }
    for(let i=0,x=85;x<room.width;x+=680,i++){
      if(forest){this.tree(c,x,g,205+(i%2)*35,i%3===0);this.shrub(c,x+180,g,true);this.shrub(c,x+430,g);}
      else if(water){this.coral(c,x,g,.75);this.coral(c,x+340,g,.5);this.prop(c,'1018_0-SeaShell',x+190,g,32);}
      else {this.arch(c,x,g-320,250,320,palette);this.railing(c,x,g-305,250);}
    }
    room.platforms.forEach((p,i)=>{
      if(p.moving)return;
      if(!forest){const below=room.platforms.filter(n=>n!==p&&n.y>p.y&&n.x<=p.x+20&&n.x+n.w>=p.x+p.w-20).sort((a,b)=>a.y-b.y)[0];if(i%2===0)this.arch(c,p.x+18,p.y+26,p.w-36,Math.min(260,(below?.y||g)-p.y-26),palette);}
      if(i%3===0)this.railing(c,p.x+16,p.y,p.w-32);
      if(forest){this.shrub(c,p.x+p.w-35,p.y,i%2===0);if(i%2===1)this.prop(c,'1011_0-flowerBed',p.x+28,p.y,30);}
      else if(water){this.coral(c,p.x+p.w-25,p.y,.35);this.prop(c,'1018_1-StarFish',p.x+24,p.y,23);}
      else this.prop(c,room.biome==='astral'?'1075_7-flower_0':'1011_0-flowerBed',p.x+27,p.y,32);
    });
  }
  portal(c,door,biome){
    // Crisp frame around the real interaction point; no new collision surface.
    const x=door.x,y=door.y,water=biome==='water',night=biome==='astral';
    c.save();c.fillStyle=water?'#e2f0e5':night?'#e8def4':'#fff0d7';c.strokeStyle=water?'#a3cfc8':night?'#b8a2cf':'#d6b995';c.lineWidth=2;
    c.beginPath();c.moveTo(x-58,y);c.lineTo(x-58,y-101);c.bezierCurveTo(x-58,y-183,x+58,y-183,x+58,y-101);c.lineTo(x+58,y);c.lineTo(x+44,y);c.lineTo(x+44,y-101);c.bezierCurveTo(x+44,y-160,x-44,y-160,x-44,y-101);c.lineTo(x-44,y);c.closePath();c.fill();c.stroke();
    for(const side of [-1,1]){c.fillStyle='#fff7e9';c.fillRect(x+side*51-10,y-6,20,8);flower(c,x+side*50,y-111,8,water?'#d4b6de':'#eab4cc');}flower(c,x,y-161,12,'#f4d099');c.restore();
  }
}
