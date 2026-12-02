import {canEquip} from './data.js';

// Landings use the room's own floor height, including when rooms are resized.
export const VISITORS = {
  'glass-library': {name:'白山羊',file:'Shiroyagi',x:620, keepsake:'白色信笺',line:'信封上没有收件人。你要是走到下一盏灯，就在那里写上它的名字吧。'},
  'forge-steps': {name:'暗黑冬将军',file:'Ankoku_Fuyu_Shyougun',x:870, keepsake:'霜纹军印',line:'炉火这么旺，雪也站不住脚。替我收好这枚印，别让它掉进炉膛。'},
  'comet-walk': {name:'伊比斯',file:'Ibis',x:850, keepsake:'星路速写',line:'刚才那颗星从塔尖擦过去了。给，把这一页带走，下一颗留给我。'},
};
export const visitorArt = visitor => `../../imgs/original-characters/${visitor.file}_StandPic_0.png`;

// Early finds supply common weapons; deep vaults give a card's own weapon priority.
export const ARMORIES = {'moss-gallery':540,'porcelain-workshop':800,'rose-vault':570,'clock-vault':600,'coral-reservoir':480,'starglass-lab':460,'crown-vault':540};

// Retain the highest stage of each compatible model and ownership combination.
export function compatibleWeapons(character, weapons) {
  const byModel = new Map();
  for (const weapon of weapons || []) {
    if (!canEquip(character, weapon)) continue;
    const previous = byModel.get(weapon.identity);
    if (!previous || weapon.evolution > previous.evolution || (weapon.evolution === previous.evolution && weapon.level > previous.level)) {
      byModel.set(weapon.identity, weapon);
    }
  }
  return [...byModel.values()].sort((a,b) => Number(!!b.dedicated) - Number(!!a.dedicated) || b.rarity - a.rarity || Number(a.id) - Number(b.id));
}

export function weaponFinds(game) {
  const room=game.currentRoom.id;
  const owned=new Set(game.exploration.gearIds||[]);
  const candidates=compatibleWeapons(game.player.character,game.catalog?.weapons).filter(w=>!owned.has(w.id));
  const common=candidates.filter(w=>!w.dedicated);
  const offset=((game.seed>>>0)+ARMORIES[room])%Math.max(1,common.length);
  const choices=common.slice(offset).concat(common.slice(0,offset));
  const dedicated=candidates.filter(w=>w.dedicated);
  return (room==='moss-gallery'?choices.concat(dedicated):dedicated.concat(choices)).slice(0,3);
}
