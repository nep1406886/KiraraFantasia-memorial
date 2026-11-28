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
const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Door numbers belong to the authored room, so revealing another exit never renumbers one.
export function mapExits(room,state,exploration){
  return room.doors.map((door,index)=>{
    const status=room.boss&&!state?.cleared?{open:false,reason:'首领战期间无法离开，击败首领后开放。'}:doorStatus(door,exploration);
    const side=door.x<room.width/3?'左侧':door.x>room.width*2/3?'右侧':'中部';
    return {door,number:index+1,...status,position:side+(Math.abs(door.y-room.ground)<60?'地面':'高台'),visible:surveyed(state,door.x,door.y)};
  }).filter(exit=>exit.visible);
}

export function overviewRooms(rooms,exploration,currentId,district='all'){
  const visited=new Set(exploration.visited||[]);visited.add(currentId);
  const revealed=new Set(visited);
  for(const room of rooms)if(visited.has(room.id))for(const door of room.doors)revealed.add(door.to);
  const inside=new Set(rooms.filter(room=>revealed.has(room.id)&&(district==='all'||(room.district||'old')===district)).map(room=>room.id));
  const visible=new Set(inside);
  // Keep the exits of a district on its map; otherwise filtering looks like a dead end.
  for(const room of rooms)if(inside.has(room.id))for(const door of room.doors)if(revealed.has(door.to))visible.add(door.to);
  const points=rooms.filter(room=>visible.has(room.id)).map(room=>({room,known:visited.has(room.id),boundary:!inside.has(room.id),x:room.map.x,y:room.map.y}));
  const internal=points.filter(p=>!p.boundary),occupied=new Set(internal.map(p=>`${p.x},${p.y}`));
  if(internal.length)for(const p of points.filter(p=>p.boundary)){
    const anchor=internal.find(a=>a.room.doors.some(d=>d.to===p.room.id));if(!anchor)continue;
    p.x=p.x<anchor.x?Math.min(...internal.map(a=>a.x))-1:Math.max(...internal.map(a=>a.x))+1;
    p.y=anchor.y;while(occupied.has(`${p.x},${p.y}`))p.y++;
    occupied.add(`${p.x},${p.y}`);
  }
  return points;
}

export function localMapSvg(room,state,exploration,player,zoom=1){
  // Project terrain first; labels and markers retain readable pixel sizes in large rooms.
  const scale=Math.max(.12,Math.min(.3,800/room.width))*zoom,pad=80;
  const width=room.width*scale+pad*2,height=room.height*scale+pad*2;
  const x=value=>+(pad+value*scale).toFixed(2),y=value=>+(pad+value*scale).toFixed(2);
  const cells=(state?.survey||[]).map(key=>{const [col,row]=key.split(',').map(Number);return Number.isInteger(col)&&Number.isInteger(row)&&col>=0&&row>=0?`<rect x="${x(col*CELL_W)}" y="${y(row*CELL_H)}" width="${CELL_W*scale}" height="${CELL_H*scale}"/>`:'';}).join('');
  const ledges=room.platforms.map(p=>`<path class="${p.moving?'moving':''}" d="M${x(p.x)} ${y(p.y)}h${p.w*scale}"/>`).join('');
  const hazards=(room.hazards||[]).map(p=>`<path d="M${x(p.x)} ${y(p.y)-4}h${p.w*scale}"/>`).join('');
  const updrafts=(room.updrafts||[]).map(p=>`<path d="M${x(p.x+p.w/2)} ${y(p.bottom)}V${y(p.top)}m-6 10 6-10 6 10"/>`).join('');
  const icon=(p,symbol,kind)=>p&&surveyed(state,p.x,p.y)?`<g class="atlas-point ${kind}" transform="translate(${x(p.x)} ${y(p.y)-20})"><title>${escape(p.name||symbol)}</title><path d="M0 16v4"/><circle r="16"/><text y="5">${symbol}</text></g>`:'';
  const doors=mapExits(room,state,exploration).map(({door,number,open,reason})=>`<g class="atlas-exit ${open?'open':'locked'}" data-action="atlas-marker" data-id="${number}" role="button" tabindex="0" aria-label="出口${number}，${escape(door.label)}，${open?'可通行':escape(reason)}" transform="translate(${x(door.x)} ${y(door.y)-20})"><title>${escape(door.label)} · ${open?'可通行':escape(reason)}</title><path d="M0 16v4"/><rect x="-18" y="-18" width="36" height="36" rx="${open?10:3}"/><text y="6">${number}</text></g>`).join('');
  const flags=exploration.flags||{};
  const markers=icon(room.rest,'灯','lamp')+icon(room.seal,flags[room.seal?.flag]?'✓':'印','seal')+icon(room.switch,flags[room.switch?.flag]?'✓':'机','switch')+(!state?.treasureClaimed?icon(room.treasure,'宝','treasure'):'')+doors;
  const position=player?`<g class="atlas-player" transform="translate(${x(player.x)} ${y(player.y)-68})"><title>你在这里</title><path class="player-stem" d="M0 18v50"/><circle r="19"/><path class="player-arrow" transform="scale(${player.facing<0?-1:1} 1)" d="M-7 -8L10 0-7 8Z"/><rect x="-41" y="-47" width="82" height="23" rx="8"/><text y="-31">你在这里</text></g>`:'';
  return `<svg class="local-map" style="width:${width}px;height:${height}px" viewBox="0 0 ${width} ${height}" role="group" aria-label="${escape(room.name)}楼层地图，编号出口对应下方通路说明"><defs><clipPath id="survey-clip">${cells}</clipPath></defs><rect class="atlas-fog" x="${pad}" y="${pad}" width="${room.width*scale}" height="${room.height*scale}" rx="8"/><g clip-path="url(#survey-clip)"><rect x="${pad}" y="${pad}" width="${room.width*scale}" height="${room.height*scale}" fill="#fffdf3"/><g class="atlas-surfaces">${ledges}<path class="ground" d="M${pad} ${y(room.ground)}h${room.width*scale}"/></g><g class="atlas-hazards">${hazards}</g><g class="atlas-updrafts">${updrafts}</g></g><g class="atlas-markers">${markers}</g>${position}</svg>`;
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
  for(const {door:d,open} of mapExits(room,g.roomState,g.exploration)){c.fillStyle=open?'#6baf9e':'#ae76a4';c.fillRect(d.x-2/scale,d.y-4/scale,4/scale,4/scale);}
  c.fillStyle='#d26d9b';c.beginPath();c.arc(g.player.x,g.player.y-30,3.5/scale,0,Math.PI*2);c.fill();c.restore();
}
