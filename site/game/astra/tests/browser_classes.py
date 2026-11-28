"""Five class kits, authored strike orientation, and final landscape screenshots."""
import json,os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[4]
OUT=ROOT/'.tmp_kf/astra-class-tests'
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
   p.goto(os.environ.get('ASTRA_TEST_URL','http://127.0.0.1:8781/site/game/astra/index.html'));p.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length===1281')
   for cls in range(5):
    run("const c=ui.catalog.characters.find(c=>c.classId==="+str(cls)+"&&c.evolved);await g.start(c);g.mode='paused';g.enemies=[];g.effects=[];g.threats=[];g.player.x=600;g.camera=0;g.cameraY=Math.min(g.currentRoom.height-810,g.currentRoom.ground-660);g.ui.update(.2);g.ui.hideOverlay();r.render(0);")
    p.wait_for_timeout(400)
    result=run("""
      g.slash();const {resolveAttack}=await import('./js/class-combat.js');for(const a of g.pendingAttacks)resolveAttack(g,a);g.pendingAttacks=[];
      r.render(0);while(g.stage.nativeVFX.pending)await new Promise(done=>setTimeout(done,20));g.stage.nativeVFX.update(.035);g.stage.pose(g.stage.playerRecord,g.player,.11);r.render(0);
      return {class:g.player.character.className,projectiles:g.projectiles.map(s=>s.visual),effects:g.effects.map(e=>e.type),errors:g.stage.nativeVFX.status.errors,labels:document.querySelector('.skill-strip').innerText};
    """)
    p.screenshot(path=str(OUT/f'{cls}-primary.png'));check('职业普通攻击 '+str(cls),not result['errors'],result)
    skill=run("""
      g.effects=[];g.projectiles=[];g.stage.nativeVFX.clear();g.player.attackCd=0;g.player.skillCd=0;g.player.charge=1;g.castSpell();
      const {resolveAttack,stepFields}=await import('./js/class-combat.js');for(const a of g.pendingAttacks)resolveAttack(g,a);g.pendingAttacks=[];stepFields(g,.01);
      r.render(0);while(g.stage.nativeVFX.pending)await new Promise(done=>setTimeout(done,20));g.stage.nativeVFX.update(.04);g.stage.pose(g.stage.playerRecord,g.player,.16);r.render(0);
      return {fields:g.combatFields.map(f=>f.type),shots:g.projectiles.map(s=>s.visual),errors:g.stage.nativeVFX.status.errors};
    """)
    p.screenshot(path=str(OUT/f'{cls}-skill.png'));check('职业蓄力技能 '+str(cls),not skill['errors'],skill)
    ult=run("""
      g.effects=[];g.projectiles=[];g.combatFields=[];g.stage.nativeVFX.clear();g.player.energy=100;g.ultimate();
      const {resolveAttack}=await import('./js/class-combat.js');for(const a of g.pendingAttacks)resolveAttack(g,a);g.pendingAttacks=[];
      r.render(0);while(g.stage.nativeVFX.pending)await new Promise(done=>setTimeout(done,20));g.stage.nativeVFX.update(.08);r.render(0);
      return {fields:g.combatFields.length,shots:g.projectiles.length,errors:g.stage.nativeVFX.status.errors};
    """)
    p.screenshot(path=str(OUT/f'{cls}-ultimate.png'));check('职业终结 '+str(cls),not ult['errors'],ult)
   samples=run("""
     const s=g.stage,fx=s.nativeVFX,{nativeEffectFor}=await import('./js/native-vfx.js'),rows=[];
     g.camera=0;g.cameraY=0;g.effects=[];g.projectiles=[];g.combatFields=[];
     for(const rec of s.records.values())rec.group.visible=false;s.playerRecord.group.visible=false;
     for(const type of ['slash','thrust','alchemy','prayer'])for(const dir of [-1,1]){
       fx.clear();const event={type,x:720+dir*90,y:400,r:95,dir,life:5,maxLife:5};g.effects=[event];
       const spec=nativeEffectFor(event,g.player.character);fx.emit(event,spec);while(fx.pending)await new Promise(done=>setTimeout(done,20));
       let peak=0,sx=0,minX=1440,maxX=0;
       for(let i=0;i<8;i++){
         fx.update(.02);s.renderer.render(s.scene,s.camera);const gl=s.renderer.getContext(),bytes=new Uint8Array(1440*810*4);gl.readPixels(0,0,1440,810,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
         let n=0,sum=0,lo=1440,hi=0;for(let k=3;k<bytes.length;k+=4)if(bytes[k]>35){const x=(k-3)/4%1440;n++;sum+=x;lo=Math.min(lo,x);hi=Math.max(hi,x);}
         if(n>peak){peak=n;sx=sum/n;minX=lo;maxX=hi;}
       }
       rows.push({type,dir,pixels:peak,center:sx,minX,maxX,mirror:spec.mirror});
     }fx.clear();g.effects=[];return rows;
   """)
   check('近战与职业特效真实像素及左右落点',all(row['pixels']>60 and (row['center']-720)*row['dir']>25 for row in samples),samples)
   for room in ['dawn-gate','ivory-atrium','undercroft','star-observatory']:
    run("g.loadRoom('"+room+"');g.mode='paused';g.player.x=550;g.camera=0;g.cameraY=Math.min(g.currentRoom.height-810,g.currentRoom.ground-650);g.ui.update(.2);r.render(0);")
    p.wait_for_timeout(700);run('r.render(0)');p.screenshot(path=str(OUT/(room+'.png')))
   check('所有职业无未处理异常与资源缺失',not report['errors'] and not report['http_failures'],report['errors']+report['http_failures'])
  finally:
   (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');b.close()
if __name__=='__main__':main()
