"""Real-browser responsive loadout and complete-roster presentation checks."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / '.codex-tmp/defense-rebuild'
URL = os.environ.get('DEFENSE_TEST_URL', 'http://127.0.0.1:8787/site/game/etowaria-defense/?review=1')

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    report = {'checks': [], 'errors': [], 'missing': [], 'layouts': []}
    def check(name, condition, detail=None):
        report['checks'].append({'name': name, 'ok': bool(condition), 'detail': detail})
        print(('PASS ' if condition else 'FAIL ') + name, flush=True)
        assert condition, (name, detail)
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', args=['--use-gl=angle', '--enable-unsafe-swiftshader'])
            page = browser.new_page(viewport={'width': 1440, 'height': 900})
            page.on('pageerror', lambda error: report['errors'].append(str(error)))
            page.on('response', lambda response: report['missing'].append(response.url) if response.status >= 400 else None)
            page.goto(URL)
            page.locator('#start-endless:enabled').wait_for(timeout=60000)
            page.locator('#start-endless').click()
            page.locator('.loadout .deck-card').first.wait_for()
            stats = page.evaluate('({coverage:__defense.campaign.catalogue.coverage, cards:document.querySelectorAll(".loadout .deck-card").length})')
            check('全角色目录与无尽模式直接编队', stats['coverage']['cards'] == 685 and stats['coverage']['forms'] == 1281 and stats['cards'] <= 36, stats)
            page.get_by_role('searchbox', name='搜索布阵卡牌').fill('后藤')
            check('角色搜索可找到新伙伴', page.locator('.loadout .deck-card').count() > 0)
            page.get_by_role('button', name='重置筛选').click()
            original = page.evaluate('[...__defense.campaign.loadout.state.deck]')
            candidate = page.locator('.loadout .deck-card[aria-pressed="false"]').first
            selected = candidate.get_attribute('data-card'); candidate.click()
            check('满编选择进入替换状态', page.evaluate('__defense.campaign.loadout.state.pending') == selected)
            page.locator('[data-slot-focus="slot-7"]').click()
            deck = page.evaluate('[...__defense.campaign.loadout.state.deck]')
            check('直接替换指定槽位且保持顺序', deck[:7] == original[:7] and deck[7] == selected)
            page.locator('[data-loadout-view="library"]').click()
            page.locator('.loadout-star').first.click()
            page.locator('.loadout-favorites').click()
            check('收藏筛选只显示已收藏角色', page.locator('.loadout .deck-card').count() == 1)
            page.get_by_role('button', name='重置筛选').click()
            page.locator('[data-loadout-view="team"]').click()
            page.locator('.loadout-presets summary').click()
            page.get_by_role('button', name='保存当前队伍到预设1').click()
            saved = page.evaluate('[...__defense.campaign.loadout.presets[0]]')
            check('队伍预设保存当前槽位', saved == deck)
            page.locator('.loadout-presets summary').click()
            page.locator('[data-loadout-view="library"]').click()
            for width, height in [(1440,900),(1024,768),(390,844),(360,640),(844,390),(568,320)]:
                page.set_viewport_size({'width':width,'height':height})
                page.locator('.campaign-map').evaluate('(n)=>n.scrollTop=0')
                page.wait_for_timeout(220)
                layout = page.evaluate('''() => {
                  const r = s => {const b=document.querySelector(s).getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height,right:b.right,bottom:b.bottom}};
                  return {viewport:[innerWidth,innerHeight],grid:r('.loadout-scroll'),card:r('.loadout-entry'),body:document.body.scrollWidth};
                }''')
                report['layouts'].append(layout)
                check(f'编队布局 {width}×{height}', layout['grid']['h'] > height and layout['card']['h'] >= 250 and layout['card']['w'] >= 250 and layout['body'] <= width, layout)
                page.screenshot(path=str(OUT/f'loadout-{width}x{height}.png'))
            page.set_viewport_size({'width':390,'height':844})
            page.get_by_role('searchbox', name='搜索布阵卡牌').fill('后藤')
            page.locator('.loadout-inspect').first.click()
            detail = page.locator('.card-form-dialog').bounding_box()
            check('手机可打开新角色战术与卡面', page.locator('.card-form-dialog').is_visible() and detail['x'] >= 0 and detail['x']+detail['width'] <= 391, detail)
            page.locator('.card-form-dialog').get_by_role('button', name='返回编队').click()
            page.set_viewport_size({'width':1440,'height':900})
            setup = page.evaluate('''async () => {
              const c=__defense.campaign;
              const units=c.catalogue.units;
              const picks=[0,1,2,3,4].map(cls=>units.find(u=>u.adapted&&u.classId===cls&&u.rarity===3));
              c.save.deck=['F01',...picks.map(u=>u.id),'F10','F12']; c.save.clearEndlessRun(); c.clearSetupCache();
              await c.startLevel('endless',{fresh:true}); c.closeDialog('brief-dialog','brief');
              const v=c.view,b=v.battle;b.resource=5000;
              const positions=[[0,5],[1,1],[2,3],[3,5],[4,1]],deployed=[];
              for(let i=0;i<picks.length;i++){v.select(picks[i].id);deployed.push(await v.deployCell(...positions[i]));}
              for(const unit of b.units.values())unit.hp-=30;
              await v.loadEnemy('E04');for(let row=0;row<5;row++)b.spawn({type:'E04',row,x:6,wave:1,hpScale:4,summoned:true});
              v.consumeEvents();return {picks:picks.map(u=>({id:u.id,classId:u.classId})),deployed};
            }''')
            check('新增五职业角色可真实部署', all(r['ok'] for r in setup['deployed']), setup)
            page.wait_for_function('() => !__defense.campaign.view.loading && !__defense.campaign.view.battle.pauses.size', timeout=60000)
            page.locator('[data-action="start"]').click()
            for _ in range(20):
                page.evaluate('__defenseReview.campaignStep(.5)')
                page.wait_for_timeout(20)
            check('新增角色完成战斗与特效', page.evaluate('__defense.campaign.view.stage.effects.history.length') > 0)
            for width, height in [(1440,900),(390,844),(844,390),(568,320)]:
                page.set_viewport_size({'width':width,'height':height}); page.wait_for_timeout(250)
                layout = page.evaluate('''() => {const v=document.querySelector('.battle-viewport').getBoundingClientRect();return {w:v.width,h:v.height,right:v.right,bottom:v.bottom,body:document.body.scrollWidth}}''')
                check(f'战场缩放 {width}×{height}', layout['w']>200 and layout['h']>120 and layout['right']<=width+1 and layout['bottom']<=height+1 and layout['body']<=width, layout)
                page.screenshot(path=str(OUT/f'battle-{width}x{height}.png'))
            page.set_viewport_size({'width':1440,'height':900})
            page.locator('[data-action="settings"]').first.click()
            page.locator('#effect-quality').select_option('low')
            check('特效档位即时更新', page.evaluate('__defense.campaign.view.stage.effects.quality.native') == 16)
            standard_font = page.locator('.seed-card .seed-name').first.evaluate('(node) => parseFloat(getComputedStyle(node).fontSize)')
            page.locator('#interface-size').select_option('large')
            large_font = page.locator('.seed-card .seed-name').first.evaluate('(node) => parseFloat(getComputedStyle(node).fontSize)')
            check('界面字号实际放大', large_font >= standard_font * 1.15, {'standard':standard_font,'large':large_font})
            page.locator('#settings-dialog button').first.click()
            for width, height in [(390,844),(844,390),(568,320)]:
                page.set_viewport_size({'width':width,'height':height})
                check(f'大字模式无横向溢出 {width}×{height}', page.evaluate('document.body.scrollWidth <= innerWidth'))
            page.set_viewport_size({'width':1440,'height':900})
            page.evaluate('''() => { const c=__defense.campaign;c.view.battle.restocks=1;c.view.notify();c.openRestock(); }''')
            page.get_by_role('searchbox', name='搜索换入伙伴').fill('后藤')
            page.locator('[data-role="restock-grid"] button').first.click()
            page.locator('.restock-drop-chip').nth(1).click()
            check('战中换卡可先选新伙伴再选替换位', page.locator('[data-action="restock-confirm"]').is_enabled())
            page.locator('[data-action="restock-confirm"]').click()
            outgoing = setup['picks'][0]['id']
            checkpoint = page.evaluate('''() => {const c=__defense.campaign;c.saveCheckpointNow();const s=c.save.progress.endlessRun;return {runId:s.runId,time:s.time,deck:s.deck,units:s.units.map(u=>u.type)}}''')
            check('换出角色仍在场并可保存', outgoing not in checkpoint['deck'] and outgoing in checkpoint['units'], checkpoint)
            page.evaluate('''() => {const c=__defense.campaign;c.showMap();c.levelId='endless';c.showDeckPicker()}''')
            page.locator('[data-action="deck-start"]').click()
            page.locator('[data-action="new-run-cancel"]').click()
            check('取消新巡守保留原检查点', page.evaluate('__defense.campaign.save.progress.endlessRun.runId') == checkpoint['runId'])
            page.locator('[data-action="endless-resume"]').click()
            page.wait_for_function('() => !!__defense.campaign.view && __defense.campaign.get("loading").hidden', timeout=60000)
            restored = page.evaluate('''() => {const v=__defense.campaign.view;return {time:v.battle.time,units:[...v.battle.units.values()].map(u=>u.type),models:[...v.models.values()].filter(m=>!m.disposed).map(m=>m.unit.id)}}''')
            check('续局恢复已换出角色的实体与模型', outgoing in restored['units'] and outgoing in restored['models'] and abs(restored['time']-checkpoint['time'])<.01, restored)
            page.evaluate('''() => {const c=__defense.campaign;c.closeDialog('brief-dialog','brief');c.showMap();c.showDeckPicker()}''')
            page.locator('[data-action="deck-start"]').click()
            page.locator('[data-action="new-run-confirm"]').click()
            page.wait_for_function('() => !!__defense.campaign.view && __defense.campaign.get("loading").hidden', timeout=60000)
            check('确认新巡守从空场开始', page.evaluate('__defense.campaign.view.battle.time === 0 && __defense.campaign.view.battle.units.size === 0'))
            page.evaluate("__defense.campaign.closeDialog('brief-dialog','brief')")
            models = page.evaluate('''async () => {
              const c=__defense.campaign,assets=c.view.stage.assets;
              const {NativeModel}=await import('/site/game/etowaria-defense/render/native-model.js');
              const results=[];
              for(let cls=0;cls<5;cls++)for(let element=0;element<6;element++){
                const unit=c.catalogue.units.find(u=>u.adapted&&u.classId===cls&&u.elementId===element);
                const model=await NativeModel.player(assets,unit);
                model.play('attack',false);model.update(.3);
                results.push({id:unit.id,visible:model.snapshot().visibleMeshes,weapon:model.actor.weaponResourceIds.length});
                model.dispose();
              }
              return results;
            }''')
            report['model_matrix'] = models
            check('五职业六属性共30种新卡模型与动作', len(models)==30 and all(row['visible']>0 and row['weapon']>0 for row in models))
            page.evaluate('__defense.campaign.showMap()')
            check('退出战斗释放渲染实例', page.evaluate('__defense.campaign.view === null'))
            check('无脚本异常或缺失资源', not report['errors'] and not report['missing'], {'errors':report['errors'],'missing':report['missing']})
            browser.close()
    finally:
        (OUT/'browser-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')

if __name__ == '__main__':
    main()
