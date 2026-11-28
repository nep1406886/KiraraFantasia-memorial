"""Original assets and storybook pass: actual browser pixels and lifecycle QA."""
import json, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[4]
OUT=ROOT/'.tmp_kf/astra-garden-tests'
URL=os.environ.get('ASTRA_TEST_URL','http://127.0.0.1:8781/site/game/astra/index.html')

def main():
    sys.stdout.reconfigure(encoding='utf-8');OUT.mkdir(parents=True,exist_ok=True)
    report={'checks':[], 'errors':[], 'http_failures':[]}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,args=['--enable-unsafe-swiftshader'])
        page=browser.new_page(viewport={'width':1440,'height':900})
        page.on('pageerror',lambda e:report['errors'].append(str(e)))
        page.on('response',lambda r:report['http_failures'].append(r.url) if r.status>=400 else None)
        def run(code): return page.evaluate('async()=>{const {game:g,renderer:r,ui}=window.__ASTERISM__;'+code+'}')
        def check(name,ok=True,detail=None):
            report['checks'].append({'name':name,'ok':bool(ok),'detail':detail});print(name,ok,detail or '',flush=True)
            assert ok,name
        def shot(name):page.screenshot(path=str(OUT/(name+'.png')))
        try:
            page.goto(URL,wait_until='domcontentloaded')
            page.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length===1281')
            page.wait_for_timeout(700);shot('01-title')
            page.locator('[data-action="start"]').click()
            page.wait_for_function('window.__ASTERISM__.game.mode==="playing"&&window.__ASTERISM__.game.stage.status.playerReady',timeout=120000)
            run("g.mode='paused';g.ui.hideOverlay();g.enemies=[];g.threats=[];g.player.x=520;g.camera=0;g.cameraY=90;r.render(0);")
            page.wait_for_timeout(2500);run('r.render(0)');shot('02-garden')
            status=run('return g.stage.nativeVFX.status;');check('原作特效预热无异常',not status['errors'],status)
            for typ in ['slash','cast','resonance','ultimate','enemySlash']:
                run("g.stage.nativeVFX.clear();g.effects=[];g.projectiles=[];g.effect('"+typ+"',720,g.player.y-70,130,'#f8c2dd',2,{dir:1});r.render(0);")
                page.wait_for_function('window.__ASTERISM__.game.effects[0].nativeReady',timeout=20000)
                run('g.stage.nativeVFX.update('+('.10' if typ=='ultimate' else '.08')+');r.render(0);');shot('03-'+typ)
                pixels=run("const s=g.stage,gl=s.renderer.getContext();s.playerRecord.group.visible=false;for(const rec of s.records.values())rec.group.visible=false;s.renderer.render(s.scene,s.camera);const b=new Uint8Array(1440*810*4);gl.readPixels(0,0,1440,810,gl.RGBA,gl.UNSIGNED_BYTE,b);let n=0,minX=1440,maxX=0,minY=810,maxY=0;for(let i=0;i<b.length;i+=4)if(b[i+3]>30){const x=(i/4)%1440,y=Math.floor(i/4/1440);n++;minX=Math.min(x,minX);maxX=Math.max(x,maxX);minY=Math.min(y,minY);maxY=Math.max(y,maxY);}return {pixels:n,minX,maxX,minY,maxY};")
                check('原作特效可见 '+typ,pixels['pixels']>60,pixels)
            for room in ['moss-gallery','ivory-atrium','undercroft','eclipse-throne']:
                run("g.loadRoom('"+room+"');g.mode='paused';g.player.x=540;g.camera=120;g.cameraY=Math.min(g.currentRoom.height-810,g.currentRoom.ground-640);g.ui.update(0);r.render(0);")
                page.wait_for_timeout(2500);run('r.render(0)');shot('04-'+room)
            # Sample every job and every element; validate real animation pixels.
            coverage=run("""
              const s=g.stage,fx=s.nativeVFX,original=g.player.character,T=s.THREE,rows=[];
              g.effects=[];g.projectiles=[];g.camera=0;g.cameraY=0;
              for(let i=0;i<6;i++){
                g.player.character={...original,classId:i%5,elementId:i};fx.clear();await fx.prepare(g.player.character);
                for(const type of ['slash','ultimate','projectile']){
                  fx.clear();g.effects=[];g.projectiles=[];
                  const event=type==='projectile'?{x:720,y:400,vx:500,vy:0,r:14,life:10,friendly:true}: {type,x:720,y:400,r:100,life:10,maxLife:10};
                  if(type==='projectile')g.projectiles.push(event);else g.effects.push(event);
                  fx.update(0);while(fx.pending)await new Promise(r=>setTimeout(r,20));
                  const gl=s.renderer.getContext(),bytes=new Uint8Array(1440*810*4);let peak=0,paintedFrames=0,maxDrift=0;
                  for(const rec of s.records.values())rec.group.visible=false;s.playerRecord.group.visible=false;
                  for(let frame=0;frame<18;frame++){
                    fx.update(.025);s.renderer.render(s.scene,s.camera);gl.readPixels(0,0,1440,810,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
                    let n=0,sx=0,sy=0;for(let k=3;k<bytes.length;k+=4)if(bytes[k]>30){n++;sx+=(k-3)/4%1440;sy+=810-Math.floor((k-3)/4/1440);}
                    peak=Math.max(peak,n);if(n>30){paintedFrames++;if(type==='projectile')maxDrift=Math.max(maxDrift,Math.hypot(sx/n-720,sy/n-400));}
                  }
                  rows.push({classId:i%5,elementId:i,type,peak,paintedFrames,maxDrift});
                }
              }
              g.player.character=original;fx.clear();return rows;
            """)
            check('五职业六属性原作特效抽样',all(row['peak']>60 for row in coverage),coverage)
            check('魔法弹贴合实际弹道',all(row['maxDrift']<60 for row in coverage if row['type']=='projectile'))
            reuse=run("""
              const s=g.stage,fx=s.nativeVFX,rows=[];g.camera=0;g.cameraY=0;
              await fx.prepare(g.player.character);let previous;
              for(let pass=0;pass<3;pass++){
                fx.clear();g.effects=[];g.projectiles=[];
                const e={x:500+pass*120,y:400,vx:pass%2?-500:500,vy:0,r:14,life:10,friendly:true};
                g.projectiles.push(e);fx.update(0);while(fx.pending)await new Promise(resolve=>setTimeout(resolve,20));
                const record=[...fx.active][0],gl=s.renderer.getContext(),bytes=new Uint8Array(1440*810*4);
                for(const rec of s.records.values())rec.group.visible=false;s.playerRecord.group.visible=false;
                let maxDrift=0,paintedFrames=0;
                for(let frame=0;frame<12;frame++){
                  e.x+=e.vx*.025;fx.update(.025);s.renderer.render(s.scene,s.camera);gl.readPixels(0,0,1440,810,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
                  let n=0,sx=0,sy=0;for(let k=3;k<bytes.length;k+=4)if(bytes[k]>30){n++;sx+=(k-3)/4%1440;sy+=810-Math.floor((k-3)/4/1440);}
                  if(n>30){paintedFrames++;maxDrift=Math.max(maxDrift,Math.hypot(sx/n-e.x,sy/n-e.y));}
                }
                rows.push({reused:pass===0||previous===record.resource,paintedFrames,maxDrift});previous=record.resource;
              }
              fx.clear();g.projectiles=[];return rows;
            """)
            check('缓存弹体重复播放与反向移动仍贴合弹道',all(row['reused'] and row['paintedFrames']==12 and row['maxDrift']<8 for row in reuse),reuse)
            run("g.loadRoom('moss-gallery');g.mode='playing';g.player.x=1080;g.player.y=g.currentRoom.ground;g.player.invuln=100;g.stage.nativeVFX.clear();")
            timing=page.evaluate("""async()=>{const {game:g}=window.__ASTERISM__,d=[];let last=performance.now(),n=0;await new Promise(resolve=>{function frame(t){if(n%12===0)g.effect('hit',g.player.x+90,g.player.y-60,50,'#fff',.3);d.push(t-last);last=t;if(++n<181)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame);});const a=d.slice(30).sort((a,b)=>a-b);return {medianMs:a[Math.floor(a.length*.5)],p95Ms:a[Math.floor(a.length*.95)],effects:g.stage.nativeVFX.status};}""")
            shot('06-live-combat');check('战斗与原作特效压力运行',not timing['effects']['errors'],timing)
            run("g.loadRoom('dawn-gate');g.mode='paused';r.render(0);")
            page.wait_for_timeout(100);check('切房后原作特效不残留',run('return g.stage.nativeVFX.active.size===0;'))
            page.set_viewport_size({'width':844,'height':390});run('r.resize();r.render(0);ui.pause();');shot('05-mobile')
            check('手机暂停面板可完整滚动',run("const p=document.querySelector('.panel');return p.clientHeight>0&&p.scrollHeight>=p.clientHeight;"))
            page.set_viewport_size({'width':1440,'height':900})
            run("g.mode='paused';g.ui.hideOverlay();g.enemies=[];g.effects=[];g.projectiles=[];g.camera=0;g.cameraY=0;g.stage.nativeVFX.clear();r.resize();g.stage.renderer.forceContextLoss();")
            page.wait_for_function('window.__ASTERISM__.game.stage.contextLost')
            fallback=run("""
              g.effect('hit',650,450,80,'#f8c2dd',1);g.effects[0].nativeReady=true;
              g.projectiles=[{x:750,y:450,vx:500,vy:0,r:18,life:1,friendly:true,color:'#e1c2fa',nativeReady:true}];
              const snapshot=()=>{const canvas=document.createElement('canvas');canvas.width=r.canvas.width;canvas.height=r.canvas.height;const c=canvas.getContext('2d');c.drawImage(r.canvas,0,0);c.drawImage(r.overlay,0,0);return canvas.toDataURL();};
              r.render(0);const inherited=snapshot();
              g.effects[0].nativeReady=false;g.projectiles[0].nativeReady=false;r.render(0);const fallback=snapshot();
              g.effects=[];g.projectiles=[];r.render(0);const empty=snapshot();
              return {matchesFallback:inherited===fallback,visible:fallback!==empty,nativeAvailable:r.nativeAvailable};
            """)
            check('显卡上下文失效后已加载的特效与弹体有平面回退',fallback['matchesFallback'] and fallback['visible'] and not fallback['nativeAvailable'],fallback)
            check('浏览器无脚本异常',not report['errors'],report['errors'])
            check('素材无加载失败',not report['http_failures'],report['http_failures'])
        finally:
            (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
            browser.close()

if __name__=='__main__':main()
