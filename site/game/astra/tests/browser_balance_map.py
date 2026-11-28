"""Real keyboard and responsive atlas regression, with isolated combat fixtures."""
import json, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / '.codex-tmp/astra-balance-map'

def main():
    sys.stdout.reconfigure(encoding='utf-8'); OUT.mkdir(parents=True, exist_ok=True)
    errors, checks = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={'width':1440,'height':900})
        page.on('pageerror', lambda error: errors.append(str(error)))
        def run(body):
            return page.evaluate('async()=>{const {game:g,ui,renderer:r}=__ASTERISM__;' + body + '}')
        def check(name, value):
            checks.append({'name':name,'ok':bool(value)}); print(name, bool(value), flush=True); assert value, name
        try:
            page.goto(os.environ.get('ASTRA_TEST_URL','http://127.0.0.1:8781/site/game/astra/index.html'))
            page.wait_for_function('window.__ASTERISM__?.ui.catalog.characters.length===1281')
            page.locator('[data-action="start"]').click()
            page.wait_for_function('__ASTERISM__.game.mode==="playing"')
            for cls in range(5):
                run(f"await g.start(ui.catalog.characters.find(c=>c.classId==={cls}));g.enemies=[];g.threats=[];g.player.invuln=999;g.currentRoom.hazards=[];g.roomClear=true;g.player.attackCd=0;")
                page.keyboard.down('k')
                page.wait_for_function('__ASTERISM__.game.player.charge===1')
                page.wait_for_function('document.querySelector(".skill-strip").textContent.includes("蓄满")')
                check('职业 '+str(cls)+' 蓄满提示与状态一致',page.locator('.skill-strip').inner_text().find('蓄满')>=0)
                page.keyboard.up('k')
                page.wait_for_function('__ASTERISM__.game.player.skillCd>0')
                run('g.pause();ui.hideOverlay();ui.update(.1);r.render(0);')
                check('职业 '+str(cls)+' 释放后显示冷却',page.locator('.skill-strip').inner_text().find('冷却')>=0)
                if cls in [2,3]: page.screenshot(path=str(OUT/f'class-{cls}-cooldown.png'))
                run('g.player.energy=100;g.player.charging=true;g.player.charge=.8;g.mode="playing";')
                page.keyboard.press('q')
                page.wait_for_function('__ASTERISM__.game.player.energy<100')
                check('职业 '+str(cls)+' 终结取消旧蓄力',run('return !g.player.charging&&g.player.charge===0;'))
            run("g.loadRoom('moss-gallery');g.enemies=[];g.threats=[];g.player.invuln=999;g.roomClear=true;g.exploration.visited=g.rooms.map(r=>r.id);const {surveyRoom}=await import('./js/atlas.js');surveyRoom(g.roomState,g.currentRoom,0,0,g.currentRoom.width,g.currentRoom.height);")
            page.keyboard.press('m'); page.wait_for_function('__ASTERISM__.game.mode==="map"')
            check('M 默认打开当前位置楼层',page.locator('.atlas-player').count()==1 and page.locator('.atlas-exit-card').count()>1)
            frozen=run('return g.stats.time;');page.wait_for_timeout(200);check('地图暂停战斗',run('return g.stats.time;')==frozen)
            for width,height in [(1440,900),(820,560),(390,844),(844,390)]:
                page.set_viewport_size({'width':width,'height':height})
                page.locator('[data-action="atlas-current"]').click()
                page.locator('.atlas-exit-card').last.click()
                check(f'{width}×{height} 出口双向高亮及画布定位',page.evaluate('''()=>{
                    const card=document.querySelector('.atlas-exit-card.selected'), marker=document.querySelector('.atlas-exit.selected'), paper=document.querySelector('.map-paper');
                    const a=marker.getBoundingClientRect(),b=paper.getBoundingClientRect();
                    return card.dataset.id===marker.dataset.id&&a.left>=b.left-1&&a.right<=b.right+1;
                }'''))
                check(f'{width}×{height} 面板与文字不挤压',page.evaluate('''()=>{
                    const panel=document.querySelector('.castle-map-panel'),text=document.querySelector('.atlas-exit-card small');
                    return panel.scrollWidth<=panel.clientWidth+2&&parseFloat(getComputedStyle(text).fontSize)>=12&&document.body.scrollWidth<=innerWidth+2;
                }'''))
                page.screenshot(path=str(OUT/f'map-{width}-{height}.png'))
            page.set_viewport_size({'width':1440,'height':900})
            world=page.locator('[data-action="atlas-view"][data-id="world"]');world.focus();page.keyboard.press('Enter')
            check('键盘确认切换地图视图',page.locator('.world-map').count()==1)
            page.locator('[data-action="atlas-district"][data-id="rose"]').click()
            check('分区保留六个内部区域与跨区入口',page.locator('.map-node:not(.boundary)').count()==6 and page.locator('.map-node.boundary').count()>0)
            page.screenshot(path=str(OUT/'district-route.png'))
            page.locator('.map-node[data-id="rose-entry"]').focus();page.keyboard.press('Space')
            check('键盘选房间切入楼层',page.locator('.local-map').count()==1)
            page.keyboard.press('Escape');page.wait_for_function('__ASTERISM__.game.mode==="playing"')
            check('关闭地图恢复战斗画幅',page.evaluate('()=>{const r=document.querySelector("#stage").getBoundingClientRect();return Math.abs(r.width/r.height-16/9)<.02;}'))
            check('无浏览器脚本异常',not errors)
        finally:
            (OUT/'report.json').write_text(json.dumps({'checks':checks,'errors':errors},ensure_ascii=False,indent=2),encoding='utf-8')
            browser.close()

if __name__=='__main__': main()
