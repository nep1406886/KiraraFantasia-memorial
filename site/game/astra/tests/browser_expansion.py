"""Native class directions, expanded rooms, original enemies and real input checks."""
import json,os,sys,base64
from pathlib import Path
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[4]
OUT=ROOT/'.tmp_kf/astra-expansion-tests'

def main():
 sys.stdout.reconfigure(encoding='utf-8');OUT.mkdir(parents=True,exist_ok=True)
 report={'checks':[],'errors':[],'http_failures':[]}
 with sync_playwright() as pw:
  b=pw.chromium.launch(headless=True,args=['--enable-unsafe-swiftshader'])
  p=b.new_page(viewport={'width':1440,'height':900})
  p.on('pageerror',lambda e:report['errors'].append(str(e)))
  p.on('response',lambda r:report['http_failures'].append(r.url) if r.status>=400 else None)
  def run(code):return p.evaluate('async()=>{const {game:g,renderer:r,ui}=window.__ASTERISM__;'+code+'}')
  def check(name,ok,detail=None):
   report['checks'].append({'name':name,'ok':bool(ok),'detail':detail});print(name,ok,detail or '',flush=True);assert ok,name
  try:
   p.goto(os.environ.get('ASTRA_TEST_URL','http://127.0.0.1:8781/site/game/astra/index.html'))
   p.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length===1281')
   for cls in range(5):
    run(f"const c=ui.catalog.characters.find(c=>c.classId==={cls}&&c.elementId===3&&c.evolved);await g.start(c);g.mode='paused';g.ui.hideOverlay();")
    for direction in [-1,1]:
     for move in ['primary','launcher','skill','ultimate']:
      data=run("""
       g.mode='paused';g.enemies=[];g.effects=[];g.projectiles=[];g.combatFields=[];g.pendingAttacks=[];g.threats=[];g.stage.nativeVFX.clear();
       Object.assign(g.player,{x:720,y:790,facing:DIR,attackCd:0,skillCd:0,dashTime:0,charging:false,charge:1,energy:100,chainTimer:0,attackTime:0});g.camera=0;g.cameraY=140;g.cinematic=null;g.mods.spellCount=2;
       if('MOVE'==='primary')g.slash();if('MOVE'==='launcher')g.slash('launcher');if('MOVE'==='skill')g.castSpell();if('MOVE'==='ultimate')g.ultimate();
       const {resolveAttack,stepFields}=await import('./js/class-combat.js');for(const a of g.pendingAttacks)resolveAttack(g,a);g.pendingAttacks=[];
       if('MOVE'==='skill')stepFields(g,.01);
       r.render(0);while(g.stage.nativeVFX.pending)await new Promise(done=>setTimeout(done,20));
       g.stage.nativeVFX.update(.07);g.stage.pose(g.stage.playerRecord,g.player,.09);r.render(0);
       const rows=[...g.stage.nativeVFX.active].map(a=>({type:a.event.type||a.event.visual,x:a.event.x,dir:a.event.dir,turn:a.resource?.wrapper.rotation.z,mirror:a.resource?.wrapper.scale.x<0,key:a.spec.key}));
       return {rows,errors:g.stage.nativeVFX.status.errors,fields:g.combatFields.map(f=>({x:f.x,delay:f.delay})),projectiles:g.projectiles.map(s=>({vx:s.vx,vy:s.vy,visual:s.visual}))};
      """.replace('DIR',str(direction)).replace('MOVE',move))
      check(f'职业 {cls} 方向 {direction} {move}',not data['errors'],data)
      p.screenshot(path=str(OUT/f'class-{cls}-{direction}-{move}.png'))
   samples=run("""
    const s=g.stage,fx=s.nativeVFX,{nativeEffectFor}=await import('./js/native-vfx.js'),rows=[];
    g.mode='paused';g.effects=[];g.projectiles=[];g.enemies=[];g.camera=0;g.cameraY=0;r.render(0);fx.clear();
    for(const rec of s.records.values())rec.group.visible=false;s.playerRecord.group.visible=false;
    for(let cls=0;cls<5;cls++)for(const dir of [-1,1]){
     fx.clear();const event={type:'ultimate',x:720+dir*180,y:400,r:200,dir,life:2,maxLife:2};
     const spec=nativeEffectFor(event,{classId:cls,elementId:3});fx.emit(event,spec);
     while(fx.pending)await new Promise(done=>setTimeout(done,20));
     let peak=0,center=0,bounds=null,shot=null;
     for(let i=0;i<9;i++){
      // Keep this isolated from the ordinary event pump and use the authored window.
      const rec=[...fx.active][0];if(!rec)break;rec.age+=.025;const res=rec.resource;
      res.timeline.seek(spec.frame+(spec.endFrame-spec.frame)*i/8);fx.place(rec);s.renderer.render(s.scene,s.camera);
      const gl=s.renderer.getContext(),bytes=new Uint8Array(1440*810*4);gl.readPixels(0,0,1440,810,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
      let n=0,sum=0,lo=1440,hi=0;
      for(let k=3;k<bytes.length;k+=4)if(bytes[k]>35){const x=(k-3)/4%1440;n++;sum+=x;lo=Math.min(lo,x);hi=Math.max(hi,x);}
      if(n>peak){peak=n;center=sum/n;bounds=[lo,hi];shot=s.renderer.domElement.toDataURL();}
     }
     rows.push({cls,dir,pixels:peak,center,target:event.x,bounds,shot});
    }fx.clear();return rows;
   """)
   for row in samples:
    (OUT/f"native-{row['cls']}-{row['dir']}.png").write_bytes(base64.b64decode(row.pop('shot').split(',')[1]))
   check('五职业原作终结左右像素落点',all(x['pixels']>80 and abs(x['center']-x['target'])<95 for x in samples),samples)
   models=run("""
    g.effects=[];g.projectiles=[];g.combatFields=[];g.enemies=[];g.threats=[];g.cinematic=null;g.camera=0;g.cameraY=140;g.player.x=180;g.player.y=790;
    for(const [i,kind] of ['shell','hammer','fairy','rabbit'].entries())g.spawnEnemy(kind,520+i*220,790);
    r.render(0);for(let i=0;i<100&&g.enemies.some(e=>!g.stage.has(e));i++){await new Promise(done=>setTimeout(done,50));r.render(0);}
    return g.enemies.map(e=>({kind:e.kind,model:e.modelId,ready:g.stage.has(e)}));
   """)
   check('四种新敌人加载真实原作模型',all(x['ready'] for x in models),models)
   p.screenshot(path=str(OUT/'new-enemies.png'))
   roomdata=run("""
    const rows=[];
    for(const id of ['petal-conservatory','thorn-belfry','porcelain-workshop','choir-loft','tide-aqueduct','coral-reservoir','comet-walk','starglass-lab']){
     g.loadRoom(id);g.mode='paused';r.render(0);rows.push({id,enemies:g.enemies.length,doors:g.currentRoom.doors.length,ground:g.currentRoom.ground});
    }return rows;
   """)
   check('八个新房间与敌群可进入',len(roomdata)==8 and all(x['enemies']>=8 and x['doors']>=2 for x in roomdata),roomdata)
   for room in ['petal-conservatory','porcelain-workshop','tide-aqueduct','starglass-lab']:
    run(f"g.loadRoom('{room}');g.mode='paused';g.player.x=680;g.camera=150;g.cameraY=g.currentRoom.ground-650;g.ui.update(.2);r.render(0);")
    p.wait_for_timeout(500);run('r.render(0)');p.screenshot(path=str(OUT/(room+'.png')))
   run("g.exploration.visited=g.rooms.map(r=>r.id);g.mode='map';g.ui.map();g.ui.mapDistrict='all';g.ui.map();")
   p.screenshot(path=str(OUT/'expanded-map.png'))
   check('地图容纳 60 个房间',p.locator('.world-map .map-node').count()==60)
   # Real keyboard J / K / Q, after rendering tests that inject fixed states.
   run("g.loadRoom('petal-conservatory');g.enemies=[];g.ui.hideOverlay();g.player.x=650;g.player.energy=100;g.mode='playing';g.input.clear();")
   p.keyboard.down('j');p.wait_for_timeout(120);p.keyboard.up('j')
   check('真实 J 输入发射炼金瓶',run("return g.projectiles.some(s=>s.visual==='flask');"))
   p.keyboard.down('k');p.wait_for_timeout(1200);p.keyboard.up('k');p.wait_for_timeout(100)
   check('真实 K 蓄力释放',run("return !g.player.charging&&(g.projectiles.length>0||g.combatFields.length>0);"))
   run('g.player.energy=100');p.keyboard.press('q');p.wait_for_timeout(100)
   check('真实 Q 输入创建三段炼成',run("return g.player.energy<100&&g.combatFields.filter(f=>f.type==='reaction').length>=3;"))
   check('无页面异常与资源缺失',not report['errors'] and not report['http_failures'],report['errors']+report['http_failures'])
  finally:
   (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');b.close()
 # Contact sheet of actual native images, no gameplay data edits.
 sheet=Image.new('RGB',(1000,230*5),'#fff9f4');d=ImageDraw.Draw(sheet)
 for cls in range(5):
  for j,dir in enumerate([-1,1]):
   im=Image.open(OUT/f'native-{cls}-{dir}.png');cx=720+dir*180;im=im.crop((cx-260,140,cx+260,660));im.thumbnail((460,210))
   sheet.paste(im,(j*500+20,cls*230+20),im);d.text((j*500+8,cls*230+5),f'class {cls} / direction {dir}',fill='#665477')
 sheet.save(OUT/'native-directions.jpg')
if __name__=='__main__':main()
