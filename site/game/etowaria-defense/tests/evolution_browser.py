"""Real model evolution, interrupted preparation, transaction rollback and responsive UI."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / '.codex-tmp/defense-evolution'
URL = os.environ.get('DEFENSE_TEST_URL', 'http://127.0.0.1:8781/site/game/etowaria-defense/?review=1')


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    report = {'checks': [], 'errors': []}

    def check(name, ok):
        report['checks'].append({'name': name, 'ok': bool(ok)})
        print(('PASS ' if ok else 'FAIL ') + name, flush=True)
        assert ok, name

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader'])
            page = browser.new_page(viewport={'width':1440, 'height':900})
            page.on('pageerror', lambda error: report['errors'].append(str(error)))
            page.goto(URL); page.locator('#start-endless:enabled').click(timeout=60000)
            page.locator('.deck-card').first.wait_for()
            page.evaluate("() => {const l=__defense.campaign.loadout;l.mutate(()=>l.state.use(['F01','U01','U12','U10000000','U40','U15','G02','G04']),'');}")
            page.locator('[data-action="deck-start"]').click()
            page.locator('[data-action="brief-close"]').click(timeout=60000)
            setup = page.evaluate('''async () => {
                window.c=__defense.campaign;window.v=c.view;window.b=v.battle;
                window.Native=(await import('./render/native-model.js?v=20261129-6')).NativeModel;
                window.originalPlayer=Native.player;
                b.resource=5000;const results=[];
                for(const [id,row,col] of [['U01',0,1],['U01',1,1],['U12',2,2],['U10000000',3,1],['U40',4,1]]){
                    b.readyAt.delete(id);v.selected=id;results.push(await v.deployCell(row,col));
                }
                v.selected='G02';results.push(await v.deployCell(0,1));
                for(const spawn of b.spawns)spawn.at+=1000;
                return results;
            }''')
            check('deploy real models, duplicate cards and an original weapon', all(row['ok'] for row in setup))
            page.locator('[data-action="start"]').click()
            page.evaluate("() => c.openEvolution('U01')")
            check('unready growth explains field time without crashing on single-form cards', '驻场' in page.locator('.run-evolution-status').inner_text() and page.locator('[data-action="evolve-run"]').is_disabled())
            page.locator('.run-evolution-header button').click()
            page.evaluate('() => __defenseReview.campaignStep(21)')

            # Preserve nontrivial unit state and check all viewports before committing.
            page.evaluate('''() => {
                b.resource=5000;window.before={};
                for(const u of b.units.values()){
                    u.hp=Math.floor(u.maxHp*.6);u.nextAction=b.time+3;u.attacks=2;
                    before[u.id]={...u,model:v.models.get(u.id)};
                }
                c.openEvolution('U01');
            }''')
            page.wait_for_function('() => [...document.querySelectorAll(".run-evolution-art img")].every(n=>n.complete&&n.naturalWidth>=512)')
            check('growth compares full original base and evolved artwork', page.locator('.run-evolution-art img').evaluate_all('ns=>ns[0].src.endsWith("/card/16002000.webp")&&ns[1].src.endsWith("/card/16002001.webp")'))
            check('growth displays actual health and damage numbers', page.locator('.run-evolution-stats strong').count() >= 2)
            for width, height in [(1440,900),(1024,768),(390,844),(320,568),(844,390),(568,320)]:
                page.set_viewport_size({'width':width,'height':height})
                page.wait_for_function('() => getComputedStyle(document.querySelector(".run-evolution")).opacity==="1"')
                check(f'dialog fits {width}x{height}', page.locator('.run-evolution').evaluate('n=>{const r=n.getBoundingClientRect(),c=n.querySelector(".run-evolution-content");return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&c.scrollWidth<=c.clientWidth+1}'))
                page.locator('.run-evolution-content').evaluate('n=>n.scrollTop=n.scrollHeight')
                check(f'cancel and confirm stay visible after scrolling {width}x{height}', page.locator('.run-evolution').evaluate('n=>[n.querySelector("header button"),n.querySelector("footer button")].every(b=>{const r=b.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})'))
                page.locator('.run-evolution-content').evaluate('n=>n.scrollTop=0')
                page.screenshot(path=str(OUT/f'evolution-{width}x{height}.png'))
            page.set_viewport_size({'width':1440,'height':900})

            # Fail after mounting the second replacement: both original models must survive.
            page.evaluate('''() => {
                window.originalAdd=v.addModel;let count=0;
                v.addModel=function(...args){originalAdd.apply(this,args);if(++count===2)throw new Error('Injected mount failure')};
                window.money=b.resource;
            }''')
            page.locator('[data-action="evolve-run"]').click()
            page.wait_for_function('() => document.querySelector(".run-evolution-status").textContent.includes("准备失败")')
            check('partial scene mount failure rolls back every model and payment', page.evaluate('''() => b.resource===money&&!b.evolved.has('U01')&&!v.loading&&[...b.units.values()].filter(u=>u.type==='U01').every(u=>v.models.get(u.id)===before[u.id].model&&!before[u.id].model.disposed)&&v.stage.players.length===b.units.size'''))
            page.evaluate('''async () => {
                v.addModel=originalAdd;
                window.staleModel=await originalPlayer(v.stage.assets,v.unitData('U01'));
                Native.player=(...args)=>args[1].id==='U01'&&args[1].appearance==='base'
                    ?new Promise(resolve=>{window.releaseWarm=()=>resolve(staleModel)}):originalPlayer(...args);
                for(const model of v.unitPools.get('U01')||[]){model.dispose();v.allModels.delete(model)}
                v.unitPools.set('U01',[]);v.warming.delete('U01');v.warm('U01');window.oldWarm=v.warming.get('U01');
            }''')
            page.locator('[data-action="evolve-run"]').click()
            page.locator('.run-evolution').wait_for(state='detached', timeout=60000)
            check('retry replaces both copies and keeps health ratio, weapon and skill timing', page.evaluate('''() => [...b.units.values()].filter(u=>u.type==='U01').every(u=>{
                const old=before[u.id],m=v.models.get(u.id);
                return u.evolved&&u.hp===Math.floor(u.maxHp*old.hp/old.maxHp)&&u.gear===old.gear&&u.nextAction===old.nextAction&&u.attacks===old.attacks&&m.unit.resourceId===160004&&m.unit.appearance==='evolved'&&old.model.disposed&&(!u.gear||m.actor.weaponResourceIds.includes(1108));
            })'''))
            check('bank art and campaign state agree with the evolved battlefield', page.evaluate("() => c.battleEvolution.has('U01')&&c.unit('U01').icon.endsWith('/16002001.webp')&&!!document.querySelector('.seed-card img[src$=\"/16002001.webp\"]')&&b.pauses.size===0"))
            page.evaluate('async () => {releaseWarm();await oldWarm;Native.player=originalPlayer}')
            check('a late old-form warmup neither blocks growth nor pollutes the evolved pool', page.evaluate("() => staleModel.disposed&&(v.unitPools.get('U01')||[]).every(m=>m.unit.appearance==='evolved')"))
            page.evaluate('''async () => {b.readyAt.delete('U01');v.selected='U01';window.later=await v.deployCell(0,3)}''')
            check('later deployment inherits the evolved model and combat stats', page.evaluate("() => later.ok&&b.units.get(later.id).evolved&&v.models.get(later.id).unit.resourceId===160004"))

            # Single-form cards strengthen in place, without another model request.
            page.evaluate("() => {Native.player=()=>{throw new Error('Single-form must not rebuild')};c.openEvolution('U10000000')}")
            check('three-star card explicitly strengthens without invented artwork', '强化' in page.locator('[data-action="evolve-run"]').inner_text() and page.locator('.run-evolution-art figure:visible').count() == 1 and '保留' in page.locator('.run-evolution-appearance').inner_text())
            page.locator('[data-action="evolve-run"]').click(); page.locator('.run-evolution').wait_for(state='detached')
            check('single-form growth retains the original model and increases health', page.evaluate("() => {const u=[...b.units.values()].find(u=>u.type==='U10000000');return u.evolved&&v.models.get(u.id)===before[u.id].model&&u.maxHp>before[u.id].maxHp&&c.battleEvolution.has(u.type)&&b.pauses.size===0}"))
            page.evaluate('() => {Native.player=originalPlayer}')

            # Simulate a hung model download, cancel through the visible control, then release it late.
            page.evaluate('''() => {
                window.lateDisposed=0;window.money=b.resource;
                Native.player=()=>new Promise(resolve=>{window.releaseLate=()=>resolve({dispose(){lateDisposed++}})});
                c.openEvolution('U12');
            }''')
            page.locator('[data-action="evolve-run"]').click()
            page.wait_for_function('() => !!window.releaseLate')
            check('loading keeps a visible enabled cancel action', page.locator('.run-evolution-header button').is_enabled() and '取消' in page.locator('.run-evolution-header button').inner_text())
            page.locator('.run-evolution-header button').click()
            page.wait_for_function('() => !v.loading&&b.pauses.size===0')
            check('cancel resumes battle immediately and keeps funds', page.evaluate("() => b.resource===money&&!b.evolved.has('U12')"))
            page.evaluate('() => releaseLate()'); page.wait_for_function('() => lateDisposed===1')
            check('late model is disposed and cannot replace the old form', page.evaluate("() => [...b.units.values()].filter(u=>u.type==='U12').every(u=>v.models.get(u.id)===before[u.id].model)"))

            # A bounded timeout leaves the dialog retryable; Escape cancels another attempt.
            page.evaluate('''() => {
                Native.player=()=>new Promise(()=>{});window.originalEvolve=v.evolve;
                v.evolve=function(id,options){return originalEvolve.call(this,id,{...options,timeoutMs:30})};c.openEvolution('U12');
            }''')
            page.locator('[data-action="evolve-run"]').click()
            page.wait_for_function('() => document.querySelector(".run-evolution-status").textContent.includes("时间过长")')
            check('timeout does not charge and leaves retry enabled', page.evaluate("() => b.resource===money&&!v.loading&&!b.evolved.has('U12')") and page.locator('[data-action="evolve-run"]').is_enabled())
            page.evaluate('() => {v.evolve=originalEvolve}')
            page.locator('[data-action="evolve-run"]').click(); page.keyboard.press('Escape')
            page.wait_for_function('() => !v.loading&&b.pauses.size===0')
            check('Escape cancels an active preparation', page.locator('.run-evolution').count() == 0)
            page.evaluate("() => {Native.player=originalPlayer;c.openEvolution('U12')}")
            page.locator('[data-action="evolve-run"]').click(); page.locator('.run-evolution').wait_for(state='detached',timeout=60000)
            check('fresh attempt succeeds after cancel and timeout', page.evaluate("() => c.battleEvolution.has('U12')&&[...v.models.values()].some(m=>m.unit.id==='U12'&&m.unit.resourceId===180004)&&b.pauses.size===0"))

            # A failed cosmetic effect after payment must still synchronize the bank.
            page.evaluate("() => {window.originalEmit=v.emit;v.emit=()=>{throw new Error('Injected celebration failure')};c.openEvolution('U40')}")
            page.locator('[data-action="evolve-run"]').click(); page.locator('.run-evolution').wait_for(state='detached',timeout=60000)
            check('cosmetic failure cannot misreport committed growth or block the battle', page.evaluate("() => b.evolved.has('U40')&&c.battleEvolution.has('U40')&&c.unit('U40').appearance==='evolved'&&[...v.models.values()].some(m=>m.unit.id==='U40'&&m.unit.resourceId===220302)&&b.pauses.size===0"))
            page.evaluate('() => {v.emit=originalEmit;__defenseReview.campaignStep(.5)}')
            page.screenshot(path=str(OUT/'evolved-battle.png'))
            route='**/card/10002000.webp'
            page.route(route,lambda request:request.abort())
            page.evaluate("() => c.openEvolution('U15')")
            page.locator('.run-evolution-art-retry:visible').wait_for()
            check('failed card artwork has an explicit retry', page.locator('.run-evolution-art figure').first.locator('img').is_hidden())
            page.unroute(route);page.locator('.run-evolution-art-retry:visible').click()
            page.wait_for_function('() => {const n=document.querySelector(".run-evolution-art img");return n.complete&&n.naturalWidth>=512&&!n.hidden}')
            check('art retry restores the full original card', page.locator('.run-evolution-art-retry:visible').count()==0)
            page.locator('.run-evolution-header button').click()
            check('no uncaught browser errors', not report['errors'])
            browser.close()
    finally:
        (OUT/'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')


if __name__ == '__main__':
    main()
