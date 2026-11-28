import {loadCatalog, compatibleWeapons, CLASS_NAMES, ELEMENT_NAMES, fallbackCharacters} from './catalog.js';
import {doorStatus,getRoom,nextObjective} from './world.js';
import {DISTRICTS} from './castle-world.js';
import {localMapSvg,mapExits,overviewRooms} from './atlas.js';
import {BOONS, SYNERGIES, TIER_LABELS, activeSynergies, synergyHintFor} from './data.js';
import {classKit} from './class-combat.js';
import {classReadout} from './class-state.js';
import {encounterProfile} from './encounters.js';

const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct = n => `${Math.max(0, Math.min(100, Number(n) || 0))}%`;
const PAGE_SIZE = 24;
const controls = character => {const kit=classKit(character);return `<div class="class-guide"><b>${kit.name} · ${kit.primary}</b><p>${kit.desc}</p><p>基础蓄满 ${kit.chargeTime} 秒 · K 轻放 / 蓄满冷却 ${kit.cooldown.join(' / ')} 秒，攻速会缩短冷却。${character?.classId===2?'圣歌收束冷却 2.2 秒。':''}<br>J 普攻、K 技能与 Q 终结分别使用对应祝福；持续领域也能触发命中祝福，终结伤害不回能。</p></div><div class="control-grid"><span><kbd>A / D · ← / →</kbd>移动</span><span><kbd>空格 · ↓ 空格</kbd>跳跃 / 二段跳 · 下穿平台</span><span><kbd>J · ↑ J</kbd>${kit.primary} / 上挑式</span><span><kbd>↓ J</kbd>空中下坠攻击</span><span><kbd>轻按 / 按住 K → 松开</kbd>${kit.skill}</span><span><kbd>Shift / L</kbd>闪身 / 完美闪避</span><span><kbd>Q</kbd>${kit.ultimate}</span><span><kbd>E</kbd>互动 / 经过门扉</span><span><kbd>M</kbd>探索地图</span><span><kbd>Esc</kbd>暂停 / 返回</span></div>`;};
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
    this.weapon = null;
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
      if(['Enter','Space'].includes(event.code)&&event.target.matches?.('.map-node[data-action],.atlas-exit[data-action]')){event.preventDefault();this.action(event.target).catch(error=>this.failure(error));return;}
      if (event.code === 'Escape' && ['library','weapons','help'].includes(this.screen)) {
        event.preventDefault();
        this.title();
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
      this.selected = this.catalog.characters[0]?.id || null;
      this.catalogError = '';
    } catch (error) {
      this.catalogError = '完整角色目录暂未载入，可用备用旅人进入游戏。';
      this.catalog = {characters:fallbackCharacters,weapons:[],stats:{forms:fallbackCharacters.length}};
      this.game.catalog = this.catalog;
      this.selected = fallbackCharacters[0].id;
      console.warn('角色目录加载失败', error);
    }
    if (this.screen === 'title') this.title();
  }

  selectedCharacter() {
    return this.catalog.characters.find(c => c.id === this.selected) || this.catalog.characters[0];
  }

  async action(button) {
    const action = button.dataset.action;
    const game = this.game;
    if (action === 'library') this.library();
    else if (action === 'weapons') this.weapons();
    else if (action === 'select-card') {
      this.selected = button.dataset.id;
      this.weapon = null;
      this.renderLibraryResults();
    } else if (action === 'select-weapon') {
      this.weapon = this.catalog.weapons.find(w => w.id === button.dataset.id) || null;
      this.weapons();
    } else if (action === 'default-weapon') {
      this.weapon = null;
      this.weapons();
    } else if (action === 'page') {
      this.page = Math.max(0, this.page + Number(button.dataset.step));
      this.renderLibraryResults();
    } else if (action === 'clear-filters') {
      this.filters = {query:'',title:'',class:'',element:'',form:''};
      this.page = 0;
      this.library();
    } else if (action === 'start') {
      if (this.busy) return;
      const hard = Boolean($('hard-mode')?.checked);
      await this.ready;
      const character = this.selectedCharacter();
      if (!character) return;
      this.busy = true;
      this.loading('正在打开星光之门', `准备 ${character.name} 的原作模型与战斗装备`);
      try { await game.start(character, hard, this.weapon); } finally { this.busy = false; }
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
    else if (action === 'atlas-room') {if(game.exploration.visited.includes(button.dataset.id)){this.mapRoom=button.dataset.id;this.mapView='local';this.mapMarker=null;this.map();}}
    else if (action === 'atlas-view') {this.mapView=button.dataset.id;this.map();}
    else if (action === 'atlas-marker') {
      this.mapMarker=button.dataset.id;this.focusMapMarker();
      const target=button.matches('.atlas-exit')?document.querySelector(`.atlas-exit-card[data-id="${this.mapMarker}"]`):document.querySelector('.map-paper');
      target?.scrollIntoView({block:'nearest'});
    }
    else if (action === 'atlas-district') {this.mapDistrict=button.dataset.id;this.map();}
    else if (action === 'atlas-zoom') {const key=this.mapView==='local'?'localZoom':'mapZoom';this[key]=Math.max(.8,Math.min(1.8,Math.round(((this[key]||1)+Number(button.dataset.step))*10)/10));this.map();}
    else if (action === 'atlas-reset') {this[this.mapView==='local'?'localZoom':'mapZoom']=1;this.map();}
    else if (action === 'atlas-current') {this.mapRoom=game.currentRoom.id;this.mapDistrict=game.currentRoom.district||'old';this.mapMarker=null;this.map();}
    else if (action === 'atlas-travel') game.travelTo(button.dataset.id);
    else if (action === 'build') { if (game.mode === 'playing') game.pause(); if (game.mode === 'paused') this.build(); }
    else if (action === 'pause') game.pause();
    else if (action === 'resume') game.resume();
    else if (action === 'restart') await game.restart();
    else if (action === 'title') game.toTitle();
    else if (action === 'boon') game.chooseBoon(button.dataset.id);
    else if (action === 'help') this.help();
    else if (action === 'back-title') this.title();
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
    return `<div class="portrait-art ${className}"><div class="portrait-halo">${character.portrait?`<img src="${esc(character.portrait)}" alt="${esc(character.name)}" decoding="async">`:'<span>✦</span>'}</div><b>${esc(character.characterName || character.name)}</b><span>${esc(character.className || '原作旅人')} · ${esc(character.elementName || '星光')}</span><small>战斗中使用对应原作模型</small></div>`;
  }

  title() {
    this.screen = 'title';
    $('stage').dataset.screen = 'title';
    $('hud').classList.add('hidden');
    const character = this.selectedCharacter();
    const stats = this.catalog.stats;
    const canContinue = typeof this.game.hasRun === 'function' && this.game.hasRun();
    $('overlay').innerHTML = `<div class="title-screen"><div class="title-scenic"></div><header class="title-header"><div class="brand-symbol"><i>✧</i><span>星间旅人</span><em>ASTRA</em></div><span class="edition">探索 · 连奏 · 星之祝福</span></header><div class="title-copy"><div class="eyebrow"><span></span> 追随微光，抵达未知</div><h1>让星光<br>成为你的路。</h1><p class="title-desc">穿越高塔、古树与群星水道。<br>在交织的世界里，寻找只属于你的战斗节奏。</p><div class="title-counts"><span><b>${stats.forms || '—'}</b>角色形态</span><span><b>${stats.weapons || '—'}</b>武器外观</span><span><b>${stats.titles || '—'}</b>原作作品</span></div><button class="selected-traveler" data-action="library" ${!character?'disabled':''}>${character?.portrait?`<img src="${esc(character.portrait)}" alt="">`:'<i>✦</i>'}<span><small>本次旅人 · 点击更换</small><b>${esc(character?.name || '正在加载角色图鉴')}</b><em>${esc(character?.className || '')}${character?.elementName?' · '+esc(character.elementName)+'属性':''}</em></span><strong>↗</strong></button><button class="weapon-link" data-action="weapons" ${!character?'disabled':''}><span>◇</span><b>${esc(this.weapon?.name || '原作默认武装')}</b><small>更换装备 →</small></button><div class="start-row"><button class="primary start-button" data-action="start" ${!character?'disabled':''}>开启新的旅程 <span>→</span></button>${canContinue?'<button class="secondary continue-button" data-action="continue">继续旅程</button>':'<button class="quiet" data-action="help">旅人手册 ↗</button>'}</div><label class="hard-toggle"><input type="checkbox" id="hard-mode">挑战模式 <span>更强的敌人，更高的得分</span></label>${this.catalogError?`<p class="catalog-error">${esc(this.catalogError)}</p>`:''}</div><div class="title-art"><div class="art-orbit"></div><div class="art-cross north">✦</div><div class="art-cross south">✧</div><div class="title-card">${this.characterArt(character)}</div><div class="art-caption"><span>本次旅人的星之卡牌</span><b>${esc(character?.title || '每一束微光，都有自己的旅程。')}</b></div></div><footer class="title-footer"><span>原作素材 · 非官方同人作品</span><span>剑纹 × 星纹 × 风纹 = 共鸣</span><button class="quiet" data-action="help">操作说明</button></footer></div>`;
  }

  updateSelection() { this.title(); }

  library() {
    this.screen = 'library';
    const titles = new Map();
    for (const character of this.catalog.characters) titles.set(String(character.titleId || character.title), character.title || '其他作品');
    this.panel(`<div class="library-heading"><div><div class="panel-topline">星光图鉴</div><h2>相遇，不止一种可能。</h2></div><button class="secondary" data-action="back-title">完成选择 <span>→</span></button></div><div class="library-filters"><label class="search-field"><span>⌕</span><input data-filter="query" value="${esc(this.filters.query)}" placeholder="搜索角色、作品或卡牌编号" aria-label="搜索角色、作品或卡牌编号"></label><select data-filter="title" aria-label="筛选作品"><option value="">全部作品</option>${[...titles].sort((a,b)=>a[1].localeCompare(b[1],'zh-CN')).map(([id,name])=>`<option value="${esc(id)}" ${this.filters.title===id?'selected':''}>${esc(name)}</option>`).join('')}</select><select data-filter="class" aria-label="筛选职业"><option value="">全部职业</option>${CLASS_NAMES.map((name,i)=>`<option value="${i}" ${this.filters.class===String(i)?'selected':''}>${name}</option>`).join('')}</select><select data-filter="element" aria-label="筛选属性"><option value="">全部属性</option>${ELEMENT_NAMES.map((name,i)=>`<option value="${i}" ${this.filters.element===String(i)?'selected':''}>${name}</option>`).join('')}</select><select data-filter="form" aria-label="筛选形态"><option value="">全部形态</option><option value="base" ${this.filters.form==='base'?'selected':''}>初始形态</option><option value="evolved" ${this.filters.form==='evolved'?'selected':''}>进化形态</option></select></div><div class="library-body"><div class="library-list"><div class="library-count" id="library-count"></div><div class="character-grid" id="character-grid"></div><div class="library-pagination" id="library-pagination"></div></div><aside class="library-detail" id="library-detail"></aside></div>`,true,'library-panel');
    this.renderLibraryResults();
  }

  renderLibraryResults() {
    if (this.screen !== 'library' || !$('character-grid')) return;
    const filters = this.filters;
    const query = filters.query.trim().toLowerCase();
    const list = this.catalog.characters.filter(character => (!query || (character.search || character.name.toLowerCase()).includes(query)) && (!filters.title || String(character.titleId || character.title) === filters.title) && (filters.class === '' || String(character.classId) === filters.class) && (filters.element === '' || String(character.elementId) === filters.element) && (!filters.form || Boolean(character.evolved) === (filters.form === 'evolved')));
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    this.page = Math.min(this.page, pages - 1);
    $('library-count').innerHTML = `<span>找到 <b>${list.length}</b> 种形态 <small>共 ${this.catalog.characters.length} 种</small></span><button class="quiet" data-action="clear-filters">清除筛选</button>`;
    $('character-grid').innerHTML = list.slice(this.page * PAGE_SIZE, (this.page + 1) * PAGE_SIZE).map(character => `<button class="character-tile ${this.selected===character.id?'active':''}" data-action="select-card" data-id="${esc(character.id)}" style="--element:${esc(character.color || '#d7b879')}" aria-pressed="${this.selected===character.id}" title="${esc(character.name)} · ${esc(character.title)}"><span class="tile-avatar">${character.portrait?`<img src="${esc(character.portrait)}" alt="" loading="lazy" decoding="async">`:'✦'}<i>${esc(character.elementName || '星')}</i>${character.evolved?'<em>进化</em>':''}</span><b>${esc(character.characterName || character.name)}</b><small>${esc(character.className || '旅人')} · ${'★'.repeat(Math.min(5,character.rarity || 1))}</small></button>`).join('') || '<div class="empty-result"><b>暂时没有相符的旅人</b><span>试试角色名、作品名，或减少筛选条件。</span><button class="secondary" data-action="clear-filters">清除筛选</button></div>';
    $('library-pagination').innerHTML = `<button class="secondary" data-action="page" data-step="-1" ${this.page===0?'disabled':''}>← 上一页</button><span>${this.page + 1} / ${pages}</span><button class="secondary" data-action="page" data-step="1" ${this.page>=pages-1?'disabled':''}>下一页 →</button>`;
    const character = this.selectedCharacter();
    $('library-detail').innerHTML = character ? `<div class="detail-card-art">${this.characterArt(character)}</div><div class="detail-meta"><span class="detail-element" style="--element:${esc(character.color || '#d7b879')}">${esc(character.elementName || '星')} · ${esc(character.className || '旅人')}</span><h3>${esc(character.name)}</h3><p class="detail-title">${esc(character.title || '原作旅人')}</p><p>${esc(character.desc || '使用对应原作模型踏上旅程。')}</p><div class="detail-stats"><span><b>${character.hp || 100}</b>生命</span><span><b>${Math.round((character.damage || 1)*100)}%</b>力量</span><span><b>${character.speed || 330}</b>速度</span></div><button class="primary" data-action="back-title">与她一同启程 <span>→</span></button></div>` : '';
  }

  weapons() {
    this.screen = 'weapons';
    const character = this.selectedCharacter();
    if (!character) return this.title();
    const list = compatibleWeapons(character, this.catalog.weapons);
    this.panel(`<div class="library-heading"><div><div class="panel-topline">旅人的武装</div><h2>让每一次出手，都更合心意。</h2><p class="panel-sub">${esc(character.name)} · ${esc(character.className || '旅人')} · ${list.length} 种适配武器</p></div><button class="secondary" data-action="back-title">完成装备 <span>→</span></button></div><div class="weapon-grid"><button class="weapon-card ${!this.weapon?'active':''}" data-action="default-weapon"><span class="weapon-default">✦</span><div><small>原作配置</small><h3>默认武装</h3><p>保留角色原作的默认战斗装备。</p></div><i>${!this.weapon?'已装备':'选择'}</i></button>${list.map(weapon=>`<button class="weapon-card ${this.weapon?.id===weapon.id?'active':''}" data-action="select-weapon" data-id="${esc(weapon.id)}"><img src="${esc(weapon.icon)}" alt="${esc(weapon.name)}" loading="lazy" decoding="async"><div><small>${weapon.dedicated?'角色专用':'职业通用'} · ${'★'.repeat(Math.min(5,weapon.rarity || 1))}</small><h3>${esc(weapon.name)}</h3><p>${esc(weapon.description)}</p></div><i>${this.weapon?.id===weapon.id?'已装备':'选择'}</i></button>`).join('')}</div><p class="panel-footnote">仅显示当前职业可用的通用武器与这张卡牌的专属武器。选择后，外观与攻击加成一同生效。</p>`,true,'weapon-panel');
  }

  loading(title = '正在准备旅程', detail = '装载原作模型与场景') {
    this.screen = 'loading';
    this.panel(`<div class="loading-orbit"><span>✧</span></div><div class="panel-topline">星门将启</div><h2>${esc(title)}</h2><p class="panel-sub">${esc(detail)}</p><div class="loading-track"><i></i></div>`,false,'loading-panel');
  }

  hideOverlay() {
    this.screen = '';
    $('overlay').innerHTML = '';
    $('hud').classList.remove('hidden');
    $('stage').dataset.screen = 'playing';
    $('game').focus({preventScroll:true});
  }

  panel(content, wide = false, extra = '') {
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
    this.panel(`<div class="panel-topline">旅途小憩</div><h2>在下一次出发之前。</h2><p class="panel-sub">冒险已暂停。准备好后，继续寻找远方的光。</p>${controls(this.game.player?.character||this.selectedCharacter())}<label class="settings-row"><span>声音音量</span><input id="volume" aria-label="声音音量" type="range" min="0" max="1" step="0.05" value="${settings.volume ?? .45}"></label><label class="settings-row"><span>减弱镜头震动与动态效果</span><input id="reduce-motion" type="checkbox" ${settings.reducedMotion?'checked':''}></label><div class="panel-actions"><button class="primary" data-action="resume">继续旅程 <span>→</span></button><button class="secondary" data-action="restart">重新开始</button><button class="quiet" data-action="title">返回标题</button></div>`);
  }

  reward(choices) {
    this.screen = 'reward';
    this.panel(`<div class="panel-topline">星之馈赠 · ${this.game.boons.length + 1} 次编织</div><h2>为下一次交锋，选择一颗星。</h2><p class="panel-sub">每项祝福持续整段旅程。成对收集，即可唤醒双星连携。</p><div class="reward-grid">${choices.map(boon => {
      const hint = synergyHintFor(boon.id, this.game.boons);
      const pair = SYNERGIES.find(s => s.pair.includes(boon.id));
      const partner = pair && BOONS.find(b => b.id === pair.pair.find(id => id !== boon.id));
      return `<button class="boon-card ${hint?'has-synergy':''}" data-tier="${esc(boon.tier)}" data-action="boon" data-id="${esc(boon.id)}" style="--boon-color:${esc(boon.color)}"><div class="boon-heading"><span class="boon-tag">${esc(boon.tag)}</span><span class="boon-tier">${esc(TIER_LABELS[boon.tier] || '星芒')}</span></div><span class="boon-symbol">${esc(boon.icon)}</span><h3>${esc(boon.name)}</h3><p>${esc(boon.desc)}</p>${pair?`<div class="synergy-preview ${hint?'ready':''}"><b>${hint?'✦ 选择即唤醒':'◇ 双星连携'} · ${esc(pair.name)}</b><span>${hint?esc(pair.desc):'搭配「'+esc(partner.name)+'」解锁'}</span></div>`:'<div class="synergy-preview"><b>✧ 自由构筑</b><span>为当前战斗节奏增添一份力量</span></div>'}<span class="boon-select">编入星图 <b>↗</b></span></button>`;
    }).join('')}</div>`,true,'reward-panel');
  }

  build() {
    this.screen = 'build';
    const owned = new Set(this.game.boons.map(b => b.id));
    const active = activeSynergies(this.game.boons);
    this.panel(`<div class="library-heading"><div><div class="panel-topline">旅人的星图 · 战斗已暂停</div><h2>让每一份力量，相互回应。</h2><p class="panel-sub">${owned.size} 项祝福 · ${active.length} 组双星连携已唤醒</p></div><button class="secondary" data-action="resume">返回战斗 →</button></div><div class="build-layout"><div class="owned-boons"><h3>已编入的祝福</h3>${this.game.boons.length?this.game.boons.map(b=>`<div class="owned-boon"><i style="color:${esc(b.color)}">${esc(b.icon)}</i><div><b>${esc(b.name)}</b><p>${esc(b.desc)}</p></div></div>`).join(''):'<p class="panel-sub">还没有收获祝福。清理房间后靠近星之祭坛，或探索隐藏秘藏。</p>'}</div><div class="synergy-grid">${SYNERGIES.map(s=>`<article class="synergy-card ${s.pair.every(id=>owned.has(id))?'active':''}"><span>${esc(s.icon)}</span><div><h3>${esc(s.name)} <small>${s.pair.every(id=>owned.has(id))?'已唤醒':s.pair.filter(id=>owned.has(id)).length+' / 2'}</small></h3><p>${esc(s.desc)}</p><div class="synergy-pair">${s.pair.map(id=>`<span class="${owned.has(id)?'owned':''}">${owned.has(id)?'✓':'◇'} ${esc(BOONS.find(b=>b.id===id).name)}</span>`).join('')}</div></div></article>`).join('')}</div></div>`,true,'build-panel');
  }

  mapSvg() {
    const game = this.game;
    const rooms = Array.isArray(game.rooms) ? game.rooms : Object.values(game.rooms || {});
    const points=overviewRooms(rooms,game.exploration,game.currentRoom.id,this.mapDistrict);
    if (!points.length) return '';
    const xMin = Math.min(...points.map(p=>p.x));
    const yMin = Math.min(...points.map(p=>p.y));
    const stepX = 220, stepY = 140;
    const width = (Math.max(...points.map(p=>p.x))-xMin)*stepX+240;
    const height = (Math.max(...points.map(p=>p.y))-yMin)*stepY+160;
    const byId = new Map(points.map(p=>[p.room.id,{...p,x:(p.x-xMin)*stepX+120,y:(p.y-yMin)*stepY+80}]));
    const links = [], nodes = [], seen = new Set();
    for (const {room,known,boundary} of points) {
      const point = byId.get(room.id);
      for (const door of room.doors || []) {
        const end = byId.get(door.to);
        if (!end || (!known&&!end.known)) continue;
        const key = [room.id,door.to].sort().join(':');
        if (seen.has(key)) continue;
        seen.add(key);
        const fighting=game.currentRoom.boss&&!game.roomState.cleared&&(room.id===game.currentRoom.id||door.to===game.currentRoom.id);
        const status = fighting?{open:false,reason:'首领战期间无法离开，击败首领后开放。'}:doorStatus(door,game.exploration);
        const dx=end.x-point.x,dy=end.y-point.y,middleX=(point.x+end.x)/2;
        let path=`M${point.x},${point.y} H${middleX} V${end.y} H${end.x}`;
        if(!dy&&Math.abs(dx)>stepX)path=`M${point.x},${point.y} Q${middleX},${point.y-115} ${end.x},${end.y}`;
        if(!dx&&Math.abs(dy)>stepY)path=`M${point.x},${point.y} Q${point.x+160},${(point.y+end.y)/2} ${end.x},${end.y}`;
        const adjacent=room.id===this.mapRoom||door.to===this.mapRoom;
        links.push(`<path d="${path}" class="${known&&end.known?'known':''} ${!status.open?'locked':''} ${door.shortcut?'shortcut':''} ${adjacent?'adjacent':''}"><title>${esc(room.name)} ↔ ${esc(end.room.name)}：${esc(status.reason||(door.shortcut?'捷径已开启':'可通行'))}</title></path>`);
      }
      const current = room.id === game.currentRoom?.id;
      const checkpoint=game.exploration.lamps?.includes(room.id);
      const caption=current?'● 你在这里':boundary?'↗ '+(room.districtName||'原野与中枢'):!known?'？ 尚未踏入':checkpoint?'✧ 已点亮归航灯':room.boss?'首领区域':room.seal?'纹章守卫':'已探索 · 点击看楼层';
      nodes.push(`<g class="map-node ${known?'visited':''} ${current?'current':''} ${room.id===this.mapRoom?'selected':''} ${boundary?'boundary':''} ${room.boss?'boss':''}" data-room="${room.id}" ${known?`data-action="atlas-room" data-id="${room.id}" role="button" tabindex="0" aria-label="查看${esc(room.name)}楼层"`:''} transform="translate(${point.x},${point.y})"><title>${known?esc(room.route):'尚未探索，仅显示入口连接'}</title><rect x="-83" y="-36" width="166" height="72" rx="12"/><text x="0" y="-6">${known?esc(room.name):boundary?esc(room.districtName||'原野与中枢')+'入口':'未探索区域'}</text><text class="map-marker" x="0" y="19">${esc(caption)}</text></g>`);
    }
    return `<svg class="world-map" style="width:${width*(this.mapZoom||1)}px;height:${height*(this.mapZoom||1)}px" viewBox="0 0 ${width} ${height}" role="group" aria-label="区域连接图，点击已探索区域查看楼层"><g class="map-links">${links.join('')}</g>${nodes.join('')}</svg>`;
  }

  map() {
    const opening=this.screen!=='map';
    if(opening){this.mapRoom=this.game.currentRoom.id;this.mapDistrict=this.game.currentRoom.district||'old';this.mapView='local';this.mapMarker=null;}
    const active=document.activeElement?.closest('[data-action]');
    const focusAction=active?.dataset.action,focusId=active?.dataset.id,focusStep=active?.dataset.step;
    this.screen = 'map';
    const game = this.game;
    const total = Array.isArray(game.rooms) ? game.rooms.length : Object.keys(game.rooms || {}).length;
    const visited = visitedSet(game);
    const current=this.mapRoom===game.currentRoom.id;
    const selected=(current?game.currentRoom:getRoom(this.mapRoom))||game.currentRoom,state=game.exploration.rooms[selected.id];
    const objective=nextObjective(game.exploration);
    const local=this.mapView==='local',zoom=(local?this.localZoom:this.mapZoom)||1;
    const exits=mapExits(selected,state,game.exploration);
    const tabs=[['all','全城'],['old','原野与中枢'],...DISTRICTS.map(d=>[d.id,d.name])];
    const lamps=(game.exploration.lamps||[]).map(id=>{const r=getRoom(id),reason=game.travelStatus(id);return r?.rest?`<button class="atlas-lamp" data-action="atlas-travel" data-id="${id}" ${reason?'disabled':''} title="${esc(reason||'传送至'+r.rest.name)}">✧ ${esc(r.rest.name)}</button>`:'';}).join('');
    const exitList=exits.map(({door,number,open,reason,position})=>`<button class="atlas-exit-card ${open?'open':'locked'}" data-action="atlas-marker" data-id="${number}" aria-pressed="${String(this.mapMarker)===String(number)}"><span class="atlas-exit-number">${number}</span><span><b>${esc(door.label)}</b><small>${position} · ${open?(door.shortcut?'捷径已开启':'可通行'):'暂未开放'}</small><em>${esc(open?'到达对应编号门扉，按 E 进入。':reason)}</em></span><span aria-hidden="true">${open?'↗':'×'}</span></button>`).join('');
    this.panel(`<header class="atlas-heading"><div><span class="panel-topline">星间舆图 · 探索已暂停</span><h2><i aria-hidden="true">●</i> ${esc(game.currentRoom.name)}</h2><p>当前位置 · 已探索 ${visited.size} / ${total} 区域</p></div><button class="secondary" data-action="map"><kbd>M / Esc</kbd> 返回冒险</button></header>
      <div class="atlas-objective"><b>当前目标</b><span>${esc(objective)}</span></div>
      <nav class="atlas-views" aria-label="地图类型"><button data-action="atlas-view" data-id="local" aria-pressed="${local}">楼层地图 <small>看平台与出口</small></button><button data-action="atlas-view" data-id="world" aria-pressed="${!local}">区域路线 <small>看各区域连接</small></button></nav>
      <section class="atlas-content"><div class="atlas-toolbar"><div><h3>${local?esc(selected.name)+' · 楼层':esc(tabs.find(([id])=>id===this.mapDistrict)?.[1]||'全城')+' · 区域路线'}</h3><p>${local?(current?'按实际场景的左右和高低绘制。点击编号，查看出口说明。':'正在查看已探索区域；当前位置仍在'+esc(game.currentRoom.name)+'。'):'连线表示门扉连接，实际出口位置请查看楼层地图。'}</p></div><button data-action="atlas-current">◎ 定位当前位置</button></div>
      ${!local?`<nav class="atlas-tabs" aria-label="城堡分区">${tabs.map(([id,name])=>`<button data-action="atlas-district" data-id="${id}" aria-pressed="${this.mapDistrict===id}">${name}</button>`).join('')}</nav>`:''}
      <div class="atlas-workspace ${local?'is-local':'is-world'}"><div class="atlas-canvas-section"><div class="atlas-zoom"><span>拖动画布浏览 · 触屏可滑动</span><button data-action="atlas-zoom" data-step="-.2" aria-label="缩小地图" ${zoom<=.8?'disabled':''}>−</button><button data-action="atlas-reset" aria-label="重置地图缩放">${Math.round(zoom*100)}%</button><button data-action="atlas-zoom" data-step=".2" aria-label="放大地图" ${zoom>=1.8?'disabled':''}>＋</button></div>
      <div class="map-paper ${local?'local-paper':'world-paper'}" tabindex="0" role="region" aria-label="${local?'可滚动楼层地图':'可滚动区域路线图'}">${local?localMapSvg(selected,state,game.exploration,current?game.player:null,this.localZoom||1):this.mapSvg()||'<p class="atlas-unknown">尚未发现这个分区的入口。可先返回当前位置继续探索。</p>'}</div>
      <div class="atlas-legend" aria-label="地图图例">${local?'<span><i class="here">▶</i>你在这里</span><span><i class="exit">1</i>可通行出口</span><span><i class="locked">2</i>封印出口</span><span><i class="lamp">灯</i>归航灯</span><span><i class="seal">印</i>纹章</span><span><i class="switch">机</i>机关</span><span><i class="treasure">宝</i>秘藏</span><span><i class="moving"></i>移动平台</span><span><i class="hazard"></i>危险地面</span><span><i class="fog"></i>未勘探</span>':'<span><i class="here">●</i>当前位置</span><span><i class="known"></i>已探索区域</span><span><i class="fog"></i>未探索区域</span><span><i class="passage"></i>可通行</span><span><i class="blocked"></i>仍有封印</span><span><i class="boundary">↗</i>跨分区入口</span>'}</div></div>
      ${local?`<aside class="atlas-exits" aria-label="出口与通行条件"><h3>从这里可以去哪</h3><p>编号与楼层图一一对应</p><div>${exitList||'<p class="atlas-empty">还没有发现出口。沿浅色区域继续探索，靠近门扉后会记录在地图上。</p>'}</div>${exits.length<selected.doors.length?`<p class="atlas-unseen">还有 ${selected.doors.length-exits.length} 处出口尚未勘探。</p>`:''}<p class="atlas-tip">浅色是已勘探范围，灰色部分尚未走近。<br>下穿平台：↓ + 空格。</p></aside>`:''}</div></section>
      <details class="atlas-progress"><summary>纹章进度与归航灯传送</summary><div class="seal-strip">${DISTRICTS.map(d=>`<span class="${game.exploration.flags[d.seal]?'lit':''}">${game.exploration.flags[d.seal]?'✦':'◇'} ${d.sealName}</span>`).join('')}</div><div class="atlas-travel"><b>归航灯传送</b><p>靠近已点亮的归航灯，并击退附近敌人后，可选择目的地。</p><div>${lamps||'<small>在归航灯旁按 E 点亮第一盏灯。</small>'}</div></div></details>`,true,'map-panel castle-map-panel');
    $('stage').dataset.screen='map';
    const panel=document.querySelector('.castle-map-panel');panel.setAttribute('aria-label','探索地图');
    const paper=panel.querySelector('.map-paper');
    const node=local?paper.querySelector('.atlas-player')||paper.querySelector('.atlas-exit'):paper.querySelector('.map-node.selected')||paper.querySelector('.map-node.current');
    this.centerMapNode(node);
    this.bindMapPan(paper);
    if(local&&this.mapMarker)this.focusMapMarker();
    const restore=[...panel.querySelectorAll('[data-action]')].find(button=>button.dataset.action===focusAction&&button.dataset.id===focusId&&button.dataset.step===focusStep);
    (opening?panel.querySelector('[data-action="map"]'):restore||panel.querySelector(`[data-action="atlas-view"][data-id="${this.mapView}"]`))?.focus({preventScroll:true});
  }

  centerMapNode(node){
    const paper=node?.closest('.map-paper');if(!paper)return;
    const a=node.getBoundingClientRect(),b=paper.getBoundingClientRect();
    paper.scrollLeft+=a.x-b.x-(paper.clientWidth-a.width)/2;
    paper.scrollTop+=a.y-b.y-(paper.clientHeight-a.height)/2;
  }

  focusMapMarker(){
    const panel=document.querySelector('.castle-map-panel');if(!panel)return;
    for(const node of panel.querySelectorAll('[data-action="atlas-marker"]')){
      const selected=node.dataset.id===String(this.mapMarker);node.classList.toggle('selected',selected);node.setAttribute('aria-pressed',String(selected));
    }
    this.centerMapNode(panel.querySelector(`.atlas-exit[data-id="${this.mapMarker}"]`));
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
    this.panel(`<div class="panel-topline">${victory?'星光终会抵达':'旅人的星灯，仍在等待'}</div><div class="result-star">${victory?'✦':'✧'}</div><h2>${victory?'这一次，星光因你闪耀。':'你的故事，还没有结束。'}</h2><p class="panel-sub">${victory?'最后一颗星重新亮起。所有走过的路，都成为了此刻的光。':'回到最近的休息点，重新准备这场冒险。'}</p><div class="result-stat-grid"><div><b>${Math.round(stats.score || 0)}</b><span>旅程得分${game.hard?' · 挑战':''}</span></div><div><b>${stats.kills || 0}</b><span>击败敌人</span></div><div><b>${stats.maxCombo || 0}</b><span>最高连奏</span></div><div><b>${String(Math.floor(time/60)).padStart(2,'0')}:${String(time%60).padStart(2,'0')}</b><span>冒险时长</span></div></div><p class="panel-sub">探索 ${visitedSet(game).size} 个区域 · 收获 ${(game.boons || []).length} 项星之祝福 · 历次最高 ${Math.round(game.best?.score || 0)} 分</p><div class="panel-actions">${canRestore?'<button class="primary" data-action="checkpoint">返回休息点 <span>→</span></button>':''}<button class="${canRestore?'secondary':'primary'}" data-action="restart">开始新的旅程 <span>→</span></button><button class="quiet" data-action="title">回到起点</button></div>`,true);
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
    const id = character?.id || '';
    const hp = Math.max(0, player.hp || 0), maxHp = player.maxHp || 100, energy = Math.min(100,player.energy || 0);
    $('hud-name').textContent = character?.characterName || character?.name || '旅人';
    if ($('hud-portrait').dataset.character !== id) {
      $('hud-portrait').classList.remove('image-unavailable');
      if (character?.portrait) $('hud-portrait').src = character.portrait; else $('hud-portrait').removeAttribute('src');
      $('hud-portrait').dataset.character = id;
      $('hud-traits').innerHTML = [character?.classIcon,character?.elementIcon].filter(Boolean).map(src=>`<img src="${esc(src)}" alt="">`).join('');
      $('hud-traits').title = `${character?.className || ''} · ${character?.elementName || ''}`;
      const kit=classKit(character),slots=document.querySelectorAll('.skill-strip>span');
      slots[0].innerHTML=`<kbd>J</kbd>${kit.primary}`;slots[1].innerHTML=`<kbd>K</kbd><b>${kit.skill}</b>`;
      $('ult-slot').title=kit.ultimate;slots[1].title=kit.desc;
      document.querySelector('[data-input="attack"]').textContent=['连斩','连射','圣铃','突刺','投瓶'][character?.classId||0];
      document.querySelector('[data-input="spell"]').textContent=kit.touch;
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
    $('hud-progress').textContent = `已探索 ${visited.size} 个区域`;
    $('hud-combo').textContent = player.combo || 0;
    const rank = player.combo>=50?'SS':player.combo>=30?'S':player.combo>=15?'A':player.combo>=6?'B':'C';
    $('combo-rank').textContent = rank;
    $('combo-box').dataset.rank = rank;
    $('combo-box').classList.toggle('visible',(player.combo || 0)>1);
    $('combo-track').style.width = pct((player.comboTimer || 0)/3.5*100);
    for (const key of ['blade','star','flow']) document.querySelector(`[data-mark="${key}"]`)?.classList.toggle('active',Boolean(player.marks?.[key]));
    $('dash-slot').querySelector('b').textContent = player.dashCd > .1 ? `${player.dashCd.toFixed(1)} 秒` : '闪身';
    const kit=classKit(character),readout=classReadout(game),skill=document.querySelector('.skill-strip>span:nth-child(2)'),touchSkill=document.querySelector('[data-input="spell"]');
    const ready=player.charging&&player.charge>=1;
    const status=player.skillCd>.05?`冷却 ${player.skillCd.toFixed(1)} 秒`:player.charging?(ready?'蓄满 · 松开释放':`蓄力 ${Math.floor(player.charge*100)}%`):(readout.skill||kit.skill);
    skill.querySelector('b').textContent=status;skill.classList.toggle('ready',ready);skill.classList.toggle('cooling',player.skillCd>.05);
    touchSkill.textContent=player.skillCd>.05?`${player.skillCd.toFixed(1)}s`:player.charging?(ready?'释放':`${Math.floor(player.charge*100)}%`):(readout.skill?'收束':kit.touch);
    touchSkill.classList.toggle('ready',ready);
    const meter=$('class-state');
    if(!meter.querySelector('.job-hint'))meter.innerHTML='<b class="job-name"></b><span class="job-pips" aria-hidden="true"><i></i><i></i><i></i></span><span class="job-hint"></span>';
    meter.style.setProperty('--job-color',readout.color);meter.classList.toggle('ready',readout.ready);
    meter.querySelector('.job-name').textContent=`${readout.label} ${readout.value}/${readout.max}`;
    meter.querySelector('.job-hint').textContent=matchMedia('(pointer:coarse), (max-width:760px)').matches?readout.brief:readout.hint;
    meter.title=readout.hint;
    meter.querySelectorAll('i').forEach((pip,i)=>pip.classList.toggle('filled',i<readout.value));
    document.querySelector('[data-input="attack"]').textContent=readout.action;
    const primarySlot=document.querySelector('.skill-strip>span:first-child');
    if(primarySlot.dataset.action!==readout.action){primarySlot.innerHTML=`<kbd>J</kbd>${readout.action}`;primarySlot.dataset.action=readout.action;}
    $('ult-slot').classList.toggle('ready',energy>=100);
    $('ult-slot').querySelector('b').textContent = classKit(character).ultimate+(energy>=100?' ✦':'');
    const interaction = game.interaction;
    $('exit-hint').classList.toggle('hidden',!interaction || game.mode !== 'playing');
    if (interaction) $('exit-hint').innerHTML = `<kbd>E</kbd><span><b>${esc(interaction.label || '互动')}</b>${interaction.detail?`<small>${esc(interaction.detail)}</small>`:''}</span><i>→</i>`;
    const boss = game.enemies?.find(enemy=>enemy.boss && enemy.hp>0);
    $('boss-hud').classList.toggle('hidden',!boss);
    $('hud').classList.toggle('has-boss',Boolean(boss));
    if (boss) {
      $('boss-name').textContent = boss.name || '守望者';
      $('boss-phase').textContent = boss.broken > 0 ? '星核破绽 · 伤害 +50%' : boss.phase >= 3 ? '第三阶段 · 终幕' : boss.phase === 2 ? '第二阶段 · 留意新的攻势' : '观察前摇 · 闪避后反击';
      $('boss-fill').style.width = pct(boss.hp/(boss.maxHp || boss.hp)*100);
      $('boss-stagger').style.width = boss.broken > 0 ? '100%' : pct((boss.stagger || 0)/(boss.maxStagger || 200)*100);
      $('boss-hud').classList.toggle('broken',boss.broken > 0);
    }
    const boons = game.boons || [];
    const boonKey = boons.map(boon=>`${boon.id || boon}:${boon.stacks || 1}`).join('|');
    if (boonKey !== this.lastBoons) {
      this.lastBoons = boonKey;
      const active = activeSynergies(boons);
      $('hud-boons').innerHTML = boons.slice(-8).map(boon=>`<span title="${esc(boon.name || boon)}：${esc(boon.desc || '')}">${esc(boon.icon || '✧')}</span>`).join('') + (boons.length>8?`<span>+${boons.length-8}</span>`:'');
      $('build-count').textContent = active.length?`${active.length} 连携`:'构筑';
      $('build-button').classList.toggle('active',active.length>0);
    }
  }
}
