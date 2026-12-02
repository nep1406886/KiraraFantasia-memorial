import {CASTLE_ROOMS,DISTRICTS,connectCastle} from './castle-world.js';
// Coordinates use feet-on-surface positions. Every elevated interaction has a
// 130 px staircase route, so the slowest class can reach it with the base jump.
const p = (x, y, w = 280) => ({ x, y, w });
const ferry = (x, y, rangeX, rangeY, speed = .65) => ({ x, y, w: 190, moving: true, rangeX, rangeY, speed, phase: 0 });
const spawn = (kind, x, y) => ({ kind, x, y });
const room = value => ({ platforms: [], doors: [], spawns: [], hazards: [], ...value });

export const START_ROOM = 'dawn-gate';

export const WORLD_ROOMS = [
  room({ id: 'dawn-gate', name: '黎明回廊', subtitle: '苍翠庭园 · 旅途从一盏灯开始', biome: 'forest', width: 1800, height: 900, ground: 790, map: { x: 0, y: 0 },
    platforms: [p(285, 660, 460), p(777, 530, 290), p(1085, 400, 350)],
    rest: { x: 230, y: 790, name: '归航之灯' },
    spawns: [spawn('sprout', 850, 790), spawn('runner', 1250, 790)] }),
  room({ id: 'moss-gallery', name: '苔光长廊', subtitle: '苍翠庭园 · 路在枝叶之间分开', biome: 'forest', width: 2350, height: 1040, ground: 930, map: { x: 1, y: 0 },
    platforms: [p(285, 800, 430), p(748, 670, 260), p(1040, 540, 460), p(1490, 670, 255), p(1830, 800, 330)],
    hazards: [{ x: 1450, y: 930, w: 95, type: 'thorns' }],
    spawns: [spawn('sprout', 650, 930), spawn('bomber', 900, 670), spawn('wolf', 1500, 930), spawn('moth', 1850, 930)] }),
  room({ id: 'bough-spire', name: '风枝螺旋塔', subtitle: '苍翠庭园 · 登高，打开来时的路', biome: 'forest', width: 1560, height: 1540, ground: 1430, map: { x: 1, y: -1 },
    platforms: [p(200, 1300, 300), p(500, 1170, 300), p(800, 1040, 300), p(1100, 910, 300), p(820, 780, 300), p(540, 650, 300), p(260, 520, 300), p(540, 390, 300), ferry(1110, 1170, 0, 130, .8)],
    hazards: [{ x: 1110, y: 1430, w: 90, type: 'geyser' }],
    switch: { x: 565, y: 390, flag: 'boughLift', name: '枝桥绞盘' },
    spawns: [spawn('runner', 600, 1430), spawn('bomber', 950, 1040), spawn('healer', 680, 650), spawn('moth', 400, 520)] }),
  room({ id: 'root-sanctum', name: '根冠的誓约', subtitle: '苍翠庭园 · 击破花种，夺回风的祝福', biome: 'forest', width: 1850, height: 810, ground: 700, map: { x: 2, y: 0 }, boss: 'warden',
    platforms: [p(360, 570, 260), p(740, 440, 300), p(1160, 570, 260)] }),

  room({ id: 'ivory-atrium', name: '白瓷中庭', subtitle: '晨曦遗庭 · 三条道路，一处归宿', biome: 'ruins', width: 2200, height: 1110, ground: 1000, map: { x: 3, y: 0 },
    platforms: [p(400, 870), p(750, 740), p(1100, 610, 300), p(1450, 740, 300), p(1800, 870)],
    rest: { x: 275, y: 1000, name: '晨曦之灯' },
    spawns: [spawn('guard', 900, 1000), spawn('lancer', 1350, 1000), spawn('healer', 1580, 740)] }),
  room({ id: 'bell-shaft', name: '无声钟井', subtitle: '晨曦遗庭 · 破碎钟声指向高处', biome: 'ruins', width: 1640, height: 1630, ground: 1520, map: { x: 3, y: -1 },
    platforms: [p(240, 1390, 300), p(550, 1260, 300), p(900, 1130, 300), p(1180, 1000, 300), p(870, 870, 300), p(560, 740, 300), p(250, 610, 300), p(560, 480, 300), p(900, 350, 300)],
    hazards: [{ x: 1110, y: 1520, w: 100, type: 'thorns' }],
    spawns: [spawn('lancer', 700, 1520), spawn('sniper', 1050, 1130), spawn('moth', 700, 740), spawn('sentinel', 1050, 350)] }),
  room({ id: 'glass-library', name: '琉璃藏书室', subtitle: '隐藏支路 · 风会替旅人翻开旧页', biome: 'ruins', width: 1960, height: 1080, ground: 970, map: { x: 2, y: -1 }, danger: true, risk: true,
    platforms: [p(390, 840, 300), p(730, 710, 300), p(1070, 580, 300), p(1410, 710, 300)],
    treasure: { x: 1220, y: 580, name: '未寄出的星书', kind: 'boon', score: 500 },
    spawns: [spawn('mage', 650, 970), spawn('sentinel', 1050, 970), spawn('healer', 1540, 710), spawn('sniper', 1210, 580)] }),
  room({ id: 'mechanism-hall', name: '星钟机廊', subtitle: '晨曦遗庭 · 让停下的桥重新转动', biome: 'ruins', width: 2250, height: 1280, ground: 1170, map: { x: 4, y: -1 },
    platforms: [p(400, 1040), p(750, 910), p(1100, 780), p(1450, 650), p(1800, 520), ferry(1100, 1040, 240, 0, .6)],
    hazards: [{ x: 1560, y: 1170, w: 105, type: 'geyser' }],
    switch: { x: 1830, y: 520, flag: 'clockBridge', name: '星钟桥机关' },
    spawns: [spawn('guard', 700, 1170), spawn('lancer', 1200, 1170), spawn('bomber', 1240, 780), spawn('sniper', 1580, 650)] }),

  room({ id: 'undercroft', name: '潮声地下庭', subtitle: '澄蓝水庭 · 水面下也有归航之灯', biome: 'water', width: 2300, height: 1220, ground: 1110, map: { x: 3, y: 1 },
    platforms: [p(380, 980, 300), p(740, 850, 300), p(1100, 720, 300), p(1460, 850, 300), p(1820, 980, 300), ferry(1130, 980, 260, 0, .5)],
    hazards: [{ x: 1510, y: 1110, w: 100, type: 'geyser' }],
    rest: { x: 250, y: 1110, name: '潮汐之灯' },
    spawns: [spawn('burrow', 750, 1110), spawn('moth', 1170, 1110), spawn('wolf', 1650, 1110), spawn('bomber', 1610, 850)] }),
  room({ id: 'forge-steps', name: '沉炉长阶', subtitle: '澄蓝水庭 · 裂岩之下，仍有未尽的火', biome: 'water', width: 2400, height: 1370, ground: 1260, map: { x: 4, y: 1 },
    platforms: [p(350, 1130, 300), p(700, 1000, 300), p(1050, 870, 300), p(1400, 740, 300), p(1750, 610, 300), p(2050, 740, 280)],
    hazards: [{ x: 1510, y: 1260, w: 90, type: 'thorns' }],
    spawns: [spawn('guard', 700, 1260), spawn('burrow', 1150, 1260), spawn('lancer', 1750, 1260), spawn('sniper', 1200, 870), spawn('healer', 1550, 740)] }),
  room({ id: 'hollow-vault', name: '空心星库', subtitle: '隐藏支路 · 打破封印，承受守财者的反扑', biome: 'water', width: 1800, height: 1190, ground: 1080, map: { x: 4, y: 2 }, danger: true, risk: true,
    platforms: [p(350, 950, 300), p(680, 820, 300), p(1010, 690, 300), p(1340, 560, 300)],
    treasure: { x: 1490, y: 560, name: '沉眠的星核', kind: 'boon', score: 700 },
    spawns: [spawn('sentinel', 650, 1080), spawn('guard', 1100, 1080), spawn('burrow', 1500, 1080), spawn('mage', 1160, 690), spawn('healer', 1490, 560)] }),
  room({ id: 'titan-cradle', name: '裂岩星核室', subtitle: '澄蓝水庭 · 让巨像撞碎自己的铠甲', biome: 'water', width: 1950, height: 860, ground: 750, map: { x: 5, y: 1 }, boss: 'colossus',
    platforms: [p(400, 620, 270), p(820, 490, 300), p(1300, 620, 270)] }),

  room({ id: 'lunar-bridge', name: '月白虹桥', subtitle: '星海彼岸 · 越过最后一段暮色', biome: 'astral', width: 2400, height: 1120, ground: 1010, map: { x: 5, y: 0 },
    platforms: [p(380, 880, 300), p(740, 750, 300), p(1100, 620, 300), p(1460, 750, 300), p(1820, 880, 300), ferry(1120, 880, 250, 0, .7)],
    hazards: [{ x: 1520, y: 1010, w: 100, type: 'geyser' }],
    spawns: [spawn('wolf', 700, 1010), spawn('mage', 1100, 1010), spawn('lancer', 1620, 1010), spawn('sniper', 1610, 750), spawn('moth', 2000, 1010)] }),
  room({ id: 'star-observatory', name: '群星观测所', subtitle: '星海彼岸 · 在终幕之前，留一盏灯', biome: 'astral', width: 1850, height: 1380, ground: 1270, map: { x: 6, y: 0 },
    platforms: [p(300, 1140, 300), p(620, 1010, 300), p(940, 880, 300), p(1260, 750, 300), p(940, 620, 300), p(620, 490, 300)],
    rest: { x: 245, y: 1270, name: '星海之灯' },
    spawns: [spawn('sentinel', 850, 1270), spawn('mage', 1280, 1270), spawn('healer', 1090, 620)] }),
  room({ id: 'mirror-archive', name: '镜中秘藏', subtitle: '隐藏支路 · 从终点望见曾经走过的钟楼', biome: 'astral', width: 2100, height: 1250, ground: 1140, map: { x: 6, y: -1 }, danger: true, risk: true,
    platforms: [p(350, 1010, 300), p(700, 880, 300), p(1050, 750, 300), p(1400, 620, 300), p(1750, 490, 300)],
    hazards: [{ x: 1400, y: 1140, w: 90, type: 'thorns' }],
    switch: { x: 1780, y: 490, flag: 'astralLift', name: '星镜升降机关' },
    treasure: { x: 1540, y: 620, name: '映照黎明的镜片', kind: 'boon', score: 800 },
    spawns: [spawn('mage', 700, 1140), spawn('sentinel', 1150, 1140), spawn('sniper', 1200, 750), spawn('healer', 1540, 620), spawn('wolf', 1750, 1140)] }),
  room({ id: 'eclipse-throne', name: '把星光还给天空', subtitle: '最后的祈愿 · 击破镜像，找出星环的缺口', biome: 'astral', width: 2050, height: 960, ground: 850, map: { x: 7, y: 0 }, boss: 'eclipse',
    platforms: [p(400, 720, 300), p(820, 590, 300), p(1240, 720, 300)] }),

  room({id:'petal-conservatory',name:'花灯温室',subtitle:'苍翠庭园 · 花架上的投手与结界守卫',biome:'forest',width:2260,height:1150,ground:1040,map:{x:0,y:-1},
    platforms:[p(340,910,300),p(680,780,300),p(1020,650,320),p(1360,780,300),p(1700,910,300),p(1710,650,300),p(1360,520,300),p(1020,910,300)],
    hazards:[{x:1480,y:1040,w:90,type:'thorns'}],
    spawns:[spawn('runner',650,1040),spawn('shell',980,1040),spawn('fairy',1190,1040),spawn('bomber',820,780),spawn('sprout',1490,780),spawn('rabbit',1830,650),spawn('moth',1510,520),spawn('wolf',1880,1040)]}),
  room({id:'thorn-belfry',name:'蔷薇悬铃塔',subtitle:'试炼支路 · 在回旋星雨中唤醒花桥',biome:'forest',width:1880,height:1540,ground:1430,map:{x:1,y:-2},risk:true,danger:true,
    platforms:[p(240,1300,300),p(560,1170,300),p(880,1040,300),p(1200,910,320),p(880,780,300),p(560,650,300),p(240,520,300),p(560,390,320),p(1200,650,320)],
    switch:{x:620,y:390,flag:'petalLift',name:'蔷薇花桥'},treasure:{x:760,y:390,name:'花灯中的愿望',kind:'boon',score:650},
    spawns:[spawn('shell',650,1430),spawn('healer',940,1430),spawn('rabbit',710,1170),spawn('bomber',1350,910),spawn('lancer',1030,780),spawn('fairy',710,650),spawn('wolf',390,520),spawn('sentinel',710,390),spawn('moth',1340,650)]}),
  room({id:'porcelain-workshop',name:'白瓷工房',subtitle:'晨曦遗庭 · 巨锤、枪阵与护持的合奏',biome:'ruins',width:2600,height:1180,ground:1070,map:{x:2,y:-2},
    platforms:[p(300,940,300),p(650,810,320),p(1000,680,320),p(1350,810,320),p(1700,940,320),p(2050,810,320),p(1700,680,320),p(1350,550,320),p(1000,940,300)],
    hazards:[{x:1840,y:1070,w:100,type:'geyser'}],
    spawns:[spawn('hammer',720,1070),spawn('lancer',1040,1070),spawn('fairy',1250,1070),spawn('sniper',815,810),spawn('rabbit',1160,680),spawn('guard',1790,1070),spawn('healer',1900,940),spawn('bomber',2200,810),spawn('sentinel',1500,550)]}),
  room({id:'choir-loft',name:'风琴空廊',subtitle:'试炼支路 · 钟声越高，星雨越密',biome:'ruins',width:1960,height:1660,ground:1550,map:{x:3,y:-2},risk:true,danger:true,
    platforms:[p(260,1420,310),p(600,1290,310),p(940,1160,310),p(1280,1030,310),p(940,900,310),p(600,770,310),p(260,640,310),p(600,510,310),p(940,380,310),p(1280,510,310),p(1280,1290,310)],
    switch:{x:1000,y:380,flag:'choirBridge',name:'风琴连桥'},treasure:{x:1170,y:380,name:'无声的乐谱',kind:'boon',score:850},
    spawns:[spawn('hammer',700,1550),spawn('rabbit',1080,1550),spawn('lancer',750,1290),spawn('sniper',1430,1030),spawn('guard',1090,900),spawn('fairy',750,770),spawn('bomber',410,640),spawn('sentinel',1090,380),spawn('healer',1430,510)]}),
  room({id:'tide-aqueduct',name:'琉蓝引水渠',subtitle:'澄蓝水庭 · 潮壳封路，回星掠过水面',biome:'water',width:2800,height:1160,ground:1050,map:{x:3,y:2},
    platforms:[p(300,920,320),p(660,790,320),p(1020,660,320),p(1380,790,320),p(1740,920,320),p(2100,790,320),p(2100,530,320),p(1740,660,320),p(1380,530,320),ferry(1050,920,220,0,.6)],
    hazards:[{x:1810,y:1050,w:100,type:'geyser'}],
    spawns:[spawn('shell',740,1050),spawn('fairy',970,1050),spawn('burrow',1370,1050),spawn('hammer',1820,1050),spawn('healer',2250,1050),spawn('sniper',820,790),spawn('moth',1180,660),spawn('rabbit',1540,790),spawn('bomber',2260,530)]}),
  room({id:'coral-reservoir',name:'珊瑚蓄星池',subtitle:'试炼支路 · 打开水闸，接通沉炉的秘密',biome:'water',width:2120,height:1580,ground:1470,map:{x:3,y:3},risk:true,danger:true,
    platforms:[p(260,1340,320),p(620,1210,320),p(980,1080,320),p(1340,950,320),p(980,820,320),p(620,690,320),p(260,560,320),p(620,430,320),p(980,300,320),p(1340,690,320),p(1700,820,300)],
    switch:{x:1040,y:300,flag:'tideSluice',name:'珊瑚水闸'},treasure:{x:1210,y:300,name:'海底的许愿珠',kind:'boon',score:950},
    spawns:[spawn('shell',700,1470),spawn('hammer',1100,1470),spawn('healer',1510,1470),spawn('rabbit',780,1210),spawn('sniper',1500,950),spawn('sentinel',1140,820),spawn('fairy',780,690),spawn('lancer',1140,300),spawn('moth',1850,820)]}),
  room({id:'comet-walk',name:'彗星花径',subtitle:'星海彼岸 · 星弹折返时，寻找跃起的空隙',biome:'astral',width:2700,height:1260,ground:1150,map:{x:5,y:-1},
    platforms:[p(300,1020,310),p(650,890,310),p(1000,760,310),p(1350,630,310),p(1700,760,310),p(2050,890,310),p(2050,630,310),p(1700,500,310),p(1000,1020,310)],
    hazards:[{x:1830,y:1150,w:95,type:'thorns'}],
    spawns:[spawn('wolf',680,1150),spawn('rabbit',980,1150),spawn('hammer',1530,1150),spawn('fairy',1780,1150),spawn('sentinel',2200,1150),spawn('sniper',805,890),spawn('mage',1155,760),spawn('rabbit',2205,630),spawn('healer',1855,500)]}),
  room({id:'starglass-lab',name:'星砂炼成庭',subtitle:'试炼支路 · 越过最后的护阵，点亮归途',biome:'astral',width:2360,height:1450,ground:1340,map:{x:5,y:-2},risk:true,danger:true,
    platforms:[p(280,1210,320),p(640,1080,320),p(1000,950,320),p(1360,820,320),p(1720,690,320),p(1360,560,320),p(1000,430,320),p(640,560,320),p(280,690,320),p(1720,1080,320),p(1360,1080,320)],
    switch:{x:1070,y:430,flag:'cometGate',name:'星砂归航门'},treasure:{x:1240,y:430,name:'未熄的彗星',kind:'boon',score:1100},
    spawns:[spawn('shell',700,1340),spawn('hammer',1150,1340),spawn('fairy',1410,1340),spawn('wolf',1830,1340),spawn('rabbit',800,1080),spawn('sniper',1520,820),spawn('healer',1880,690),spawn('sentinel',1160,430),spawn('mage',800,560),spawn('bomber',440,690)]}),
];

WORLD_ROOMS.push(...CASTLE_ROOMS);
const byId = new Map(WORLD_ROOMS.map(value => [value.id, value]));

// Authored route identity also drives encounter pacing; saves keep using room ids.
const journeys={
  'dawn-gate':['arrival','花灯起点 · 练习跃起与绕背'],
  'moss-gallery':['patrol','枝上与地面 · 选择交锋路线'],
  'bough-spire':['climb','螺旋登塔 · 开启枝桥回路'],
  'root-sanctum':['boss','根冠誓约 · 击破花种'],
  'ivory-atrium':['respite','三岔中庭 · 灯下整备'],
  'bell-shaft':['climb','钟井攀登 · 逐层拔除哨卫'],
  'glass-library':['trial','琉璃秘藏 · 优先处理治疗者'],
  'mechanism-hall':['assault','移动桥台 · 拆解远近协防'],
  'undercroft':['respite','潮声驿庭 · 下行探索'],
  'forge-steps':['assault','沉炉长阶 · 从高处破阵'],
  'hollow-vault':['trial','空心星库 · 破障取宝'],
  'titan-cradle':['boss','裂岩星核 · 诱导撞墙'],
  'lunar-bridge':['patrol','月白虹桥 · 飞渡与截击'],
  'star-observatory':['respite','观星驿站 · 终幕前的整备'],
  'mirror-archive':['trial','镜中回路 · 开启归途'],
  'eclipse-throne':['boss','最后的祈愿 · 寻找星环缺口'],
  'petal-conservatory':['patrol','温室花架 · 上下两路夹击','greenhouse','scene_field.webp'],
  'thorn-belfry':['climb','花铃风道 · 跃入气流向上攀登','belfry','scene_village.webp'],
  'porcelain-workshop':['assault','白瓷工房 · 搭乘机巧桥台','workshop','scene_forge.webp'],
  'choir-loft':['trial','风琴回廊 · 登高破解远程阵地','organ','scene_library.webp'],
  'tide-aqueduct':['patrol','水道拱桥 · 等待潮汐间歇','aqueduct','scene_sea.webp'],
  'coral-reservoir':['trial','珊瑚水闸 · 升降浮台与秘藏','reservoir','scene_sea.webp'],
  'comet-walk':['patrol','彗星花径 · 风道通向星台','comet','scene_field.webp'],
  'starglass-lab':['trial','星砂炼成庭 · 环绕中央护阵','orrery','scene_study.webp'],
};
for(const [id,[pace,route,landmark,background]] of Object.entries(journeys))Object.assign(byId.get(id),{pace,route,landmark,background});
byId.get('thorn-belfry').updrafts=[{x:1570,w:160,top:710,bottom:1430}];
byId.get('comet-walk').updrafts=[{x:2390,w:155,top:610,bottom:1150}];
byId.get('porcelain-workshop').platforms.push(ferry(1110,940,230,0,.55));
byId.get('coral-reservoir').platforms.push(ferry(1740,1080,0,220,.55));
Object.assign(byId.get('porcelain-workshop').hazards[0],{period:5.2,phase:1.1,duration:.9});
Object.assign(byId.get('tide-aqueduct').hazards[0],{period:5.8,phase:0,duration:1.3});

// Preserve original platform/spawn indices so an existing save keeps its loot
// and defeated identities. Add lower loops and lookout nests after that spine.
const additions = {
  'dawn-gate': { platforms: [p(700,725,148),p(1375,660,295)], spawns: [spawn('bomber',1460,660)] },
  'moss-gallery': { platforms: [p(1040,800,320),p(1620,540,310),p(1940,410,230)], spawns: [spawn('healer',1210,800),spawn('lancer',1740,540)] },
  'bough-spire': { platforms: [p(170,1040,250),p(170,780,240),p(1030,650,300)], spawns: [spawn('lancer',1150,650),spawn('sprout',320,1040)] },
  'ivory-atrium': { platforms: [p(680,870,300),p(1350,870,360),p(1510,480,300)], spawns: [spawn('bomber',820,870),spawn('sniper',1650,480)] },
  'bell-shaft': { platforms: [p(190,1130,260),p(1120,740,290),p(190,870,250)], spawns: [spawn('mage',1250,740)] },
  'glass-library': { platforms: [p(740,840,330),p(1420,450,300)], spawns: [spawn('wolf',830,840)] },
  'mechanism-hall': { platforms: [p(900,1040,400),p(1450,910,320),ferry(440,780,0,130,.65)], spawns: [spawn('healer',1600,910)] },
  'undercroft': { platforms: [p(840,980,260),p(1400,590,300),p(1800,720,300)], spawns: [spawn('sniper',1550,590),spawn('healer',1920,720)] },
  'forge-steps': { platforms: [p(900,1130,300),p(1330,1000,370),p(1820,1000,260)], spawns: [spawn('bomber',1550,1000)] },
  'hollow-vault': { platforms: [p(800,950,300),p(380,690,260)], spawns: [spawn('sniper',510,690)] },
  'lunar-bridge': { platforms: [p(850,880,300),p(1500,490,300),p(1920,620,290)], spawns: [spawn('healer',1650,490),spawn('sentinel',2050,620)] },
  'star-observatory': { platforms: [p(180,880,300),p(1350,1010,300),p(1290,1140,290)], spawns: [spawn('bomber',1480,1010)] },
  'mirror-archive': { platforms: [p(1040,1010,350),p(1470,880,490)], spawns: [spawn('lancer',1800,880)] },
};
for (const [id, extra] of Object.entries(additions)) {
  const target=byId.get(id);
  target.platforms.push(...extra.platforms);
  target.spawns.push(...extra.spawns);
}

// Append only: old spawn keys remain stable. Existing uncleared snapshots can
// admit these new slots once; cleared rooms never regenerate their rewards.
const reinforcements={
  'dawn-gate':[spawn('runner',1080,790),spawn('sprout',920,530)],
  'moss-gallery':[spawn('shell',1120,930),spawn('fairy',1320,930),spawn('rabbit',1260,540)],
  'bough-spire':[spawn('rabbit',960,780),spawn('shell',1310,910),spawn('wolf',650,1170)],
  'ivory-atrium':[spawn('hammer',1150,1000),spawn('fairy',1450,1000),spawn('rabbit',1250,610)],
  'bell-shaft':[spawn('hammer',980,1520),spawn('fairy',1160,1520),spawn('rabbit',700,480)],
  'glass-library':[spawn('hammer',1280,970),spawn('fairy',1430,970),spawn('rabbit',1570,450)],
  'mechanism-hall':[spawn('hammer',1570,1170),spawn('fairy',1750,1170),spawn('rabbit',1940,520)],
  'undercroft':[spawn('shell',1000,1110),spawn('fairy',1230,1110),spawn('rabbit',890,850)],
  'forge-steps':[spawn('hammer',1430,1260),spawn('fairy',1590,1260),spawn('rabbit',1900,610)],
  'hollow-vault':[spawn('fairy',890,1080),spawn('hammer',1340,1080),spawn('rabbit',830,820)],
  'lunar-bridge':[spawn('shell',1370,1010),spawn('fairy',1500,1010),spawn('rabbit',1250,620)],
  'star-observatory':[spawn('hammer',1110,1270),spawn('fairy',1450,1270),spawn('rabbit',1410,750)],
  'mirror-archive':[spawn('hammer',1450,1140),spawn('fairy',1630,1140),spawn('rabbit',1900,490)],
};
for(const target of WORLD_ROOMS){
  target.legacySpawnCount=target.spawns.length;
  target.spawns.push(...(reinforcements[target.id]||[]));
}

// Pairing at construction prevents a door from returning to the wrong side.
function connect(aId, aPoint, bId, bPoint, options = {}) {
  const a = byId.get(aId), b = byId.get(bId);
  const aDoorId = `${aId}:${bId}`, bDoorId = `${bId}:${aId}`;
  a.doors.push({ id: aDoorId, x: aPoint[0], y: aPoint[1], to: bId, arrival: bDoorId, label: b.name, ...options });
  b.doors.push({ id: bDoorId, x: bPoint[0], y: bPoint[1], to: aId, arrival: aDoorId, label: a.name, ...options });
}

connect('dawn-gate', [1710, 790], 'moss-gallery', [80, 930]);
connect('moss-gallery', [1280, 540], 'bough-spire', [80, 1430]);
connect('moss-gallery', [2270, 930], 'root-sanctum', [80, 700]);
connect('bough-spire', [805, 390], 'dawn-gate', [1290, 400], { shortcut: 'boughLift' });
connect('bough-spire', [410, 520], 'glass-library', [80, 970], { requires: 'wind' });
connect('root-sanctum', [1770, 700], 'ivory-atrium', [80, 1000], { requires: 'wind' });
connect('ivory-atrium', [1250, 610], 'bell-shaft', [80, 1520]);
connect('ivory-atrium', [2120, 1000], 'undercroft', [80, 1110]);
connect('bell-shaft', [400, 610], 'glass-library', [1880, 970]);
connect('bell-shaft', [1050, 350], 'mechanism-hall', [80, 1170]);
connect('mechanism-hall', [2040, 520], 'ivory-atrium', [1940, 870], { shortcut: 'clockBridge' });
connect('mechanism-hall', [2170, 1170], 'forge-steps', [1550, 740]);
connect('undercroft', [2220, 1110], 'forge-steps', [80, 1260]);
connect('forge-steps', [1900, 610], 'hollow-vault', [80, 1080], { requires: 'break' });
connect('forge-steps', [2320, 1260], 'titan-cradle', [80, 750]);
connect('titan-cradle', [1870, 750], 'lunar-bridge', [80, 1010], { requires: 'break' });
connect('lunar-bridge', [2320, 1010], 'star-observatory', [80, 1270]);
connect('star-observatory', [770, 490], 'mirror-archive', [80, 1140]);
connect('star-observatory', [1770, 1270], 'eclipse-throne', [80, 850]);
connect('mirror-archive', [1990, 490], 'bell-shaft', [710, 480], { requires: 'break', shortcut: 'astralLift' });

connect('dawn-gate',[530,660],'petal-conservatory',[80,1040]);
connect('petal-conservatory',[1860,650],'thorn-belfry',[80,1430]);
connect('thorn-belfry',[850,390],'bough-spire',[1250,650],{shortcut:'petalLift'});
connect('glass-library',[1570,450],'porcelain-workshop',[80,1070]);
connect('porcelain-workshop',[1500,550],'choir-loft',[80,1550]);
connect('choir-loft',[1230,380],'mechanism-hall',[1660,910],{shortcut:'choirBridge'});
connect('undercroft',[1950,720],'tide-aqueduct',[80,1050]);
connect('tide-aqueduct',[2270,530],'coral-reservoir',[80,1470],{requires:'break'});
connect('coral-reservoir',[1280,300],'hollow-vault',[590,690],{requires:'break',shortcut:'tideSluice'});
connect('lunar-bridge',[1670,490],'comet-walk',[80,1150]);
connect('comet-walk',[1860,500],'starglass-lab',[80,1340]);
connect('starglass-lab',[1300,430],'mirror-archive',[1210,750],{shortcut:'cometGate'});
connectCastle(connect,id=>byId.get(id));

// Both directions use the same seam and the original door's access rules.
function joinRoad(left, right) {
  const out = left.doors.find(d => d.to === right.id);
  const back = right.doors.find(d => d.id === out.arrival);
  const dx = left.width - 40 - 32, dy = out.y - back.y;
  out.walk = {side:1, edge:left.width-40, dx, dy};
  back.walk = {side:-1, edge:32, dx:-dx, dy:-dy};
  if (out.y !== left.ground) {
    const lane = left.platforms.filter(p => !p.moving && p.y === out.y && p.x <= out.x && p.x+p.w >= out.x);
    const end = Math.max(...lane.map(p => p.x+p.w));
    left.platforms.push({x:end-8, y:out.y, w:left.width-end-14, walkway:true});
  }
}
for (const left of WORLD_ROOMS) {
  const road = left.doors.find(d => d.x >= left.width-100 && d.y === left.ground &&
    getRoom(d.to).doors.some(back => back.id === d.arrival && back.x <= 100 && back.y === getRoom(d.to).ground));
  if (road) joinRoad(left,getRoom(road.to));
}
for (const {id} of DISTRICTS) {
  for (const [from,to] of [['entry','hall'],['hall','tower'],['gallery','vault']])
    joinRoad(getRoom(`${id}-${from}`),getRoom(`${id}-${to}`));
}

export function getRoom(id) { return byId.get(id) || null; }

export function nextObjective(exploration){
  const f=exploration?.flags||{};
  if(exploration?.legacyRoutes)return '旧旅程主路已保留 · 六座新城可选探索';
  const order=[['roseSeal','蔷薇外城 · 唤醒蔷薇纹章'],['wind','根冠的誓约 · 击败守望者获得风步'],['scriptSeal','回声书城 · 唤醒回声纹章'],['clockSeal','巨钟机城 · 唤醒时钟纹章'],['tideSeal','地底潮城 · 唤醒潮汐纹章'],['break','裂岩星核室 · 击败巨像获得破障'],['moonSeal','月光城垣 · 唤醒月白纹章'],['crownSeal','星冕圣堂 · 唤醒星冕纹章']];
  return order.find(([flag])=>!f[flag])?.[1]||'六枚纹章已齐 · 前往最终王座';
}

export function createExploration() {
  return { castleVersion:1, chamberEdition:2, visited: [], rooms: {}, flags: {}, lamps:[], gearIds:[], checkpoint: START_ROOM };
}

export function migrateExploration(exploration){
  if(!exploration.castleVersion){exploration.legacyRoutes=true;exploration.castleVersion=1;}
  exploration.lamps=Array.isArray(exploration.lamps)?exploration.lamps.filter(id=>byId.get(id)?.rest):[];
  if(byId.get(exploration.checkpoint)?.rest&&!exploration.lamps.includes(exploration.checkpoint))exploration.lamps.push(exploration.checkpoint);
  return exploration;
}

export function enterRoomState(exploration, id) {
  if (!byId.has(id)) throw new RangeError(`Unknown room: ${id}`);
  exploration.visited ||= [];
  exploration.rooms ||= {};
  exploration.flags ||= {};
  exploration.checkpoint ||= START_ROOM;
  if (!exploration.visited.includes(id)) exploration.visited.push(id);
  return exploration.rooms[id] ||= { cleared: false, rewardClaimed: false, treasureClaimed: false, relics: [], defeated: [] };
}

const REQUIREMENTS = {
  wind: '需要风步：击败古森守望者，获得第三次空中跳跃。',
  break: '需要破障冲刺：击败裂岩巨像，击碎星晶封印。',
};

export function doorStatus(door, exploration) {
  if (!door || !byId.has(door.to)) return { open: false, reason: '这条星路尚未连接。' };
  const flags = exploration?.flags || {};
  const requirements = Array.isArray(door.requires) ? door.requires : door.requires ? [door.requires] : [];
  for (const requirement of requirements) if (!flags[requirement]) return { open: false, reason: REQUIREMENTS[requirement] || '这条星路仍被封印。' };
  const seals=Array.isArray(door.seal)?door.seal:door.seal?[door.seal]:[];
  // Existing runs keep their unlocked main routes; ability and shortcut locks remain.
  if(!exploration?.legacyRoutes)for(const seal of seals)if(!flags[seal]){
    const district=DISTRICTS.find(d=>d.seal===seal);
    return {open:false,reason:`需要${district?.sealName||'城堡纹章'}：前往${district?.name||'城堡深处'}击退守卫，唤醒纹章。`};
  }
  if (door.shortcut && !flags[door.shortcut]) return { open: false, reason: '捷径尚未开启：从另一端找到机关。' };
  return { open: true, reason: '' };
}

const BOSS_UNLOCKS = {
  warden: { ability: 'wind', title: '获得风步', description: '现在可以进行第三次空中跳跃，并穿过风纹星门。' },
  colossus: { ability: 'break', title: '获得破障冲刺', description: '闪身伤害提高35%并无视正面铠甲。可以穿过星晶封印，回访沉炉长阶。' },
  eclipse: { ability: 'victory', title: '星海重明', description: '最后的星光已经回到天空。' },
};

export function unlockBoss(exploration, kind) {
  if (!Object.hasOwn(BOSS_UNLOCKS, kind)) return null;
  const reward = BOSS_UNLOCKS[kind];
  const flags = exploration.flags ||= {};
  const newlyUnlocked = !flags[reward.ability];
  flags[kind] = true;
  flags[reward.ability] = true;
  return { ...reward, newlyUnlocked };
}
