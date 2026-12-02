// Room-authored pacing. No player-level rubber banding: returning to a room
// keeps its encounter and save identities predictable.
const PROFILES={
  arrival:{limit:2,beat:.32,notice:650,recovery:.9,pursuit:1.2,label:'启程 · 熟悉招式'},
  respite:{limit:3,beat:.28,notice:680,recovery:.85,pursuit:1.25,label:'驿庭 · 整备与探索'},
  patrol:{limit:3,beat:.24,notice:740,recovery:.76,pursuit:1.4,label:'巡游 · 分组交锋'},
  climb:{limit:3,beat:.24,notice:680,recovery:.8,pursuit:1.35,label:'攀登 · 逐层突破'},
  assault:{limit:4,beat:.19,notice:790,recovery:.66,pursuit:1.5,label:'阵地 · 拆解配合'},
  trial:{limit:4,beat:.17,notice:820,recovery:.62,pursuit:1.55,label:'试炼 · 高风险秘藏'},
  boss:{limit:2,beat:.28,notice:800,recovery:.8,pursuit:1.3,label:'首领 · 寻找破绽'},
};
export function encounterProfile(room={}){
  return PROFILES[room.pace]||PROFILES[room.boss?'boss':room.risk?'trial':room.biome&&room.biome!=='forest'?'assault':'patrol'];
}

// More platforms create more routes, not proportionally more free healing.
// Relic indices stay stable; their per-pickup value shares a fixed room budget.
export function relicValue(room){
  const count=Math.max(1,room.platforms.filter(p=>!p.moving&&!p.walkway).length);
  return {heal:Math.min(4,count<=18?Math.floor(18/count):Math.floor(180/count)/10),energy:Math.min(8,count<=40?Math.floor(40/count):Math.floor(400/count)/10),score:room.district?30:80};
}

// One clock/geometry contract is shared by hazard presentation and damage.
export function hazardPhase(hazard,time){
  const period=hazard.period||4,phase=((time+(hazard.phase||0))%period+period)%period;
  const activeAt=period-(hazard.duration||1.1);
  return {phase,active:phase>=activeAt,warning:phase>=activeAt-.9};
}

export function applyUpdraft(player,room,dt){
  if(player.grounded||player.plunging||player.dashTime>0)return false;
  const current=room.updrafts?.find(w=>player.x>w.x&&player.x<w.x+w.w&&player.y>w.top&&player.y<=w.bottom);
  if(!current)return false;
  player.vy=Math.max(-430,player.vy-2600*dt);
  return true;
}
