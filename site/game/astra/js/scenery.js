import {clamp, seeded} from './math.js';
import {GardenArt} from './garden.js';
import {drawUpdrafts} from './landmarks.js';
import {hazardPhase} from './encounters.js';
import {castlePalette,drawCastleMotion} from './castle-art.js';
import {NativeScenery,sceneryBackdrop,sceneryProfile,backdropSource} from './native-scenery.js';
import {drawChamberWorks,drawRoadworks,drawWaysideDeck} from './wayside.js';
import {visibleTerrain} from './terrain-cache.js';
import {drawRecitalWings} from './recital-art.js';

const VIEW_W = 1440;
const VIEW_H = 810;
const TAU = Math.PI * 2;

// All horizontal top edges below are the collision surface itself. Decorations
// live below those edges or in the backdrop; none introduce extra ledges.
const PALETTES = {
  forest: {sky: '#b2e1e4', haze: '#e5f3dd', edge: '#e8efb7', lip: '#a9c37d', face: '#c3b48e', dark: '#9f957b', seam: '#93826f', gold: '#f0cf8a', bloom: '#f2b6cf', glow: '#fff2c3', grass: true},
  ruins: {sky: '#cbdde9', haze: '#f9f0ea', edge: '#fff8e8', lip: '#e8d9bd', face: '#dccad1', dark: '#bba7ba', seam: '#a694aa', gold: '#dbc18d', bloom: '#e6b7d2', glow: '#fff1c6', stone: true},
  water: {sky: '#a2dbe2', haze: '#d8f7ef', edge: '#e5fbef', lip: '#abd9ce', face: '#a4c8cf', dark: '#7ea7b6', seam: '#7997ac', gold: '#e7d3a2', bloom: '#f0bed7', glow: '#caf9e7', water: true},
  astral: {sky: '#8c92bd', haze: '#d6c9ea', edge: '#eee4ff', lip: '#c6bbdf', face: '#aaa2c7', dark: '#8483ad', seam: '#777a9f', gold: '#e6d2a6', bloom: '#f0b9dd', glow: '#f5ddff', night: true},
};

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
}

function hash(text) {
  let n = 2166136261;
  for (const char of String(text)) n = Math.imul(n ^ char.charCodeAt(0), 16777619);
  return n >>> 0;
}

function ellipse(c, x, y, rx, ry, color) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}

function diamond(c, x, y, r, color) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x, y - r);
  c.lineTo(x + r * .5, y);
  c.lineTo(x, y + r);
  c.lineTo(x - r * .5, y);
  c.closePath();
  c.fill();
}

export class Scenery {
  constructor(renderer) {
    this.renderer = renderer;
    this.rooms = new Map();
    this.images = new Map();
    this.movingDecks = new WeakMap();
    this.assetRevision = 0;
    this.garden = new GardenArt(this);
    this.nativeArt = new NativeScenery(this);
    this.motes = Array.from({length: 44}, (_, i) => {
      const random = seeded(i * 379 + 71);
      return {x: random() * VIEW_W, y: random() * VIEW_H, size: .7 + random() * 1.6, phase: random() * TAU, speed: 3 + random() * 9};
    });
    this.image('title.webp');
    this.image('scene_field.webp');
  }

  get game() { return this.renderer.g; }
  get context() { return this.renderer.ctx; }

  image(file) {
    if (!this.images.has(file)) {
      const image = this.renderer.load(backdropSource(file));
      if (file.startsWith('bg_adv_')) {
        const retained = [...this.images.keys()].filter(key => key.startsWith('bg_adv_'));
        if (retained.length >= 3) {
          this.images.delete(retained[0]);
          this.renderer.images.delete(backdropSource(retained[0]));
        }
      }
      if (!image.complete) image.addEventListener('load', () => { this.assetRevision++; }, {once: true});
      this.images.set(file, image);
    }
    return this.images.get(file);
  }

  palette(room) { return castlePalette(room,PALETTES[room?.biome] || PALETTES.forest); }

  artFor(room) {
    if (this.game.mode === 'title') return 'title.webp';
    return sceneryBackdrop(room);
  }

  roomEntry(room) {
    room = room.sceneryTemplate || room;
    let entry = this.rooms.get(room);
    if (!entry) {
      entry = {tiles: null, backdrop: null, backdropKey: ''};
      this.rooms.set(room, entry);
    } else {
      this.rooms.delete(room);
      this.rooms.set(room, entry);
    }
    while (this.rooms.size > 3) this.rooms.delete(this.rooms.keys().next().value);
    return entry;
  }

  background(room=this.game.currentRoom, viewX=this.game.camera, viewY=this.game.cameraY) {
    const g = this.game;
    room ||= {biome:'forest',width:VIEW_W,height:VIEW_H};
    const c = this.context;
    const palette = this.palette(room);
    const profile = sceneryProfile(room);
    const art = this.artFor(room);
    const image = this.image(art);
    const roomWidth = Math.max(VIEW_W, room.width || VIEW_W);
    const roomHeight = Math.max(VIEW_H, room.height || VIEW_H);
    const driftX = Math.min(230, (roomWidth - VIEW_W) * profile.driftX);
    const driftY = Math.min(140, (roomHeight - VIEW_H) * profile.driftY);
    const width = VIEW_W + driftX + 72;
    const height = VIEW_H + driftY + 64;
    const entry = this.roomEntry(room);
    const key = `${art}:${image.complete&&image.naturalWidth?'ready':'pending'}:${palette.nativeStyle}:${width}:${height}`;
    if (entry.backdropKey !== key) {
      const backdrop = makeCanvas(width, height);
      const b = backdrop.getContext('2d');
      b.fillStyle = palette.sky;
      b.fillRect(0, 0, width, height);
      if (image.complete && image.naturalWidth) {
        const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
        const w = image.naturalWidth * scale;
        const h = image.naturalHeight * scale;
        b.filter=profile.interior?(room.district?'saturate(.76) brightness(.86)':'saturate(.55) brightness(.38)'):'saturate(.82) brightness(.96)';
        b.drawImage(image, (width - w) / 2, (height - h) * profile.focus, w, h);
        b.filter='none';
        // One cached atmospheric veil separates distant painted detail from
        // the interactive plane; no per-frame blur or full-screen filtering.
        b.fillStyle=profile.style==='tide'&&room.district?'#285c7042':profile.interior?(room.district?'#342c3d25':'#25293966'):'#e5edf02b';
        b.fillRect(0,0,width,height);
      }
      // A moonlit tint is applied once, while the illustration cache is built.
      if (palette.night && palette.nativeStyle === 'moon') {
        b.globalCompositeOperation = 'multiply';
        b.fillStyle = '#8998c5';
        b.fillRect(0, 0, width, height);
        b.globalCompositeOperation = 'source-over';
        const twilight = b.createLinearGradient(0, 0, 0, height);
        twilight.addColorStop(0, '#495a9244');
        twilight.addColorStop(.5, '#afa5d415');
        twilight.addColorStop(1, '#566a9d33');
        b.fillStyle = twilight;
        b.fillRect(0, 0, width, height);
      }
      const atmosphere = b.createLinearGradient(0, 0, 0, height);
      atmosphere.addColorStop(0, '#fff3e510');
      atmosphere.addColorStop(.45, '#fff3e500');
      atmosphere.addColorStop(1, '#2536442c');
      b.fillStyle = atmosphere;
      b.fillRect(0, 0, width, height);
      const rim = b.createRadialGradient(width * .54, height * .42, width * .25, width * .54, height * .42, width * .75);
      rim.addColorStop(0, '#17293e00');
      rim.addColorStop(1, '#f5e2d81b');
      b.fillStyle = rim;
      b.fillRect(0, 0, width, height);
      drawRecitalWings(b, room.id, width, height);
      entry.backdrop = backdrop;
      entry.backdropKey = key;
    }
    const cameraX = clamp(viewX || 0, 0, roomWidth - VIEW_W);
    const cameraY = clamp(viewY || 0, 0, roomHeight - VIEW_H);
    const x = -36 - (roomWidth > VIEW_W ? cameraX / (roomWidth - VIEW_W) * driftX : 0);
    const y = -32 - (roomHeight > VIEW_H ? cameraY / (roomHeight - VIEW_H) * driftY : 0);
    c.drawImage(entry.backdrop, x, y);
    if (room.id === 'eclipse-throne') {
      // A distant celestial dial, behind every platform and attack warning.
      const cx = 1030 - cameraX * .08, cy = 225 - cameraY * .04;
      c.save();c.strokeStyle='#ead4a14d';c.lineWidth=1;
      for (const radius of [112,127,147]) {c.beginPath();c.arc(cx,cy,radius,0,TAU);c.stroke();}
      for (let i=0;i<12;i++) {const a=i*TAU/12;c.beginPath();c.moveTo(cx+Math.cos(a)*132,cy+Math.sin(a)*132);c.lineTo(cx+Math.cos(a)*143,cy+Math.sin(a)*143);c.stroke();}
      c.restore();
    }
  }

  constellations(c, time, cameraX, cameraY) {
    c.save();
    c.fillStyle = '#fff4cc';
    for (let i = 0; i < 30; i++) {
      const mote = this.motes[i];
      const x = ((mote.x - cameraX * .055) % VIEW_W + VIEW_W) % VIEW_W;
      const y = 45 + mote.y * .45 - cameraY * .035;
      c.globalAlpha = .3 + Math.sin(time * .55 + mote.phase) * .12;
      diamond(c, x, y, mote.size * 1.4, '#fff5cf');
    }
    c.globalAlpha = .3;
    c.strokeStyle = '#d1c2f1';
    c.lineWidth = .8;
    c.beginPath();
    c.moveTo(920 - cameraX * .03, 97 - cameraY * .025);
    c.lineTo(988 - cameraX * .03, 167 - cameraY * .025);
    c.lineTo(1064 - cameraX * .03, 119 - cameraY * .025);
    c.lineTo(1139 - cameraX * .03, 194 - cameraY * .025);
    c.stroke();
    c.restore();
  }

  terrain(room=this.game.currentRoom, viewX=this.game.camera, viewY=this.game.cameraY) {
    if (!room) return;
    const c = this.context;
    const entry = this.roomEntry(room);
    const palette = this.palette(room);
    this.nativeArt.prepare(room);
    const left = (viewX || 0) - 4;
    const top = (viewY || 0) - 4;
    const tiles=visibleTerrain(entry,room,left,top,this.assetRevision,(x,y,w,h)=>this.buildTerrainTile(room,palette,x,y,w,h));
    for (const tile of tiles) {
      c.drawImage(tile.canvas, tile.x, tile.y);
    }
    if(top+VIEW_H+4>room.height){
      c.fillStyle=palette.dark;c.fillRect(0,room.height,room.width,top+VIEW_H+4-room.height);
    }
    this.motionStats=drawCastleMotion(c,room,{x:viewX||0,y:viewY||0},this.game.roomTime||0,this.game.settings.reducedMotion,this.nativeArt);
    for (const platform of room.platforms || []) {
      if (!platform.moving) continue;
      if (platform.x + platform.w + 18 < left || platform.x - 18 > left + VIEW_W + 8) continue;
      if(platform.guide==='lift') this.liftRig(c,platform);
      if (platform.y + 64 < top || platform.y > top + VIEW_H + 8) continue;
      this.drawMovingDeck(c, platform, palette);
      this.platformLight(c, platform, palette);
    }
    this.hazards(c, room, palette);
    drawUpdrafts(c,room,this.game.settings.reducedMotion?0:this.game.roomTime||0,palette);
    this.floorLight(c, room, palette, viewX);
  }

  buildTerrainTile(room,palette,x,y,width,height) {
    const canvas=makeCanvas(width,height),c=canvas.getContext('2d');
    c.translate(-x,-y);this.drawStatic(c,room,palette,room.width,room.height);
    return {canvas,x,y};
  }

  drawStatic(c, room, palette, width, height) {
    const ground = room.ground ?? height - 160;
    const seed = hash(room.id || room.name || room.biome);
    this.nativeArt.draw(c,room);
    if(room.district)drawChamberWorks(c,room,this.nativeArt,room.district==='rose'?this.image('roadstone.webp'):null);
    if(palette.nativeStyle==='rose' && !this.game.recital) drawRoadworks(c,room,this.image('roadstone.webp'));
    this.drawPlatform(c, -12, ground, width + 24, palette, true, seed, false, height - ground + 20);
    for (const solid of room.solids || []) {
      this.drawPlatform(c, solid.x, solid.y, solid.w, palette, true, seed ^ hash(`${solid.x}:${solid.y}`), false, solid.h);
    }
    for (const platform of room.platforms || []) {
      if (!platform.moving) this.drawPlatform(c, platform.x, platform.y, platform.w, palette, false, seed ^ hash(`${platform.x}:${platform.y}`));
    }
  }

  drawPlatform(c, x, y, width, palette, ground, seed, moving = false, depth) {
    if (palette.nativeStyle==='rose' && !moving && !this.game.recital) {
      drawWaysideDeck(c,x,y,width,ground,depth,seed,this.image('roadstone.webp'),this.image('lichen.webp'));
      return;
    }
    if(this.nativeArt.platform(c,x,y,width,palette,ground,moving,depth))return;
    const random = seeded(seed);
    const h = depth ?? (palette.grass ? 38 : 34);
    c.save();
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + width, y);
    c.lineTo(x + width, y + Math.min(h, 19));
    if (ground) {
      c.lineTo(x + width, y + h);
      c.lineTo(x, y + h);
    } else {
      c.lineTo(x + width - 10, y + h - 7);
      c.lineTo(x + width - 31, y + h);
      c.lineTo(x + 25, y + h);
      c.lineTo(x + 7, y + h - 9);
    }
    c.closePath();
    c.save();
    c.clip();
    const stone = c.createLinearGradient(0, y, 0, y + h);
    stone.addColorStop(0, palette.face);
    stone.addColorStop(.18, palette.face);
    stone.addColorStop(1, palette.dark);
    c.fillStyle = stone;
    c.fillRect(x, y, width, h);
    c.fillStyle = palette.lip;
    c.fillRect(x, y, width, 9);
    c.fillStyle = '#f5fff41c';
    c.fillRect(x, y + 11, width, 2);
    c.strokeStyle = palette.seam;
    c.lineWidth = 1;
    const blockW = palette.grass ? 93 : 120;
    for (let row = 0; row < h; row += 34) {
      for (let offset = -blockW; offset < width + blockW; offset += blockW) {
        const xx = x + offset + (Math.floor(row / 34) % 2) * blockW * .5;
        const yy = y + 15 + row;
        c.globalAlpha = .10 + random() * .09;
        c.fillStyle = random() > .5 ? '#e6eddd' : palette.dark;
        c.fillRect(xx + 2, yy + 1, blockW - 3, 31);
        c.globalAlpha = .18;
        c.beginPath();
        c.moveTo(xx, yy);
        c.lineTo(xx + blockW, yy);
        c.moveTo(xx, yy);
        c.lineTo(xx, yy + 34);
        c.stroke();
        c.globalAlpha = .16;
        c.strokeStyle = palette.edge;
        c.beginPath();
        c.moveTo(xx + 2, yy + 2);
        c.lineTo(xx + blockW - 1, yy + 2);
        c.stroke();
        c.strokeStyle = palette.seam;
      }
    }
    c.globalAlpha = 1;
    if (palette.grass) {
      c.fillStyle='#e6e6c6';c.fillRect(x,y,width,5);c.fillStyle='#b5cfa0';c.fillRect(x,y+5,width,4);
      c.strokeStyle='#e6d9b6';c.lineWidth=1;c.beginPath();c.moveTo(x,y+17);c.lineTo(x+width,y+17);c.stroke();
    }
    if (!palette.grass) {
      c.fillStyle = palette.gold;
      c.globalAlpha = .65;
      c.fillRect(x + 7, y + 19, width - 14, 1);
      for (let offset = 35; offset < width - 20; offset += 89) diamond(c, x + offset, y + 27, 3.5, palette.gold);
      c.globalAlpha = 1;
    }
    c.restore();
    // The luminous one-pixel rim and its shadow make exact landing height clear.
    c.strokeStyle = palette.edge;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x + 1, y + 1);
    c.lineTo(x + width - 1, y + 1);
    c.stroke();
    c.strokeStyle = '#152d414b';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x + 3, y + 10);
    c.lineTo(x + width - 3, y + 10);
    c.stroke();
    if (palette.grass && !moving) this.gardenEdge(c, x, y, width, palette, seed, ground);
    if (!ground && !moving && (palette.grass || palette.water)) this.ivy(c, x, y + h - 4, width, palette, seed);
    if (moving) {
      c.strokeStyle = palette.gold;
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(x + 15, y + h - 7);
      c.lineTo(x + width - 15, y + h - 7);
      c.stroke();
    }
    c.restore();
  }

  gardenEdge(c, x, y, width, palette, seed, ground) {
    const random = seeded(seed + 17);
    c.save();
    c.lineWidth = 1.2;
    for (let offset = 8; offset < width - 8; offset += 13 + random() * 18) {
      const xx = x + offset;
      const h = 4 + random() * 9;
      c.strokeStyle = random() > .45 ? '#a3c97c' : '#679b5f';
      c.beginPath();
      c.moveTo(xx, y);
      c.quadraticCurveTo(xx + 2, y - h * .65, xx - 3, y - h);
      c.moveTo(xx + 1, y);
      c.quadraticCurveTo(xx + 5, y - h * .4, xx + 7, y - h * .8);
      c.stroke();
      if (ground && random() > .78 || !ground && random() > .88) {
        const fy = y - h - 2;
        ellipse(c, xx - 3, fy, 3, 2, palette.bloom);
        ellipse(c, xx - 6, fy - 2, 2.2, 2.7, '#f7d5ca');
        ellipse(c, xx - 1, fy - 3, 2.1, 2.5, '#fff4d7');
        ellipse(c, xx - 3, fy - 1, 1.2, 1.2, '#e8bc77');
      }
    }
    c.restore();
  }

  ivy(c, x, y, width, palette, seed) {
    const random = seeded(seed + 83);
    const count = Math.min(4, Math.max(1, Math.floor(width / 90)));
    c.save();
    for (let i = 0; i < count; i++) {
      const xx = x + 14 + random() * (width - 28);
      const length = 19 + random() * 41;
      c.strokeStyle = palette.water ? '#5b9c8e' : '#4b765b';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(xx, y);
      c.bezierCurveTo(xx - 8, y + length * .35, xx + 9, y + length * .7, xx - 2, y + length);
      c.stroke();
      for (let j = 0; j < length; j += 10) {
        const side = Math.floor(j / 10) % 2 ? -1 : 1;
        const leafX = xx + Math.sin(j * .1) * 3;
        c.fillStyle = j % 20 ? '#78a97b' : '#619b7d';
        c.beginPath();
        c.moveTo(leafX, y + j);
        c.quadraticCurveTo(leafX + side * 9, y + j - 2, leafX + side * 6, y + j + 7);
        c.quadraticCurveTo(leafX + side * 2, y + j + 8, leafX, y + j);
        c.fill();
      }
    }
    c.restore();
  }

  wayside(c, room, palette, seed) {
    const ground = room.ground ?? (room.height || VIEW_H) - 160;
    const random = seeded(seed + 321);
    c.save();
    for (let x = 285; x < room.width - 100; x += 620 + random() * 160) {
      const h = palette.grass ? 91 : 114;
      c.lineWidth = 3;
      c.strokeStyle = palette.night ? '#7483aa' : '#5b6d77';
      c.beginPath();
      c.moveTo(x, ground + 2);
      c.lineTo(x, ground - h);
      c.quadraticCurveTo(x, ground - h - 18, x + 20, ground - h - 12);
      c.stroke();
      c.lineWidth = 1.5;
      c.strokeStyle = palette.gold;
      c.beginPath();
      c.moveTo(x + 15, ground - h - 10);
      c.lineTo(x + 15, ground - h + 5);
      c.lineTo(x + 30, ground - h + 5);
      c.lineTo(x + 30, ground - h - 10);
      c.closePath();
      c.stroke();
      const light = c.createRadialGradient(x + 23, ground - h - 1, 0, x + 23, ground - h - 1, 38);
      light.addColorStop(0, palette.glow + '70');
      light.addColorStop(1, palette.glow + '00');
      c.fillStyle = light;
      c.fillRect(x - 16, ground - h - 40, 78, 78);
      ellipse(c, x + 22.5, ground - h - 2, 4, 7, '#fff2c6');
      diamond(c, x + 22.5, ground - h + 15, 5, palette.gold);
      c.fillStyle = palette.dark;
      c.fillRect(x - 6, ground - 3, 12, 5);
    }
    c.restore();
  }

  platformLight(c, platform, palette) {
    const phase = (this.game.clock || 0) * 1.5;
    c.save();
    c.globalAlpha = .35 + Math.sin(phase) * .1;
    c.strokeStyle = palette.glow;
    c.lineWidth = 1;
    c.beginPath();
    c.ellipse(platform.x + platform.w / 2, platform.y + 57, platform.w * .34, 5, 0, 0, TAU);
    c.stroke();
    for (let i = 0; i < 3; i++) diamond(c, platform.x + platform.w * (.25 + .25 * i), platform.y + 51 + Math.sin(phase + i) * 3, 3, palette.gold);
    c.restore();
  }

  drawMovingDeck(c, platform, palette) {
    let deck = this.movingDecks.get(platform);
    if (!deck || deck.revision !== this.assetRevision) {
      const canvas = makeCanvas(platform.w, 48);
      this.drawPlatform(canvas.getContext('2d'), 0, 0, platform.w, palette, false, hash(platform.id || platform.w), true);
      deck = {canvas, revision: this.assetRevision};
      this.movingDecks.set(platform, deck);
    }
    c.drawImage(deck.canvas, platform.x, platform.y);
  }

  liftRig(c,p) {
    const top=p.baseY-p.rangeY-155, bottom=p.baseY+p.rangeY+24;
    c.save();
    for(const x of [p.x+16,p.x+p.w-16]){
      c.fillStyle='#554c40';c.fillRect(x-3,top,6,bottom-top);
      c.strokeStyle='#c4a873';c.lineWidth=2;c.beginPath();c.moveTo(x+4,top);c.lineTo(x+4,p.y);c.stroke();
      c.fillStyle='#b09971';c.beginPath();c.arc(x,top,15,0,TAU);c.fill();
      c.strokeStyle='#51483a';c.lineWidth=4;c.beginPath();c.arc(x,top,11,0,TAU);c.stroke();
      c.fillStyle='#4b4442';c.fillRect(x-3,top-3,6,6);
    }
    c.fillStyle='#887457';c.fillRect(p.x+16,top-6,p.w-32,7);
    const weightY=top+(p.baseY+p.rangeY-p.y)*.75+20;
    c.fillStyle='#b39668';c.fillRect(p.x+p.w+4,top,2,weightY-top);
    c.fillStyle='#5f5550';c.fillRect(p.x+p.w-2,weightY,16,57);c.fillStyle='#c5a573';c.fillRect(p.x+p.w-3,weightY+10,18,4);
    c.restore();
  }

  hazards(c, room, palette) {
    c.save();
    for (const hazard of room.hazards || []) {
      const {phase,active,warning}=hazardPhase(hazard,this.game.roomTime||0);
      const x = hazard.x;
      const y = hazard.y ?? room.ground ?? 650;
      const width = hazard.w;
      if (hazard.type === 'thorns' || hazard.type === 'spikes') {
        c.fillStyle = '#7b4454';
        c.fillRect(x, y - 2, width, 5);
        for (let offset = 2; offset < width - 5; offset += 15) {
          const xx = x + offset;
          c.beginPath();
          c.moveTo(xx, y);
          c.lineTo(xx + 7, y - 20);
          c.lineTo(xx + 14, y);
          c.closePath();
          c.fillStyle = '#b96873';
          c.fill();
          c.strokeStyle = '#ffb4a1';
          c.lineWidth = 1.5;
          c.beginPath();
          c.moveTo(xx + 2, y - 1);
          c.lineTo(xx + 7, y - 20);
          c.stroke();
        }
      } else if (hazard.type === 'geyser') {
        ellipse(c, x + width / 2, y + 2, width / 2 + 5, 8, '#254658');
        ellipse(c, x + width / 2, y, width / 2, 4, warning ? '#f2c48b' : '#8ecfc6');
        if (warning) {
          c.strokeStyle = '#ffd3a0';
          c.lineWidth = 1.5;
          c.globalAlpha = .6 + Math.sin(phase * 25) * .2;
          c.beginPath();
          c.ellipse(x + width / 2, y, width * .55, 10, 0, 0, TAU);
          c.stroke();
          c.globalAlpha = 1;
        }
        if (active) {
          const spray = c.createLinearGradient(0, y - 130, 0, y);
          spray.addColorStop(0, '#d6fff129');
          spray.addColorStop(.2, '#b4fff28a');
          spray.addColorStop(1, '#89e9e4d0');
          c.fillStyle = spray;
          c.beginPath();
          c.moveTo(x, y);
          c.bezierCurveTo(x + width * .12, y - 72, x + width * .20, y - 129, x + width * .5, y - 130);
          c.bezierCurveTo(x + width * .8, y - 129, x + width * .88, y - 72, x + width, y);
          c.closePath();
          c.fill();
          c.strokeStyle = '#e7fff1';
          c.lineWidth = 1.5;
          for (let i = 0; i < 7; i++) {
            const rise = ((this.game.clock || 0) * 92 + i * 23) % 125;
            const xx = x + width * (.16 + i * .11) + Math.sin(i * 2 + phase) * 4;
            c.globalAlpha = (1 - rise / 130) * .75;
            c.beginPath();
            c.moveTo(xx, y - rise);
            c.lineTo(xx + 2, y - rise - 11);
            c.stroke();
          }
          c.globalAlpha = 1;
        }
      }
    }
    c.restore();
  }

  floorLight(c, room, palette, viewX) {
    if (!palette.water && !palette.night) return;
    const ground = room.ground ?? (room.height || VIEW_H) - 160;
    const left = Math.max(0, viewX || 0);
    const time = this.game.clock || 0;
    c.save();
    c.lineWidth = 1;
    c.strokeStyle = palette.water ? '#a9ead9' : '#c2aedf';
    c.globalAlpha = palette.water ? .12 : .08;
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      for (let x = left - 30; x <= Math.min(room.width, left + VIEW_W + 30); x += 28) {
        const y = ground + 57 + i * 25 + Math.sin(x * .013 + time * .6 + i) * 4;
        if (x === left - 30) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }
    c.restore();
  }

  foreground() {
    const g = this.game;
    const room = g.currentRoom;
    if (!room) return;
    const c = this.context;
    c.save();
    c.globalAlpha = 1;
    const shade = c.createLinearGradient(0, VIEW_H - 58, 0, VIEW_H);
    shade.addColorStop(0, '#14233700');
    shade.addColorStop(1, '#14233730');
    c.fillStyle = shade;
    c.fillRect(0, VIEW_H - 58, VIEW_W, 58);
    c.restore();
  }
}
