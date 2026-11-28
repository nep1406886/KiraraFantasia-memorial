// Model identities come from asset/rl/enemies.json. Combat roles are original to Astra.
export const ENEMY_TYPES = {
  sprout: { name: '孢子蘑菇', sourceName: '蘑菇怪', hp: 64, speed: 54, damage: 9, color: '#bc9dca', radius: 27, score: 100, modelId: 10900, height: 104, role: 'spore' },
  runner: { name: '疾行蜥蜴', sourceName: '蜥蜴', hp: 52, speed: 132, damage: 11, color: '#ddab85', radius: 25, score: 120, modelId: 10400, height: 112, role: 'charge' },
  moth: { name: '浮游石鱼', sourceName: '石鱼', hp: 46, speed: 90, damage: 9, color: '#a3cbd1', radius: 25, score: 130, modelId: 10500, height: 100, role: 'hover', flying: true },
  guard: { name: '岩铠魔偶', sourceName: '魔偶', hp: 145, speed: 43, damage: 17, color: '#cab397', radius: 38, score: 190, modelId: 11100, height: 145, role: 'guard' },
  mage: { name: '棱光法球', sourceName: '光玉', hp: 60, speed: 65, damage: 12, color: '#c5b4e5', radius: 25, score: 160, modelId: 10600, height: 105, role: 'caster', flying: true },
  bomber: { name: '松果投手', sourceName: '松鼠', hp: 55, speed: 105, damage: 13, color: '#dba481', radius: 25, score: 140, modelId: 10100, height: 104, role: 'bomber' },
  burrow: { name: '潜地土台', sourceName: '土台', hp: 76, speed: 70, damage: 14, color: '#bcb385', radius: 31, score: 160, modelId: 10200, height: 106, role: 'burrow' },
  healer: { name: '花冠祈愈者', sourceName: '蒲公英', hp: 62, speed: 68, damage: 7, color: '#acd3ac', radius: 25, score: 190, modelId: 10300, height: 112, role: 'healer' },
  lancer: { name: '纸刃卫兵', sourceName: '扁扁的士兵', hp: 78, speed: 85, damage: 14, color: '#bbbfe0', radius: 27, score: 160, modelId: 12000, height: 130, role: 'lancer' },
  sniper: { name: '针雨仙人掌', sourceName: '仙人掌怪', hp: 68, speed: 42, damage: 16, color: '#9ec2ab', radius: 30, score: 180, modelId: 10800, height: 125, role: 'sniper' },
  wolf: { name: '月痕猎狼', sourceName: '狼', hp: 70, speed: 150, damage: 13, color: '#b4bed8', radius: 30, score: 170, modelId: 11500, height: 115, role: 'pounce' },
  sentinel: { name: '六足巡守者', sourceName: '小黑怪王', hp: 115, speed: 66, damage: 15, color: '#c7a9c5', radius: 40, score: 220, modelId: 14300, height: 142, role: 'sentinel' },
  shell: { name: '潮壳守卫', sourceName: '海龟', hp: 112, speed: 58, damage: 14, color: '#8bbfc6', radius: 36, score: 200, modelId: 11200, height: 115, role: 'shell', tactic: '缩壳蓄势 · 跳过双侧震波，收招时破甲' },
  hammer: { name: '星锤魔偶', sourceName: '巨锤魔偶', hp: 135, speed: 58, damage: 19, color: '#c8a684', radius: 39, score: 230, modelId: 11600, height: 153, role: 'quake', tactic: '落锤后连续地震 · 留在空中或重击打断' },
  fairy: { name: '结界妖精', sourceName: '妖精', hp: 58, speed: 82, damage: 10, color: '#a9cdb7', radius: 24, score: 210, modelId: 14600, height: 105, role: 'ward', flying: true, tactic: '连线保护同伴 · 优先打断妖精' },
  rabbit: { name: '回星兔兔', sourceName: '兔兔怪', hp: 68, speed: 125, damage: 12, color: '#d8acc9', radius: 26, score: 180, modelId: 15700, height: 116, role: 'returner', tactic: '星弹会折返 · 闪过后注意背后' },
};

export const BOSS_TYPES = {
  warden: { name: '古森守望者 · 根冠', sourceName: '树怪（同人强化形态）', hp: 1350, speed: 40, radius: 80, damage: 19, color: '#abd1a6', score: 1500, modelId: 13600, height: 260, maxStagger: 190, mechanic: '击破花种，打断根系；低位根潮可跳跃躲避。' },
  colossus: { name: '裂岩巨像 · 泰坦', sourceName: 'タイタン', hp: 1900, speed: 56, radius: 90, damage: 23, color: '#d7b58d', score: 2100, modelId: 7800, height: 300, maxStagger: 250, mechanic: '正面岩铠减伤；引导冲撞撞墙，暴露星核。' },
  eclipse: { name: '蚀星祈愿者 · 高普莉斯', sourceName: '高普莉斯', hp: 2350, speed: 78, radius: 65, damage: 22, color: '#c7b3e8', score: 3000, modelId: 8300, height: 245, maxStagger: 280, mechanic: '击破镜像打断咏唱；连续星陨逐一锁定，有预告后再落下。' },
};
