export const TILE_SIZE=1024,TILE_LIMIT=8;
export function visibleTerrain(entry,room,left,top,revision,build){
  if(!(entry.tiles instanceof Map)||entry.tileRevision!==revision){entry.tiles=new Map();entry.tileRevision=revision;}
  const visible=[];
  for(let y=Math.max(0,Math.floor(top/TILE_SIZE))*TILE_SIZE;y<Math.min(room.height,top+818);y+=TILE_SIZE){
    for(let x=Math.max(0,Math.floor(left/TILE_SIZE))*TILE_SIZE;x<Math.min(room.width,left+1448);x+=TILE_SIZE){
      const key=`${x}:${y}`;let tile=entry.tiles.get(key);
      if(!tile)tile=build(x,y,Math.min(TILE_SIZE,room.width-x),Math.min(TILE_SIZE,room.height-y));
      entry.tiles.delete(key);entry.tiles.set(key,tile);visible.push(tile);
    }
  }
  while(entry.tiles.size>TILE_LIMIT)entry.tiles.delete(entry.tiles.keys().next().value);
  return visible;
}
