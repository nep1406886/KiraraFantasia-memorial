import {doorStatus} from './world.js';

export const CELL_W=480,CELL_H=270;
const cell=(x,y)=>`${Math.floor(x/CELL_W)},${Math.floor(y/CELL_H)}`;
export function surveyRoom(state,room,x,y,width=1440,height=810){
  const seen=new Set(state.survey||[]);
  for(let row=Math.max(0,Math.floor(y/CELL_H));row<=Math.floor(Math.min(room.height-1,y+height)/CELL_H);row++)
    for(let col=Math.max(0,Math.floor(x/CELL_W));col<=Math.floor(Math.min(room.width-1,x+width)/CELL_W);col++)seen.add(`${col},${row}`);
  state.survey=[...seen];return seen;
}
export function surveyed(state,x,y){return (state?.survey||[]).includes(cell(x,Math.max(0,y-2)));}
export function localMapSvg(room,state,exploration,player){
  const cells=(state?.survey||[]).map(key=>{const [x,y]=key.split(',').map(Number);return Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0?`<rect x="${x*CELL_W}" y="${y*CELL_H}" width="${CELL_W}" height="${CELL_H}"/>`:'';}).join('');
  const ledges=room.platforms.filter(p=>!p.moving).map(p=>`<path d="M${p.x} ${p.y}h${p.w}"/>`).join('');
  const icon=(p,symbol,color)=>p&&surveyed(state,p.x,p.y)?`<g transform="translate(${p.x} ${p.y-30})"><title>${p.label||p.name||symbol}</title><circle r="56" fill="${color}"/><text y="20">${symbol}</text></g>`:'';
  const doors=room.doors.map(d=>icon(d,doorStatus(d,exploration).open?'↔':'×',doorStatus(d,exploration).open?'#7eaaa0':'#b68caf')).join('');
  const markers=doors+icon(room.rest,'灯','#75b9ae')+icon(room.seal,exploration.flags[room.seal?.flag]?'✓':'印','#caa36e')+icon(room.switch,exploration.flags[room.switch?.flag]?'✓':'机','#b392bd')+(!state?.treasureClaimed?icon(room.treasure,'宝','#ce91aa'):'');
  return `<svg class="local-map" viewBox="-70 -90 ${room.width+140} ${room.height+180}" role="img" aria-label="${room.name}楼层地图，浅色为已勘探范围"><defs><clipPath id="survey-clip">${cells}</clipPath></defs><rect width="${room.width}" height="${room.height}" rx="32" fill="#ded7e4"/><g clip-path="url(#survey-clip)"><rect width="${room.width}" height="${room.height}" fill="#f6f4eb"/><g class="atlas-surfaces">${ledges}<path d="M0 ${room.ground}h${room.width}"/></g></g><g class="atlas-markers">${markers}</g>${player?`<g class="atlas-player" transform="translate(${player.x} ${player.y-30})"><circle r="65"/><path d="M-23 -15L30 0-23 15Z"/></g>`:''}</svg>`;
}

export function drawLocalMinimap(renderer){
  if(renderer.canvas.clientWidth<1000)return;
  const g=renderer.g,c=renderer.ctx,room=g.currentRoom;
  c.save();if(g.player.x-g.camera>1160&&g.player.y-g.cameraY>570)c.globalAlpha=.3;
  renderer.round(1190,625,225,157,17,'#fffaf0eb','#dfc5d5');
  renderer.text('楼层图 · M 展开',1204,646,12,'#9b7798','left');
  const scale=Math.min(197/room.width,112/room.height),ox=1204+(197-room.width*scale)/2,oy=657+(112-room.height*scale)/2;
  c.translate(ox,oy);c.scale(scale,scale);c.fillStyle='#ded7e4';c.fillRect(0,0,room.width,room.height);
  c.save();c.beginPath();for(const key of g.roomState.survey||[]){const [x,y]=key.split(',').map(Number);c.rect(x*CELL_W,y*CELL_H,CELL_W,CELL_H);}c.clip();
  c.fillStyle='#fffaf0';c.fillRect(0,0,room.width,room.height);c.strokeStyle='#9c9fbd';c.lineWidth=1.7/scale;c.beginPath();
  for(const p of [...room.platforms,{x:0,y:room.ground,w:room.width}]){c.moveTo(p.x,p.y);c.lineTo(p.x+p.w,p.y);}c.stroke();c.restore();
  for(const d of room.doors)if(surveyed(g.roomState,d.x,d.y)){c.fillStyle=doorStatus(d,g.exploration).open?'#6baf9e':'#ae76a4';c.fillRect(d.x-2/scale,d.y-4/scale,4/scale,4/scale);}
  c.fillStyle='#d26d9b';c.beginPath();c.arc(g.player.x,g.player.y-30,3.5/scale,0,Math.PI*2);c.fill();c.restore();
}
