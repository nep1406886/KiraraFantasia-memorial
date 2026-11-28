"""Knight front guard: real input, mirrored native pixels, follow, pool and fallback."""
import base64,json,os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[4]
OUT=ROOT/'.tmp_kf/astra-guard-tests'

def main():
    sys.stdout.reconfigure(encoding='utf-8');OUT.mkdir(parents=True,exist_ok=True)
    report={'checks':[],'errors':[],'http_failures':[]}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,args=['--enable-unsafe-swiftshader'])
        p=browser.new_page(viewport={'width':1440,'height':900})
        p.on('pageerror',lambda e:report['errors'].append(str(e)))
        p.on('response',lambda r:report['http_failures'].append(r.url) if r.status>=400 else None)
        def run(code):return p.evaluate('async()=>{const {game:g,renderer:r,ui}=window.__ASTERISM__;'+code+'}')
        def check(name,ok,detail=None):
            report['checks'].append({'name':name,'ok':bool(ok),'detail':detail});print(name,ok,detail or '',flush=True);assert ok,name
        def pixels():
            return run('''
              const s=g.stage,fx=s.nativeVFX;while(fx.pending)await new Promise(done=>setTimeout(done,20));
              const visible=[];s.scene.children.forEach(n=>{if(n.visible){visible.push(n);n.visible=false;}});
              const rec=[...fx.active].find(a=>a.event.type==='guard'&&a.event.phase==='hold');
              rec.resource.wrapper.visible=true;s.renderer.render(s.scene,s.camera);
              const gl=s.renderer.getContext(),bytes=new Uint8Array(1440*810*4),px=g.player.x-g.camera;
              gl.readPixels(0,0,1440,810,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
              let n=0,sum=0,front=0,min=1440,max=0;
              for(let k=3;k<bytes.length;k+=4)if(bytes[k]>45){const x=(k-3)/4%1440;n++;sum+=x;min=Math.min(min,x);max=Math.max(max,x);if((x-px)*g.player.facing>0)front++;}
              const image=s.renderer.domElement.toDataURL();visible.forEach(n=>n.visible=true);r.render(0);
              return {pixels:n,offset:sum/n-px,front:front/n,min,max,player:px,dir:g.player.facing,image};
            ''')
        try:
            p.goto(os.environ.get('ASTRA_TEST_URL','http://127.0.0.1:8781/site/game/astra/index.html'))
            p.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length===1281')
            run('''await g.start(ui.catalog.characters.find(c=>c.classId===3&&c.evolved));
              g.enemies=[];g.roomClear=true;g.effects=[];g.projectiles=[];
              g.player.x=720;g.player.y=g.currentRoom.ground;g.player.invuln=0;
            ''')
            p.keyboard.down('k');p.wait_for_function('window.__ASTERISM__.game.player.charge>.8')
            run("g.mode='paused';r.render(0)")
            right=pixels();(OUT/'native-right.png').write_bytes(base64.b64decode(right.pop('image').split(',')[1]))
            check('真实 K 蓄力时原作盾面位于右前方',right['pixels']>300 and right['offset']>25 and right['front']>.95,right)
            stance=run("const rec=g.stage.playerRecord;return {state:rec.state,clip:rec.actor.action,time:rec.guardPoseTime};")
            check('蓄力保持原作准备姿势',stance['state']=='guard' and stance['clip']=='attack' and abs(stance['time']-.18)<.001,stance)
            p.screenshot(path=str(OUT/'right-hold.png'))
            run("g.mode='playing'");p.keyboard.down('a');p.wait_for_timeout(120)
            run("g.mode='paused';r.render(0)");p.keyboard.up('a')
            left=pixels();(OUT/'native-left.png').write_bytes(base64.b64decode(left.pop('image').split(',')[1]))
            check('蓄力转身后盾面位于左前方',left['pixels']>300 and left['offset']<-25 and left['front']>.95,left)
            check('左右镜像的盾面落点对称',abs(right['offset']+left['offset'])<4,{'right':right['offset'],'left':left['offset']})
            p.screenshot(path=str(OUT/'left-hold.png'))
            run("g.player.facing=1;g.fxStep(.01);r.render(0)")
            again=pixels();again.pop('image')
            check('同一缓存实例反向复用不残留镜像',again['offset']>25 and abs(again['offset']-right['offset'])<4,again)
            stable=run('''const fx=g.stage.nativeVFX,rec=[...fx.active].find(a=>a.event.phase==='hold'),resource=rec.resource;
              const count=fx.history.length;for(let i=0;i<180;i++){g.fxStep(1/60);fx.update(1/60);}
              const before=rec.age;fx.update(0);
              return {same:rec.resource===resource,events:g.effects.filter(e=>e.type==='guard').length,spawned:fx.history.length-count,paused:rec.age===before};''')
            check('长按复用单实例且暂停不推进时间轴',stable['same'] and stable['events']==1 and stable['spawned']==0 and stable['paused'],stable)
            run("g.mode='playing'");p.keyboard.up('k');p.wait_for_timeout(55);run("g.mode='paused';r.render(0)")
            rush=run('''const f=g.effects.find(f=>f.type==='guard'&&f.phase==='rush');return {exists:!!f,held:g.effects.some(f=>f.type==='guard'&&f.phase==='hold'),offset:f?.x-g.player.x,dir:g.player.facing};''')
            check('真实松开 K 后护盾随冲锋移动',rush['exists'] and not rush['held'] and abs(rush['offset']-rush['dir']*48)<1,rush)
            p.screenshot(path=str(OUT/'rush.png'))
            for direction in [-1,1]:
                block=run('''g.effects=[];g.stage.nativeVFX.clear();g.mode='playing';Object.assign(g.player,{charging:true,charge:1,invuln:0,shield:0,facing:'''+str(direction)+'''});
                  const hp=g.player.hp;g.hurt(20,g.player.x+g.player.facing*100);g.fxStep(.01);g.mode='paused';r.render(0);g.stage.nativeVFX.update(.06);r.render(0);
                  return {damage:hp-g.player.hp,dir:g.effects.find(f=>f.phase==='block')?.dir};''')
                check('正面格挡命中反馈 '+str(direction),abs(block['damage']-7.6)<.001 and block['dir']==direction,block)
                p.screenshot(path=str(OUT/('block-left.png' if direction<0 else 'block-right.png')))
            rear=run('''g.effects=[];g.stage.nativeVFX.clear();g.mode='playing';g.player.invuln=0;const hp=g.player.hp;
              g.hurt(20,g.player.x-g.player.facing*100);g.fxStep(.01);g.mode='paused';r.render(0);
              return {damage:hp-g.player.hp,guards:g.effects.filter(f=>f.type==='guard').length,charging:g.player.charging};''')
            check('背面受击不出现正面格挡反馈',abs(rear['damage']-20)<.001 and not rear['guards'] and not rear['charging'],rear)
            room=run("g.player.charging=true;g.fxStep(.01);r.render(0);g.loadRoom('moss-gallery');g.mode='paused';r.render(0);return [...g.stage.nativeVFX.active].filter(a=>a.event.type==='guard').length")
            check('切房后清理旧护盾',room==0,room)
            run("g.enemies=[];g.effects=[];g.player.charging=true;g.player.charge=1;g.fxStep(.01);r.render(0)")
            run("while(g.stage.nativeVFX.pending)await new Promise(done=>setTimeout(done,20));g.stage.renderer.forceContextLoss()")
            p.wait_for_timeout(80)
            fallback=run('''r.render(0);const f=g.effects.find(e=>e.type==='guard'),old=r.ctx;
              const canvas=document.createElement('canvas');canvas.width=1440;canvas.height=1600;r.ctx=canvas.getContext('2d');r.fx(f);
              const bytes=r.ctx.getImageData(0,0,1440,1600).data;let n=0,front=0;
              for(let k=3;k<bytes.length;k+=4)if(bytes[k]>45){n++;if((((k-3)/4%1440)-g.player.x)*f.dir>0)front++;}
              r.ctx=old;return {native:r.nativeAvailable,pixels:n,front:front/n};''')
            check('显卡失效后正面护盾仍可见',not fallback['native'] and fallback['pixels']>300 and fallback['front']>.95,fallback)
            p.screenshot(path=str(OUT/'fallback.png'))
            check('无页面异常或资源缺失',not report['errors'] and not report['http_failures'],report['errors']+report['http_failures'])
        finally:
            (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');browser.close()

if __name__=='__main__':main()
