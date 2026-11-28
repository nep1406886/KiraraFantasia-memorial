"""Real original models/effects, keyboard input, job rotations and HUD layouts."""
import json, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / '.codex-tmp/astra-class-rework'
PREFIX = '''async()=>{const {game:g,renderer:r,ui}=window.__ASTERISM__;
const {resolveAttack,stepFields}=await import('./js/class-combat.js');
const {plantStar}=await import('./js/class-state.js');
const advance=(seconds)=>{g.mode='playing';for(let i=0;i<seconds*60;i++)g.update(1/60);g.mode='paused';};
const render=async()=>{ui.update(.2);r.render(0);let n=0;while(g.stage.nativeVFX.pending&&n++<200)await new Promise(done=>setTimeout(done,20));g.stage.nativeVFX.update(.06);r.render(0);};
'''

def main():
    sys.stdout.reconfigure(encoding='utf-8')
    OUT.mkdir(parents=True, exist_ok=True)
    report = {'checks': [], 'errors': [], 'http_failures': [], 'effects': []}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge', headless=True, args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={'width': 1440, 'height': 900})
        page.on('pageerror', lambda e: report['errors'].append(str(e)))
        page.on('response', lambda r: report['http_failures'].append(r.url) if r.status >= 400 else None)
        def run(code): return page.evaluate(PREFIX + code + '}')
        def check(name, ok, detail=None):
            report['checks'].append({'name': name, 'ok': bool(ok), 'detail': detail})
            print(name, bool(ok), detail or '', flush=True)
            assert ok, name
        try:
            page.goto(os.environ.get('ASTRA_TEST_URL', 'http://127.0.0.1:8781/site/game/astra/'))
            page.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length===1281')
            for cls in range(5):
                run('''const c=ui.catalog.characters.find(c=>c.classId==='''+str(cls)+'''&&c.evolved);await g.start(c);
g.loadRoom('dawn-gate');g.mode='paused';g.input.clear();g.enemies=[];g.threats=[];g.effects=[];g.pickups=[];g.relics=[];
Object.assign(g.player,{x:600,invuln:0,energy:0});g.camera=0;g.cameraY=Math.min(g.currentRoom.height-810,g.currentRoom.ground-650);
for(const x of [750,900,1080]){const e=g.spawnEnemy('sprout',x,g.player.y);e.hp=e.maxHp=10000;e.cd=100;e.stun=100;}
ui.hideOverlay();await render();''')
                page.wait_for_timeout(350)
                # Actual DOM keyboard events feed the unchanged input system.
                page.keyboard.down('j')
                run('advance(2.1);await render();')
                page.keyboard.up('j')
                state = run('g.input.end();return {job:g.player.job,damage:g.stats.damage,hint:document.querySelector("#class-state").innerText};')
                check('职业 '+str(cls)+' J 实际输入与职业资源', state['damage'] > 0 and len(state['hint']) > 10, state)
                run('g.player.attackCd=0;g.player.attackTime=0;g.player.skillCd=0;g.player.invuln=0;g.player.facing=1;g.player.attackFacing=1;g.input.clear();')
                page.keyboard.down('k')
                run('advance(1.3);await render();')
                if cls == 3:
                    run('g.mode="playing";g.player.guardAge=.1;g.player.guardReady=true;g.hurt(20,g.player.x+100);g.mode="paused";await render();')
                page.keyboard.up('k')
                result = run('advance('+('.06' if cls == 3 else '.02')+');await render();return {pending:g.pendingAttacks.length,fields:g.combatFields.map(f=>f.type),shots:g.projectiles.length,job:g.player.job,errors:g.stage.nativeVFX.status.errors};')
                check('职业 '+str(cls)+' K 释放', not result['errors'] and result['pending']+result['shots']+len(result['fields']) > 0, result)
                run('advance(.38);await render();')
                page.screenshot(path=str(OUT/f'job-{cls}-skill.png'))
                if cls == 2:
                    run('g.player.skillCd=0;g.player.job.chimes=3;g.castSpell();advance(.14);await render();')
                    page.screenshot(path=str(OUT/'job-2-choir.png'))
                if cls == 4:
                    run('g.effects=[];g.pendingAttacks=[];g.projectiles=[];for(const e of g.enemies){e.reagents=7;e.reagentLife=7;}g.player.skillCd=0;g.castSpell();advance(.7);await render();')
                    page.screenshot(path=str(OUT/'job-4-reaction.png'))
                # Each new native scene must render visible pixels at its authored strike.
                visual = run('''const type=['petalCut','starCollapse','bloom','shieldSweep','reactionBloom']['''+str(cls)+'''];
g.effects=[];g.projectiles=[];g.stage.nativeVFX.clear();g.effect(type,850,g.player.y-65,150,'#edc5d5',.6,{dir:1});await render();
const status=g.stage.nativeVFX.status;return {type,ready:g.effects[0].nativeReady,status,keys:g.stage.nativeVFX.history.slice(-4)};''')
                report['effects'].append(visual)
                check('职业 '+str(cls)+' 原作职业特效载入', visual.get('ready') and not visual['status']['errors'], visual)
                page.screenshot(path=str(OUT/f'job-{cls}-native.png'))
                run('g.effects=[];g.projectiles=[];g.pendingAttacks=[];g.player.energy=100;g.ultimate();advance(.3);await render();')
                page.screenshot(path=str(OUT/f'job-{cls}-ultimate.png'))
                check('职业 '+str(cls)+' 原生特效池上限', run('return g.stage.nativeVFX.active.size<=20&&g.stage.nativeVFX.pending<=2;'))
            for width, height in [(1920,1080),(1280,720),(844,390),(390,844)]:
                page.set_viewport_size({'width': width, 'height': height})
                run('await render();')
                rect = page.locator('#class-state').evaluate('(e)=>({width:e.clientWidth,scroll:e.scrollWidth,rect:e.getBoundingClientRect().toJSON()})')
                check(f'职业提示布局 {width}×{height}', rect['scroll'] <= rect['width']+1, rect)
                page.screenshot(path=str(OUT/f'hud-{width}.png'))
            pixels = run('''const {nativeEffectFor}=await import('./js/native-vfx.js'),s=g.stage,fx=s.nativeVFX,rows=[];
for(const type of ['petalCut','shieldSweep','starFall','starCollapse','bloom','choirCross','reactionBloom'])for(const dir of [-1,1]){
 const spec=nativeEffectFor({type,r:130,dir,maxLife:.5},{classId:0,elementId:5}),resource=await fx.make(spec),scene=new s.THREE.Scene();
 scene.add(resource.wrapper);resource.wrapper.scale.setScalar(spec.size/resource.extent);resource.wrapper.scale.x*=spec.mirror?-1:1;resource.wrapper.rotation.z=spec.turn||0;resource.wrapper.position.set(720+dir*130,-405,20);
 resource.timeline.seek(spec.sampleFrame??spec.frame??12);resource.timeline.pause();resource.wrapper.updateMatrixWorld(true);s.renderer.render(scene,s.camera);
 const gl=s.renderer.getContext(),bytes=new Uint8Array(1440*810*4);gl.readPixels(0,0,1440,810,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
 let n=0,sx=0;for(let k=3;k<bytes.length;k+=4)if(bytes[k]>30){n++;sx+=(k-3)/4%1440;}
 rows.push({type,dir,pixels:n,center:n?sx/n:0});fx.destroy(resource);
}return rows;''')
            check('七类原生招式的有效像素与左右落点', all(s['pixels']>100 and (s['center']-720)*s['dir']>50 for s in pixels), pixels)
            # Touch events exercise the same release path on a coarse-pointer device.
            mobile = browser.new_context(viewport={'width':844,'height':390},has_touch=True,is_mobile=True)
            touch = mobile.new_page();touch.goto(os.environ.get('ASTRA_TEST_URL','http://127.0.0.1:8781/site/game/astra/'))
            touch.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length===1281')
            touch.evaluate(PREFIX+'''await g.start(ui.catalog.characters.find(c=>c.classId===2));g.mode='paused';g.enemies=[];g.player.attackCd=0;ui.hideOverlay();await render();}''')
            button=touch.locator('[data-input="spell"]')
            button.dispatch_event('pointerdown',{'pointerId':7,'pointerType':'touch','clientX':760,'clientY':315})
            touch.evaluate(PREFIX+'advance(1);await render();}')
            button.dispatch_event('pointerup',{'pointerId':7,'pointerType':'touch','clientX':760,'clientY':315})
            touch.evaluate(PREFIX+'advance(.1);await render();}')
            check('触屏按住与松开 K 展开花庭',touch.evaluate('window.__ASTERISM__.game.combatFields.some(f=>f.source==="prayer-skill")'))
            touch.screenshot(path=str(OUT/'touch-844.png'));mobile.close()
            check('浏览器无异常及资源缺失', not report['errors'] and not report['http_failures'], report['errors']+report['http_failures'])
        finally:
            (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
            browser.close()

if __name__ == '__main__':
    main()
