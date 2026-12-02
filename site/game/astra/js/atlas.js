import {doorStatus} from './world.js';
import {sceneryStyle} from './native-scenery.js';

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

// Derive leads from the player's existing survey, including on older saves.
export function revisitExits(rooms, exploration) {
  const visited = new Set(exploration.visited);
  const leads = [];
  for (const room of rooms) {
    if (!visited.has(room.id)) continue;
    for (const exit of mapExits(room, exploration.rooms[room.id], exploration)) {
      const {door} = exit;
      if (!exit.open || visited.has(door.to)) continue;
      const requirements = Array.isArray(door.requires) ? door.requires : [door.requires];
      const ability = requirements.map(key => ({wind:'风步', break:'破障冲刺'})[key]).filter(Boolean).join('、');
      if (!ability) continue;
      leads.push({room, number: exit.number, position: exit.position, ability});
    }
  }
  return leads;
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

// Architectural signs on the route map are ink silhouettes, sized independently
// of the local survey. Their labels and connections come from the room graph.
const vignettes = {
  rose: 'M-34 15h68M-28 15v-20l6-8 6 8v20m-11-18h10m0 12q14-25 29 0m-26 6v-7q10-15 20 0v7m1 0V-7l6-12 7 12v22m-14-20h14',
  script: 'M-36 16h71m-62 0v-25q14-6 28 4 12-11 27-7v26q-14-4-27 2-15-8-28-3m27-18v21m-21-16q8-1 14 3m-13 3 14 3m12-12 15-4m-15 10 15-4',
  clock: 'M-30 16h59m-48 0v-23l7-6v-8l8-6 8 6v7l7 6v24m-34-24h31m-20 23v-7h9v7m-1-22a6 6 0 1 0 .1 0m0 3v4l3 2m14 12V4h10v12',
  tide: 'M-38 10h76M-35 6q4-7 9-2t10 0 10 0 10 0 10 0 10 0m-43-6q-2-21 19-22-4 10 1 17h-20m24-1h11l-10-13v13m-29 2h49l-8 9h-28z',
  moon: 'M-35 16h68m-54 0v-8h7v-14q13-19 27 0v14h7v8m-38-21h36m-30 2v13m9-14v12m10-12v13m-14-30 2-5 2 5 5 2-5 2-2 5-2-5-5-2z',
  crown: 'M-36 16h72m-66 0V-6l5-14 6 14v22m2 0V-5l16-16L15-5v21m2 0V-7l6-14 6 14v23M-9 15V6q8-17 17 0v9M-4-6l4-7 4 7-4 4z',
};
const structures = {
  tower: 'M-29 18h59m-47-1 4-26h-3l12-15 12 15H6l6 26m-25-25H8m-22 10H9M-6 15l1-9h5l1 9m-5-35v-9l12 3-11 3',
  gallery: 'M-37 14h74m-67-1V0l10-5 9 5 11-5 10 5 10-5 10 5v13m-59 0V6q5-10 11 0v7m7 0V6q5-10 11 0v7m8 0V6q5-10 11 0v7m-50-18 22-7 23 7',
  vault: 'M-36 17h72m-69-1 10-9 8-20 10 5 10-8 12 8 12 22m-39 2V4q7-14 15 0v12M-5-10l4 5-5 3m19-7 5 8m-45 10 9-4',
  hall: 'M-37 16h74m-62 0V-3h46v19m-49-20 26-15L25-4zm3-1-27-20-28 20m11 9h3m6 0h3m6 0h3m6 0h3m-29 11V8h31v7',
  sanctum: 'M-37 17h74m-61 0V-5l8-7v5l9-7v-4l7-9 7 9v4l9 7v-5l8 7v22m-47-20h47m-29 19V7q6-12 12 0v9m-8-22 2-4 3 4-3 3z',
};
export function atlasSign(room) {
  const style = room.district || sceneryStyle(room);
  const layout = room.layout || (room.boss ? 'sanctum' : room.height > room.width ? 'tower' : null);
  return `<path class="room-sign" d="${structures[layout] || vignettes[style] || vignettes.rose}"/>`;
}

// World-sheet stamps use the same one-way platforms as the playable room.
// Keep the player and the terraces in one projection, including tall shafts.
export function terrainStamp(room, player) {
  const scale=Math.min(135/room.width,58/room.height);
  const width=room.width*scale, ground=19;
  const x=n=>+(n*scale-width/2).toFixed(1);
  const y=n=>+(ground+(n-room.ground)*scale).toFixed(1);
  const ledges=room.platforms.filter(p=>!p.moving).map(p=>`M${x(p.x)} ${y(p.y)}H${x(p.x+p.w)}`).join('');
  const flag=player?`<g transform="translate(${x(player.x)},${y(player.y)})"><circle class="locator-dot" r="3"/><path class="here-flag" d="M0-2v-24l13 4-13 6"/></g>`:'';
  return `<g class="terrain-stamp"><path class="plate-wash" d="M${x(0)} ${y(0)}H${x(room.width)}V${ground+4}H${x(0)}Z"/>
    <path class="plate-floors" d="${ledges}"/><path class="plate-ground" d="M${x(0)} ${ground}h${width}"/>${flag}</g>`;
}

export function localMapSvg(room, state, exploration, player, zoom = 1) {
  const scale = Math.max(.12, Math.min(.32, 800 / room.width)) * zoom;
  const pad = 48, w = room.width * scale, h = room.height * scale;
  const width = w + pad*2, height = h + pad*2;
  const x = value => +(pad + value * scale).toFixed(2);
  const y = value => +(pad + value * scale).toFixed(2);
  const cells = (state?.survey || []).map(key => {
    const [col,row] = key.split(',').map(Number);
    if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || row < 0) return '';
    return `<rect x="${x(col*CELL_W)}" y="${y(row*CELL_H)}" width="${CELL_W*scale}" height="${CELL_H*scale}"/>`;
  }).join('');
  function ledge(p) {
    const left = x(p.x), top = y(p.y), span = p.w * scale;
    if (p.moving) return `<path class="moving" d="M${left},${top}h${span}"/>`;
    return `<path class="ledge-cut" d="M${left},${top}h${span}l-3 7-6 -2-3 3H${left+4}z"/><path class="ledge-edge" d="M${left},${top}h${span}"/>`;
  }
  const hazards = (room.hazards || []).map(p=>`<path d="M${x(p.x)} ${y(p.y)-3}h${p.w*scale}"/>`).join('');
  const updrafts = (room.updrafts || []).map(p=>`<path d="M${x(p.x+p.w/2)} ${y(p.bottom)}V${y(p.top)}m-5 9 5-9 5 9"/>`).join('');
  const flags = exploration.flags || {};
  function landmark(p, glyph, label) {
    if (!p || !surveyed(state,p.x,p.y)) return '';
    return `<g class="atlas-point" transform="translate(${x(p.x)} ${y(p.y)-10})"><title>${escape(p.name||label)}</title><path d="${glyph}"/><text y="-17">${label}</text></g>`;
  }
  const landmarks = landmark(room.rest,'M-5 8h10m-5 0v-4m-4-7 1 7h6l1-7zm-2-2q-2-7-5 0','归航灯')
    + landmark(room.seal,'M0-8l7 8-7 9-7-9z',flags[room.seal?.flag]?'纹章已得':'纹章')
    + landmark(room.switch,'M-6 6h13m-8 0 7-10m-2-1a2 2 0 1 0 .1 0','机关')
    + (!state?.treasureClaimed ? landmark(room.treasure,'M-7 6V-3q7-8 14 0v9zm0-6H7','宝') : '');
  const doors = mapExits(room,state,exploration).map(({door,number,open,reason}) => {
    const marked = exploration.pencilMark?.roomId === room.id && exploration.pencilMark.doorId === door.id;
    return `<g class="atlas-exit ${open?'open':'locked'}" data-action="atlas-marker" data-id="${number}" role="button" tabindex="0" aria-label="出口${number}，${escape(door.label)}，${open?'可通行':escape(reason)}" transform="translate(${x(door.x)} ${y(door.y)-15})"><title>${escape(door.label)}</title><path class="door-outline" d="M-11 14V-2q0-9 11-13 11 4 11 13v16z"/><text y="6">${number}</text>${marked?'<path class="pencil-loop" d="M11-20C-20-28-27 15-5 20S31 9 21-9Q16-20 7-20"/>':''}<path class="target-ring" d="M-19-8v-11h10m18 0h10v11m0 16v11H9m-18 0h-10V8"/></g>`;
  }).join('');
  const position = player ? `<g class="atlas-player" transform="translate(${x(player.x)} ${y(player.y)-40})"><title>你在这里</title><path class="player-stem" d="M0 0v38"/><path class="player-arrow" transform="scale(${player.facing<0?-1:1} 1)" d="M0 1v-22l17 5-17 8"/></g>` : '';
  const style = room.district || sceneryStyle(room);
  const plate = Object.hasOwn(vignettes,style) ? style : 'rose';
  return `<svg class="local-map" style="width:${width}px;height:${height}px" viewBox="0 0 ${width} ${height}" role="group" aria-label="${escape(room.name)}楼层地图">
    <defs><clipPath id="survey-clip">${cells}</clipPath><pattern id="stone-cut" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M-1 1l2-2m-1 7 6-6m-1 7 2-2" stroke="#6c7261" stroke-width="1"/></pattern><pattern id="fog-cut" width="9" height="9" patternUnits="userSpaceOnUse"><path d="M0 9 9 0" stroke="#8b8977" opacity=".3"/></pattern></defs>
    <rect class="atlas-fog" x="${pad}" y="${pad}" width="${w}" height="${h}"/>
    <g clip-path="url(#survey-clip)"><rect x="${pad}" y="${pad}" width="${w}" height="${h}" fill="#f0e6ca"/>
    <image href="./assets/atlas/${plate}.webp" x="${pad}" y="${pad}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" opacity=".65"/>
    <path fill="url(#stone-cut)" d="M${pad} ${y(room.ground)}h${w}V${pad+h}H${pad}z"/>
    <g class="atlas-surfaces">${room.platforms.map(ledge).join('')}<path class="ground" d="M${pad} ${y(room.ground)}h${w}"/></g>
    <g class="atlas-hazards">${hazards}</g><g class="atlas-updrafts">${updrafts}</g></g>
    <g class="atlas-markers">${landmarks}${doors}</g>${position}</svg>`;
}
