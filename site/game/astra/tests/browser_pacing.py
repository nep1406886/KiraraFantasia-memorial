"""Real original rigs: AI-owned contact/recovery, pause, landmarks and traversal."""
import base64,json,os,sys
from pathlib import Path
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[4]
OUT=ROOT/'.tmp_kf/astra-pacing-tests'

def main():
 sys.stdout.reconfigure(encoding='utf-8');OUT.mkdir(parents=True,exist_ok=True)
 report={'checks':[],'errors':[],'http_failures':[]}
 with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=True,args=['--enable-unsafe-swiftshader'])
  page=browser.new_page(viewport={'width':1440,'height':900})
  page.on('pageerror',lambda error:report['errors'].append(str(error)))
  page.on('response',lambda response:report['http_failures'].append(response.url) if response.status>=400 else None)
  def run(code):return page.evaluate('async()=>{const {game:g,renderer:r,ui}=window.__ASTERISM__;'+code+'}')
  def check(name,ok,detail=None):
   report['checks'].append({'name':name,'ok':bool(ok),'detail':detail});print(name,ok,detail or '',flush=True);assert ok,name
  try:
   page.goto(os.environ.get('ASTRA_TEST_URL','http://127.0.0.1:8781/site/game/astra/index.html'))
   page.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length===1281')
   run("await g.start(ui.catalog.characters.find(c=>c.classId===0&&c.evolved));g.mode='paused';g.ui.hideOverlay();")
   kinds=run("return Object.keys((await import('./js/enemy-data.js')).ENEMY_TYPES)")
   tiles=[]
   for kind in kinds:
    rows=run("""
     g.loadRoom('dawn-gate');g.mode='paused';g.enemies=[];g.effects=[];g.projectiles=[];g.threats=[];g.camera=0;g.cameraY=0;
     Object.assign(g.player,{x:600,y:700});const e=g.spawnEnemy('KIND',720,700);e.cd=0;g.currentRoom.ground=700;g.currentRoom.platforms=[];g.enemyStep(e,.001);
     r.render(0);for(let i=0;i<120&&!g.stage.has(e);i++){await new Promise(done=>setTimeout(done,30));r.render(0);}
     const rec=g.stage.records.get(e);if(!rec)throw Error('Missing original model: KIND');
     const {enemyActionFrame}=await import('./js/enemy-presentation.js');const rows=[];
     function sample(phase){
       r.render(0);const expected=enemyActionFrame(e),actual=rec.enemyAction.time/rec.enemyClipDuration;
       const state=e.state,visible=rec.group.visible;rec.group.visible=true;rec.group.position.set(720,-700,0);g.stage.playerRecord.group.visible=false;g.stage.nativeVFX.clear();g.stage.renderer.render(g.stage.scene,g.stage.camera);
       const shot=g.stage.renderer.domElement.toDataURL();rec.group.visible=visible;
       const bones=[];rec.root.traverse(n=>{if(n.isBone)bones.push(...n.quaternion.toArray());});
       rows.push({phase,state,expected,actual,shot,bones});
     }
     e.timer*=.45;sample('prepare');g.enemyStep(e,e.timer+.001);sample('contact');
     g.enemyStep(e,e.timer+.001);e.timer*=.5;sample('recover');
     g.testEnemy=e;return rows;
    """.replace('KIND',kind))
    for row in rows:
     name=f"{kind}-{row['phase']}";path=OUT/(name+'.png');path.write_bytes(base64.b64decode(row.pop('shot').split(',')[1]));tiles.append((name,path))
    different=rows[0]['bones']!=rows[1]['bones'] and rows[1]['bones']!=rows[2]['bones']
    for row in rows:row.pop('bones')
    check(kind+' 原作动作与出手/收招同步',all(x['expected'] is not None and abs(x['expected']-x['actual'])<.0001 for x in rows) and different,rows)
   before=run("r.render(0);const e=g.testEnemy,rec=g.stage.records.get(e);return {timer:e.timer,time:rec.enemyAction.time}")
   page.wait_for_timeout(250)
   after=run("const e=g.testEnemy,rec=g.stage.records.get(e);return {timer:e.timer,time:rec.enemyAction.time}")
   check('暂停不推进原作动作与敌人计时',before==after,after)
   atlas=Image.new('RGB',(6*220,8*180),'#f3e6ef');draw=ImageDraw.Draw(atlas)
   for i,(name,path) in enumerate(tiles):
    tile=Image.open(path).convert('RGBA').crop((580,480,860,740));tile.thumbnail((210,150));x=(i%6)*220;y=(i//6)*180
    atlas.paste(tile,(x+(220-tile.width)//2,y+25),tile);draw.text((x+8,y+5),name,fill='#654858')
   atlas.save(OUT/'enemy-motion-contact.jpg')
   rooms=run("return g.rooms.filter(room=>room.landmark).map(room=>room.id)")
   for room in rooms:
    run(f"g.loadRoom('{room}');g.mode='paused';g.ui.hideOverlay();g.player.x=570;g.camera=140;g.cameraY=g.currentRoom.ground-650;g.ui.update(.2);r.render(0)")
    page.wait_for_timeout(500);run('r.render(0)');page.screenshot(path=str(OUT/(room+'.png')))
   check('八种场景地标完成绘制',len(rooms)==8,rooms)
   wind=run("""
     g.loadRoom('thorn-belfry');g.enemies=[];g.roomClear=true;g.mode='paused';g.relics=[];
     const w=g.currentRoom.updrafts[0];Object.assign(g.player,{x:w.x+w.w/2,y:w.bottom-2,vy:-700,grounded:false});const start=g.player.y;
     for(let i=0;i<90;i++){g.playerStep(1/60);g.terrainStep(1/60);}return {rise:start-g.player.y,vy:g.player.vy};
   """)
   check('风道在真实玩家物理中提供上升路线',wind['rise']>350,wind)
   run("g.loadRoom('coral-reservoir');g.mode='paused';g.enemies=[];g.camera=650;g.cameraY=450;g.ui.update(.2);r.render(0)")
   page.screenshot(path=str(OUT/'water-lift.png'))
   run("""
    g.loadRoom('porcelain-workshop');g.mode='playing';g.ui.hideOverlay();g.random=()=>.5;g.currentRoom.platforms=[];g.currentRoom.hazards=[];g.enemies=[];g.relics=[];
    Object.assign(g.player,{x:600,y:g.currentRoom.ground,hp:100,maxHp:100,invuln:0});
    for(const [kind,x]of [['shell',770],['hammer',950],['fairy',1130],['rabbit',1050],['lancer',1280],['sniper',1190]])g.spawnEnemy(kind,x,g.currentRoom.ground);
    window.motionFrames=[];window.recordMotion=true;let last=performance.now();function sample(t){window.motionFrames.push(t-last);last=t;if(window.recordMotion)requestAnimationFrame(sample);}requestAnimationFrame(sample);
   """)
   page.keyboard.down('j');page.wait_for_timeout(4500);page.screenshot(path=str(OUT/'active-pressure.png'));page.wait_for_timeout(4500);page.keyboard.up('j')
   pressure=run("window.recordMotion=false;g.mode='paused';const frames=window.motionFrames.slice(10).sort((a,b)=>a-b);return {hp:g.player.hp,kills:g.stats.kills,time:g.stats.time,median:frames[Math.floor(frames.length*.5)],p95:frames[Math.floor(frames.length*.95)],models:g.stage.status,native:g.stage.nativeVFX.status}")
   check('真实长按 J 的混合敌群产生持续伤害',pressure['hp']<85 and pressure['time']>3,pressure)
   run("g.shake=0;g.impactZoom=0;r.render(0)")
   page.set_viewport_size({'width':844,'height':390});run('r.render(0)')
   layers=run("return [r.canvas,r.modelLayer,r.overlay].map(c=>{const b=c.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height,pointer:getComputedStyle(c).pointerEvents}})")
   check('窄屏三层位置一致且不拦截操作',all(abs(row['x']-layers[0]['x'])<.01 and abs(row['w']-layers[0]['w'])<.01 and abs(row['h']-layers[0]['h'])<.01 for row in layers) and all(row['pointer']=='none' for row in layers[1:]),layers)
   page.screenshot(path=str(OUT/'mobile-layers.png'))
   hidden=run("g.toTitle();r.render(0);return r.modelLayer.hidden")
   check('返回标题后隐藏模型层',hidden)
   check('无页面异常与资源缺失',not report['errors'] and not report['http_failures'])
  finally:
   (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');browser.close()

if __name__=='__main__':main()
