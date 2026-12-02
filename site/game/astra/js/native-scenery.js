import {SCENERY_ASSETS} from '../assets/scenery/manifest.js';

const ROOT='./assets/scenery/';
const STYLES={
  rose:{surface:'stone',face:'stone',edge:'#f2ebcf',dark:'#626e63',band:'#abb28b',light:'#ffe3a0',wash:'#d9d5a54a'},
  script:{surface:'timber',face:'timber',edge:'#ecd3a3',dark:'#4e3940',band:'#a38563',light:'#ffe2a7',wash:'#a47f5030'},
  clock:{surface:'stone',face:'brick',edge:'#e9d5af',dark:'#59484a',band:'#b88c53',light:'#ffd59a',wash:'#987b6a35'},
  tide:{surface:'stone',face:'stone',edge:'#e3f0e2',dark:'#4e7380',band:'#85b8b4',light:'#bef2eb',wash:'#b6dbcb40'},
  moon:{surface:'stone',face:'stone',edge:'#e5e3f1',dark:'#555b79',band:'#a7a7bf',light:'#dbcfff',wash:'#aba7d440'},
  crown:{surface:'stone',face:'stone',edge:'#f8ebd0',dark:'#69758b',band:'#d1b16e',light:'#ffe7b3',wash:'#ebe3bd48'},
};
// Room purpose takes precedence over combat biome (the submerged forge is water).
const ROOM_SCENES={
  'dawn-gate':['rose','title.webp'], 'moss-gallery':['rose','scene_field.webp'],
  'bough-spire':['rose','title.webp'], 'root-sanctum':['rose','dark.webp'],
  'ivory-atrium':['crown','scene_library.webp'], 'bell-shaft':['clock','scene_forge.webp'],
  'glass-library':['script','scene_study.webp'], 'mechanism-hall':['clock','scene_forge.webp'],
  'undercroft':['tide','scene_sea.webp'], 'forge-steps':['clock','scene_forge.webp'],
  'hollow-vault':['tide','scene_sea.webp'], 'titan-cradle':['clock','scene_forge.webp'],
  'lunar-bridge':['moon','result.webp'], 'star-observatory':['moon','scene_library.webp'],
  'mirror-archive':['script','scene_study.webp'], 'eclipse-throne':['crown','scene_library.webp'],
  'petal-conservatory':['rose','scene_field.webp'], 'thorn-belfry':['rose','scene_village.webp'],
  'porcelain-workshop':['clock','scene_forge.webp'], 'choir-loft':['crown','scene_library.webp'],
  'tide-aqueduct':['tide','scene_sea.webp'], 'coral-reservoir':['tide','scene_sea.webp'],
  'comet-walk':['moon','scene_field.webp'], 'starglass-lab':['script','scene_study.webp'],
};
const DISTRICT_SCENES={rose:'title.webp',script:'scene_study.webp',clock:'scene_forge.webp',tide:'scene_sea.webp',moon:'result.webp',crown:'scene_library.webp'};
// Painted locations are assigned to the actual route, independently of its combat palette.
const PLACES = {
  'dawn-gate':5, 'moss-gallery':2, 'bough-spire':3, 'root-sanctum':1,
  'rose-hall':30, 'rose-tower':3, 'rose-sanctum':1,
  'ivory-atrium':14, 'choir-loft':16, 'rose-vault':30, 'petal-conservatory':30,
  'script-vault':15, 'clock-vault':32, 'moon-gallery':25, 'lunar-bridge':25,
  'crown-entry':14, 'crown-hall':16, 'crown-gallery':28, 'crown-tower':20, 'eclipse-throne':20,
  'rose-entry':22, 'rose-gallery':'com_01_16',
  'script-entry':35,'script-hall':35,'script-tower':36,'script-gallery':15,'script-sanctum':36,
  'clock-entry':'com_02_30','clock-gallery':32,'clock-sanctum':32,
  'tide-entry':'com_01_16','tide-hall':'com_01_13','tide-tower':'com_01_13','tide-vault':'com_02_39','tide-sanctum':'com_01_13',
  'moon-entry':26,'moon-hall':'com_02_45','moon-tower':29,'moon-vault':'com_02_39','moon-sanctum':26,
};
export function backdropSource(file) {
  return (file.startsWith('bg_adv_') || ['lichen.webp','roadstone.webp','arbor.webp'].includes(file) ? './assets/places/' : '../../asset/img/rl/ui/') + file;
}
export function sceneryStyle(room){return ROOM_SCENES[room.id]?.[0]||room.architecture||({forest:'rose',ruins:'crown',water:'tide',astral:'moon'}[room.biome])||'rose';}
export function sceneryProfile(room){
  const style=sceneryStyle(room);
  const place = PLACES[room.id];
  const plate=typeof place==='number'?'btl_'+String(place).padStart(4,'0'):place;
  const background = plate ? `bg_adv_${plate}.webp` : room.architecture?DISTRICT_SCENES[style]:room.background||ROOM_SCENES[room.id]?.[1]||DISTRICT_SCENES[style];
  const interior=['scene_study.webp','scene_room.webp','scene_forge.webp'].includes(background)||Boolean(place&&['clock','script'].includes(style));
  return {style,background,interior,flowers:style==='rose'||(style==='moon'&&!interior),
    shelves:interior&&style==='script',wall:interior?(style==='clock'?'forge-bay':'study-bay'):null,
    // Interior art has a short sightline. Exterior art is a distant panorama.
    driftX:interior?.045:.11,driftY:interior?.06:.16,focus:background==='scene_library.webp'?.42:.5};
}
export function sceneryBackdrop(room){return sceneryProfile(room).background;}
function hash(text){let n=2166136261;for(const ch of text)n=Math.imul(n^ch.charCodeAt(0),16777619);return n>>>0;}
const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;

// Placements belong to real floors. This data never adds collision geometry.
// The same source bitmap is reused at native resolution or smaller.
export function sceneryComposition(room){
  const profile=sceneryProfile(room),style=profile.style,seed=hash(room.id),items=[];
  const place=(key,x,y,h,extra={})=>{const asset=SCENERY_ASSETS[key];h=Math.min(h,asset.height);items.push({key,x,y,h,w:h*asset.width/asset.height,...extra});};
  const surfaces=[{x:0,y:room.ground,w:room.width},...room.platforms.filter(p=>!p.moving)];
  const interactions=[...(room.doors||[]),room.rest,room.switch,room.seal,room.treasure].filter(Boolean);
  const clear=(x,y,w)=>!interactions.some(o=>Math.abs(o.y-y)<130&&Math.abs(o.x-x)<w/2+100);
  for(const [i,p] of surfaces.entries()){
    // Small ledges remain clear for landings and attack telegraphs.
    if(p.w<600)continue;
    if(profile.flowers){
      for(let x=p.x+145+(seed%90);x<p.x+p.w-70;x+=560){
        const h=58+(i%3)*12,w=h*SCENERY_ASSETS.meadow.width/SCENERY_ASSETS.meadow.height;
        if(clear(x,p.y,w))place('meadow',x,p.y+4,h);
      }
    }
    if(style==='crown'&&i%2===0){
      const x=p.x+p.w-180;
      if(clear(x,p.y,140))place('angel',x,p.y,190,{architecture:true});
    }
    for(let x=p.x+80;x<p.x+p.w-45;x+=850){
      if(clear(x,p.y,40))place('lamp',x,p.y,43,{light:true});
    }
  }
  return items;
}

// Every structural support ends on another real surface. No truncated columns
// dangling in the middle of a room; short magical stepping ledges stay clear.
export function scenerySupports(room){
  const surfaces=room.platforms.filter(p=>!p.moving),result=[];
  for(const p of surfaces){
    if(p.w<700)continue;
    for(let x=p.x+55;x<p.x+p.w-30;x+=720){
      const bottom=surfaces.filter(q=>q.y>p.y+48&&q.x<=x-18&&q.x+q.w>=x+18).reduce((y,q)=>Math.min(y,q.y),room.ground);
      if(bottom>p.y+80)result.push({x,top:p.y+36,bottom});
    }
  }
  return result;
}

export class NativeScenery {
  constructor(scenery){this.scenery=scenery;this.images=new Map();this.placements=new WeakMap();this.structures=new WeakMap();this.patterns=new WeakMap();this.drawn=0;}
  image(key){
    if(!this.images.has(key)){
      const image=this.scenery.renderer.load(ROOT+SCENERY_ASSETS[key].file);
      if(!image.complete)image.addEventListener('load',()=>{this.scenery.assetRevision++;},{once:true});
      this.images.set(key,image);
    }
    return this.images.get(key);
  }
  ready(key){const image=this.image(key);return image.complete&&image.naturalWidth?image:null;}
  items(room){if(!this.placements.has(room))this.placements.set(room,sceneryComposition(room));return this.placements.get(room);}
  prepare(room){
    const profile=sceneryProfile(room),kit=STYLES[profile.style];
    const keys=[kit.surface,kit.face,'gold-trim','stargate','lamp','noticeboard','grimoire','timber',...this.items(room).map(p=>p.key)];
    if(profile.wall)keys.push(profile.wall);
    if(profile.shelves)keys.push('shelves');
    if(room.rest)keys.push(profile.interior?'lantern':'campfire');
    if(['tide','moon','crown'].includes(profile.style))keys.push('pillar');
    for(const key of new Set(keys))this.image(key);
  }
  sprite(c,key,x,y,height,alpha=1){
    const image=this.ready(key);if(!image)return false;
    const h=Math.min(height,SCENERY_ASSETS[key].height),w=h*image.naturalWidth/image.naturalHeight;
    c.save();c.globalAlpha*=alpha;c.drawImage(image,x-w/2,y-h,w,h);c.restore();return true;
  }
  draw(c,room){
    const m=c.getTransform(),view={x:-m.e,y:-m.f,w:c.canvas.width,h:c.canvas.height};this.drawn=0;
    this.walls(c,room,view);
    this.supports(c,room,view);
    for(const item of this.items(room)){
      if(!overlap(view,{x:item.x-item.w/2,y:item.y-item.h,w:item.w,h:item.h}))continue;
      if(this.sprite(c,item.key,item.x,item.y,item.h,item.architecture?.85:1))this.drawn++;
    }
  }
  walls(c,room,view){
    const profile=sceneryProfile(room);if(!profile.interior)return;
    // The painted room owns the whole far wall. Only the ends of a reading
    // gallery carry bookcases; leave the view through the interior open.
    if(room.district){
      if(profile.shelves){
        const shelf=this.ready('shelves');
        if(shelf)for(const p of room.platforms){
          if(p.w<900)continue;
          const x=p.x+p.w-130,h=206,w=h*shelf.width/shelf.height;
          if(overlap(view,{x:x-w,y:p.y-h,w:w*2,h})){
            c.drawImage(shelf,x-w,p.y-h,w,h);c.drawImage(shelf,x,p.y-h,w,h);
          }
        }
      }
      return;
    }
    const wall=this.ready(profile.wall);if(!wall)return;
    const floors=[{x:0,y:room.ground,w:room.width},...room.platforms.filter(p=>!p.moving&&p.w>=700)];
    for(const p of floors){
      const h=420,rect={x:p.x,y:p.y-h,w:p.w,h};if(!overlap(view,rect))continue;
      c.save();c.beginPath();c.rect(p.x,p.y-h,p.w,h);c.clip();c.translate(p.x,p.y-h);
      const bay=profile.shelves?900:680;
      for(let x=0,i=0;x<p.w;x+=bay,i++){
        c.save();c.translate(x,0);
        // The wall stays behind the real platforms; alternating whole bays
        // avoids identical adjacent seams without making new walkable edges.
        if(i%2){c.translate(bay,0);c.scale(-1,1);}
        c.drawImage(wall,0,0,bay,h);
        if(profile.shelves){
          const shelf=this.ready('shelves');
          if(shelf){
            // A recessed wall of books fills one bay edge. Trim the narrow
            // painting border before joining the shelves under a shared frame.
            const sh=316,sw=sh*shelf.width/shelf.height;
            for(let j=0;j<3;j++)c.drawImage(shelf,0,0,shelf.width,shelf.height,16+j*sw,h-sh,sw,sh);
          }
        }
        c.restore();
      }
      c.fillStyle=profile.shelves?'#28243860':'#302b3b58';c.fillRect(0,0,p.w,h);
      const light=c.createLinearGradient(0,0,0,h);light.addColorStop(0,'#15142635');light.addColorStop(.55,'#e6b97700');light.addColorStop(1,'#19162442');
      c.fillStyle=light;c.fillRect(0,0,p.w,h);
      c.fillStyle=this.pattern(c,'timber')||'#725740';c.fillRect(0,0,p.w,16);c.fillRect(0,h-15,p.w,15);
      for(let x=0;x<p.w;x+=bay){c.fillRect(x,0,18,h);c.fillStyle='#d2ad6b45';c.fillRect(x,0,2,h);c.fillStyle=this.pattern(c,'timber')||'#725740';}
      c.restore();
    }
  }
  supports(c,room,view){
    const style=sceneryStyle(room),wood=['rose','script','clock'].includes(style);
    if(!this.structures.has(room))this.structures.set(room,scenerySupports(room));
    for(const {x,top,bottom} of this.structures.get(room)){
      const h=bottom-top;if(!overlap(view,{x:x-65,y:top,w:130,h}))continue;
      c.save();c.translate(x,top);
      if(style==='moon'){
        // The roof walk is suspended on sloping stays, open to the sky below.
        c.strokeStyle='#526173';c.lineWidth=4;c.beginPath();c.moveTo(-5,h);c.lineTo(42,0);c.moveTo(4,h);c.lineTo(48,0);c.stroke();
      }else if(style==='tide'){
        const w=30;c.fillStyle=this.pattern(c,'stone')||'#68878a';
        c.beginPath();c.moveTo(-w,0);c.lineTo(w,0);c.lineTo(15,45);c.lineTo(15,h-25);c.lineTo(28,h);c.lineTo(-28,h);c.lineTo(-16,h-25);c.lineTo(-16,45);c.fill();
        c.fillStyle='#346c7490';c.fillRect(-15,0,30,h);
      }else if(wood){
        c.fillStyle='#665044';c.fillRect(-11,0,22,h);c.fillStyle='#a7866355';c.fillRect(-10,0,3,h);c.fillStyle='#584538';
        c.beginPath();c.moveTo(-11,100);c.lineTo(-80,0);c.lineTo(-57,0);c.lineTo(11,100);c.closePath();c.fill();
        c.fillStyle='#cfb38c';c.fillRect(-13,3,26,4);c.fillRect(-13,h-8,26,4);
      }else{
        const column=this.ready('pillar');
        if(column){
          // Repeat only the straight shaft, preserving caps at both endpoints.
          for(let y=24;y<h-22;y+=180){const part=Math.min(180,h-22-y);c.drawImage(column,8,210,column.width-16,180, -16,y,32,part);}
          c.drawImage(column,0,0,column.width,70,-25,0,50,28);
          c.drawImage(column,0,column.height-70,column.width,70,-25,h-28,50,28);
        }
      }
      c.restore();
    }
  }
  pattern(c,key){
    const image=this.ready(key);if(!image)return null;
    let cache=this.patterns.get(c);if(!cache){cache=new Map();this.patterns.set(c,cache);}
    if(!cache.has(key))cache.set(key,c.createPattern(image,'repeat'));return cache.get(key);
  }
  platform(c,x,y,w,palette,ground,moving,depth){
    const style=palette.nativeStyle,kit=STYLES[style];if(!kit)return false;
    const texture=this.pattern(c,kit.face),surface=this.pattern(c,kit.surface);
    if(!texture||!surface)return false;
    const h=depth??(ground?110:moving?24:36);
    c.save();c.beginPath();c.moveTo(x,y);c.lineTo(x+w,y);c.lineTo(x+w,y+h-9);
    c.lineTo(x+w-13,y+h);c.lineTo(x+13,y+h);c.lineTo(x,y+h-9);c.closePath();c.clip();
    // Tile actual painted materials at their own scale, never stretch a tiny icon.
    c.translate(x,y);c.fillStyle=texture;c.fillRect(0,0,w,h);
    c.fillStyle=kit.wash;c.fillRect(0,0,w,h);
    c.fillStyle=kit.dark+'50';c.fillRect(0,12,w,h-12);
    c.fillStyle=surface;c.fillRect(0,0,w,12);
    c.fillStyle=kit.edge;c.fillRect(0,0,w,3);
    c.fillStyle=kit.dark;c.fillRect(0,12,w,2);
    c.fillStyle=kit.band;c.fillRect(0,14,w,4);
    if(style==='crown'||style==='moon'){
      const trim=this.ready('gold-trim');if(trim)for(let xx=0;xx<w;xx+=256)c.drawImage(trim,xx,19,256,10);
    }else{
      c.strokeStyle=kit.dark+'88';c.lineWidth=2;
      for(let xx=26;xx<w;xx+=144){c.beginPath();c.moveTo(xx,24);c.lineTo(xx+3,h);c.stroke();}
    }
    c.fillStyle='#1b243c55';c.fillRect(0,h-6,w,6);c.restore();return true;
  }
  portal(c,door,open){
    if (door.to==='petal-conservatory' && this.scenery.game.currentRoom.id==='dawn-gate') {
      const arbor=this.scenery.image('arbor.webp');
      if(arbor.naturalWidth){const height=157,width=height*arbor.naturalWidth/arbor.naturalHeight;c.drawImage(arbor,door.x-width/2,door.y-height,width,height);return true;}
    }
    return this.sprite(c,'stargate',door.x,door.y+3,146,open?.9:.5);
  }
  object(c,obj,kind){
    const interior=sceneryProfile(this.scenery.game.currentRoom).interior;
    const key=kind==='rest'?(interior?'lantern':'campfire'):kind==='seal'||kind==='treasure'?'grimoire':'noticeboard';
    return this.sprite(c,key,obj.x,obj.y,kind==='seal'?105:kind==='rest'?84:76);
  }
  motion(c,room,view,time,reduced){
    let count=0;const kit=STYLES[sceneryStyle(room)],t=reduced?0:time;
    for(const item of this.items(room)){
      if(count>=6)break;
      if(!item.light||item.x<view.x-40||item.x>view.x+1480||item.y<view.y||item.y>view.y+900)continue;
      count++;
      const x=item.x,y=item.y-item.h*.74;
      c.save();c.globalAlpha=.08+Math.sin(t*1.4+item.x)*.025;
      c.fillStyle=kit.light;c.beginPath();c.ellipse(x,y,22,28,0,0,Math.PI*2);c.fill();
      c.globalAlpha=.34+Math.sin(t*1.4+item.x)*.08;c.beginPath();c.ellipse(x,y,4,5,0,0,Math.PI*2);c.fill();c.restore();
    }
    return count;
  }
}
