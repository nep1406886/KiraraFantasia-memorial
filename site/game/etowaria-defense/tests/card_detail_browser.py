"""Full card art, compact numeric cards, responsive details and failure recovery."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / '.codex-tmp/defense-cards'
URL = os.environ.get('DEFENSE_TEST_URL', 'http://127.0.0.1:8781/site/game/etowaria-defense/?review=1')


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    report = {'checks': [], 'errors': []}

    def check(name, ok):
        report['checks'].append({'name': name, 'ok': bool(ok)})
        print(('PASS ' if ok else 'FAIL ') + name, flush=True)
        assert ok, name

    def artwork(page):
        page.wait_for_function('() => {const n=document.querySelector(".card-form-art");return n?.complete&&n.naturalWidth>=512&&!n.hidden}')

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader'])
            page = browser.new_page(viewport={'width':1440,'height':900})
            page.on('pageerror', lambda error: report['errors'].append(str(error)))
            page.goto(URL); page.locator('#start-endless:enabled').click(timeout=60000)
            page.locator('.deck-card').first.wait_for()
            original = page.evaluate('__defense.campaign.loadout.state.deck')
            check('every catalogue tile has a numeric action summary',page.locator('.loadout-stat').evaluate_all('ns=>ns.length===36&&ns.every(n=>/\\d/.test(n.textContent))'))
            # Browse to the formerly missing final card through the actual search control.
            page.get_by_role('searchbox', name='搜索布阵卡牌').fill('47021000')
            page.locator('.loadout-inspect').first.click(); artwork(page)
            check('previously missing base art resolves to its exact card ID', '/card/47021000.webp' in page.locator('.card-form-art').get_attribute('src'))
            page.locator('.card-form-controls [data-form="evolved"]').click(); artwork(page)
            check('evolved preview uses its own full artwork', '/card/47021001.webp' in page.locator('.card-form-art').get_attribute('src'))
            page.locator('.card-form-controls [data-form="base"]').click(); artwork(page)
            check('base preview restores without changing the party',page.evaluate('__defense.campaign.loadout.state.deck')==original)
            page.locator('.card-detail-footer button').click()
            for width,height in [(1440,900),(1024,768),(820,1180),(390,844),(320,568),(844,390),(568,320)]:
                page.set_viewport_size({'width':width,'height':height})
                page.evaluate('() => __defense.campaign.showCardForms("U39")'); artwork(page)
                page.wait_for_function('() => getComputedStyle(document.querySelector(".card-form-dialog")).opacity === "1"')
                fits=page.locator('.card-form-dialog').evaluate('n=>{const b=n.querySelector(".card-detail-body"),r=n.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&b.scrollWidth<=b.clientWidth+1}')
                check(f'details fit without horizontal clipping {width}x{height}',fits)
                check(f'numbers and real attack pattern remain visible in the detail content {width}x{height}', '连发2次' in page.locator('.card-detail-effects').inner_text() and '2.5倍' in page.locator('.card-detail-effects').inner_text() and '易伤' not in page.locator('.card-detail-effects').inner_text())
                check(f'character identity and tradeoffs are present {width}x{height}',len(page.locator('.card-detail-profile').inner_text())>10 and bool(page.locator('.card-detail-tradeoff').inner_text()))
                page.screenshot(path=str(OUT/f'details-{width}x{height}.png'))
                page.locator('.card-detail-body').evaluate('n=>n.scrollTop=n.scrollHeight')
                check(f'close remains reachable after scrolling {width}x{height}',page.locator('.card-detail-footer button').evaluate('n=>{const r=n.getBoundingClientRect();return r.bottom<=innerHeight&&n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}'))
                page.locator('.card-detail-footer button').click()
            page.set_viewport_size({'width':390,'height':844})
            route='**/card/47021000.webp'
            page.route(route,lambda request: request.abort())
            page.evaluate('() => __defense.campaign.showCardForms("U47021000")')
            page.locator('.card-art-retry').wait_for(state='visible')
            check('failed full art exposes a retry without substituting a portrait',page.locator('.card-form-art').is_hidden() and '暂时未能载入' in page.locator('.card-art-status').inner_text() and '/icon/' not in page.locator('.card-form-art').get_attribute('src'))
            page.unroute(route); page.locator('.card-art-retry').click(); artwork(page)
            check('retry recovers the full artwork',page.locator('.card-art-status').is_hidden())
            page.locator('.card-detail-footer button').click()
            page.evaluate('() => __defense.campaign.showCardForms("F01")')
            page.wait_for_function('() => document.querySelector(".card-form-art")?.naturalWidth>0')
            check('facility details explain production timing numerically','20秒' in page.locator('.card-detail-effects').inner_text() and '22应援' in page.locator('.card-detail-effects').inner_text())
            check('no script errors',not report['errors'])
            browser.close()
    finally:
        (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')


if __name__ == '__main__':
    main()
