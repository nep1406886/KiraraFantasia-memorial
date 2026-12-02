"""Model visibility and recovery, including asynchronous arrivals while paused."""
import base64
import json
import os
import sys
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / '.tmp_kf/astra-model-tests'


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    OUT.mkdir(parents=True, exist_ok=True)
    report = {'checks': [], 'errors': [], 'http_failures': []}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.environ.get('ASTRA_BROWSER'),headless=True, args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={'width': 1440, 'height': 900})
        page.set_default_timeout(60000)
        page.on('pageerror', lambda error: report['errors'].append(str(error)))
        page.on('response', lambda response: report['http_failures'].append(response.url) if response.status >= 400 else None)

        def run(code):
            return page.evaluate('async()=>{const {game:g,renderer:r,ui}=window.__ASTERISM__;' + code + '}')

        def check(name, ok, detail=None):
            report['checks'].append({'name': name, 'ok': bool(ok), 'detail': detail})
            print(name, ok, detail or '', flush=True)
            assert ok, name

        def wait_models():
            page.wait_for_function('window.__ASTERISM__.game.enemies.every(e=>window.__ASTERISM__.game.stage.has(e))')

        try:
            page.goto(os.environ.get('ASTRA_TEST_URL', 'http://127.0.0.1:8781/site/game/astra/index.html'))
            page.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length===1281')
            resource_id = run('return ui.catalog.characters.find(c=>c.classId===0&&c.evolved).resourceId')
            transfer = {'calls': 0}

            def fail_first_transfer(route):
                transfer['calls'] += 1
                if transfer['calls'] == 1:
                    route.abort('failed')
                else:
                    route.continue_()

            page.route('**/model_pl_' + str(resource_id) + '/model.glb.gz*', fail_first_transfer)
            weapon_transfer = {'calls': 0}

            def fail_first_weapon(route):
                weapon_transfer['calls'] += 1
                if weapon_transfer['calls'] == 1:
                    route.abort('failed')
                else:
                    route.continue_()

            page.route('**/wpn_1000/model.glb.gz*', fail_first_weapon)
            run("await g.start(ui.catalog.characters.find(c=>c.classId===0&&c.evolved),false,null,null,{restoring:true});g.mode='paused';ui.hideOverlay();")
            wait_models()
            check('角色模型首次下载中断后自动恢复', transfer['calls'] == 2 and run('return g.stage.has(g.player)&&!g.stage.status.error'), transfer)
            check('默认武器下载失败不会悄悄留下空手角色', weapon_transfer['calls'] == 2 and run('return g.stage.playerRecord.actor.weaponParts.length>0'), weapon_transfer)
            kinds = run("const data=await import('./js/enemy-data.js');return [...Object.keys(data.ENEMY_TYPES),...Object.keys(data.BOSS_TYPES)]")
            tiles = []
            for offset in range(0, len(kinds), 10):
                group = kinds[offset:offset + 10]
                run("""
                    g.enemies=[];g.effects=[];g.projectiles=[];g.threats=[];g.camera=0;g.cameraY=0;g.shake=0;g.impactZoom=0;
                    Object.assign(g.player,{x:85,y:740});const data=await import('./js/enemy-data.js');
                    GROUP.forEach((kind,i)=>{const e=data.BOSS_TYPES[kind]?g.spawnBoss(kind):g.spawnEnemy(kind,0,0);e.x=190+i%5*255;e.y=340+Math.floor(i/5)*330;});
                    g.effects=[];r.render(0);
                """.replace('GROUP', json.dumps(group)))
                # No manual render while waiting: the main loop must consume invalidation.
                wait_models()
                visible = run("return g.enemies.map(e=>{const rec=g.stage.records.get(e);return {kind:e.kind,ready:g.stage.has(e),visible:rec.group.visible,x:rec.group.position.x,y:rec.group.position.y,expectedX:e.x-g.camera,expectedY:-e.y+g.cameraY}})")
                check('暂停后异步到达的整组模型正确定位 ' + str(offset // 10 + 1),
                      all(row['visible'] and row['x'] == row['expectedX'] and row['y'] == row['expectedY'] for row in visible), visible)
                page.screenshot(path=str(OUT / ('dense-' + str(offset // 10 + 1) + '.png')))
                for kind in group:
                    result = run("""
                        const e=g.enemies.find(e=>e.kind==='KIND'),rec=g.stage.records.get(e);
                        const visibility=g.stage.scene.children.map(node=>[node,node.visible]);
                        for(const [node]of visibility)if(node.isGroup)node.visible=false;
                        rec.group.visible=true;g.stage.nativeVFX.clear();
                        g.stage.renderer.render(g.stage.scene,g.stage.camera);
                        const png=g.stage.renderer.domElement.toDataURL();
                        for(const [node,visible]of visibility)node.visible=visible;
                        r.render(0);return {png,x:e.x,y:e.y};
                    """.replace('KIND', kind))
                    path = OUT / (kind + '.png')
                    path.write_bytes(base64.b64decode(result['png'].split(',')[1]))
                    im = Image.open(path).convert('RGBA')
                    alpha = im.getchannel('A')
                    bbox = alpha.getbbox()
                    pixels = sum(alpha.histogram()[32:])
                    check(kind + ' 原作模型实际绘出像素', bbox is not None and pixels > 300, {'pixels': pixels, 'bbox': bbox})
                    tiles.append((kind, im.crop(bbox)))
            atlas = Image.new('RGB', (5 * 240, 4 * 220), '#f7edf3')
            draw = ImageDraw.Draw(atlas)
            for i, (kind, tile) in enumerate(tiles):
                tile.thumbnail((210, 185))
                x, y = i % 5 * 240, i // 5 * 220
                atlas.paste(tile, (x + (240 - tile.width) // 2, y + 28), tile)
                draw.text((x + 12, y + 8), kind, fill='#664859')
            atlas.save(OUT / 'all-enemy-models.jpg')

            run("""
                g.enemies=[];g.effects=[];g.camera=0;g.cameraY=0;g.player.x=500;g.player.y=700;
                for(let i=0;i<9;i++)g.spawnEnemy('sprout',450+i*70,1800);
                g.visibleEnemy=g.spawnEnemy('rabbit',900,700);r.render(0);
            """)
            page.wait_for_function('window.__ASTERISM__.game.stage.has(window.__ASTERISM__.game.visibleEnemy)')
            vertical = run("return {active:g.stage.records.size,visible:g.stage.has(g.visibleEnemy),offscreen:g.enemies.filter(e=>e!==g.visibleEnemy&&g.stage.desired.has(e)).length}")
            check('楼下九只敌人不会抢占屏内模型', vertical['active'] == 1 and vertical['visible'] and vertical['offscreen'] == 0, vertical)
            run("g.cameraY=1200;g.player.y=1800;r.render(0)")
            page.wait_for_function('window.__ASTERISM__.game.enemies.filter(e=>e!==window.__ASTERISM__.game.visibleEnemy).every(e=>window.__ASTERISM__.game.stage.has(e))')
            same = run("const records=[...g.stage.records.values()];return {count:records.length,roots:new Set(records.map(rec=>rec.root)).size,visible:records.every(rec=>rec.group.visible)}")
            check('同种九只敌人使用独立可见模型', same['count'] == same['roots'] == 9 and same['visible'], same)

            run("""
                g.enemies=[];r.render(0);for(const rec of g.stage.cache.values())g.stage.destroyRecord(rec);g.stage.cache.clear();
                g.camera=0;g.cameraY=0;g.player.y=700;g.originalEnemyLoad=g.stage.loadEnemy.bind(g.stage);g.retryCalls=0;
                g.stage.loadEnemy=(e,id)=>{g.retryCalls++;return g.retryCalls===1?Promise.reject(Error('injected temporary failure')):g.originalEnemyLoad(e,id)};
                g.retryEnemy=g.spawnEnemy('rabbit',900,700);g.effects=[];r.render(0);
            """)
            wait_models()
            retry = run("return {calls:g.retryCalls,visible:g.stage.records.get(g.retryEnemy).group.visible,error:g.stage.status.error}")
            check('暂停时临时失败自动重试并显示', retry['calls'] == 2 and retry['visible'] and not retry['error'], retry)
            run('g.stage.loadEnemy=g.originalEnemyLoad;')

            run("""
                g.enemies=[];r.render(0);for(const rec of g.stage.cache.values())g.stage.destroyRecord(rec);g.stage.cache.clear();
                g.stage.loadEnemy=async(e,id)=>{await new Promise(resolve=>g.finishOldLoad=resolve);return g.originalEnemyLoad(e,id)};
                g.staleEnemy=g.spawnEnemy('hammer',900,700);r.render(0);
                g.loadRoom('moss-gallery');g.mode='paused';g.enemies=[];g.effects=[];ui.hideOverlay();r.render(0);
                g.stage.loadEnemy=g.originalEnemyLoad;g.finishOldLoad();
            """)
            page.wait_for_function('window.__ASTERISM__.game.stage.loading===0')
            stale = run("return {mounted:g.stage.records.has(g.staleEnemy),cached:[...g.stage.cache.values()].every(rec=>!rec.group.visible)}")
            check('切房后迟到模型保持隐藏', not stale['mounted'] and stale['cached'], stale)

            run("g.camera=0;g.cameraY=0;g.player.x=500;g.player.y=700;g.spawnEnemy('hammer',900,700);g.effects=[];r.render(0)")
            wait_models()
            before = run("return {time:g.stats.time,roomTime:g.roomTime,x:g.player.x,hp:g.player.hp,enemyTimer:g.enemies[0].timer,anim:g.stage.playerRecord.actor.mixer.time}")
            run('g.contextLossExtension=g.stage.renderer.getContext().getExtension("WEBGL_lose_context");g.contextLossExtension.loseContext()')
            page.wait_for_function('window.__ASTERISM__.game.stage.contextLost&&window.__ASTERISM__.renderer.modelLayer.hidden')
            check('显卡上下文丢失自动切换后备画面', run('return !g.stage.has(g.player)'))
            run('g.contextLossExtension.restoreContext()')
            page.wait_for_function('!window.__ASTERISM__.game.stage.contextLost&&!window.__ASTERISM__.renderer.modelLayer.hidden')
            restored = run("const c=document.createElement('canvas');c.width=1440;c.height=810;const ctx=c.getContext('2d');ctx.drawImage(g.stage.renderer.domElement,0,0);const pixels=ctx.getImageData(0,0,1440,810).data;let count=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i]>32)count++;return {ready:g.stage.has(g.player)&&g.enemies.every(e=>g.stage.has(e)),pixels:count}")
            check('显卡恢复后暂停画面自动重绘模型', restored['ready'] and restored['pixels'] > 300, restored)
            after = run("return {time:g.stats.time,roomTime:g.roomTime,x:g.player.x,hp:g.player.hp,enemyTimer:g.enemies[0].timer,anim:g.stage.playerRecord.actor.mixer.time}")
            check('加载与显卡恢复不推进暂停战斗和动画', before == after, {'before': before, 'after': after})
            page.set_viewport_size({'width': 844, 'height': 390})
            page.wait_for_timeout(200)
            sizes = run("return [r.canvas,r.modelLayer,r.overlay].map(c=>{const box=c.getBoundingClientRect();return [box.x,box.y,box.width,box.height]})")
            check('暂停中缩放后三层自动重绘且对齐', all(row == sizes[0] for row in sizes), sizes)
            page.screenshot(path=str(OUT / 'restored-mobile.png'))
            page.set_viewport_size({'width': 1440, 'height': 900})
            for cls in range(5):
                result = run("""
                    const character=ui.catalog.characters.find(c=>c.classId===CLASS&&c.evolved);
                    const {compatibleWeapons}=await import('./js/catalog.js');
                    const weapon=compatibleWeapons(character,ui.catalog.weapons).find(w=>w.dedicated);
                    await g.start(character,false,weapon,null,{restoring:true});g.mode='paused';g.enemies=[];g.effects=[];g.threats=[];g.projectiles=[];
                    g.camera=0;g.cameraY=0;g.player.x=720;g.player.y=650;ui.hideOverlay();r.render(0);
                    const rec=g.stage.playerRecord;
                    const c=document.createElement('canvas');c.width=1440;c.height=810;const ctx=c.getContext('2d');
                    ctx.drawImage(g.stage.renderer.domElement,0,0);const pixels=ctx.getImageData(0,0,1440,810).data;
                    let count=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i]>32)count++;
                    return {id:character.id,class:character.className,ready:g.stage.has(g.player),identity:rec.characterId===character.id,pixels:count,weapons:rec.actor.weaponParts.length,error:g.stage.status.error};
                """.replace('CLASS', str(cls)))
                check('切换职业模型与专武 ' + str(cls), result['ready'] and result['identity'] and result['pixels'] > 300 and result['weapons'] > 0 and not result['error'], result)
                page.screenshot(path=str(OUT / ('class-' + str(cls) + '.png')))
            check('无未处理异常或资源缺失', not report['errors'] and not report['http_failures'])
        finally:
            (OUT / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
            browser.close()


if __name__ == '__main__':
    main()
