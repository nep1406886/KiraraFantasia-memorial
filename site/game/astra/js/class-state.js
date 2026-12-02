// Room-local combat resources. Saves contain character/build data, never these
// live targets or attack tokens; entering a room always starts a fresh circuit.
export const REAGENTS = [
  {name:'焰露',color:'#efaa8c',element:'fire',bit:1},
  {name:'霜露',color:'#9ad9ee',element:'water',bit:2},
  {name:'花露',color:'#c6d99c',element:'earth',bit:4},
];
export function resetClassState(g) {
  g.player.job={edge:0,edgeLife:0,follow:0,stars:[],chimes:0,resolve:0,reagent:0};
}
export function jobState(g) { if(!g.player.job)resetClassState(g);return g.player.job; }
export function frontTarget(g,range=620) {
  const p=g.player;
  return g.enemies.filter(e=>e.hp>0&&!e.submerged&&(e.x-p.x)*p.facing>=-e.radius&&Math.abs(e.x-p.x)<range&&Math.abs(e.y-p.y)<320)
    .sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0];
}
export function plantStar(g,x,y) {
  const job=jobState(g),near=job.stars.find(s=>Math.hypot(s.x-x,s.y-y)<110);
  if(near){near.power=Math.min(3,near.power+1);near.life=8;return;}
  if(job.stars.length>=3)job.stars.shift();
  job.stars.push({x,y,life:8,power:1});
  g.effect('starSeed',x,y,36,'#b8c6f5',.35);
}
export function stepClassState(g,dt) {
  const job=jobState(g);
  job.follow=Math.max(0,job.follow-dt);job.edgeLife=Math.max(0,job.edgeLife-dt);
  if(!job.edgeLife)job.edge=0;
  for(const s of job.stars)s.life-=dt;
  job.stars=job.stars.filter(s=>s.life>0);
  for(const e of g.enemies){
    e.reagentLife=Math.max(0,(e.reagentLife||0)-dt);
    if(!e.reagentLife)e.reagents=0;
  }
}
export function onClassHit(g,e,a) {
  if(!a||a.periodic)return;
  const p=g.player,job=jobState(g);
  if(a.reagent!==undefined){e.reagents=(e.reagents||0)|REAGENTS[a.reagent].bit;e.reagentLife=7;}
  // Each deliberate action earns once, irrespective of the number of victims.
  if(!a.jobGain||a.jobGranted)return;
  a.jobGranted=true;
  if(a.jobGain==='edge'){
    job.edge=Math.min(3,job.edge+1);job.edgeLife=7;
    g.effect('edgeReady',p.x,p.y-65,55,'#f4bba6',.3);
  }else if(a.jobGain==='star')plantStar(g,e.x,e.y-(e.boss?85:40));
  else if(a.jobGain==='chime'){
    job.chimes=Math.min(3,job.chimes+1);
    const field=g.combatFields.find(f=>f.source==='prayer-skill');
    if(field&&Math.hypot(p.x-field.x,p.y-50-field.y)<field.r){
      field.tick=Math.min(field.tick,.12);
      if(g.mods.choirStep)p.dashCd=Math.max(0,p.dashCd-.18);
    }
  }else if(a.jobGain==='resolve')job.resolve=Math.min(3,job.resolve+1);
}
export function onGuard(g,precise) {
  const job=jobState(g);job.resolve=Math.min(3,job.resolve+(precise?2:1));
  if(precise){g.player.charge=1;g.player.skillCd=0;g.impact(1.5);}
}
export function classReadout(g) {
  if(g.player.character.classId===-1){
    const n=g.player.job?.snow||0;
    return {label:'雪印',value:n,max:3,color:'#b7a1dd',ready:n===3,action:'飞雪',brief:'普攻结印 · 松手开花',hint:'命中积攒雪印，技能消耗雪印扩大霜花。'};
  }
  const p=g.player,j=jobState(g),cls=p.character.classId||0;
  if(cls===0)return {label:'剑势',value:j.edge,max:3,color:'#d58e77',ready:j.follow>0||j.edge===3,
    brief:j.follow>0?'J 收刀追斩':j.edge===3?'蓄满 K 三重拔刀':'终段 / 挑空积势',hint:j.follow>0?'J 收刀追斩 · 窗口 '+j.follow.toFixed(1)+' 秒':'终段 / 挑空 / 闪身追击命中积势 → K 消耗剑势',action:j.follow>0?'收刀追斩':'连斩'};
  if(cls===1)return {label:'星阵',value:j.stars.length,max:3,color:'#969fd9',ready:j.stars.length===3,
    brief:'K 引爆 · 蓄满牵引',hint:'J 命中布阵 · 同处刻印 ×3 · K 引爆 / 蓄满牵引星陨',action:'刻印'};
  if(cls===2){const f=g.combatFields.find(f=>f.source==='prayer-skill');return {label:'圣歌',value:j.chimes,max:3,color:'#72b5a1',ready:!!f&&j.chimes===3,
    brief:f?'K 收束 · J 催动':'K 花庭 · J 积圣歌',hint:f?'花庭 '+f.life.toFixed(1)+' 秒 · J 催开花庭 · K 收束圣歌':'J 命中积累圣歌 · K 展开花庭 / 蓄满扩大',action:'圣铃',skill:f?'收束 · 圣歌绽放':null};}
  if(cls===3)return {label:'决意',value:j.resolve,max:3,color:'#78afb9',ready:p.guardCounter>0,
    brief:p.guardCounter>0?'J 横扫 / K 冲锋':'K 迎击 · 精准反射',hint:p.guardCounter>0?'反击就绪 · J 破阵横扫 / K 贯星冲锋':'按住 K 举盾 · 最初 0.22 秒精准格挡并反射弹体',action:p.guardCounter>0?'破阵反击':'枪盾连击'};
  const r=REAGENTS[j.reagent];return {label:'药序',value:j.reagent+1,max:3,color:r.color,ready:g.enemies.some(e=>e.hp>0&&[3,5,6,7].includes(e.reagents)),
    brief:'下瓶 '+r.name+' · K 催化',hint:'下瓶 '+r.name+' · 焰 + 霜 爆裂 / 花 蔓延 / 三色 万象 · K 催化',action:r.name};
}
