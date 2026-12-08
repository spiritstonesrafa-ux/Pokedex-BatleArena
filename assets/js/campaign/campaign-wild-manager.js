(function () {
  'use strict';

  const Manager = typeof module !== 'undefined' && module.exports
    ? require('./campaign-manager.js').CampaignManager : window.PBACampaign?.CampaignManager;
  const Catalog = typeof module !== 'undefined' && module.exports
    ? require('./campaign-catalog.js') : window.PBACampaign;
  const Wild = typeof module !== 'undefined' && module.exports
    ? require('./campaign-wild-encounters.js') : window.PBACampaign?.CampaignWildEncounters;
  const C = typeof module !== 'undefined' && module.exports
    ? require('./campaign-constants.js') : window.PBACampaign;
  if (!Manager || !Wild) return;

  const previousRoster = Manager.prototype.getRosterIds;
  const previousChallenge = Manager.prototype.canChallenge;
  const previousConfig = Manager.prototype.getBattleConfig;
  const previousRecord = Manager.prototype.recordBattle;

  function encounterId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return 'wild_' + crypto.randomUUID();
    }
    return 'wild_' + Date.now() + '_' + Math.floor(Wild.randomUnit() * 0x100000000).toString(16);
  }

  Manager.prototype.getRosterIds = function () {
    return [...new Set([...previousRoster.call(this), ...(this.data.wild?.capturedIds || [])])];
  };

  Manager.prototype.beginWildEncounter = function (regionId, roll, pointId = Wild.defaultPointId(regionId)) {
    if (!Wild.isPointId(regionId, pointId) || !this.isStarted()
      || this.data.pendingReward) {
      return { ok: false, reason: 'UNAVAILABLE' };
    }
    const wild = this.data.wild || (this.data.wild = Wild.getDefaultState());
    if (wild.pendingCapture || wild.result) return { ok: false, reason: 'RESOLVE_PREVIOUS' };
    if (wild.active) {
      return wild.active.regionId === regionId && wild.active.pointId === pointId
        ? { ok: true, pokemonId: wild.active.pokemonId, pointId, resumed: true }
        : { ok: false, reason: 'RESOLVE_PREVIOUS' };
    }
    if (Wild.getPointCaptureCount(wild, regionId, pointId) >= Wild.getCaptureLimit(this.data, regionId, pointId)) {
      return { ok: false, reason: 'POINT_LIMIT' };
    }
    const pokemonId = Wild.choose(this.getRosterIds(),
      roll === undefined ? Wild.randomUnit() : roll, regionId, pointId, this.data);
    if (!pokemonId) return { ok: false, reason: 'POOL_EMPTY' };
    wild.active = { regionId, pointId, pokemonId, encounterId: encounterId() };
    this.save('WILD_ENCOUNTER_STARTED');
    return { ok: true, pokemonId, pointId, resumed: false };
  };

  Manager.prototype.cancelWildEncounter = function () {
    if (!this.data.wild?.active || this.data.wild.pendingCapture) return false;
    this.data.wild.active = null;
    this.save('WILD_ENCOUNTER_CANCELLED');
    return true;
  };

  Manager.prototype.recordWildEscape = function (battleId) {
    const wild = this.data.wild;
    if (!wild?.active) return { ok: false, reason: 'NO_ACTIVE_WILD' };
    if (typeof battleId === 'string' && battleId && !this.data.processedBattleIds.includes(battleId)) {
      this.data.processedBattleIds.push(battleId);
      this.data.processedBattleIds = this.data.processedBattleIds.slice(-C.MAX_PROCESSED);
    }
    const pokemonId = wild.active.pokemonId;
    const regionId = wild.active.regionId;
    const pointId = wild.active.pointId;
    wild.active = null;
    this.save('WILD_ESCAPED');
    return { ok: true, escaped: true, pokemonId, regionId, pointId };
  };

  Manager.prototype.canChallenge = function (kind, id) {
    if (kind === 'WILD') {
      return this.isStarted() && !this.data.pendingReward
        && this.data.wild?.active?.pokemonId === Number(id);
    }
    return previousChallenge.call(this, kind, id);
  };

  Manager.prototype.getBattleConfig = function (kind, id, teamIds, options) {
    if (kind !== 'WILD') return previousConfig.call(this, kind, id, teamIds, options);
    if (!this.canChallenge(kind, id)) throw new Error('Encontro selvagem indisponível.');
    const team = [...new Set((teamIds || []).map(Number))];
    if (team.length !== 3 || team.some(pokemonId => !this.getRosterIds().includes(pokemonId))) {
      throw new Error('Escolha exatamente três Pokémon do elenco da campanha.');
    }
    const pokemonId = Number(id);
    const pokemon = Catalog.byId(pokemonId);
    if (pokemon?.collectionOnly) throw new Error('Este Pokémon é apenas de coleção. Use a captura sem batalha.');
    return {
      playerTeamIds: team,
      enemyTeamIds: [pokemonId],
      metadata: {
        mode: 'CAMPAIGN', kind: 'WILD', id: pokemonId, opponentPokemonId: pokemonId,
        regionId: this.data.wild.active.regionId,
        pointId: this.data.wild.active.pointId,
        battleFormat: 'TRIAL_3X1', opponentName: 'Pokémon selvagem — ' + pokemon.name
      },
      modifiers: {}
    };
  };

  Manager.prototype.recordBattle = function (result) {
    if (result?.kind !== 'WILD') return previousRecord.call(this, result);
    const wild = this.data.wild;
    const battleId = result.battleId;
    const pokemonId = Number(result.opponentPokemonId ?? result.id);
    if (typeof battleId === 'string' && this.data.processedBattleIds.includes(battleId)) {
      return { processed: false, duplicate: true };
    }
    if (!wild?.active || wild.active.pokemonId !== pokemonId
      || typeof battleId !== 'string' || !battleId || battleId.length >= 100
      || !['player', 'enemy'].includes(result.winner)) {
      return { processed: false, reason: 'INVALID_WILD_RESULT' };
    }
    this.data.processedBattleIds.push(battleId);
    this.data.processedBattleIds = this.data.processedBattleIds.slice(-C.MAX_PROCESSED);
    if (result.winner === 'player') {
      if (result.captured) {
        const regionId = wild.active.regionId;
        const pointId = wild.active.pointId;
        const canCapture = Wild.getPointCaptureCount(wild, regionId, pointId) < Wild.getCaptureLimit(this.data, regionId, pointId);
        const alreadyOwned = this.getRosterIds().includes(pokemonId);
        if (canCapture && !alreadyOwned) {
          wild.capturedIds.push(pokemonId);
          wild.captureRegions[pokemonId] = regionId;
          wild.capturePoints[pokemonId] = pointId;
          wild.result = {
            status: 'CAUGHT',
            pokemonId,
            regionId,
            pointId,
            ball: result.ballType || 'pokeball'
          };
        } else {
          wild.result = {
            status: 'FLED',
            pokemonId,
            regionId,
            pointId,
            reason: alreadyOwned ? 'DUPLICATE' : 'POINT_LIMIT'
          };
        }
        wild.pendingCapture = null;
      } else {
        wild.pendingCapture = { ...wild.active, battleId };
      }
    } else {
      wild.result = {
        status: 'LOST', pokemonId,
        regionId: wild.active.regionId, pointId: wild.active.pointId
      };
    }
    wild.active = null;
    this.applySketchChanges?.(result);
    this.save('WILD_BATTLE_RECORDED');
    return { processed: true, pendingCapture: this.data.wild.pendingCapture, result: this.data.wild.result };
  };

  Manager.prototype.prepareWildCollectionCapture = function () {
    const wild = this.data.wild;
    const active = wild?.active;
    if (!active || !Catalog.byId(active.pokemonId)?.collectionOnly || !this.canChallenge('WILD', active.pokemonId)) {
      return { ok: false, reason: 'INVALID_COLLECTION_ENCOUNTER' };
    }
    const battleId = 'collection-' + active.encounterId;
    this.data.processedBattleIds.push(battleId);
    this.data.processedBattleIds = this.data.processedBattleIds.slice(-C.MAX_PROCESSED);
    wild.pendingCapture = { ...active, battleId };
    wild.active = null;
    this.save('WILD_COLLECTION_READY');
    return { ok: true };
  };

  const battleConfigWithWild = Manager.prototype.getBattleConfig;
  Manager.prototype.getBattleConfig = function (kind, id, teamIds, options) {
    if ((teamIds || []).some(member => Catalog.byId(Number(member))?.collectionOnly)) {
      throw new Error('Pokémon de coleção não podem participar de batalhas.');
    }
    return battleConfigWithWild.call(this, kind, id, teamIds, options);
  };

  Manager.prototype.attemptWildCapture = function (roll) {
    const wild = this.data.wild;
    const pending = wild?.pendingCapture;
    if (!pending) return { ok: false, reason: 'NO_PENDING_CAPTURE' };
    if (roll !== undefined && (!Number.isFinite(roll) || roll < 0 || roll >= 1)) {
      return { ok: false, reason: 'INVALID_ROLL' };
    }
    const captured = Number.isFinite(roll) ? roll < Wild.CAPTURE_CHANCE : Wild.randomUnit() < Wild.CAPTURE_CHANCE;
    if (captured && Wild.getPointCaptureCount(wild, pending.regionId, pending.pointId) < Wild.getCaptureLimit(this.data, pending.regionId, pending.pointId)
      && !this.getRosterIds().includes(pending.pokemonId)) {
      wild.capturedIds.push(pending.pokemonId);
      wild.captureRegions[pending.pokemonId] = pending.regionId;
      wild.capturePoints[pending.pokemonId] = pending.pointId;
      wild.result = {
        status: 'CAUGHT', pokemonId: pending.pokemonId,
        regionId: pending.regionId, pointId: pending.pointId
      };
    } else {
      wild.result = {
        status: 'FLED', pokemonId: pending.pokemonId,
        regionId: pending.regionId, pointId: pending.pointId
      };
    }
    wild.pendingCapture = null;
    this.save('WILD_CAPTURE_RESOLVED');
    return { ok: true, captured: this.data.wild.result.status === 'CAUGHT', pokemonId: pending.pokemonId };
  };

  Manager.prototype.acknowledgeWildResult = function () {
    if (!this.data.wild?.result) return false;
    this.data.wild.result = null;
    this.save('WILD_RESULT_ACKNOWLEDGED');
    return true;
  };

  const rejectChange = error => ({ ok: false, reason: error.reason, message: error.message });
  Manager.guardWrites({
    beginWildEncounter: rejectChange,
    cancelWildEncounter: () => false,
    recordWildEscape: rejectChange,
    recordBattle: error => ({ processed: false, reason: error.reason, message: error.message }),
    prepareWildCollectionCapture: rejectChange,
    attemptWildCapture: rejectChange,
    acknowledgeWildResult: () => false
  });

  if (typeof module !== 'undefined' && module.exports) module.exports = { CampaignManager: Manager };
})();
