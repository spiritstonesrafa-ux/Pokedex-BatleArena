const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../../assets/js/battle/battle-engine');
const Rules = require('../../assets/js/battle/battle-constants');
const Store = require('../../assets/js/campaign/campaign-store');
const { CampaignManager } = require('../../assets/js/campaign/campaign-manager');
const { BattleSessionController } = require('../../assets/js/battle-session/battle-session-controller');

const initialTeam = [257, 350, 407, 135, 472, 282];
const win = { battleId: 'audit-master', kind: 'MASTER', id: 'master-normal', winner: 'player' };

function storageFixture() {
  const storage = new Map();
  let writeFails = false;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null,
    setItem(key, data) {
      if (writeFails) throw new Error('Storage quota');
      storage.set(key, data);
    },
    removeItem: key => storage.delete(key)
  } });
  const manager = new CampaignManager(Store);
  assert.equal(manager.start(initialTeam).ok, true);
  return { manager, setWriteFailure(value) { writeFails = value; } };
}

for (const metadata of [{ mode: 'QUICK' }, { mode: 'CAMPAIGN', kind: 'MASTER' }, { mode: 'CAMPAIGN', kind: 'MEWTWO_TRIAL' }, { mode: 'CAMPAIGN', kind: 'WILD' }]) {
  test(`Capture rule for ${metadata.kind || metadata.mode} follows the encounter, including 3 vs 1`, () => {
    const wild = metadata.kind === 'WILD';
    const format = wild || metadata.kind === 'MEWTWO_TRIAL' ? 'TRIAL_3X1' : undefined;
    const mon = id => ({ id, name: `mon-${id}`, types: ['normal'], hp: 100, speed: 50,
      attack: 50, defense: 50, moves: [Rules.KNOWN_CATALOG_MOVES[33]] });
    const state = Engine.createTeamBattle([1, 2, 3].map(mon), (format ? [4] : [4, 5, 6]).map(mon), { metadata, battleFormat: format });
    const actions = {
      player: { type: 'THROW_BALL', ball: 'pokeball', roll: 0 },
      enemy: { type: 'MOVE', moveId: 33, accuracyRoll: 1, damageRoll: 100, criticalRoll: 24 }
    };
    const result = Engine.resolveTurn(state, actions);
    assert.equal(result.state.capturedPokemon?.id, wild ? 4 : undefined);
    assert.equal(result.events.some(event => event.type === 'BALL_BLOCKED'), !wild);
    assert.equal(Rules.P7.isTrainerEncounter(state), !wild);
    if (wild) {
      delete actions.player.roll;
      assert.deepEqual(Engine.resolveTurn(state, actions), Engine.resolveTurn(state, actions));
    }
  });
}

test('Stale tabs preserve the latest badge and can reload the current save', () => {
  const { manager } = storageFixture();
  const stale = new CampaignManager(Store);
  assert.equal(manager.recordBattle(win).processed, true);
  assert.equal(stale.recordBattle({ ...win, battleId: 'other', winner: 'enemy' }).reason, 'SAVE_CONFLICT');
  assert.equal(new CampaignManager(Store).getBadgeCount(), 1);
  stale.reloadSave();
  assert.equal(stale.getBadgeCount(), 1);
});

test('A failed reward write keeps the offer and can be retried without duplicating the recruit', () => {
  const { manager, setWriteFailure } = storageFixture();
  manager.recordBattle(win);
  const candidate = manager.getRewardCandidates().find(item => item.selectable);
  setWriteFailure(true);
  assert.equal(manager.claimReward(candidate.id).reason, 'SAVE_UNAVAILABLE');
  assert.equal(manager.getRosterIds().includes(candidate.id), false);
  assert.equal(manager.getState().pendingReward.kind, 'MASTER');
  setWriteFailure(false);
  assert.equal(manager.claimReward(candidate.id).ok, true);
  assert.equal(new CampaignManager(Store).getRosterIds().filter(id => id === candidate.id).length, 1);
});

test('Backups round-trip with sanitization and a rejected import preserves the current save', () => {
  const { manager } = storageFixture();
  manager.recordBattle(win);
  const backup = manager.exportSave();
  assert.equal(manager.importSave('{').reason, 'INVALID_SAVE');
  assert.equal(manager.getBadgeCount(), 1);
  manager.reset();
  assert.equal(manager.isStarted(), false);
  assert.equal(manager.importSave(backup).ok, true);
  assert.deepEqual(manager.getRosterIds(), initialTeam);
  assert.equal(manager.getState().pendingReward.kind, 'MASTER');
});

test('A completed battle can save its pending result after storage recovers', async () => {
  const { manager, setWriteFailure } = storageFixture();
  const session = new BattleSessionController({
    campaignManager: manager, battleId: win.battleId,
    metadata: { mode: 'CAMPAIGN', kind: win.kind, id: win.id }
  });
  session.battleState = { status: 'PLAYER_WIN', winner: 'player' };
  setWriteFailure(true);
  await session.handlePostResolutionState();
  assert.equal(session.pendingCampaignReceipt.failure.reason, 'SAVE_UNAVAILABLE');
  assert.equal(manager.getBadgeCount(), 0);
  setWriteFailure(false);
  assert.equal(await session.saveCampaignReceipt(), true);
  assert.equal(session.pendingCampaignReceipt, null);
  assert.equal(new CampaignManager(Store).getBadgeCount(), 1);
});
