const TAU=Math.PI*2;

function ellipse(c,x,y,rx,ry,fill,stroke){
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);
  if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.stroke();}
}
function arch(c,x,y,w,h,p){
  c.beginPath();c.moveTo(x,y);c.lineTo(x,y-h+w/2);c.arc(x+w/2,y-h+w/2,w/2,Math.PI,TAU);c.lineTo(x+w,y);
  c.strokeStyle=p.gold;c.lineWidth=9;c.stroke();c.strokeStyle='#fff6df';c.lineWidth=3;c.stroke();
}
function star(c,x,y,r,fill){
  c.beginPath();for(let i=0;i<8;i++){const a=i*Math.PI/4-Math.PI/2,d=i%2?r*.28:r;const xx=x+Math.cos(a)*d,yy=y+Math.sin(a)*d;i?c.lineTo(xx,yy):c.moveTo(xx,yy);}
  c.closePath();c.fillStyle=fill;c.fill();
}
function gear(c,x,y,r,p){
  c.save();c.translate(x,y);c.strokeStyle=p.gold;c.lineWidth=8;
  for(let i=0;i<12;i++){c.rotate(TAU/12);c.beginPath();c.moveTo(r-12,0);c.lineTo(r+12,0);c.stroke();}
  ellipse(c,0,0,r-12,r-12,'#fff6e429',p.gold);ellipse(c,0,0,r*.42,r*.42,null,p.gold);
  c.lineWidth=3;for(let i=0;i<6;i++){c.rotate(TAU/6);c.beginPath();c.moveTo(r*.42,0);c.lineTo(r-12,0);c.stroke();}c.restore();
}

// Cached with terrain. Rounded translucent architecture is scenery; the solid
// platform lip is always drawn later at the exact collision edge.
export function drawLandmark(c,room,p){
  if(!room.landmark)return;
  const w=room.width,g=room.ground,cx=w*.56;
  c.save();c.globalAlpha=.66;c.lineCap='round';c.lineJoin='round';
  if(room.landmark==='greenhouse'){
    const left=240,right=w-160,top=200;
    const glass=c.createLinearGradient(0,top,0,g);glass.addColorStop(0,'#fffbe75e');glass.addColorStop(1,'#b9e5ce22');
    c.fillStyle=glass;c.beginPath();c.moveTo(left,g);c.lineTo(left,top+180);c.quadraticCurveTo(w/2,top-120,right,top+180);c.lineTo(right,g);c.fill();
    for(let i=0;i<5;i++){const x=left+i*(right-left)/4;arch(c,x-130,g,260,g-top-70+Math.sin(i*Math.PI/4)*140,p);}
    c.strokeStyle='#fff7df';c.lineWidth=4;c.beginPath();c.moveTo(left,top+270);c.quadraticCurveTo(w/2,top+120,right,top+270);c.stroke();
    for(let i=0;i<9;i++){const x=350+i*175,y=top+205+Math.sin(i*.9)*45;c.strokeStyle=p.gold;c.lineWidth=2;c.beginPath();c.moveTo(x,y-55);c.lineTo(x,y);c.stroke();ellipse(c,x,y+12,16,22,'#ffe8ac',p.bloom);}
  }else if(room.landmark==='belfry'){
    for(const x of [390,w-400]){
      arch(c,x-120,g-40,240,g-200,p);
      for(let y=300;y<g-140;y+=330){
        c.strokeStyle=p.gold;c.lineWidth=3;c.beginPath();c.moveTo(x,y-65);c.lineTo(x,y);c.stroke();
        c.fillStyle='#e9d3a0';c.beginPath();c.moveTo(x-42,y+70);c.quadraticCurveTo(x-35,y+5,x,y);c.quadraticCurveTo(x+35,y+5,x+42,y+70);c.closePath();c.fill();
        ellipse(c,x,y+70,47,11,'#f8e9b9',p.gold);ellipse(c,x,y+80,9,10,p.gold);
        c.strokeStyle=p.bloom;c.lineWidth=6;c.beginPath();c.moveTo(x-65,y-20);c.bezierCurveTo(x-140,y+80,x+140,y+130,x+65,y+210);c.stroke();
        for(let i=0;i<5;i++)ellipse(c,x-65+Math.sin(i*1.5)*60,y+i*45,11,9,i%2?'#f7c7db':'#d7e7b2');
      }
    }
  }else if(room.landmark==='workshop'){
    for(const [x,y,r] of [[620,g-440,155],[1160,g-610,115],[1930,g-420,180]])gear(c,x,y,r,p);
    for(const x of [380,1560,2180]){arch(c,x-100,g-30,200,430,p);ellipse(c,x,g-175,55,100,'#ffc78b35');}
    c.strokeStyle='#e9d2b9';c.lineWidth=6;c.beginPath();c.moveTo(310,270);c.lineTo(w-250,270);c.stroke();
    for(let x=410;x<w-300;x+=260){c.lineWidth=2;c.beginPath();c.moveTo(x,270);c.lineTo(x,390);c.stroke();star(c,x,408,24,'#ffe3b4');}
  }else if(room.landmark==='organ'){
    const left=330,right=w-260;
    for(let i=0;i<13;i++){
      const x=left+i*(right-left)/12,h=390+(1-Math.abs(i-6)/6)*750;
      const pipe=c.createLinearGradient(x-25,0,x+25,0);pipe.addColorStop(0,'#c3a7bd55');pipe.addColorStop(.5,'#fff4de99');pipe.addColorStop(1,'#ceb59f55');
      c.fillStyle=pipe;c.beginPath();c.roundRect(x-25,g-h,50,h-50,22);c.fill();c.strokeStyle=p.gold;c.lineWidth=2;c.stroke();
      ellipse(c,x,g-h+28,15,8,'#957a9d66');
    }
    arch(c,cx-270,g-90,540,g-210,p);star(c,cx,245,43,'#ffe9bc');
  }else if(room.landmark==='aqueduct'){
    for(let x=280;x<w-180;x+=410){arch(c,x,g+15,320,405,p);ellipse(c,x+160,g-420,35,35,'#d7f4f140',p.gold);}
    c.strokeStyle='#c9fff3';c.lineWidth=13;c.beginPath();c.moveTo(200,g-420);c.bezierCurveTo(w*.3,g-460,w*.7,g-390,w-100,g-425);c.stroke();
    c.strokeStyle='#fffce1';c.lineWidth=3;c.stroke();
  }else if(room.landmark==='reservoir'){
    for(const [x,y,r] of [[620,470,210],[1500,950,260]]){
      const water=c.createRadialGradient(x,y,0,x,y,r);water.addColorStop(0,'#c6fff250');water.addColorStop(1,'#80b9d370');
      c.lineWidth=12;ellipse(c,x,y,r,r,water,p.gold);c.lineWidth=3;ellipse(c,x,y,r-20,r-20,null,'#fff8da');
      for(let i=0;i<8;i++){const a=i*TAU/8;star(c,x+Math.cos(a)*(r-10),y+Math.sin(a)*(r-10),12,'#fff3c9');}
      for(let i=0;i<5;i++)ellipse(c,x-r*.55+i*r*.26,y+Math.sin(i*1.9)*r*.48,7+i*2,7+i*2,'#e2fff888');
    }
    c.strokeStyle='#e6b9d1';c.lineWidth=12;
    for(const x of [390,1780])for(let i=0;i<5;i++){c.beginPath();c.moveTo(x,g-40);c.bezierCurveTo(x+25,g-170,x+(i-2)*75,g-180,x+(i-2)*70,g-300-Math.abs(i-2)*50);c.stroke();}
  }else if(room.landmark==='comet'){
    for(let i=0;i<3;i++){
      c.strokeStyle=i%2?'#f3bdd655':'#e5d6fb88';c.lineWidth=8-i*2;c.beginPath();c.moveTo(180,g-170-i*150);c.bezierCurveTo(w*.3,170+i*60,w*.65,g-50,w-90,260+i*150);c.stroke();
      for(let j=0;j<7;j++){const x=300+j*330,y=g-420-i*150+Math.sin(j*.8)*80;star(c,x,y,12+(j%3)*5,j%2?'#f1d2e9':'#fff0c3');}
    }
    for(const x of [480,1320,2200]){arch(c,x-110,g-60,220,600,p);c.fillStyle='#e8c3df44';c.beginPath();c.moveTo(x-70,g-575);c.lineTo(x+70,g-575);c.lineTo(x+50,g-380);c.lineTo(x,g-415);c.lineTo(x-50,g-380);c.fill();}
  }else if(room.landmark==='orrery'){
    const y=g-650;c.save();c.translate(cx,y);
    for(const angle of [-.5,.5,0]){c.save();c.rotate(angle);c.lineWidth=5;ellipse(c,0,0,290,angle?125:290,null,p.gold);c.restore();}
    ellipse(c,0,0,100,100,'#eadcff40','#fff0c9');star(c,0,0,58,'#f7e4be');
    for(let i=0;i<9;i++){const a=i*TAU/9;ellipse(c,Math.cos(a)*290,Math.sin(a)*290,12,12,i%2?'#e9bcd7':'#c8e8e4',p.gold);}c.restore();
    for(const [x,yy] of [[390,g-150],[w-350,g-340]]){
      c.lineWidth=4;c.strokeStyle=p.gold;c.fillStyle='#bbdedb55';c.beginPath();c.moveTo(x-18,yy-200);c.lineTo(x-18,yy-140);c.bezierCurveTo(x-110,yy-50,x-100,yy,x,yy);c.bezierCurveTo(x+100,yy,x+110,yy-50,x+18,yy-140);c.lineTo(x+18,yy-200);c.closePath();c.fill();c.stroke();
      star(c,x,yy-55,23,'#fff0bb');
    }
  }
  c.restore();
}

export function drawUpdrafts(c,room,time,p){
  for(const wind of room.updrafts||[]){
    c.save();const {x,w,top,bottom}=wind,h=bottom-top;
    const mist=c.createLinearGradient(x,0,x+w,0);mist.addColorStop(0,'#c2f6e600');mist.addColorStop(.5,'#c9fff126');mist.addColorStop(1,'#c2f6e600');c.fillStyle=mist;c.fillRect(x,top,w,h);
    c.strokeStyle='#e5fff4';c.lineWidth=2;
    for(let i=0;i<13;i++){
      const rise=(time*90+i*h/13)%h,xx=x+w*(.25+(i%3)*.25)+Math.sin(time+i)*8,yy=bottom-rise;
      c.globalAlpha=Math.sin(rise/h*Math.PI)*.8;c.beginPath();
      if(wind.current==='water')c.arc(xx,yy,4+i%4,0,TAU);
      else {c.moveTo(xx-11,yy+19);c.quadraticCurveTo(xx+10,yy+9,xx+3,yy-8);}
      c.stroke();
    }
    c.globalAlpha=.9;
    const water = wind.current === 'water';
    const center = x + w / 2;
    ellipse(c,center,bottom-3,w*.48,9,water?'#337c81':'#536279',p.gold);
    ellipse(c,center,bottom-5,w*.37,5,water?'#84d5ce':'#b9cfe2');
    // Curves draw the eye up from the intake even when motion is reduced.
    c.strokeStyle = water ? '#daf8e8' : '#e4e8ed';
    c.lineWidth = 2.5;
    for (const side of [-1,1]) {
      c.beginPath();
      c.moveTo(center + side * w * .36, bottom - 7);
      c.bezierCurveTo(center + side * w * .15, bottom - 26,
        center + side * w * .38, bottom - 48, center + side * w * .24, bottom - 74);
      c.stroke();
    }
    c.restore();
  }
}
