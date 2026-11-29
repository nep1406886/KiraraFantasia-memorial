"""Native terrain, responsive map controls and pause ownership in a real browser."""
import json
import os
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / '.codex-tmp/defense-terrain'
URL = os.environ.get('DEFENSE_TEST_URL', 'http://127.0.0.1:8781/site/game/etowaria-defense/?review=1')


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    report = {'checks': [], 'errors': [], 'missing': [], 'scenes': []}
    def check(name, ok, detail=None):
        report['checks'].append({'name': name, 'ok': bool(ok), 'detail': detail})
        print(('PASS ' if ok else 'FAIL ') + name, flush=True)
        assert ok, (name, detail)
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True, args=['--enable-unsafe-swiftshader'])
            page = browser.new_page(viewport={'width': 1440, 'height': 900})
            page.on('pageerror', lambda error: report['errors'].append(str(error)))
            page.on('response', lambda response: report['missing'].append(response.url) if response.status >= 400 else None)
            page.goto(URL)
            page.locator('#start-campaign:enabled').wait_for(timeout=60000)
            check('标题页章节与关卡计数已更新', '06' in page.locator('.watch-facts').inner_text() and '38' in page.locator('.watch-facts').inner_text())
            page.locator('#start-campaign').click()
            page.wait_for_function('() => !!window.__defense?.campaign')
            page.evaluate('''async () => {
                const {LEVELS}=await import('./data/campaign.js?v=20261129-2');
                const c=__defense.campaign;c.save.progress.completed=LEVELS.map(l=>l.id);c.levelId='6-2';c.renderMap();
            }''')
            check('第六章与三十八关进度', '38' in page.locator('.journey-progress').inner_text() and page.get_by_role('button', name='第六章', exact=True).is_visible())
            for width, height in [(1440, 900), (390, 844), (360, 640)]:
                page.set_viewport_size({'width': width, 'height': height})
                page.locator('.terrain-map').scroll_into_view_if_needed()
                check(f'地图预览不横向溢出 {width}', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
                page.locator('.terrain-legend button[data-terrain="shoal"]').click()
                check(f'浅滩图例可点击 {width}', '30%' in page.locator('.terrain-detail').inner_text())
                page.screenshot(path=str(OUT / f'preview-{width}.png'))
            page.set_viewport_size({'width': 1440, 'height': 900})
            for level_id in ['6-1', '6-2', '6-3', '6-4', '6-5', '6-6']:
                scene = page.evaluate('''async id => {
                    const c=__defense.campaign;
                    const {LEVELS}=await import('./data/campaign.js?v=20261129-2');
                    const level=LEVELS.find(l=>l.id===id);c.save.deck=[...level.recommended];
                    await c.startLevel(id,{fresh:true});c.closeDialog('brief-dialog','brief');
                    const v=c.view;
                    if(!v?.ready)return {error:c.get('error-text').textContent};
                    const placements=[['F01',Math.floor(level.rows/2),0],['U12',Math.floor(level.rows/2),5],['U04',Math.floor(level.rows/2),1]];
                    const deployed=[];
                    for(const [type,row,col] of placements){v.select(type);deployed.push(await v.deployCell(row,col));}
                    v.cancelPlacement();v.stage.render();
                    return {id,ready:v.ready,rows:level.rows,cols:level.cols,deployed,
                        terrain:v.terrainView.group.children.filter(m=>m.isInstancedMesh).length,
                        calls:v.stage.renderer.info.render.calls};
                }''', level_id)
                report['scenes'].append(scene)
                check(f'{level_id} 原作场景和地形正常加载', scene.get('ready') and scene['terrain'] <= 9 and all(r['ok'] for r in scene['deployed']), scene)
                page.screenshot(path=str(OUT / f'{level_id}-desktop.png'))
                page.locator('[data-action="terrain"]').click()
                check(f'{level_id} 查看地图持有暂停', page.evaluate('__defense.campaign.view.battle.pauses.has("terrain")'))
                page.keyboard.press('Escape')
                check(f'{level_id} Esc 释放地图暂停', page.evaluate('!__defense.campaign.view.battle.pauses.has("terrain")'))
                if level_id in ['6-2', '6-3', '6-6']:
                    for width, height in [(390, 844), (844, 390)]:
                        page.set_viewport_size({'width': width, 'height': height})
                        page.wait_for_timeout(150)
                        bounds=page.locator('.battle-viewport').bounding_box()
                        check(f'{level_id} 战场尺寸 {width}', bounds['width'] > 200 and bounds['height'] > 120 and bounds['x'] + bounds['width'] <= width+1, bounds)
                        page.locator('[data-action="terrain"]').click()
                        page.wait_for_function('() => getComputedStyle(document.querySelector("[data-role=terrain-dialog]")).opacity === "1"')
                        box=page.locator('[data-role="terrain-dialog"]').bounding_box()
                        check(f'{level_id} 地图弹窗完整 {width}', box['x'] >= 0 and box['x']+box['width'] <= width+1, box)
                        page.screenshot(path=str(OUT / f'{level_id}-map-{width}.png'))
                        page.locator('[data-action="terrain-close"]').click()
                    page.set_viewport_size({'width': 1440, 'height': 900})
                if level_id == '6-3':
                    page.locator('[data-action="start"]').click()
                    for _ in range(25):
                        page.evaluate('__defenseReview.campaignStep(1)')
                    phase=page.evaluate('''() => {const v=__defense.campaign.view;return {time:v.battle.time,phase:v.battle.snapshot().terrain.phase,
                        material:v.terrainView.phase,fx:v.stage.effects.history.some(e=>e.name==='ef_btl_buff_ring'),
                        label:document.querySelector('[data-role="terrain-status"]').textContent}}''')
                    check('星灯模拟、实景与倒计时同步', phase['phase'] == 1 and phase['material'] == 1 and '月灯' in phase['label'], phase)
                    page.locator('[data-action="pause"]').click()
                    page.evaluate('__defense.campaign.openTerrain()')
                    page.keyboard.press('Escape')
                    check('关闭地图不解除手动暂停', page.evaluate('__defense.campaign.view.battle.pauses.has("manual") && !__defense.campaign.view.battle.pauses.has("terrain")'))
            # Replay legal-budget player actions into the rendered final stage,
            # including the actual scheduled queen and her summoning attack.
            actions = json.loads(subprocess.check_output(['node', '--input-type=module', '-e',
                "import {LEVELS} from './site/game/etowaria-defense/data/campaign.js';import {playWithBudget} from './site/game/etowaria-defense/tests/budget-driver.mjs';console.log(JSON.stringify(playWithBudget(LEVELS.at(-1)).history));"], cwd=ROOT, text=True))
            page.evaluate('''async actions => {
                const c=__defense.campaign;await c.startLevel('6-6',{fresh:true});c.closeDialog('brief-dialog','brief');
                window.terrainReplay={actions,index:0,seenQueen:false,seenSummon:false};
            }''', actions)
            for _ in range(80):
                replay=page.evaluate('''async () => {
                    const v=__defense.campaign.view,b=v.battle,r=window.terrainReplay;
                    v.collectAll();
                    let deployed=0;
                    while(r.index<r.actions.length&&r.actions[r.index].time<=b.time+.03){
                        const a=r.actions[r.index++];v.select(a.type);const result=await v.deployCell(a.row,a.col);
                        if(!result.ok)throw new Error(`Replay ${a.type} at ${b.time}: ${result.reason}`);deployed++;
                    }
                    v.cancelPlacement();b.collectAll();v.consumeEvents();
                    if(b.phase==='setup')v.start();
                    const target=Math.min(172,b.time+4,r.actions[r.index]?.time??172);
                    v.reviewStep(Math.max(0,target-b.time));
                    r.seenQueen ||= [...b.enemies.values()].some(e=>e.type==='E39'&&v.models.has(e.id));
                    r.seenSummon ||= [...b.enemies.values()].some(e=>e.type==='E38'&&e.summoned&&v.models.has(e.id));
                    return {time:b.time,queen:r.seenQueen,summon:r.seenSummon,phase:b.phase,pauses:[...b.pauses],deployed};
                }''')
                if replay['time'] >= 172 - .05:
                    break
                page.wait_for_timeout(30)
            check('终章真实预算战斗遇到女王与召唤护卫', replay['queen'] and replay['summon'] and replay['time'] >= 171, replay)
            page.screenshot(path=str(OUT / '6-6-boss-combat.png'))
            check('浏览器无未捕获异常', not report['errors'], report['errors'])
            check('原作模型和纹理无缺失请求', not report['missing'], report['missing'])
            browser.close()
    finally:
        (OUT / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')


if __name__ == '__main__':
    main()
