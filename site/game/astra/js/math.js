export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const lerp=(a,b,t)=>a+(b-a)*t;
export const distance=(a,b)=>Math.hypot(a.x-b.x,(a.y-40)-(b.y-(b.boss?90:30)));
export function seeded(seed){let n=seed>>>0;return()=>{n+=0x6D2B79F5;let t=n;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
export function damageValue(base,mods,{air=false,low=false,crit=false,broken=false}={}){return Math.max(1,Math.round(base*(1+(mods.damage||0))*(air?1+(mods.airDamage||0):1)*(low?1+(mods.execute||0):1)*(crit?1.6+(mods.critDamage||0):1)*(broken?1.5:1)));}
export function landOnPlatforms(body,oldY,platforms,ground,dt){
  body.grounded=false;
  if(body.vy>=0){let floor=ground;for(const p of platforms){if(body.x>p.x-12&&body.x<p.x+p.w+12&&oldY<=p.y+3&&body.y>=p.y)floor=Math.min(floor,p.y);}if(body.y>=floor){body.y=floor;body.vy=0;body.grounded=true;}}
  return body.grounded;
}

export function saveFooting(room, player) {
  if (!player.grounded || player.y === room.ground) return null;
  const index = room.platforms.findIndex(p => Math.abs(p.y - player.y) < 1 && player.x > p.x - 12 && player.x < p.x + p.w + 12);
  return index < 0 ? null : {index, offset: player.x - room.platforms[index].x};
}

export function resumePosition(room, saved) {
  const x = clamp(Number(saved.x) || 170, 40, room.width - 40);
  const y = clamp(Number(saved.y) || room.ground, 70, room.ground);
  const anchor = saved.footing;
  if (anchor && Number.isInteger(anchor.index) && Number.isFinite(anchor.offset)) {
    const platform = room.platforms[anchor.index];
    if (platform) return {x: platform.x + clamp(anchor.offset, -11, platform.w + 11), y: platform.y, grounded: true};
  }
  if (y === room.ground) return {x, y, grounded: true};
  const floor = room.platforms.filter(p => p.y === y);
  if (floor.some(p => x > p.x - 12 && x < p.x + p.w + 12)) return {x, y, grounded: true};
  // Older saves only store world coordinates. On a redesigned floor, choose
  // its nearest solid edge at the same elevation. Preserve midair coordinates.
  if (anchor === undefined && room.district && ['hall','vault','tower'].includes(room.layout)) {
    const edges = floor.filter(p => !p.moving).map(p => clamp(x, p.x + 12, p.x + p.w - 12));
    if (edges.length) return {x: edges.reduce((a,b) => Math.abs(a-x) <= Math.abs(b-x) ? a : b), y, grounded: true};
  }
  return {x, y, grounded: false};
}
