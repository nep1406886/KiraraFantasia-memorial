"""Real desktop/mobile layout, input and rotation regression for the adventure."""
import functools
import json
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from serve import NoCacheHandler, Server

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '.codex-tmp/adaptive-review'
def main():
    OUT.mkdir(parents=True, exist_ok=True)
    server=Server(('127.0.0.1',0),functools.partial(NoCacheHandler,directory=str(ROOT)))
    worker=threading.Thread(target=server.serve_forever,daemon=True);worker.start()
    base='http://127.0.0.1:%d'%server.server_address[1]
    report={'checks':[],'errors':[]}
    def check(name,ok,detail=None):
        report['checks'].append({'name':name,'ok':bool(ok),'detail':detail})
        print(('PASS ' if ok else 'FAIL ')+name,flush=True)
        if not ok:raise AssertionError(name+': '+str(detail))
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader'])
            context=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
            page=context.new_page();page.on('pageerror',lambda e:report['errors'].append(str(e)))
            page.goto(base+'/site/game/etowaria-defense/index.html?review=1')
            page.locator('#start-campaign:enabled').tap(timeout=60000)
            page.locator('[data-action="prepare"]').tap();page.locator('[data-action="deck-start"]').tap()
            page.locator('[data-action="brief-close"]').tap(timeout=60000)
            page.wait_for_function('__defense.campaign.view?.ready',timeout=60000)
            page.locator('.campaign-battle .seed-card[data-card="U01"]').tap()
            point=page.evaluate('__defenseReview.cellPoint(1,1)');page.touchscreen.tap(point['x'],point['y'])
            page.locator('[data-action="confirm-placement"]').tap()
            page.wait_for_function("[...__defense.campaign.view.battle.units.values()].some(u=>u.type==='U01'&&u.row===1&&u.col===1)",timeout=60000)
            check('TD portrait touch selects a cell and confirms actual deployment',True)
            page.locator('[data-action="start"]').tap();page.evaluate('__defenseReview.campaignStep(.2)')
            page.set_viewport_size({'width':844,'height':390});page.wait_for_timeout(100)
            check('TD touch battle continues after rotation',page.evaluate("__defense.campaign.view.battle.phase==='running'&&!__defense.campaign.view.battle.pauses.size"))
            page.locator('[data-action="pause"]').tap();page.set_viewport_size({'width':390,'height':844});page.wait_for_timeout(100)
            check('TD rotation keeps manual pause intact',page.evaluate("__defense.campaign.view.battle.pauses.has('manual')"))
            page.screenshot(path=str(OUT/'td-touch-paused.png'));context.close()
            browser.close();check('no unhandled browser errors',not report['errors'],report['errors'])
    finally:
        (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
        server.shutdown();worker.join(timeout=5);server.server_close()

if __name__=='__main__':main()
