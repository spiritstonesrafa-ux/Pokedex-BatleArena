const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const Catalog = require('../../assets/js/campaign/campaign-catalog.js');
const Store = require('../../assets/js/campaign/campaign-store.js');
const Facilities = require('../../assets/js/campaign/campaign-facilities.js');
const { CampaignManager } = require('../../assets/js/campaign/campaign-manager.js');
const GameAudio = require('../../assets/js/campaign/campaign-game-audio.js');
const GameUI = require('../../assets/js/campaign/campaign-game-ui.js');
const { CampaignMapView } = require('../../assets/js/campaign/campaign-map-view.js');
const Model = require('../../assets/js/campaign/campaign-map-model.js');
const { CAMPAIGN_MAP_CATALOG } = require('../../assets/js/campaign/campaign-map-catalog.js');
const Rules = require('../../assets/js/battle/battle-constants.js');
const TypeChart = require('../../assets/js/battle/type-chart.js');

function memoryManager() {
  let persisted = null;
  const store = {
    getDefaultState: Store.getDefaultState,
    sanitize: Store.sanitize,
    load: () => Store.sanitize(persisted),
    save: data => { persisted = Store.sanitize(JSON.parse(JSON.stringify(data))); return persisted; },
    reset: () => { persisted = null; return Store.getDefaultState(); }
  };
  const manager = new CampaignManager(store);
  manager.start(Catalog.DRAFT.slice(0, 6).map(p => p.id));
  return manager;
}

function createFakeAudioController({ unlocked = true, muted = false, battlePlaying = false } = {}) {
  const starts = [];
  const context = {
    state: 'running',
    currentTime: 5,
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        disconnect() {},
        start(t) { starts.push(t); },
        stop() {}
      };
    },
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, value: 0.1 },
        connect() {},
        disconnect() {}
      };
    }
  };
  return {
    starts,
    _isMusicPlaying: battlePlaying,
    _dialogueTheme: null,
    _shadowThemeActive: false,
    isUnlocked: () => unlocked,
    unlock: async () => 'UNLOCKED',
    contextManager: { getContext: () => context },
    mixer: { isMuted: () => muted, getChannelNode: () => ({}) }
  };
}

test('CampaignGameAudio plays UI SFX, respects mute/disabled/hidden, and prevents overworld/battle music overlap', () => {
  const prevStorage = global.localStorage;
  const prevDoc = global.document;
  const storage = new Map();
  global.localStorage = {
    getItem: k => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k)
  };
  global.document = { hidden: false };
  try {
    GameAudio.setEnabled(true);
    GameAudio.setMusicEnabled(true);

    const ctrl = createFakeAudioController();
    assert.equal(GameAudio.play('badgeFanfare', ctrl), true);
    assert.equal(ctrl.starts.length, 5);

    const mutedCtrl = createFakeAudioController({ muted: true });
    assert.equal(GameAudio.play('click', mutedCtrl), false);

    const battleCtrl = createFakeAudioController({ battlePlaying: true });
    assert.equal(GameAudio.startMapMusic('region-1', battleCtrl), false);

    assert.equal(GameAudio.startMapMusic('region-2', ctrl), true);
    assert.equal(GameAudio.isMapMusicPlaying(), true);
    GameAudio.stopMapMusic({ fadeDuration: 0 });
    assert.equal(GameAudio.isMapMusicPlaying(), false);

    global.document.hidden = true;
    assert.equal(GameAudio.play('select', ctrl), false);
  } finally {
    GameAudio.stopMapMusic({ fadeDuration: 0 });
    global.localStorage = prevStorage;
    global.document = prevDoc;
  }
});

test('CampaignGameUI Badge Case renders all 18 badges in 3 regions and reflects earned/recruited state', () => {
  const manager = memoryManager();
  const aster = Catalog.MASTERS.find(m => m.challengeId === 'master-normal');
  manager.recordBattle({ kind: 'MASTER', id: aster.challengeId, battleId: 'gf-1', winner: 'player' });
  manager.claimReward(aster.team[0].id);

  const html = GameUI.renderBadgeCaseMarkup(manager);
  assert.match(html, /Estojo de Insígnias \(1\/18\)/);
  assert.match(html, /Planícies &amp; Costas/);
  assert.match(html, /Fendas &amp; Picos/);
  assert.match(html, /Domínios Arcanos/);
  assert.match(html, /Insígnia do Horizonte/);
  assert.equal((html.match(/badge-case-slot /g) || []).length, 18);
  assert.equal((html.match(/badge-case-slot is-earned/g) || []).length, 1);
});

test('CampaignGameUI Roster Box renders origin filters, search, and prepare buttons', () => {
  const manager = memoryManager();
  const starterId = manager.getRosterIds()[0];
  manager.setBattlePreference(starterId, { ability: Rules.P7.defaultAbility(starterId), item: 'leftovers' });

  const allHtml = GameUI.renderRosterBoxMarkup(manager, { filter: 'all', query: '' });
  assert.match(allHtml, /Meu Elenco \(6 Pokémon\)/);
  assert.match(allHtml, /Leftovers/);
  assert.match(allHtml, new RegExp(`data-roster-prepare="${starterId}"`));

  const emptyMasterHtml = GameUI.renderRosterBoxMarkup(manager, { filter: 'master', query: '' });
  assert.match(emptyMasterHtml, /Nenhum Pokémon encontrado neste filtro/);
});

test('CampaignMapView renders Badge Case, Roster Box, Audio, System Menu, atmosphere, and recruit name in drawer', () => {
  const prevWindow = global.window;
  global.window = { PBACampaign: { ...Catalog, CampaignGameAudio: GameAudio, CampaignGameUI: GameUI } };
  try {
    const manager = memoryManager();
    const aster = Catalog.MASTERS.find(m => m.challengeId === 'master-normal');
    manager.recordBattle({ kind: 'MASTER', id: aster.challengeId, battleId: 'gf-map-1', winner: 'player' });
    manager.claimReward(aster.team[0].id);

    let html = '';
    const container = {
      get innerHTML() { return html; },
      set innerHTML(v) { html = v; },
      querySelector: () => null,
      querySelectorAll: () => []
    };
    const mapView = new CampaignMapView({ manager, container });
    mapView.openNode('node-normal');

    assert.ok(html.includes('id="btnOpenBadgeCase"'));
    assert.ok(html.includes('id="btnOpenRosterBox"'));
    assert.ok(html.includes('id="btnCampaignAudio"'));
    assert.ok(html.includes('id="btnCampaignSystemMenu"'));
    assert.ok(html.includes('class="map-atmosphere-layer"'));
    assert.ok(html.includes('class="details-recruit-pill"'));
    assert.ok(!html.includes(`>#${aster.team[0].id}<`), 'Drawer should render recruit name/sprite instead of raw #ID');
    mapView.destroy();
  } finally {
    global.window = prevWindow;
  }
});

test('VS Prep tabs switch cleanly in CampaignView without breaking picker contracts', () => {
  const manager = memoryManager();
  const nodes = new Map();
  let html = '';
  const attrs = new Map();
  const shellMock = {
    classList: { add() {} },
    setAttribute(k, v) { attrs.set(k, v); },
    getAttribute(k) { return attrs.get(k); },
    insertAdjacentHTML() {},
    querySelector: sel => nodes.get(sel) || null,
    querySelectorAll: () => []
  };
  const tabBtns = [
    { dataset: { prepTabBtn: 'team' }, classList: { toggle() {} }, setAttribute() {} },
    { dataset: { prepTabBtn: 'guide' }, classList: { toggle() {} }, setAttribute() {} },
    { dataset: { prepTabBtn: 'moves' }, classList: { toggle() {} }, setAttribute() {} },
    { dataset: { prepTabBtn: 'equip' }, classList: { toggle() {} }, setAttribute() {} }
  ];
  const container = {
    get innerHTML() { return html; },
    set innerHTML(v) { html = v; nodes.clear(); },
    querySelector(sel) {
      if (sel === '.campaign-shell') return shellMock;
      if (!nodes.has(sel)) nodes.set(sel, { onclick: null, disabled: false, classList: { add() {}, remove() {} }, insertAdjacentHTML() {} });
      return nodes.get(sel);
    },
    querySelectorAll(sel) {
      if (sel === '[data-prep-tab-btn]') return tabBtns;
      return [];
    }
  };

  const context = {
    window: {
      PBABattle: TypeChart,
      PBACampaign: { ...Catalog, CampaignGameAudio: GameAudio, CampaignGameUI: GameUI },
      switchAppTab: () => {}
    },
    document: { body: { classList: { add() {}, remove() {} } }, createElement: () => ({ className: '', setAttribute() {}, remove() {} }) },
    console
  };
  vm.createContext(context);
  for (const file of ['campaign-trainer-visuals.js', 'trainer-avatar-view.js', 'campaign-type-guide.js', 'campaign-view.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'assets/js/campaign/' + file), 'utf8'), context);
  }
  const view = new context.window.PBACampaign.CampaignView({ manager, coordinator: { start: async () => {} }, container });
  view.pending = { kind: 'MASTER', id: 'master-normal' };
  view.pick = manager.getRosterIds().slice(0, 3);
  view.renderPicker();

  assert.match(html, /campaign-vs-slots/);
  assert.match(html, /campaign-prep-tabs/);
  tabBtns[2].onclick();
  assert.equal(view._activeDesktopPrepTab, 'moves');
  assert.equal(shellMock.getAttribute('data-prep-tab'), 'moves');
});

test('Facilities View renders League 5-step ladder and Tower floor HUD', () => {
  const manager = memoryManager();
  for (const m of Catalog.MASTERS) {
    manager.recordBattle({ kind: 'MASTER', id: m.challengeId, battleId: 'fac-' + m.challengeId, winner: 'player' });
    manager.claimReward(manager.getRewardCandidates().find(c => c.selectable).id);
  }
  manager.recordBattle({ kind: 'SUPER', battleId: 'fac-super', winner: 'player' });
  manager.claimReward(manager.getRewardCandidates().find(c => c.selectable).id);
  manager.recordBattle({ kind: 'SHADOW', battleId: 'fac-shadow', winner: 'player' });

  let html = '';
  const btnStub = { onclick: null, disabled: false, addEventListener() {} };
  const container = {
    get innerHTML() { return html; },
    set innerHTML(v) { html = v; },
    querySelector: sel => sel === '#facilityBack' ? btnStub : null,
    querySelectorAll: () => []
  };
  const context = {
    window: { PBACampaign: { ...Catalog, CampaignFacilities: Facilities, CampaignGameAudio: GameAudio }, switchAppTab: () => {} },
    console
  };
  vm.createContext(context);
  for (const file of ['campaign-view.js', 'campaign-facilities-view.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'assets/js/campaign/' + file), 'utf8'), context);
  }
  const view = new context.window.PBACampaign.CampaignView({ manager, coordinator: { start: async () => {} }, container });

  view.openFacility('LEAGUE');
  assert.match(html, /facility-league-ladder/);
  assert.match(html, /facility-rental-card/);

  view.openFacility('TOWER');
  assert.match(html, /facility-tower-hud/);
  assert.match(html, /ANDAR ATUAL/);
});

test('Wild Capture renders cosmetic ball selector without changing capture chance', () => {
  const manager = memoryManager();
  const Wild = require('../../assets/js/campaign/campaign-wild-encounters.js');
  require('../../assets/js/campaign/campaign-wild-manager.js');
  const monId = manager.beginWildEncounter('region-1', 0).pokemonId;
  manager.recordBattle({ battleId: 'gf-wild-1', kind: 'WILD', id: monId, winner: 'player' });

  let html = '';
  const ballAttrs = new Map();
  const ballChoices = [
    { dataset: { ballChoice: 'poke' }, classList: { toggle() {} }, setAttribute() {} },
    { dataset: { ballChoice: 'ultra' }, classList: { toggle() {} }, setAttribute() {} }
  ];
  const pokeballMock = {
    setAttribute: (k, v) => ballAttrs.set(k, v),
    getAttribute: k => ballAttrs.get(k)
  };
  const container = {
    get innerHTML() { return html; },
    set innerHTML(v) { html = v; },
    querySelector: sel => sel === '#wildCapturePokeball' ? pokeballMock : ({ onclick: null, disabled: false, focus() {} }),
    querySelectorAll: sel => sel === '[data-ball-choice]' ? ballChoices : []
  };
  const context = {
    window: {
      PBACampaign: { ...Catalog, CampaignWildEncounters: Wild, CampaignGameAudio: GameAudio },
      matchMedia: () => ({ matches: true })
    },
    document: { hidden: false },
    console
  };
  vm.createContext(context);
  for (const file of ['campaign-view.js', 'campaign-wild-view.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'assets/js/campaign/' + file), 'utf8'), context);
  }
  const view = new context.window.PBACampaign.CampaignView({ manager, coordinator: { start: async () => {} }, container });
  view.render();

  assert.match(html, /wild-ball-selector/);
  assert.match(html, /wild-capture-ring/);
  ballChoices[1].onclick();
  assert.equal(view._wildBallStyle, 'ultra');
  assert.equal(pokeballMock.getAttribute('data-ball-style'), 'ultra');
  assert.equal(Wild.CAPTURE_CHANCE, 0.72);
});
