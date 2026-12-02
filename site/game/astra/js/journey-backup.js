import {WINTER_ID,WINTER_ROOM,isBound,eligibleForWinter} from './winter.js';
import {getRoom} from './world.js';
import {BOONS,CHARACTERS,canEquip} from './data.js';
import {ENEMY_TYPES, BOSS_TYPES} from './enemy-data.js';

export const RUN_KEY = 'astra.run.v1';
export const CHECKPOINT_KEY = 'astra.checkpoint.v1';
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
const format = 'astra.castle.backup';
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const finite = Number.isFinite;
const list = (value, check, limit) => Array.isArray(value) && value.length <= limit && value.every(check);
const roomId = id => Boolean(getRoom(id));
const text = value => typeof value === 'string' && value.length <= 128;
const bool = value => typeof value === 'boolean';
const numeric = value => finite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER;
const boonIds = new Set(BOONS.map(boon => boon.id));

export function isJourney(saved) {
  return saved?.version === 1 && roomId(saved.roomId) && text(saved.characterId) && object(saved.player)
    && object(saved.exploration?.rooms) && Array.isArray(saved.exploration.visited) && Array.isArray(saved.boons);
}

export function savedTraveler(catalog, id) {
  return catalog?.characters.find(c=>c.id===id) || catalog?.fallbackCharacters?.find(c=>c.id===id) || CHARACTERS.find(c=>c.id===id);
}

function requireField(ok, message = '存档数据不完整，请重新导出备份。') {
  if (!ok) throw new Error(message);
}

// Only these serialized enemy fields may be assigned to a live actor on restore.
function validEnemy(enemy) {
  if (!object(enemy) || !text(enemy.kind) || !text(enemy.spawnKey)) return false;
  const fields = ['spawnKey','kind','boss','x','y','baseY','hp','maxHp'];
  return Object.keys(enemy).every(key => fields.includes(key)) && (enemy.boss === undefined || bool(enemy.boss))
    && (Object.hasOwn(enemy.boss ? BOSS_TYPES : ENEMY_TYPES, enemy.kind) || (enemy.boss===true && enemy.kind===WINTER_ID))
    && [enemy.x,enemy.y,enemy.hp,enemy.maxHp].every(numeric) && enemy.hp > 0 && enemy.maxHp >= enemy.hp
    && (enemy.baseY === undefined || numeric(enemy.baseY));
}

function validateJourney(saved, catalog) {
  requireField(isJourney(saved));
  const character = savedTraveler(catalog,saved.characterId);
  requireField(character, '当前角色目录中没有存档里的角色。请确认游戏版本和角色目录已加载。');
  if (saved.weaponId != null) requireField(canEquip(character,catalog.weapons.find(w=>w.id===saved.weaponId)), '存档中的武器与角色不匹配或尚未载入。');
  requireField(bool(saved.hard) && Number.isInteger(saved.seed));
  requireField(saved.savedAt == null || (numeric(saved.savedAt) && finite(new Date(saved.savedAt).getTime())));
  const player = saved.player, progress = saved.exploration;
  if(progress.winter!==undefined){
    requireField(eligibleForWinter(character) && (isBound(progress.winter) || progress.winter==='returned'));
    if(isBound(progress.winter))requireField(!saved.weaponId && !character.evolved);
    if(progress.winter!=='bound')requireField(progress.rooms[WINTER_ROOM]?.defeated?.includes('boss') && progress.rooms[WINTER_ROOM].cleared);
  }
  requireField(progress.gearIds===undefined || list(progress.gearIds,id=>text(id) && canEquip(character,catalog.weapons.find(w=>w.id===id)),256));
  requireField([player.x,player.y,player.hp].every(numeric) && player.hp > 0);
  requireField([player.energy,player.shield].every(n => n === undefined || numeric(n)));
  requireField(player.footing == null || (Number.isInteger(player.footing.index) && numeric(player.footing.offset)));
  requireField(list(saved.boons, id => boonIds.has(id), 1024));
  requireField(object(saved.stats) && Object.values(saved.stats).every(n => numeric(n) && n >= 0));
  requireField(list(progress.visited,roomId,512) && (progress.lamps === undefined || list(progress.lamps,roomId,512)));
  requireField(progress.checkpoint === undefined || roomId(progress.checkpoint));
  requireField(progress.flags === undefined || (object(progress.flags) && Object.values(progress.flags).every(bool)));
  if (progress.pencilMark != null) requireField(roomId(progress.pencilMark.roomId) && text(progress.pencilMark.doorId));
  for (const [id,state] of Object.entries(progress.rooms)) {
    requireField(roomId(id) && object(state));
    requireField(state.defeated === undefined || list(state.defeated,text,512));
    requireField(state.relics === undefined || list(state.relics,bool,512));
    requireField(state.survey === undefined || list(state.survey, cell => text(cell) && /^\d+,\d+$/.test(cell),2048));
    requireField(state.enemies === undefined || list(state.enemies,e=>validEnemy(e) && (e.kind!==WINTER_ID || (id===WINTER_ROOM && progress.winter==='bound')),512));
    for (const field of ['cleared','rewardClaimed','treasureClaimed','gearClaimed','metVisitor']) requireField(state[field] === undefined || bool(state[field]));
  }
  return saved;
}

export function encodeBackup(run, checkpoint) {
  requireField(isJourney(run), '还没有可以导出的城堡存档。');
  return JSON.stringify({format,version:1,run,checkpoint},null,2);
}

export function decodeBackup(source, catalog) {
  let data;
  try { data = JSON.parse(source.replace(/^\uFEFF/, '')); }
  catch { throw new Error('无法读取文件，请选择游戏导出的 JSON 存档。'); }
  requireField(data?.format === format, '这不是《星间旅人》的城堡存档。');
  requireField(data.version === 1, '当前游戏无法读取这个备份版本。');
  const run = validateJourney(data.run,catalog);
  requireField(Object.hasOwn(data,'checkpoint'));
  const checkpoint = data.checkpoint === null ? null : validateJourney(data.checkpoint,catalog);
  requireField(!checkpoint || (checkpoint.characterId === run.characterId && checkpoint.hard === run.hard && checkpoint.seed === run.seed), '归航灯和探索进度来自不同的旅程。');
  return {run,checkpoint};
}

export function readSlots(storage) {
  return [storage.getItem(RUN_KEY),storage.getItem(CHECKPOINT_KEY)];
}

export function installBackup(storage, backup, previous) {
  requireField(readSlots(storage).every((value,i) => value === previous[i]), '本机存档已更新，请重新选择文件并核对进度。');
  const run = JSON.stringify(backup.run);
  const checkpoint = backup.checkpoint && JSON.stringify(backup.checkpoint);
  const write = (key,value) => value === null ? storage.removeItem(key) : storage.setItem(key,value);
  // If either write exceeds the storage quota, restore the first slot as well.
  write(RUN_KEY,run);
  try { write(CHECKPOINT_KEY,checkpoint); }
  catch (error) { write(RUN_KEY,previous[0]); throw error; }
}

// Carry the mirror decision across death without moving the last lamp or its loot.
export function saveWinterDecision(storage, seed, characterId, decision) {
  const previous = readSlots(storage);
  const [run, checkpoint] = previous.map(value => JSON.parse(value));
  requireField(run?.seed === seed && run.characterId === characterId && run.exploration.winter === 'victory');
  run.exploration.winter = decision;
  if (checkpoint) {
    requireField(checkpoint.seed === seed && checkpoint.characterId === characterId);
    const progress = checkpoint.exploration;
    progress.winter = decision;
    const room = progress.rooms[WINTER_ROOM] ||= {};
    room.cleared = true;
    room.defeated = [...new Set([...(room.defeated || []), 'boss'])];
    room.enemies = [];
    if (!progress.visited.includes(WINTER_ROOM)) progress.visited.push(WINTER_ROOM);
  }
  installBackup(storage, {run, checkpoint}, previous);
}
