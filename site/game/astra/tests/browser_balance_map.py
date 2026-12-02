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
        browser = pw.chromium.launch(channel=os.environ.get('ASTRA_BROWSER_CHANNEL'), headless=True, args=['--enable-unsafe-swiftshader'])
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
            run("g.loadRoom('dawn-gate');g.enemies=[];g.threats=[];g.roomClear=true;g.player.invuln=999;g.player.x=1380;g.player.y=g.currentRoom.ground;g.camera=880;g.relics[0].collected=true;")
            page.keyboard.down('d')
            page.wait_for_function("__ASTERISM__.game.currentRoom.id==='moss-gallery'&&__ASTERISM__.game.player.x>160")
            page.keyboard.up('d');page.screenshot(path=str(OUT/'road-crossing.png'))
            check('持续方向输入进入苔光长廊',run('return g.exploration.rooms["dawn-gate"].relics[0]===true;'))
            page.keyboard.down('a');page.wait_for_function("__ASTERISM__.game.currentRoom.id==='dawn-gate'&&__ASTERISM__.game.player.x<1660");page.keyboard.up('a')
            check('沿接缝折返并恢复收集和敌人状态',run('return g.relics[0].collected&&g.enemies.length===0;'))
            page.keyboard.press('m');page.wait_for_function('__ASTERISM__.game.mode==="map"')
            check('直接打开全城图与本地未探入口',page.locator('.world-paper.fit .current').count()==1 and page.locator('.map-node:not(.visited)').count()>0)
            page.screenshot(path=str(OUT/'opening-map.png'))
            frozen=run('return g.stats.time;');page.wait_for_timeout(160);check('地图暂停战斗',run('return g.stats.time;')==frozen)
            run('g.exploration.visited=g.rooms.map(r=>r.id);ui.map();')
            for width,height in [(1440,900),(820,560),(390,844),(844,390)]:
                page.set_viewport_size({'width':width,'height':height})
                page.locator('[data-action="atlas-fit"]').click()
                check(f'{width}×{height} 全图一次可见', page.evaluate('''()=>{const p=document.querySelector('.world-paper');return p.scrollWidth<=p.clientWidth+2&&p.scrollHeight<=p.clientHeight+2;}'''))
                page.locator('[data-action="atlas-current"]').click()
                check(f'{width}×{height} 定位玩家',page.evaluate('''()=>{const n=document.querySelector('.map-node.current').getBoundingClientRect(), p=document.querySelector('.world-paper').getBoundingClientRect();return n.x>=p.x-1&&n.right<=p.right+1&&n.y>=p.y-1&&n.bottom<=p.bottom+1;}'''))
                page.screenshot(path=str(OUT/f'map-{width}-{height}.png'))
            page.set_viewport_size({'width':1440,'height':900})
            page.locator('.map-node[data-id="moss-gallery"]').focus();page.keyboard.press('Space')
            check('键盘选路口可查看通行方式', '向右走' in page.locator('.chart-place').inner_text())
            pencil=page.locator('[data-action="atlas-pencil"]');pencil.click()
            saved_mark='return JSON.parse(localStorage.getItem("astra.run.v1")).exploration.pencilMark ?? null;'
            mark=run(saved_mark)
            check('地图圈记存入原旅程',mark['roomId']=='dawn-gate' and mark['doorId'].endswith(':moss-gallery'))
            run('g.toTitle();');page.locator('[data-action="continue"]').click();page.wait_for_function('__ASTERISM__.game.mode==="playing"')
            page.keyboard.press('m');page.locator('.map-node[data-id="moss-gallery"]').click()
            check('续玩恢复圈记',pencil.get_attribute('aria-pressed')=='true');pencil.click()
            check('擦去后同步存档',run(saved_mark) is None)
            page.keyboard.press('Escape');page.wait_for_function('__ASTERISM__.game.mode==="playing"')
            check('关闭地图恢复战斗画幅',page.evaluate('()=>{const r=document.querySelector("#stage").getBoundingClientRect();return Math.abs(r.width/r.height-16/9)<.02;}'))
            page.keyboard.press('Escape')
            page.wait_for_function('__ASTERISM__.game.mode==="paused"')
            check('暂停后键盘焦点停在继续冒险', page.locator('[data-action="resume"]:focus').count() == 1)
            page.screenshot(path=str(OUT/'field-pause.png'))
            page.locator('.pause-guide summary').click()
            check('暂停时可翻看当前角色招式', page.locator('.pause-guide[open]').count() == 1)
            page.locator('[data-action="resume"]').click()
            page.wait_for_function('__ASTERISM__.game.mode==="playing"')
            check('无浏览器脚本异常',not errors)
        finally:
            (OUT/'report.json').write_text(json.dumps({'checks':checks,'errors':errors},ensure_ascii=False,indent=2),encoding='utf-8')
            browser.close()

if __name__=='__main__': main()
