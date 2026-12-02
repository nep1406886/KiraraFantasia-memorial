import {loadCatalog, CLASS_NAMES, ELEMENT_NAMES, fallbackCharacters} from './catalog.js';
import {WINTER_ART,WINTER_FIRESIDE_ART,isBound,winterForm} from './winter.js';
import {VISITORS,visitorArt} from './field-finds.js';
import {doorStatus,getRoom,nextObjective} from './world.js';
import {DISTRICTS} from './castle-world.js';
import {terrainStamp,overviewRooms} from './atlas.js';
import {BOONS, SYNERGIES, TIER_LABELS, activeSynergies, synergyHintFor} from './data.js';
import {classKit} from './class-combat.js';
import {STARTER_CARDS,initialForm,nextForm,EVOLUTION_BOONS,EVOLUTION_HP} from './card-progression.js';
import {classReadout} from './class-state.js';
import {encounterProfile} from './encounters.js';
import {ACTS, PARTS, ARRANGEMENTS, chooseArrangement, draftOptions} from './recital.js';
import {lyreCue} from './recital-boss.js';
import {sceneryBackdrop,backdropSource} from './native-scenery.js';
import {decodeBackup,encodeBackup,installBackup,MAX_BACKUP_BYTES,readSlots,savedTraveler} from './journey-backup.js';

const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct = n => `${Math.max(0, Math.min(100, Number(n) || 0))}%`;
const PAGE_SIZE = 24;
function saveTime(saved) {
  if (!Number.isFinite(saved.savedAt)) return '保存时间未知';
  const stamp = new Date(saved.savedAt);
  return Number.isFinite(stamp.getTime()) ? stamp.toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}) : '保存时间未知';
}
function playTime(saved) {
  const seconds = Math.max(0,Math.floor(Number(saved.stats?.time)||0));
  if (seconds < 60) return `${seconds}秒`;
  return seconds < 3600 ? `${Math.floor(seconds/60)}分${seconds%60}秒` : `${Math.floor(seconds/3600)}小时${Math.floor(seconds%3600/60)}分`;
}
const boonItems = {
  'first-light':6005,'clear-sky':9002,'sun-fragment':9004,'wind-ribbon':2001,'tea-leaf':7,'heartwood':8,
  'night-spark':6004,'linked-stars':9,'ember-petal':6000,'frost-letter':16,'far-echo':1003,'small-moon':18,
  'glass-garden':4000,'comet-step':2003,'star-trio':9003,'feather-vow':12,'last-page':9000,'gentle-rain':9005,
  'constellation':998,'hourglass':1001,'unwritten-dawn':1009,'crescent-dance':2004,'prism-focus':999,
  'gale-thrust':17,'meteor-lance':15,'shatter-bell':1004,'stellar-encore':1002,'aegis-bloom':1010,
  'sword-encore':2000,'star-lens':11,'choir-step':2005,'bastion-oath':6002,'chain-reaction':6001,
};
function boonArt(boon) {
  const item=boonItems[boon.id];
  return item?`<img class="boon-art" src="../../asset/img/rl/item/${item}.webp" alt="">`:esc(boon.icon);
}
const controls = character => {const kit=classKit(character);return `<div class="class-guide"><b>${kit.name} · ${kit.primary}</b><p>${kit.desc}</p><p>基础蓄满 ${kit.chargeTime} 秒 · K 轻放 / 蓄满冷却 ${kit.cooldown.join(' / ')} 秒，攻速会缩短冷却。${character?.classId===2?'圣歌收束冷却 2.2 秒。':''}<br>J 普攻、K 技能与 Q 终结分别使用对应祝福；持续领域也能触发命中祝福，终结伤害不回能。</p></div><div class="control-grid"><span><kbd>A / D · ← / →</kbd>移动</span><span><kbd>空格 · ↓ 空格</kbd>跳跃 / 二段跳 · 下穿平台</span><span><kbd>J · ↑ J</kbd>${kit.primary} / 上挑式</span><span><kbd>↓ J</kbd>${character?.classId===-1?'空中斜射飞雪':'空中下坠攻击'}</span><span><kbd>轻按 / 按住 K → 松开</kbd>${kit.skill}</span><span><kbd>Shift / L</kbd>闪身 / 完美闪避</span><span><kbd>Q</kbd>${kit.ultimate}</span><span><kbd>E</kbd>互动 / 经过门扉</span><span><kbd>M</kbd>探索地图</span><span><kbd>Esc</kbd>暂停 / 返回</span></div>`;};
const regionNames = {forest:'翠风原野',ruins:'白金遗庭',water:'星潮水道',astral:'月影星庭'};

function visitedSet(game) {
  const value = game.exploration?.visited;
  if (value instanceof Set) return new Set(value);
  if (Array.isArray(value)) return new Set(value);
  return new Set(Object.keys(value || {}).filter(k => value[k]));
}

export class UI {
  constructor(game) {
    this.game = game;
    this.catalog = {characters:[],weapons:[],stats:{}};
    this.selected = null;
    this.previewEvolved = false;
    this.departureHard = false;
    this.clock = 0;
    this.toastTimer = null;
    this.lastBoons = '';
    this.filters = {query:'',title:'',class:'',element:'',form:''};
    this.page = 0;
    this.screen = '';
    this.busy = false;
    $('stage').classList.toggle('reduce-motion', Boolean(game.settings?.reducedMotion));
    document.addEventListener('click', event => {
      const button = event.target.closest('[data-action]');
      if (button && !button.disabled) this.action(button).catch(error => this.failure(error));
    });
    document.addEventListener('input', event => {
      const target = event.target;
      if (target.id === 'hard-mode') {
        this.departureHard=target.checked;
        this.rememberDeparture();
      }
      if (target.id === 'volume') game.setVolume(Number(target.value));
      if (target.id === 'reduce-motion') {
        game.setReducedMotion(target.checked);
        $('stage').classList.toggle('reduce-motion',target.checked);
      }
      if (target.dataset.filter) {
        this.filters[target.dataset.filter] = target.value;
        this.page = 0;
        clearTimeout(this.searchTimer);
        this.searchTimer = setTimeout(() => this.renderLibraryResults(), target.dataset.filter === 'query' ? 100 : 0);
      }
    });
    document.addEventListener('keydown', event => {
      const group=event.target.closest?.('.camp-roster');
      if(event.code==='Escape' && ['weapons','visitor'].includes(this.screen)){
        event.preventDefault();event.stopPropagation();
        if(game.mode==='paused')this.pause();else game.closeFind();
        return;
      }
      if(event.code==='Escape' && this.screen==='winterChoice'){
        event.preventDefault();event.stopPropagation();return;
      }
      if(event.code==='Escape' && this.screen==='evolution'){
        event.preventDefault();event.stopPropagation();game.finishEvolution(false);return;
      }
      if(group&&['ArrowLeft','ArrowRight'].includes(event.code)){
        event.preventDefault();event.stopPropagation();
        const buttons=[...group.querySelectorAll('button:not(:disabled)')];
        const next=buttons.indexOf(event.target)+(event.code==='ArrowRight'?1:-1);
        buttons[(next+buttons.length)%buttons.length]?.focus();
        return;
      }
      const choice = event.target.closest?.('.loot-sheet [data-action="boon"]');
      if (choice) {
        if (event.repeat && ['Enter','Space'].includes(event.code)) event.preventDefault();
        if (event.code === 'ArrowDown' || event.code === 'ArrowUp') {
          event.preventDefault();
          event.stopPropagation();
          const choices = [...choice.parentElement.children];
          const step = event.code === 'ArrowDown' ? 1 : -1;
          choices[(choices.indexOf(choice) + step + choices.length) % choices.length].focus();
          return;
        }
      }
      if(['Enter','Space'].includes(event.code)&&event.target.matches?.('.map-node[data-action]')){event.preventDefault();this.action(event.target).catch(error=>this.failure(error));return;}
      if (event.code === 'Escape' && ['library','weapons','help','recitalLobby','confirmDeparture','backups','importPreview'].includes(this.screen)) {
        event.preventDefault();
        event.stopPropagation();
        if (this.screen === 'importPreview') this.backups();
        else this.title(this.screen==='confirmDeparture'||this.screen==='library'?'new':undefined);
      }
    });
    document.addEventListener('error', event => {
      if (event.target instanceof HTMLImageElement && event.target.closest('#stage')) {
        event.target.classList.add('image-unavailable');
        event.target.alt = '图像暂不可用';
      }
    },true);
    this.ready = this.prepareCatalog();
  }

  async prepareCatalog() {
    try {
      this.catalog = await loadCatalog();
      this.game.catalog = this.catalog;
      this.catalogError = '';
    } catch (error) {
      this.catalogError = '完整角色目录暂未载入，可用备用旅人进入游戏。';
      this.catalog = {characters:fallbackCharacters,cards:fallbackCharacters,weapons:[],stats:{forms:fallbackCharacters.length}};
      this.game.catalog = this.catalog;
      console.warn('角色目录加载失败', error);
    }
    const previous=this.game.savedJourney();
    const preference=[this.game.settings.departure,previous].find(p=>p&&this.catalog.characters.some(c=>c.id===p.characterId));
    const previousForm=this.catalog.characters.find(c=>c.id===preference?.characterId);
    this.selected=(initialForm(this.catalog,previousForm)||this.departureRoster()[0])?.id;
    this.departureHard=Boolean(preference?.hard);
    if (this.screen === 'title') this.title();
  }

  rememberDeparture() {
    if(!this.selected||this.catalogError)return;
    this.game.settings.departure={characterId:this.selected,hard:this.departureHard};
    this.game.save();
  }

  selectTraveler(id) {
    if(this.selected===id)return;
    const character=this.catalog.cards?.find(c=>c.id===id);
    if(!character)return;
    this.selected=id;
    this.previewEvolved=false;
    this.rememberDeparture();
  }

  selectedCharacter() {
    return this.catalog.characters.find(c => c.id === this.selected) || this.catalog.characters[0];
  }

  async action(button) {
    const action = button.dataset.action;
    const game = this.game;
    if (action === 'recital-lobby') {
      this.recitalHard=this.departureHard;this.recitalLobby();
    } else if(action==='arrange')chooseArrangement(game,button.dataset.id);
    else if(action==='evolve'||action==='defer-evolution')game.finishEvolution(action==='evolve');
    else if(action==='winter-return'||action==='winter-stay')game.chooseWinter(action==='winter-return');
    else if(action==='backups')this.backups();
    else if(action==='export-save')this.downloadBackup();
    else if(action==='pick-save')$('backup-file').click();
    else if(action==='confirm-import')this.confirmImport();
    else if(action==='starter'){
      this.selectTraveler(button.dataset.id);
      this.title('new');
      document.querySelector('.camp-roster [aria-pressed="true"]')?.focus({preventScroll:true});
    }
    else if (action === 'library') this.library();
    else if (action === 'weapons' && game.mode==='paused' && !game.recital && !isBound(game.exploration.winter)) this.weapons();
    else if (action === 'close-find') game.closeFind();
    else if (action === 'back-pause') this.pause();
    else if (action === 'preview-art' && this.screen==='library') {
      this.previewEvolved=button.dataset.form==='evolved';this.renderCardDetail(this.selectedCharacter());
      $('library-detail').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    }
    else if (action === 'select-card') {
      this.previewEvolved=false;
      this.selectTraveler(button.dataset.id);
      this.renderLibraryResults();
    } else if (action === 'select-weapon') {
      if(game.equipWeapon(button.dataset.id||null) && game.mode==='paused')this.weapons();
    } else if (action === 'page') {
      this.page = Math.max(0, this.page + Number(button.dataset.step));
      this.renderLibraryResults();
    } else if (action === 'clear-filters') {
      this.filters = {query:'',title:'',class:'',element:'',form:''};
      this.page = 0;
      this.library();
    } else if (action === 'start'||action==='confirm-start'||action==='play-recital') {
      if (this.busy) return;
      if(action==='start'&&game.hasRun()){this.confirmDeparture();return;}
      this.busy = true;
      const hard = action==='play-recital'?this.recitalHard:this.departureHard;
      await this.ready;
      const character = this.selectedCharacter();
      if (!character){this.busy=false;return;}
      if(action!=='play-recital')this.rememberDeparture();
      this.loading('正在打开星光之门', `准备 ${character.name} 的原作模型与战斗装备`);
      try { await game.start(character, hard, null,action==='play-recital'?button.dataset.id:null); } finally { this.busy = false; }
    } else if (action === 'continue') {
      if (this.busy) return;
      this.busy = true;
      try {
        this.loading('正在续写旅程', '恢复已探索区域、祝福与休息点');
        await this.ready;
        if (await game.continueRun() === false) game.toTitle();
      } finally { this.busy = false; }
    } else if (action === 'checkpoint') {
      if (this.busy) return;
      this.busy = true;
      try {
        this.loading('返回最近的休息点', '重新点亮旅人的星灯');
        await this.ready;
        if (await game.resumeCheckpoint() === false) game.toTitle();
      } finally { this.busy = false; }
    } else if (action === 'map') game.toggleMap();
    else if (action === 'atlas-room' && game.mode === 'map') {
      this.mapRoom=button.dataset.id;
      this.mapFit=false;
      this.map();
    }
    else if (action === 'atlas-current' || action === 'atlas-fit') {
      this.mapRoom=game.currentRoom.id;
      this.mapFit=action==='atlas-fit';
      this.map();
    }
    else if (action === 'atlas-pencil' && game.mode === 'map') {
      const route=this.selectedRoute();
      if(!route)return;
      if(game.exploration.pencilMark?.doorId===route.door.id)delete game.exploration.pencilMark;
      else game.exploration.pencilMark={roomId:route.room.id,doorId:route.door.id};
      game.saveRun();this.map();
    }
    else if (action === 'atlas-travel') game.travelTo(button.dataset.id);
    else if (action === 'build') { if (game.mode === 'playing') game.pause(); if (game.mode === 'paused') this.build(); }
    else if (action === 'pause') game.pause();
    else if (action === 'resume') game.resume();
    else if (action === 'restart') {
      if(game.recital)await game.restart();
      else game.toTitle('new');
    }
    else if (action === 'title') game.toTitle();
    else if (action === 'boon') game.chooseBoon(button.dataset.id);
    else if (action === 'help') this.help();
    else if (action === 'back-title') this.title(this.screen==='confirmDeparture'||this.screen==='library'?'new':undefined);
  }

  failure(error) {
    this.busy = false;
    console.error('界面操作失败',error);
    if (this.screen === 'loading') this.game.toTitle();
    this.toast('暂时未能完成操作', error?.message || '请稍后重试');
  }

  characterArt(character, className = '') {
    if (!character) return `<div class="character-art-placeholder ${className}"><span>✧</span><p>正在整理星光图鉴</p></div>`;
    if (character.cardArt) return `<img class="full-card-art ${className}" src="${esc(character.cardArt)}" alt="${esc(character.name)}原作卡牌" decoding="async">`;
    return `<div class="character-art-placeholder ${className}"><p>原作卡面目录暂未载入</p></div>`;
  }

  departureRoster() {
    const cards=this.catalog.cards||[];
    const starters=STARTER_CARDS.map(id=>cards.find(c=>c.cardId===id)).filter(Boolean);
    return starters.length?starters:cards.slice(0,5);
  }

  departureSheet(character) {
    const roster=this.departureRoster().map(c=>`<button data-action="starter" data-id="${esc(c.id)}" aria-label="${esc(c.name)}，${esc(c.className)}" aria-pressed="${this.selected===c.id}">
      ${c.portrait?`<img src="${esc(c.portrait)}" alt="">`:'✦'}<small>${esc(c.characterName||c.name)}</small></button>`).join('');
    return `<div class="camp-heading"><span>出发旅人</span><button data-action="library" ${!character?'disabled':''}>全部旅人 ↗</button></div>
      <div class="camp-roster" aria-label="选择出战旅人">${roster}</div>
      <div class="camp-loadout"><button class="camp-person" data-action="library" ${!character?'disabled':''}>
        ${character?.classIcon?`<img src="${esc(character.classIcon)}" alt="">`:''}<span><strong>${esc(character?.name||'正在载入旅人')}</strong><small>${esc(character?.elementName||'')} ${esc(character?.className||'')}</small></span></button>
        <span class="camp-weapon"><small>出发装备</small><b>初始武器</b></span></div>
      <div class="camp-launch"><button class="camp-primary" data-action="start" ${!character?'disabled':''}>新游戏 <b aria-hidden="true">→</b></button><label><input id="hard-mode" type="checkbox" ${this.departureHard?'checked':''}> 挑战难度</label></div>`;
  }

  journeySheet(saved, character) {
    if(!saved)return `<div class="camp-resume-line"><span class="camp-empty">暂无城堡存档</span><button class="camp-continue" data-action="continue" disabled>继续游戏</button></div>`;
    const g=this.game,room=getRoom(saved.roomId);
    const weapon=this.catalog.weapons.find(w=>w.id===saved.weaponId);
    const visited=new Set(saved.exploration.visited.filter(id=>getRoom(id))).size;
    return `<div class="camp-heading"><span>上次停留</span><small>${esc(saveTime(saved))}</small></div>
      <div class="camp-resume-line"><div><h2>${esc(room.name)}</h2><p class="camp-saved-party">${esc(character?.name||'角色资料暂不可用')} · ${esc(isBound(saved.exploration.winter)?'徒手 · 雪印':weapon?.name||(saved.weaponId?'武器资料暂不可用':'初始武器'))} · ${saved.hard?'挑战难度':'普通难度'}</p></div>
      <button class="camp-continue" data-action="continue" ${!character?'disabled':''}>继续游戏 <b aria-hidden="true">→</b></button></div>
      <p class="camp-metrics">探索 ${visited} / ${g.rooms.length}　·　${playTime(saved)}　·　${saved.boons.length} 项祝福</p>
      <p class="camp-objective"><small>下一步</small> ${esc(nextObjective(saved.exploration.castleVersion?saved.exploration:{legacyRoutes:true}))}</p>`;
  }

  title(focusTarget) {
    this.pendingImport=null;
    const saved=this.game.savedJourney();
    this.screen='title';
    $('stage').dataset.screen='title';
    $('stage').classList.remove('in-recital');
    $('hud').classList.add('hidden');
    const base=saved&&savedTraveler(this.catalog,saved.characterId);
    const savedCharacter=base&&isBound(saved.exploration.winter)?winterForm(base):base;
    const character=this.selectedCharacter();
    const room=getRoom(saved?.roomId||'dawn-gate');
    const plate=backdropSource(sceneryBackdrop(room));
    const art=character?.cardArt||character?.portrait;
    $('overlay').innerHTML=`<section class="camp-title" aria-label="星间旅人主菜单">
      <img class="camp-background" src="${esc(plate)}" alt=""><div class="camp-shade"></div>
      <div class="camp-content"><header class="camp-brand"><span>星间城堡篇</span><h1>星间旅人</h1></header>
        <section class="camp-sheet camp-resume" aria-label="存档记录">${this.journeySheet(saved,savedCharacter)}</section>
        <section class="camp-sheet camp-departure" aria-label="新旅程整备">${this.departureSheet(character)}</section>
        ${this.catalogError?`<small class="camp-error">${esc(this.catalogError)}</small>`:''}
        <footer class="camp-footer"><button data-action="backups">存档管理</button><button data-action="recital-lobby" ${!character?'disabled':''}>番外剧场</button><button data-action="help">操作说明</button></footer></div>
      <aside class="camp-illustration" aria-label="${esc(character?.name||'出战旅人')}">${art?`<img class="camp-card ${character.cardArt||art===WINTER_ART?'':'head-only'}" src="${esc(art)}" alt="${esc(character.name)}">`:''}
        <div class="camp-caption"><strong>${esc(character?.characterName||character?.name||'')}</strong>${character?.title?`<span>${esc(character.title)}</span>`:''}</div></aside>
      </section>`;
    const focus=savedCharacter&&focusTarget!=='new'?'[data-action="continue"]':'[data-action="start"]';
    $('overlay').querySelector(focus)?.focus({preventScroll:true});
  }

  confirmDeparture() {
    const saved=this.game.savedJourney();
    const record=saved?`现有记录停在「${esc(getRoom(saved.roomId).name)}」。`:'现有存档暂时无法读取。';
    this.screen='confirmDeparture';
    this.panel(`<div class="departure-confirm"><h2>覆盖存档并开始新游戏？</h2><p>${record}开始新游戏会覆盖当前进度和归航灯记录。</p><strong>${esc(this.selectedCharacter().name)} · ${this.departureHard?'挑战':'普通'}难度</strong><div class="panel-actions"><button class="primary" data-action="back-title">返回准备</button><button class="secondary" data-action="confirm-start">覆盖并开始</button></div></div>`,false,'camp-confirm-panel');
    document.querySelector('.departure-confirm [data-action="back-title"]').focus();
  }

  archiveSummary(run) {
    const base=savedTraveler(this.catalog,run.characterId);
    const character=base&&isBound(run.exploration.winter)?winterForm(base):base;
    const room=getRoom(run.roomId);
    return `<strong>${esc(room.name)}</strong><span>${esc(character?.name||'角色资料暂不可用')} · ${run.hard?'挑战':'普通'}难度</span>
      <span>已探索 ${new Set(run.exploration.visited.filter(id=>getRoom(id))).size} 个区域 · ${playTime(run)}</span><small>${esc(saveTime(run))}</small>`;
  }

  backups() {
    this.screen='backups';
    this.pendingImport=null;
    const run=this.game.savedJourney();
    this.panel(`<div class="departure-confirm"><h2>存档管理</h2>
      <div class="archive-record"><small>本机存档</small>${run?this.archiveSummary(run):`<span>${this.game.hasRun()?'现有存档无法读取':'尚未开始城堡探索'}</span>`}</div>
      <p>备份包含当前探索进度和归航灯记录，可在另一台设备上继续游戏。</p>
      <input type="file" id="backup-file" accept=".json,application/json" hidden>
      <div class="panel-actions"><button class="primary" data-action="pick-save">导入存档</button>
      <button class="secondary" data-action="export-save" ${run?'':'disabled'}>导出存档</button></div>
      <p id="backup-status" role="status" aria-live="polite"></p><button class="archive-back" data-action="back-title">返回标题</button></div>`,false,'camp-confirm-panel archive-panel');
    const input=$('backup-file');
    input.addEventListener('change',()=>this.previewBackup(input));
    document.querySelector('[data-action="pick-save"]').focus();
  }

  downloadBackup() {
    const run=this.game.savedJourney();
    try {
      const data=encodeBackup(run,this.game.savedJourney(true));
      const blob=new Blob([data],{type:'application/json'});
      const link=document.createElement('a');
      link.download=`星间旅人-${getRoom(run.roomId).name}-${new Date().toISOString().replace(/[:.]/g,'-')}.json`;
      link.href=URL.createObjectURL(blob);
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      $('backup-status').textContent='已请求下载，可在浏览器的下载记录中查看文件。';
    } catch (error) { $('backup-status').textContent=error.message; }
  }

  async previewBackup(input) {
    const file=input.files[0];
    if (!file) return;
    input.value='';
    // A second choice or leaving the dialog invalidates an in-flight file read.
    const request=Symbol();this.importRequest=request;
    try {
      if (file.size>MAX_BACKUP_BYTES) throw new Error('文件超过 2 MB，请选择游戏导出的存档。');
      const [source]=await Promise.all([file.text(),this.ready]);
      if (!input.isConnected || this.importRequest!==request) return;
      const backup=decodeBackup(source,this.catalog);
      const previous=readSlots(localStorage);
      const replacing=previous.some(slot=>slot!==null);
      this.pendingImport={backup,previous};this.screen='importPreview';
      this.panel(`<div class="departure-confirm"><h2>导入这份存档？</h2>
        <div class="archive-record"><small>文件中的进度</small>${this.archiveSummary(backup.run)}
        <span>归航灯记录 · ${backup.checkpoint?esc(getRoom(backup.checkpoint.roomId).name):'无'}</span></div>
        ${replacing?'<p>确认后将覆盖本机的探索进度和归航灯记录。</p>':''}
        <div class="panel-actions"><button class="secondary" data-action="backups">取消</button>
        <button class="primary" data-action="confirm-import">${replacing?'覆盖并导入':'确认导入'}</button></div>
        <p id="backup-status" role="status" aria-live="polite"></p></div>`,false,'camp-confirm-panel archive-panel');
      document.querySelector('[data-action="backups"]').focus();
    } catch (error) {
      if (input.isConnected && this.importRequest===request) $('backup-status').textContent=error.message;
    }
  }

  confirmImport() {
    if (this.screen!=='importPreview' || !this.pendingImport) return;
    try {
      const {backup,previous}=this.pendingImport;
      installBackup(localStorage,backup,previous);
    } catch (error) {
      $('backup-status').textContent=error instanceof DOMException?'浏览器无法写入存档，请检查可用空间和存储权限。':error.message;
      return;
    }
    this.title();
    this.toast('存档已导入','选择「继续游戏」即可回到上次停留的地点。');
  }
  recitalLobby() {
    this.screen='recitalLobby';
    const cards=Object.entries(PARTS).map(([id,part])=>this.scoreCard('play-recital',id,part.tag,part.name,part.detail,part.glyph,part.color,'携带入场')).join('');
    this.panel(`<header class="score-head"><div><small>番外 · 断弦协奏曲 · 三幕挑战</small><h2>选一段随身乐句</h2></div><button data-action="back-title">返回城堡标题 ↗</button></header>
      <p class="score-lead">普攻、职业技、闪身穿敌和终结技命中都能点亮音符。集齐三枚，<span class="score-keys">按 <kbd>R</kbd></span><span class="score-tap">轻点乐句按钮</span>演奏。开场即可使用。</p>
      <div class="score-cards">${cards}</div><footer class="score-foot"><span class="score-keys">移动 A / D　·　跳跃 空格　·　普攻 J　·　蓄力 K　·　闪身 L</span><span class="score-tap">左手移动，右手跳跃、攻击与演奏</span><span>探索存档独立保留</span></footer>`,true,'score-panel');
    document.querySelector('.score-card')?.focus({preventScroll:true});
  }

  scoreCard(action,id,tag,name,detail,glyph,color,verb,extra='') {
    return `<button class="score-card" data-action="${action}" data-id="${esc(id)}" style="--part:${esc(color)}">
      <span class="score-illustration" aria-hidden="true"><i class="note-seal">${esc(glyph)}</i><i class="score-stroke"></i><i class="score-stroke"></i><i class="score-stroke"></i></span>
      <small>${esc(tag)}</small><h3>${esc(name)}</h3><p>${esc(detail)}</p>${extra}<strong>${esc(verb)} <span>→</span></strong></button>`;
  }

  intermission() {
    this.screen='intermission';const g=this.game,first=g.recital.act===0;
    const cards=draftOptions(g).map(choice=>{
      const b=BOONS.find(item=>item.id===choice.boon),hint=synergyHintFor(b.id,g.boons);
      const extra=first?`<aside><b>附带祝福 · ${esc(b.name)}</b>${esc(b.desc)}</aside>`:hint?`<aside><b>立即连携 · ${esc(hint.synergy.name)}</b>${esc(hint.synergy.desc)}</aside>`:'';
      return this.scoreCard('arrange',choice.id,b.tag,choice.name,choice.detail,b.icon,b.color,'编入乐谱',extra);
    }).join('');
    this.panel(`<header class="score-head"><div><small>幕间休息 · ${ACTS[g.recital.act].name} 已完成</small><h2>${first?'为乐句编排变奏':'给终幕选一份祝福'}</h2></div></header><p class="score-lead">下一幕 · ${ACTS[g.recital.act+1].name}。入场前回复 28% 最大生命、20 点共鸣，并补满三枚音符。</p><div class="score-cards">${cards}</div>`,true,'score-panel');
    document.querySelector('.score-card')?.focus({preventScroll:true});
  }

  recitalEnd(victory) {
    this.screen='end';const g=this.game,run=g.recital;
    this.panel(`<header class="score-head"><div><small>星谱剧场 · ${victory?'全三幕完成':ACTS[run.act].name}</small><h2>${victory?'指挥席属于你。':'这一曲，暂且休止。'}</h2></div></header><p class="score-lead">本场乐句 · ${PARTS[run.part].name}　／　${g.boons.map(b=>esc(b.name)).join(' × ')||'原谱'}</p><div class="recital-results"><div><b>${g.stats.score}</b>本场星光</div><div><b>${run.casts}</b>演奏次数</div><div><b>${run.breaks}</b>长音打断</div><div><b>${g.best.recital}</b>剧场纪录</div></div><div class="panel-actions"><button class="primary" data-action="restart">同一乐句再演 →</button><button class="secondary" data-action="title">返回标题</button></div>`,true,'score-panel');
  }

  updateSelection() { this.title(); }

  library() {
    this.screen = 'library';
    this.previewEvolved=false;
    const titles = new Map();
    for (const character of this.catalog.cards||[]) titles.set(String(character.titleId || character.title), character.title || '其他作品');
    this.panel(`<div class="library-heading"><div><div class="panel-topline">星光图鉴</div><h2>选择角色</h2></div><button class="secondary" data-action="back-title">完成选择 <span>→</span></button></div><div class="library-filters"><label class="search-field"><span>⌕</span><input data-filter="query" value="${esc(this.filters.query)}" placeholder="搜索角色、作品或卡牌编号" aria-label="搜索角色、作品或卡牌编号"></label><select data-filter="title" aria-label="筛选作品"><option value="">全部作品</option>${[...titles].sort((a,b)=>a[1].localeCompare(b[1],'zh-CN')).map(([id,name])=>`<option value="${esc(id)}" ${this.filters.title===id?'selected':''}>${esc(name)}</option>`).join('')}</select><select data-filter="class" aria-label="筛选职业"><option value="">全部职业</option>${CLASS_NAMES.map((name,i)=>`<option value="${i}" ${this.filters.class===String(i)?'selected':''}>${name}</option>`).join('')}</select><select data-filter="element" aria-label="筛选属性"><option value="">全部属性</option>${ELEMENT_NAMES.map((name,i)=>`<option value="${i}" ${this.filters.element===String(i)?'selected':''}>${name}</option>`).join('')}</select><select data-filter="form" aria-label="筛选可进化卡牌"><option value="">全部卡牌</option><option value="evolvable" ${this.filters.form==='evolvable'?'selected':''}>可进化</option><option value="single" ${this.filters.form==='single'?'selected':''}>单一形态</option></select></div><div class="library-body"><div class="library-list"><div class="library-count" id="library-count"></div><div class="character-grid" id="character-grid"></div><div class="library-pagination" id="library-pagination"></div></div><aside class="library-detail" id="library-detail"></aside></div>`,true,'library-panel');
    this.renderLibraryResults(true);
  }

  renderLibraryResults(locateSelection = false) {
    if (this.screen !== 'library' || !$('character-grid')) return;
    const filters = this.filters;
    const query = filters.query.trim().toLowerCase();
    const cards=this.catalog.cards||[];
    const list = cards.filter(character => (!query || (character.search || character.name.toLowerCase()).includes(query)) && (!filters.title || String(character.titleId || character.title) === filters.title) && (filters.class === '' || String(character.classId) === filters.class) && (filters.element === '' || String(character.elementId) === filters.element) && (!filters.form || Boolean(nextForm(this.catalog,character)) === (filters.form === 'evolvable')));
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if(locateSelection)this.page=Math.max(0,Math.floor(list.findIndex(c=>c.id===this.selected)/PAGE_SIZE));
    this.page = Math.min(this.page, pages - 1);
    $('library-count').innerHTML = `<span>找到 <b>${list.length}</b> 张卡牌 <small>共 ${cards.length} 张</small></span><button class="quiet" data-action="clear-filters">清除筛选</button>`;
    $('character-grid').innerHTML = list.slice(this.page * PAGE_SIZE, (this.page + 1) * PAGE_SIZE).map(character => `<button class="character-tile ${this.selected===character.id?'active':''}" data-action="select-card" data-id="${esc(character.id)}" style="--element:${esc(character.color || '#d7b879')}" aria-pressed="${this.selected===character.id}" title="${esc(character.name)} · ${esc(character.title)}"><span class="tile-avatar">${character.portrait?`<img src="${esc(character.portrait)}" alt="" loading="lazy" decoding="async">`:'✦'}<i>${esc(character.elementName || '星')}</i></span><b>${esc(character.characterName || character.name)}</b><small>${esc(character.className || '旅人')} · ${'★'.repeat(Math.min(5,character.rarity || 1))}</small></button>`).join('') || '<div class="empty-result"><b>暂时没有相符的旅人</b><span>试试角色名、作品名，或减少筛选条件。</span><button class="secondary" data-action="clear-filters">清除筛选</button></div>';
    $('library-pagination').innerHTML = `<button class="secondary" data-action="page" data-step="-1" ${this.page===0?'disabled':''}>← 上一页</button><span>${this.page + 1} / ${pages}</span><button class="secondary" data-action="page" data-step="1" ${this.page>=pages-1?'disabled':''}>下一页 →</button>`;
    const visible=list.slice(this.page * PAGE_SIZE,(this.page + 1) * PAGE_SIZE);
    const character=visible.find(c=>c.id===this.selected);
    if(!character){
      this.previewEvolved=false;
      $('library-detail').textContent=list.length?'点选一张卡牌查看卡面。':'';
      return;
    }
    this.renderCardDetail(character);
  }

  renderCardDetail(character) {
    const evolved=nextForm(this.catalog,character);
    const art=this.previewEvolved && evolved ? evolved : character;
    const switcher=evolved?`<div class="art-switch" role="group" aria-label="预览卡面"><button data-action="preview-art" data-form="base" aria-pressed="${!this.previewEvolved}">初始卡面</button><button data-action="preview-art" data-form="evolved" aria-pressed="${this.previewEvolved}">进化卡面</button></div>`:'';
    $('library-detail').innerHTML = character ? `<div class="detail-card-art">${this.characterArt(art)}</div><div class="detail-meta">${switcher}<span class="detail-element" style="--element:${esc(character.color || '#d7b879')}">${esc(character.elementName || '星')} · ${esc(character.className || '旅人')}</span><h3>${esc(character.name)}</h3><p class="detail-title">${esc(character.title || '原作旅人')} · ${character.rarity||'—'}星 · 卡号 ${esc(art.cardId||'—')}</p>${nextForm(this.catalog,character)?`<p>城堡进化 · 获得 ${EVOLUTION_BOONS} 项祝福后，在归航灯旁休息。</p>`:''}<p>${esc(character.desc || '使用对应原作模型踏上旅程。')}</p><div class="detail-stats"><span><b>${character.hp || 100}</b>生命</span><span><b>${Math.round((character.damage || 1)*100)}%</b>力量</span><span><b>${character.speed || 330}</b>速度</span></div><button class="primary" data-action="back-title">确认选择 <span>→</span></button></div>` : '';
  }

  winterChoice(card) {
    this.screen='winterChoice';
    this.panel(`<div class="winter-fireside"><img src="${WINTER_FIRESIDE_ART}" alt=""><div><h2 tabindex="-1">炉边，雪停了</h2><p>雪印安静下来。余下的旅程，你想以谁的身份走完？</p></div><div class="winter-paths"><button data-action="winter-return">换回${esc(card.name)}</button><button data-action="winter-stay">继续使用暗黒冬将軍</button></div></div>`,false,'camp-confirm-panel');
    document.querySelector('.winter-fireside h2').focus();
  }

  visitor(guest) {
    this.screen='visitor';
    this.panel(`<div class="visitor-note"><img src="${esc(visitorArt(guest))}" alt="${esc(guest.name)}"><div><h2>${esc(guest.name)}</h2><p>${esc(guest.line)}</p><small>旅途纪念 · ${esc(guest.keepsake)}</small><button class="primary" data-action="close-find">收起手记</button></div></div>`,false,'camp-confirm-panel');
    document.querySelector('[data-action="close-find"]').focus();
  }

  weapons(choices) {
    this.screen = 'weapons';
    const g=this.game;
    const claiming=g.mode==='armory';
    const list=choices||g.catalog.weapons.filter(w=>g.exploration.gearIds?.includes(w.id));
    const option=(weapon)=>`<button class="weapon-card" data-action="select-weapon" data-id="${esc(weapon?.id||'')}" ${!claiming&&(weapon?.id||null)===(g.weapon?.id||null)?'disabled':''}>${weapon?`<img src="${esc(weapon.icon)}" alt="">`:''}<div><h3>${esc(weapon?.name||'初始武器')}</h3><p>${esc(weapon?.description||'角色出发时携带的武器')}</p></div><i>${claiming?'领取':(weapon?.id||null)===(g.weapon?.id||null)?'已装备':'换装'}</i></button>`;
    this.panel(`<div class="library-heading"><div><h2>${claiming?'挑选一件武器':'随身武器'}</h2><p class="panel-sub">${claiming?'每个武器箱可领取一件，领取后立即装备。':'从本次探索获得的武器中换装。'}</p></div><button class="secondary" data-action="${claiming?'close-find':'back-pause'}">${claiming?'稍后再来':'返回暂停'}</button></div><div class="weapon-grid">${claiming?'':option(null)}${list.map(option).join('')}</div>`,true,'weapon-panel');
    document.querySelector('.weapon-card:not(:disabled),.weapon-panel button')?.focus({preventScroll:true});
  }

  loading(title = '正在准备旅程', detail = '装载原作模型与场景') {
    this.screen = 'loading';
    this.panel(`<div class="loading-orbit"><span>✧</span></div><div class="panel-topline">星门将启</div><h2>${esc(title)}</h2><p class="panel-sub">${esc(detail)}</p><div class="loading-track"><i></i></div>`,false,'loading-panel');
  }

  hideOverlay() {
    this.chartResize?.disconnect();
    this.screen = '';
    $('overlay').innerHTML = '';
    $('hud').classList.remove('hidden');
    $('stage').dataset.screen = 'playing';
    $('stage').classList.toggle('in-recital',!!this.game.recital);
    $('game').focus({preventScroll:true});
  }

  panel(content, wide = false, extra = '') {
    this.chartResize?.disconnect();
    clearTimeout(this.toastTimer);
    $('toast').classList.remove('visible');
    $('stage').dataset.screen = 'overlay';
    $('overlay').innerHTML = `<div class="panel-backdrop"><section class="panel ${wide?'wide':''} ${extra}" role="dialog" aria-modal="true">${content}</section></div>`;
  }

  help() {
    this.screen = 'help';
    this.panel(`<div class="panel-topline">旅人手册</div><h2>循着微光，找出自己的路。</h2><p class="panel-sub">各职业普通攻击命中留下剑纹，职业技能命中留下星纹，闪身穿敌获得风纹。<br>集齐三纹触发共鸣爆发。探索分支、点亮休息点，寻找隐藏的祝福。<br>敌人的亮色前摇是攻击预告；盾形标记表示抗打断，用挑空、下劈或共鸣破势。<br>优先处理高台投手与治疗花；首领破防后集中反击。</p>${controls(this.game.player?.character||this.selectedCharacter())}<div class="panel-actions"><button class="primary" data-action="back-title">记住了，准备启程 <span>→</span></button></div>`);
  }

  pause() {
    this.screen = 'pause';
    const settings = this.game.settings || {};
    const room = this.game.currentRoom;
    const g=this.game,form=g.player?.character;
    const evolutionNote=isBound(g.exploration.winter)?(g.exploration.winter==='stayed'?'雪印与你同在。':'沉炉长阶有一道与你相同的身影。'):g.recital?'':form?.evolved?'已进化':nextForm(this.catalog,form)?`进化所需祝福 ${Math.min(g.boons.length,EVOLUTION_BOONS)}/${EVOLUTION_BOONS} · 在归航灯旁休息`:'';
    this.panel(`<div class="pause-heading"><small>已暂停</small><h2>${esc(room.name)}</h2>${evolutionNote?`<p>${evolutionNote}</p>`:''}</div>
      <div class="pause-actions"><button data-action="resume">继续冒险 <span>→</span></button>${!g.recital&&!isBound(g.exploration.winter)?'<button data-action="weapons">随身武器</button>':''}<button data-action="title">返回标题</button><button data-action="restart">重新开始</button></div>
      ${Object.entries(VISITORS).some(([id])=>g.exploration.rooms[id]?.metVisitor)?`<details class="pause-guide"><summary>旅途纪念</summary><p>${Object.entries(VISITORS).filter(([id])=>g.exploration.rooms[id]?.metVisitor).map(([,guest])=>esc(guest.name+' · '+guest.keepsake)).join(' ／ ')}</p></details>`:''}
      <details class="pause-guide"><summary>查看招式与操作</summary>${controls(this.game.player?.character||this.selectedCharacter())}${this.game.recital?'<p>乐句蓄满后按 R 或点击乐句按钮演奏。</p>':''}</details>
      <label class="settings-row"><span>音量</span><input id="volume" aria-label="声音音量" type="range" min="0" max="1" step="0.05" value="${settings.volume ?? .45}"></label>
      <label class="settings-row"><span>减弱震动与动态效果</span><input id="reduce-motion" type="checkbox" ${settings.reducedMotion?'checked':''}></label>`,false,'field-pause');
    document.querySelector('.field-pause [data-action="resume"]')?.focus({preventScroll:true});
  }

  evolution(base,evolved) {
    this.screen='evolution';
    const portrait=(form,caption)=>`<figure><img src="${esc(form.cardArt||form.portrait)}" alt="${esc(form.name)}"><figcaption>${caption}</figcaption></figure>`;
    this.panel(`<div class="departure-confirm"><small>归航灯</small><h2>${esc(base.characterName)}的进化</h2>
      <div class="evolution-pair">${portrait(base,'初始形态')}<span aria-hidden="true">→</span>${portrait(evolved,'进化形态')}</div>
      <p>本次旅程的生命上限增加 ${EVOLUTION_HP} 点，已获得的祝福全部保留。</p>
      <div class="panel-actions"><button class="primary" data-action="evolve">确认进化</button><button class="secondary" data-action="defer-evolution">稍后再说</button></div></div>`,false,'camp-confirm-panel');
    document.querySelector('[data-action="evolve"]').focus({preventScroll:true});
  }

  reward(choices) {
    this.screen = 'reward';
    const remaining = this.game.rewardLeft > 1 ? ` · 还可选 ${this.game.rewardLeft} 件` : '';
    this.panel(`<header class="loot-heading"><small>${esc(this.game.currentRoom.name)}${remaining}</small><h2>带走一件祝福</h2></header><div class="reward-grid">${choices.map(boon => {
      const hint = synergyHintFor(boon.id, this.game.boons);
      const pair = hint?.synergy || SYNERGIES.find(s => s.pair.includes(boon.id));
      const partner = pair && BOONS.find(b => b.id === pair.pair.find(id => id !== boon.id));
      return `<button class="boon-card ${hint?'has-synergy':''}" data-tier="${esc(boon.tier)}" data-action="boon" data-id="${esc(boon.id)}" style="--boon-color:${esc(boon.color)}">
        <span class="loot-object">${boonArt(boon)}</span><span class="loot-copy"><small class="boon-tier">${esc(TIER_LABELS[boon.tier])} · ${esc(boon.tag)}</small>
        <strong>${esc(boon.name)}</strong><span class="loot-effect">${esc(boon.desc)}</span>
        ${pair?`<span class="synergy-preview ${hint?'ready':''}">${hint?`<b>选择即唤醒 · ${esc(pair.name)}</b><span>${esc(pair.desc)}</span>`:`与「${esc(partner.name)}」配成${esc(pair.name)}`}</span>`:''}</span></button>`;
    }).join('')}</div>`,true,'reward-panel loot-sheet');
    document.querySelector('.loot-sheet [data-action="boon"]')?.focus({preventScroll:true});
  }

  build() {
    if(this.game.recital){
      this.screen='build';const g=this.game,run=g.recital,part=PARTS[run.part];
      const cards=g.boons.map(b=>`<div class="recital-build-row"><b>${esc(b.name)}</b><span>${esc(b.desc)}</span></div>`).join('');
      const linked=activeSynergies(g.boons).map(s=>`<div class="recital-build-row"><b>连携 · ${esc(s.name)}</b><span>${esc(s.desc)}</span></div>`).join('');
      const arrangement=ARRANGEMENTS.find(a=>a.id===run.arrangement);
      this.panel(`<header class="score-head"><div><small>本场乐谱 · 战斗已暂停</small><h2>${esc(part.name)}</h2></div><button data-action="resume">返回战斗 →</button></header><p class="score-lead">${esc(part.detail)} 攻击命中收集三枚音符，再按 R 演奏。</p>${arrangement?`<div class="recital-build-row"><b>${esc(arrangement.name)}</b><span>${esc(arrangement.detail)}</span></div>`:''}${cards||'<p class="score-lead">第一幕结束时可选择变奏与附带祝福。</p>'}${linked}`,true,'score-panel');return;
    }
    this.screen = 'build';
    const owned = new Set(this.game.boons.map(b => b.id));
    const active = activeSynergies(this.game.boons);
    const known=SYNERGIES.filter(s=>s.pair.some(id=>owned.has(id)));
    const other=SYNERGIES.filter(s=>!known.includes(s));
    const recipe=s=>{
      const count=s.pair.filter(id=>owned.has(id)).length;
      const pair=s.pair.map(id=>`<span class="${owned.has(id)?'owned':''}">${owned.has(id)?'✓ ':''}${esc(BOONS.find(b=>b.id===id).name)}</span>`).join(' ＋ ');
      return `<article class="synergy-card ${count===2?'active':''}"><div><h3>${esc(s.name)} <small>${count===2?'已生效':count+' / 2'}</small></h3><div class="synergy-pair">${pair}</div><p>${esc(s.desc)}</p></div></article>`;
    };
    this.panel(`<div class="library-heading"><div><h2>随身祝福</h2><p class="panel-sub">${owned.size} 件 · ${active.length} 组连携生效</p></div><button class="secondary" data-action="resume">返回战斗</button></div>
      <div class="build-layout"><div class="owned-boons">${this.game.boons.length?this.game.boons.map(b=>`<div class="owned-boon">${boonArt(b)}<div><b>${esc(b.name)}</b><p>${esc(b.desc)}</p></div></div>`).join(''):'<p>在星坛或秘藏中取得第一件祝福。</p>'}</div>
      <div>${known.length?`<h3>随身物件的连携</h3><div class="synergy-grid">${known.map(recipe).join('')}</div>`:''}${other.length?`<details class="other-recipes"><summary>其余配方（${other.length}）</summary><div class="synergy-grid">${other.map(recipe).join('')}</div></details>`:''}</div></div>`,true,'build-panel pack-sheet');
    document.querySelector('.pack-sheet [data-action="resume"]')?.focus({preventScroll:true});
  }

  selectedRoute(){
    const g=this.game, selected=this.mapRoom;
    const mark=g.exploration.pencilMark, markedRoom=getRoom(mark?.roomId);
    const markedDoor=markedRoom?.doors.find(d=>d.id===mark.doorId);
    if(markedDoor?.to===selected)return {room:markedRoom,door:markedDoor};
    if(selected===g.currentRoom.id)return null;
    const origin=g.currentRoom.doors.some(d=>d.to===selected)?g.currentRoom:
      g.rooms.find(r=>g.exploration.visited.includes(r.id)&&r.doors.some(d=>d.to===selected));
    return origin?{room:origin,door:origin.doors.find(d=>d.to===selected)}:null;
  }

  mapSvg() {
    const g=this.game, points=overviewRooms(g.rooms,g.exploration,g.currentRoom.id);
    const stepX=178,stepY=116;
    // Fold unused columns of parchment until the intervening land is discovered.
    function axis(key,step){
      const coords=[...new Set(points.map(p=>p[key]))].sort((a,b)=>a-b);
      let prev=coords[0],at=0;
      return new Map(coords.map(n=>{at+=Math.min(n-prev,1.35)*step;prev=n;return [n,at];}));
    }
    const xs=axis('x',stepX),ys=axis('y',stepY);
    const width=Math.max(...xs.values())+210,height=Math.max(...ys.values())+198;
    const nodes=[],links=[],regions=[],seen=new Set();
    const positions=new Map(points.map(p=>[p.room.id,{...p,x:105+xs.get(p.x),y:118+ys.get(p.y)}]));
    for(const {room,known,x,y} of positions.values()){
      for(const door of room.doors){
        const dest=positions.get(door.to),key=[room.id,door.to].sort().join(':');
        if(!dest||(!known&&!dest.known)||seen.has(key))continue;
        seen.add(key);
        const locked=!doorStatus(door,g.exploration).open||g.currentRoom.boss&&!g.roomClear&&[room.id,door.to].includes(g.currentRoom.id);
        const dx=dest.x-x,dy=dest.y-y;
        const bend=Math.abs(dx)>stepX||Math.abs(dy)>stepY;
        const path=bend?`M${x} ${y} Q${(x+dest.x)/2+(dx?0:72)} ${(y+dest.y)/2-(dy?25:80)} ${dest.x} ${dest.y}`:
          `M${x} ${y} H${x+dx/2} V${dest.y} H${dest.x}`;
        links.push(`<path d="${path}" class="${known&&dest.known?'known':''} ${door.shortcut?'shortcut':''} ${locked?'locked':''}"/>`);
      }
      const current=room.id===g.currentRoom.id,selected=room.id===this.mapRoom;
      const lamp=g.exploration.lamps?.includes(room.id),mark=g.exploration.pencilMark;
      const pinned=getRoom(mark?.roomId)?.doors.some(d=>d.id===mark.doorId&&d.to===room.id);
      const label=known?room.name:'未探路口';
      nodes.push(`<g class="map-node ${known?'visited':''} ${current?'current':''} ${selected?'selected':''}" data-action="atlas-room" data-id="${room.id}" role="button" tabindex="0" aria-pressed="${selected}" aria-label="${esc(label)}${current?'，你在这里':''}" transform="translate(${x},${y})">
        <title>${esc(label)}</title><path class="node-hit" d="M-73-40h146v93H-73z"/>
        ${known?terrainStamp(room,current?g.player:null):'<path class="unknown-sign" d="M-8 8V-2q0-6 8-10 8 4 8 10V8Z"/>'}
        <text y="37">${esc(label)}</text>${current||pinned||lamp?`<text class="map-marker" y="53">${[current?'你在这里':'',lamp?'归航灯':'',pinned?'圈记':''].filter(Boolean).join(' · ')}</text>`:''}</g>`);
    }
    for(const d of DISTRICTS){
      const rooms=[...positions.values()].filter(p=>p.known&&p.room.district===d.id);
      if(!rooms.length)continue;
      const x=Math.min(...rooms.map(p=>p.x))-72,y=Math.min(...rooms.map(p=>p.y))-64;
      regions.push(`<text class="region-name" x="${x}" y="${y+6}">${esc(d.name)}</text>`);
    }
    return `<svg class="world-map" style="--sheet-w:${width}px;--sheet-h:${height}px" viewBox="0 0 ${width} ${height}" role="group" aria-label="世界地图">${regions.join('')}<g class="map-links">${links.join('')}</g>${nodes.join('')}</svg>`;
  }

  map() {
    const opening=this.screen!=='map',g=this.game;
    if(opening){this.mapRoom=g.currentRoom.id;this.mapFit=true;}
    const focusAction=document.activeElement?.closest('[data-action]')?.dataset.action;
    this.screen='map';
    const selected=getRoom(this.mapRoom),known=g.exploration.visited.includes(selected.id);
    const route=this.selectedRoute(),current=selected.id===g.currentRoom.id;
    let detail=known?(selected.districtName||regionNames[selected.biome]):'未踏足的区域';
    if(route){
      const {room,door}=route,status=doorStatus(door,g.exploration);
      const floor=door.y===room.ground?'地面':'高台';
      const side=door.x<room.width/3?'左侧':door.x>room.width*2/3?'右侧':'中部';
      const from=door.walk?`${floor}${door.walk.side>0?'向右走':'向左走'}`:`${side}${floor}按 E 进入`;
      detail=room.boss&&room.id===g.currentRoom.id&&!g.roomClear?'击败首领后开放':
        status.open?`${room.name} · ${from}`:status.reason;
    }else if(current)detail=nextObjective(g.exploration);
    const marked=route&&g.exploration.pencilMark?.doorId===route.door.id;
    const lit=g.exploration.lamps?.includes(selected.id),reason=lit&&!current?g.travelStatus(selected.id):'';
    const plate=selected.district||({forest:'rose',ruins:'script',water:'tide',astral:'moon'}[selected.biome]);
    this.panel(`<header class="atlas-heading"><div><p>已踏足 ${g.exploration.visited.length} / ${g.rooms.length}</p><h2>城堡全图</h2></div><button data-action="map" class="return-to-game">收起 <kbd>M</kbd></button></header>
      <div class="map-paper world-paper ${this.mapFit?'fit':''}" style="--engraving:url('./assets/atlas/${g.currentRoom.district||({forest:'rose',ruins:'script',water:'tide',astral:'moon'}[g.currentRoom.biome])}.webp')" tabindex="0" role="region" aria-label="世界地图，方向键或拖动平移">${this.mapSvg()}</div>
      <div class="chart-tools"><p class="atlas-key"><span><i class="legend-route"></i>通路</span><span><i class="legend-route shortcut"></i>捷径</span><span><i class="legend-route sealed"></i>封印</span></p><div><button data-action="atlas-fit" aria-pressed="${this.mapFit}">看全图</button><button data-action="atlas-current">回到脚下</button></div></div>
      <footer class="chart-place" aria-live="polite">${known?`<img src="./assets/atlas/${plate}.webp" alt="">`:''}<div><strong>${esc(known?selected.name:'未探路口')}</strong><p>${esc(detail)}</p>${reason?`<small>${esc(reason)}</small>`:''}</div>
      ${lit&&!current?`<button class="chart-action" data-action="atlas-travel" data-id="${selected.id}" ${reason?'disabled':''}>传送到灯旁</button>`:route?`<button class="chart-action" data-action="atlas-pencil" aria-pressed="${!!marked}">${marked?'擦去圈记':'圈记路口'}</button>`:''}</footer>`,true,'map-panel castle-map-panel world-sheet');
    $('stage').dataset.screen='map';
    const panel=document.querySelector('.world-sheet'),paper=panel.querySelector('.map-paper'),node=paper.querySelector('.selected');
    panel.setAttribute('aria-label','城堡全图');this.bindMapPan(paper);
    const svg=paper.querySelector('svg');
    const sizeLabels=()=>{
      const scale=svg.getScreenCTM()?.a||1;
      svg.classList.toggle('distant',scale<.54);
      svg.style.setProperty('--region-type',Math.min(75,Math.max(18,12/scale))+'px');
    };
    sizeLabels();this.chartResize?.disconnect();this.chartResize=new ResizeObserver(sizeLabels);this.chartResize.observe(paper);
    if(!this.mapFit)this.centerMapNode(node);
    const restore=opening?panel.querySelector('[data-action="map"]'):focusAction==='atlas-room'?node:
      [...panel.querySelectorAll('button')].find(button=>button.dataset.action===focusAction)||node;
    restore?.focus({preventScroll:true});
  }
  centerMapNode(node){
    const paper=node?.closest('.map-paper');if(!paper)return;
    const a=node.getBoundingClientRect(),b=paper.getBoundingClientRect();
    paper.scrollLeft+=a.x-b.x-(paper.clientWidth-a.width)/2;
    paper.scrollTop+=a.y-b.y-(paper.clientHeight-a.height)/2;
  }

  bindMapPan(paper){
    let drag=null;
    paper.addEventListener('pointerdown',event=>{
      if(event.pointerType!=='mouse'||event.button!==0||event.target.closest('[data-action]'))return;
      drag={x:event.clientX,y:event.clientY,left:paper.scrollLeft,top:paper.scrollTop};
      paper.setPointerCapture(event.pointerId);paper.classList.add('dragging');event.preventDefault();paper.focus({preventScroll:true});
    });
    paper.addEventListener('pointermove',event=>{if(drag){paper.scrollLeft=drag.left+drag.x-event.clientX;paper.scrollTop=drag.top+drag.y-event.clientY;}});
    for(const type of ['pointerup','pointercancel','lostpointercapture'])paper.addEventListener(type,()=>{drag=null;paper.classList.remove('dragging');});
  }

  end(victory) {
    this.screen = 'end';
    const game = this.game;
    const stats = game.stats || {};
    const time = Math.floor(stats.time || 0);
    const canRestore = !victory && Boolean(game.exploration?.checkpoint) && typeof game.resumeCheckpoint === 'function';
    this.panel(`<div class="panel-topline">${victory?'星光终会抵达':'旅人的星灯，仍在等待'}</div><div class="result-star">${victory?'✦':'✧'}</div><h2>${victory?'这一次，星光因你闪耀。':'你的故事，还没有结束。'}</h2><p class="panel-sub">${victory?'最后一颗星重新亮起。所有走过的路，都成为了此刻的光。':'回到最近的休息点，重新准备这场冒险。'}</p><div class="result-stat-grid"><div><b>${Math.round(stats.score || 0)}</b><span>旅程得分${game.hard?' · 挑战':''}</span></div><div><b>${stats.kills || 0}</b><span>击败敌人</span></div><div><b>${stats.maxCombo || 0}</b><span>最高连奏</span></div><div><b>${String(Math.floor(time/60)).padStart(2,'0')}:${String(time%60).padStart(2,'0')}</b><span>冒险时长</span></div></div><p class="panel-sub">探索 ${visitedSet(game).size} 个区域 · 收获 ${(game.boons || []).length} 项星之祝福 · 历次最高 ${Math.round(game.best?.score || 0)} 分</p><div class="panel-actions">${canRestore?'<button class="primary" data-action="checkpoint">返回休息点 <span>→</span></button>':''}<button class="${canRestore?'secondary':'primary'}" data-action="restart">开始新的旅程 <span>→</span></button><button class="quiet" data-action="title">返回标题</button></div>`,true);
  }

  toast(text, sub = '') {
    clearTimeout(this.toastTimer);
    const box = $('toast');
    box.querySelector('b').textContent = text;
    box.querySelector('span').textContent = sub;
    box.classList.add('visible');
    this.toastTimer = setTimeout(()=>box.classList.remove('visible'),2600);
  }

  update(dt = .016) {
    this.clock += dt;
    if (this.clock < .08) return;
    this.clock = 0;
    const game = this.game, player = game.player;
    if (!player || game.mode === 'title') return;
    const character = typeof player.character === 'object' ? player.character : this.selectedCharacter();
    const kit = classKit(character);
    const id = character?.id || '';
    const hp = Math.max(0, player.hp || 0), maxHp = player.maxHp || 100, energy = Math.min(100,player.energy || 0);
    $('hud-name').textContent = character?.characterName || character?.name || '旅人';
    if ($('hud-portrait').dataset.character !== id) {
      $('hud-portrait').classList.remove('image-unavailable');
      if (character?.portrait) $('hud-portrait').src = character.portrait; else $('hud-portrait').removeAttribute('src');
      $('hud-portrait').dataset.character = id;
      $('hud-traits').innerHTML = [character?.classIcon,character?.elementIcon].filter(Boolean).map(src=>`<img src="${esc(src)}" alt="">`).join('');
      $('hud-traits').title = `${character?.className || ''} · ${character?.elementName || ''}`;
      $('ult-slot').title=kit.ultimate;
      $('skill-slot').title=kit.desc;
    }
    $('hud-hp-text').textContent = `${Math.ceil(hp)} / ${Math.ceil(maxHp)}`;
    $('hud-hp').style.width = pct(hp/maxHp*100);
    $('hud-energy').style.width = pct(energy);
    $('hud-energy-text').textContent = Math.floor(energy);
    $('hud-shield').textContent = player.shield>0?`◇ ${Math.ceil(player.shield)}`:'';
    $('hud').classList.toggle('low-health',hp/maxHp<.3);
    $('hud-score').textContent = Math.round(game.stats?.score || 0);
    const visited = visitedSet(game);
    $('hud-room-count').textContent = `${game.currentRoom?.districtName || regionNames[game.currentRoom?.biome] || '星间世界'}${game.hard?' · 挑战':''}`;
    $('hud-room-name').textContent = game.currentRoom?.name || '星光之路';
    $('hud-progress').textContent = `已探索 ${visited.size} / ${game.rooms.length}`;
    $('hud').classList.toggle('show-location', Boolean(game.recital) || game.roomTime < 3.2);
    if(game.recital){
      const run=game.recital,part=PARTS[run.part],slot=$('recital-instrument');
      $('hud-room-count').textContent=`星谱剧场 · 第${['一','二','三'][run.act]}幕`;
      $('hud-progress').textContent=run.act===2?'终幕独奏':`第 ${run.wave+1} / 2 组 · 剩余 ${game.enemies.filter(e=>e.hp>0).length} 名`;
      slot.style.setProperty('--part',part.color);slot.classList.toggle('ready',run.notes===3);
      slot.querySelector('b').textContent=part.name;slot.querySelector('small').textContent=run.notes===3?'可演奏':`${run.notes} / 3`;
      slot.setAttribute('aria-label',part.name+(run.notes===3?'，可演奏':'，音符 '+run.notes+'/3'));
      slot.querySelectorAll('i').forEach((pip,i)=>pip.classList.toggle('lit',i<run.notes));
    }
    $('hud-combo').textContent = player.combo || 0;
    const rank = player.combo>=50?'SS':player.combo>=30?'S':player.combo>=15?'A':player.combo>=6?'B':'C';
    $('combo-rank').textContent = rank;
    $('combo-box').dataset.rank = rank;
    $('combo-box').classList.toggle('visible',(player.combo || 0)>1);
    $('combo-track').style.width = pct((player.comboTimer || 0)/3.5*100);
    for (const mark of document.querySelectorAll('[data-mark]')) {
      const active = Boolean(player.marks?.[mark.dataset.mark]);
      mark.classList.toggle('active',active);
      mark.setAttribute('aria-label',mark.title+(active?'已点亮':'未点亮'));
    }
    const readout=classReadout(game);
    const skill=$('skill-slot'),touchSkill=document.querySelector('[data-input="spell"]');
    skill.hidden=!player.charging && player.skillCd<=.05 && !readout.skill;
    const ready=player.charging&&player.charge>=1;
    const status=player.skillCd>.05?`冷却 ${player.skillCd.toFixed(1)} 秒`:player.charging?(ready?'蓄满 · 松开释放':`蓄力 ${Math.floor(player.charge*100)}%`):(readout.skill||kit.skill);
    skill.querySelector('b').textContent=status;skill.classList.toggle('ready',ready);skill.classList.toggle('cooling',player.skillCd>.05);
    touchSkill.textContent=player.skillCd>.05?`${player.skillCd.toFixed(1)}s`:player.charging?(ready?'释放':`${Math.floor(player.charge*100)}%`):(readout.skill?'收束':kit.touch);
    touchSkill.classList.toggle('ready',ready);
    const meter=$('class-state');

    meter.style.setProperty('--job-color',readout.color);meter.classList.toggle('ready',readout.ready);
    meter.querySelector('.job-name').textContent=`${readout.label} ${readout.value}/${readout.max}`;
    meter.querySelector('.job-hint').textContent=readout.brief;
    meter.title=readout.hint;
    meter.setAttribute('aria-label',meter.querySelector('.job-name').textContent+'，'+readout.hint);
    document.querySelector('[data-input="attack"]').textContent=readout.action;
    $('ult-slot').hidden=energy<100;
    document.querySelector('[data-input="ultimate"]').classList.toggle('ready',energy>=100);
    $('ult-slot').classList.toggle('ready',energy>=100);
    const interaction = game.interaction;
    const walking=interaction?.type==='door'&&game.canWalk(interaction.target);
    $('exit-hint').classList.toggle('hidden',!interaction || walking || game.mode!=='playing');
    if(interaction&&!walking)$('exit-hint').innerHTML=`<kbd>E</kbd><span><b>${esc(interaction.label || '互动')}</b>${interaction.detail?`<small>${esc(interaction.detail)}</small>`:''}</span><i>→</i>`;
    const boss = game.enemies?.find(enemy=>enemy.boss && enemy.hp>0);
    $('boss-hud').classList.toggle('hidden',!boss);
    $('hud').classList.toggle('has-boss',Boolean(boss));
    if (boss) {
      $('boss-name').textContent = boss.name || '守望者';
      const warning=game.threats?.find(t=>t.sourceId===boss.id&&t.delay>0&&t.life>0&&t.label);
      $('boss-phase').textContent = boss.broken>0 ? `破防 ${boss.broken.toFixed(1)} 秒 · 伤害 +50%` : warning?.label || `第${['一','二','三'][Math.min(3,boss.phase||1)-1]}阶段`;
      if(boss.kind==='lyre')$('boss-phase').textContent=lyreCue(boss);
      $('boss-fill').style.width = pct(boss.hp/(boss.maxHp || boss.hp)*100);
      $('boss-stagger').style.width = boss.broken > 0 ? '100%' : pct((boss.stagger || 0)/(boss.maxStagger || 200)*100);
      $('boss-hud').classList.toggle('broken',boss.broken > 0);
    }
    const boons = game.boons || [];
    const boonKey = boons.map(boon=>`${boon.id || boon}:${boon.stacks || 1}`).join('|');
    if (boonKey !== this.lastBoons) {
      this.lastBoons = boonKey;
      const active = activeSynergies(boons);

      $('build-count').textContent = active.length?`${active.length} 连携`:'构筑';
      $('build-button').classList.toggle('active',active.length>0);
    }
  }
}
