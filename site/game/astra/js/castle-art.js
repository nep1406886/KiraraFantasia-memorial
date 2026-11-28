// Lightweight atmosphere over the original baked scenery. No geometric facade.
import {sceneryStyle} from './native-scenery.js';
const THEMES={
  rose:{face:'#b4c29a',line:'#61725e',gold:'#cfac71',glass:'#e3aec1'},
  script:{face:'#ad8b76',line:'#5b4558',gold:'#d2ad6b',glass:'#c2b0da'},
  clock:{face:'#bc9472',line:'#68515a',gold:'#c8a05d',glass:'#dbc398'},
  tide:{face:'#91bec5',line:'#527887',gold:'#d6c398',glass:'#b5e4e1'},
  moon:{face:'#989fbd',line:'#575c7d',gold:'#d4c49b',glass:'#cfb8e8'},
  crown:{face:'#b2b6c9',line:'#69738e',gold:'#d3b16f',glass:'#dfc5e8'},
};
export function castlePalette(room,base){
  const kind=sceneryStyle(room),t=THEMES[kind];
  return {...base,nativeStyle:kind,grass:false,stone:true,edge:'#f4e7cc',lip:t.face,face:t.face,dark:t.line,seam:t.line,gold:t.gold,bloom:t.glass};
}
const MOTES=Array.from({length:14},(_,i)=>({x:(i*379+97)%1520,y:(i*173+61)%850,phase:i*2.17,speed:7+i%4*3}));
export const CASTLE_MOTION_BUDGET={motes:14,ornaments:6};
export function drawCastleMotion(c,room,view,time,reduced=false,art=null){
  const kind=sceneryStyle(room),theme=THEMES[kind],t=reduced?0:time;
  let motes=0;c.save();
  const ornaments=art?.motion(c,room,view,time,reduced)||0;
  if(!reduced)for(const seed of MOTES){
    const x=view.x+((seed.x-view.x*.12+t*seed.speed)%1520+1520)%1520-40;
    const y=view.y+((seed.y-view.y*.08+t*(kind==='rose'?5:-3))%850+850)%850-20+Math.sin(t*.65+seed.phase)*12;
    if(x<10||x>room.width-10||y<10||y>room.ground-65||x<view.x||x>view.x+1440||y<view.y||y>view.y+810)continue;
    motes++;c.save();c.translate(x,y);c.rotate(Math.sin(t*.5+seed.phase)*.45);
    c.globalAlpha=.25+(Math.sin(t*.8+seed.phase)+1)*.12;
    if(kind==='rose'){
      c.fillStyle='#f5bacd';c.beginPath();c.ellipse(0,0,5,3.3,0,0,Math.PI*2);c.fill();
    }else if(kind==='script'){
      c.fillStyle='#fff1d5';c.fillRect(-3,-4,6,8);c.fillStyle=theme.line;c.fillRect(-1,-2,3,1);
    }else{
      c.fillStyle=kind==='tide'?'#ddffff':'#fff2c3';c.beginPath();c.moveTo(0,-4);c.quadraticCurveTo(0,0,4,0);c.quadraticCurveTo(0,0,0,4);c.quadraticCurveTo(0,0,-4,0);c.quadraticCurveTo(0,0,0,-4);c.fill();
    }
    c.restore();
  }
  c.restore();return {motes,ornaments};
}
