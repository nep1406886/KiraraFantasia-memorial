import {clamp} from './math.js';

// Contact poses sampled from the local skill_0/skill_1 clips. Presentation reads
// simulation phases and never advances AI, damage, timers or collision bodies.
const CONTACT={spore:.45,charge:.42,hover:.45,guard:.58,caster:.44,bomber:.42,burrow:.6,healer:.46,lancer:.42,sniper:.42,pounce:.45,sentinel:.47,shell:.44,quake:.6,ward:.42,returner:.46};
export function enemyActionFrame(e){
  if(e.stun>0||e.broken>0)return null;
  const action=e.aiAction||e.recoveryAction;if(!action)return null;
  const contact=CONTACT[e.role]??.5,end=Math.min(.86,contact+.22);
  if(e.state==='windup')return contact*clamp(1-e.timer/action.windup,0,1);
  if(e.state==='active'||e.state==='rush'){
    if(action.type==='ward')return contact;
    return contact+(end-contact)*clamp(1-e.timer/(e.activeDuration||.3),0,1);
  }
  if(e.state==='recover')return end+(.99-end)*clamp(1-e.timer/(e.recoveryDuration||.6),0,1);
  return null;
}
