"""Paired original costumes, exact battle identity and GPU contact coverage."""
import json
import functools
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from serve import Server, NoCacheHandler

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '.codex-tmp/forms-review'

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    server = Server(('127.0.0.1', 0), functools.partial(NoCacheHandler, directory=str(ROOT)))
    worker = threading.Thread(target=server.serve_forever, daemon=True)
    worker.start()
    base = 'http://127.0.0.1:'+str(server.server_address[1])
    report={'checks':[], 'errors':[], 'failed':[]}
    def check(name, ok, data=None):
        report['checks'].append({'name':name,'ok':bool(ok),'data':data})
        print(('PASS ' if ok else 'FAIL ')+name,flush=True)
        if not ok: raise AssertionError(name+': '+str(data))
    def watch(page):
        page.on('pageerror',lambda e:report['errors'].append(str(e)))
        page.on('console',lambda m:report['errors'].append(m.text) if m.type=='error' else None)
        page.on('response',lambda r:report['failed'].append(str(r.status)+' '+r.url) if r.status>=400 else None)
    def shot(page,name):
        page.evaluate('async()=>{await document.fonts.ready;await Promise.all([...document.images].filter(i=>{const r=i.getBoundingClientRect();return r.width&&r.height&&r.top<innerHeight&&r.bottom>0;}).map(i=>i.decode().catch(()=>{})));}')
        page.screenshot(path=str(OUT/(name+'.png')))
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader'])
            ctx=browser.new_context(viewport={'width':1440,'height':900})
            page=ctx.new_page();watch(page)
            page.goto(base+'/site/game/etowaria-defense/index.html?review=1')
            page.locator('#start-campaign:enabled').click(timeout=60000)
            page.locator('[data-action="prepare"]').click()
            counts=page.evaluate("""()=>{const c=__defense.campaign;return {
                all:c.catalogue.units.length,featured:[...document.querySelectorAll('.deck-card:not([hidden])')].filter(n=>n.dataset.card.startsWith('U')).length,
                before:JSON.stringify(c.deckChoice),id:c.unit('U01').cardId};}""")
            check('default roster contains 155 five-stars and two seasonal exceptions',counts['featured']==157,counts)
            page.locator('.deck-options summary').click()
            page.get_by_label('按卡牌星级筛选').select_option('all')
            check('legacy four-star collection remains available',page.locator('.deck-card:not([hidden])[data-card^="U"]').count()==167)
            page.get_by_label('按卡牌星级筛选').select_option('five')
            check('five-star filter is exact',page.locator('.deck-card:not([hidden])[data-card^="U"]').count()==155)
            page.locator('.deck-options-panel > button').click()
            page.evaluate("__defense.campaign.deckFocus='U01';__defense.campaign.showCardForms()")
            page.locator('.card-form-controls [data-form="evolved"]').click()
            check('locked evolution is a preview and cannot equip a new model',page.evaluate("__defense.campaign.unit('U01').appearance==='base'") and page.locator('[data-action="evolve-card"]').is_disabled())
            page.get_by_role('button',name='确认形态').click()
            # Reward fixture uses the real settlement reducer, not an evolved flag.
            page.evaluate("""async()=>{const c=__defense.campaign,{Battle}=await import('/site/game/etowaria-defense/sim/battle.js'),
                {LEVELS}=await import('/site/game/etowaria-defense/data/campaign.js');
                for(let n=0;n<3;n++){const b=new Battle(LEVELS[0],{deck:['U01']});b.phase='won';c.save.finish('form-reward-'+n,b);}
                c.showCardForms();}""")
            page.locator('[data-action="evolve-card"]').click()
            check('earned materials unlock permanent evolution through its real button',page.evaluate("__defense.campaign.save.evolutionQuote('U01').evolved&&__defense.campaign.save.evolutionQuote('U01').owned===0"))
            committed=page.evaluate('__defense.campaign.save.export()')
            page.locator('.evolution-result .evolution-skip').click()
            check('skipping evolution animation cannot spend or reward twice',page.evaluate('__defense.campaign.save.export()')==committed)
            for width,height in [(320,568),(390,844),(568,320),(1440,900)]:
                page.set_viewport_size({'width':width,'height':height})
                result=page.locator('.evolution-result')
                check('TD evolution result fits '+str(width)+'x'+str(height),result.evaluate('e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().left>=0&&e.getBoundingClientRect().right<=innerWidth'))
                check('TD evolution confirmation is visible '+str(width),page.locator('.evolution-result .ad-button').evaluate('e=>e.getBoundingClientRect().bottom<=innerHeight'))
                shot(page,'td-evolution-result-'+str(width))
            page.locator('.evolution-result .ad-button').click()
            page.get_by_role('button',name='确认形态').click()
            browser.close()
        check('no browser or shader errors',not report['errors'],report['errors'])
        check('all requested assets exist',not report['failed'],report['failed'])
    finally:
        server.shutdown();worker.join(timeout=5);server.server_close()
        (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')

if __name__=='__main__':main()
