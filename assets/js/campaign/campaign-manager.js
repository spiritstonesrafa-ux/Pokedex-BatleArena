(function(){
 let C,Store,Catalog,Visuals;if(typeof module!=='undefined'&&module.exports){C=require('./campaign-constants.js');Store=require('./campaign-store.js');Catalog=require('./campaign-catalog.js');Visuals=require('./campaign-trainer-visuals.js')}else{C=window.PBACampaign;Store=window.PBACampaign.CampaignStore;Catalog=window.PBACampaign;Visuals=window.PBACampaign}
 class CampaignManager {
    constructor(store = Store) {
      this.store = store;
      this.listeners = [];
      this.reloadSave(false);
    }

    notify(event, failure) {
      this.listeners.forEach(listener => listener(event, this.getState(), failure));
    }

    onChange(listener) {
      if (typeof listener === 'function') this.listeners.push(listener);
    }

    getState() {
      return JSON.parse(JSON.stringify(this.data));
    }

    withSaveLock(operation) {
      const locks = typeof window !== 'undefined' ? window.navigator?.locks : null;
      return locks?.request ? locks.request('campaign.progress', operation) : operation();
    }

    reloadSave(notify = true) {
      const snapshot = this.store.readSnapshot?.();
      this.data = snapshot ? snapshot.data : this.store.load();
      this.storageRevision = snapshot?.raw;
      this.persistedSave = this.getState();
      if (notify) this.notify('SAVE_RELOADED');
      return this.getState();
    }

    commitSave(data, event) {
      try {
        if (this.store.writeSnapshot) {
          const snapshot = this.store.writeSnapshot(data, this.storageRevision);
          this.storageRevision = snapshot.raw;
          this.data = snapshot.data;
        } else {
          this.data = data === null ? this.store.reset() : this.store.save(data);
        }
      } catch (error) {
        this.data = JSON.parse(JSON.stringify(this.persistedSave));
        throw error;
      }
      this.persistedSave = this.getState();
      this.notify(event);
      return this.getState();
    }

    save(event) {
      if (this.battleReceipt) this.applySketchChanges?.(this.battleReceipt);
      return this.commitSave(this.data, event);
    }

    exportSave() {
      return JSON.stringify(this.persistedSave, null, 2);
    }

    importSave(text) {
      let raw;
      try {
        raw = JSON.parse(text);
      } catch {
        return { ok: false, reason: 'INVALID_SAVE' };
      }
      const imported = this.store.sanitize?.(raw);
      if (!imported || Number(raw?.version) !== C.VERSION ||
          !Array.isArray(raw.startingRosterIds) ||
          (raw.startingRosterIds.length > 0 && imported.startingRosterIds.length !== C.START_SIZE)) {
        return { ok: false, reason: 'INVALID_SAVE' };
      }
      this.commitSave(imported, 'SAVE_IMPORTED');
      return { ok: true };
    }

    getRosterIds(){const d=this.data;return [...new Set([...d.startingRosterIds,...Catalog.MASTERS.map(m=>d.challenges[m.challengeId]?.rewardPokemonId).filter(Boolean),d.superTrainer.rewardPokemonId].filter(Boolean))]} getRoster(){return this.getRosterIds().map(Catalog.byId).filter(Boolean)} getBadgeCount(){return Catalog.MASTERS.filter(m=>this.data.challenges[m.challengeId]?.badgeEarned).length} isStarted(){return this.data.startingRosterIds.length===C.START_SIZE} start(ids){if(this.isStarted())return{ok:false,reason:'IMMUTABLE'};const clean=[...new Set((ids||[]).map(Number))].filter(x=>Catalog.DRAFT.some(p=>p.id===x));if(clean.length!==C.START_SIZE)return{ok:false,reason:'REQUIRES_SIX'};if(Catalog.MASTERS.some(m=>m.team.every(p=>clean.includes(p.id))))return{ok:false,reason:'MASTER_REWARD_CONFLICT'};this.data=this.store.getDefaultState();this.data.startingRosterIds=clean;this.data.status=C.CAMPAIGN_STATUS.ACTIVE;this.data.startedAt=new Date().toISOString();this.save('STARTED');return{ok:true}} reset(){return this.commitSave(null,'RESET')} getMaster(id){return Catalog.MASTERS.find(m=>m.challengeId===id)||null} canChallenge(kind,id){if(!this.isStarted()||this.data.pendingReward)return false;if(kind==='MASTER')return !!this.getMaster(id);if(kind==='SUPER')return this.getBadgeCount()===18&&this.getRosterIds().length===24&&!this.data.superTrainer.defeated;if(kind==='SHADOW')return this.data.status===C.CAMPAIGN_STATUS.SHADOW_AVAILABLE&&!this.data.shadowTrainer.defeated;return false} getBattleConfig(kind,id,teamIds){if(!this.canChallenge(kind,id))throw new Error('Desafio indisponível.');const team=[...new Set((teamIds||[]).map(Number))];if(team.length!==3||team.some(x=>!this.getRosterIds().includes(x)))throw new Error('Escolha exatamente três Pokémon do elenco da campanha.');let enemy,meta,modifiers={};if(kind==='MASTER'){const m=this.getMaster(id);enemy=m.team.map(x=>x.id);meta={mode:'CAMPAIGN',kind,id,opponentName:`${m.trainerName} — ${m.trainerTitle}`,opponentTrainer:Visuals.getMasterVisual(m.challengeId)}}else if(kind==='SUPER'){enemy=Catalog.SUPER_TEAM.map(x=>x.id);meta={mode:'CAMPAIGN',kind,opponentName:'Super Treinador',opponentTrainer:Visuals.getSpecialTrainerVisual('SUPER')}}else{enemy=Catalog.SHADOW_TEAM.map(x=>x.id);modifiers={SHADOW_AURA:true};meta={mode:'CAMPAIGN',kind,opponentName:'Desafio Final',opponentTrainer:Visuals.getSpecialTrainerVisual('SHADOW'),modifiers}}return{playerTeamIds:team,enemyTeamIds:enemy,metadata:meta,modifiers}} recordBattle(result){const {battleId,kind,id,winner}=result||{};if(typeof battleId!=='string'||this.data.processedBattleIds.includes(battleId))return{processed:false,duplicate:true};this.data.processedBattleIds.push(battleId);this.data.processedBattleIds=this.data.processedBattleIds.slice(-C.MAX_PROCESSED);if(kind==='MASTER'){const r=this.data.challenges[id]||{attempts:0,badgeEarned:false,rewardPokemonId:null,rewardBattleId:null};r.attempts++;this.data.challenges[id]=r;if(winner==='player'&&!r.badgeEarned){r.badgeEarned=true;r.rewardBattleId=battleId;this.data.pendingReward={kind:'MASTER',challengeId:id,candidates:this.getMaster(id).team.map(x=>x.id)}}}else if(kind==='SUPER'){this.data.superTrainer.attempts++;if(winner==='player'&&!this.data.superTrainer.defeated){this.data.superTrainer.defeated=true;this.data.pendingReward={kind:'SUPER',challengeId:null,candidates:Catalog.SUPER_TEAM.map(x=>x.id)};this.data.status=C.CAMPAIGN_STATUS.SUPER_REWARD_PENDING;this.data.superTrainer.victorySeen=false}}else if(kind==='SHADOW'){this.data.shadowTrainer.attempts++;if(winner==='player'){this.data.shadowTrainer.defeated=true;this.data.shadowTrainer.battleId=battleId;this.data.status=C.CAMPAIGN_STATUS.COMPLETED}}this.save('BATTLE_RECORDED');return{processed:true,pendingReward:this.data.pendingReward}}acknowledgeSuperVictory(){if(this.data.status!==C.CAMPAIGN_STATUS.SUPER_REWARD_PENDING)return false;this.data.superTrainer.victorySeen=true;this.save('SUPER_VICTORY_SEEN');return true}acknowledgeShadowReveal(){if(!this.data.shadowTrainer.revealed||this.data.shadowTrainer.revealSeen)return false;this.data.shadowTrainer.revealSeen=true;this.save('SHADOW_REVEAL_SEEN');return true} getRewardCandidates(){const p=this.data.pendingReward;if(!p)return[];const owned=new Set(this.getRosterIds());return p.candidates.map(id=>({id,owned:owned.has(id),selectable:!owned.has(id)}))} claimReward(pokemonId){const p=this.data.pendingReward,id=Number(pokemonId);if(!p||!p.candidates.includes(id))return{ok:false,reason:'INVALID_REWARD'};if(this.getRosterIds().includes(id)&&!(p.kind==='SUPER'&&p.candidates.every(x=>this.getRosterIds().includes(x))))return{ok:false,reason:'ALREADY_OWNED'};if(p.kind==='MASTER'){const r=this.data.challenges[p.challengeId];r.rewardPokemonId=id;if(this.getBadgeCount()===18)this.data.status=C.CAMPAIGN_STATUS.SUPER_AVAILABLE}else{this.data.superTrainer.rewardPokemonId=id;this.data.status=C.CAMPAIGN_STATUS.SHADOW_AVAILABLE;this.data.shadowTrainer.revealed=true;this.data.shadowTrainer.revealSeen=false}this.data.pendingReward=null;this.save('REWARD_CLAIMED');return{ok:true}} }
 const trialDefinition={...Catalog.POSTGAME_TRIALS,MEWTWO_TRIAL:{key:'mewtwo',name:'Desafio Mewtwo',team:Catalog.MEWTWO_TRIAL_TEAM},LEGENDARY_TRIAL:{key:'legendary',name:'Prova da Resistência',team:Catalog.LEGENDARY_TRIAL_TEAM},MYTHICAL_TRIAL:{key:'mythical',name:'Prova das Sombras',team:Catalog.MYTHICAL_TRIAL_TEAM},TITANS_TRIAL:{key:'titans',name:'Prova das Chamas',team:Catalog.TITANS_TRIAL_TEAM},CELESTIAL_TRIAL:{key:'celestial',name:'Prova Celestial',team:Catalog.CELESTIAL_TRIAL_TEAM}};
 const previousRoster=CampaignManager.prototype.getRosterIds,previousCanChallenge=CampaignManager.prototype.canChallenge,previousBattle=CampaignManager.prototype.getBattleConfig,previousRecord=CampaignManager.prototype.recordBattle,previousCandidates=CampaignManager.prototype.getRewardCandidates,previousClaim=CampaignManager.prototype.claimReward;
 const trials=function(manager){if(!manager.data.endgameTrials)manager.data.endgameTrials={legendary:{completed:false,rewardClaimed:false,rewardPokemonId:null,attempts:0},mythical:{completed:false,rewardClaimed:false,rewardPokemonId:null,attempts:0},titans:{completed:false,rewardClaimed:false,rewardPokemonId:null,attempts:0},celestial:{completed:false,rewardClaimed:false,rewardPokemonId:null,attempts:0}};for(const d of Object.values(trialDefinition))if(!manager.data.endgameTrials[d.key])manager.data.endgameTrials[d.key]={completed:false,rewardClaimed:false,rewardPokemonId:null,attempts:0};return manager.data.endgameTrials};
 CampaignManager.prototype.getRosterIds=function(){const base=previousRoster.call(this),t=trials(this);return [...new Set([...base,...(this.data.legacyTrialRewardIds||[]),t.legendary.rewardPokemonId,t.mythical.rewardPokemonId,t.titans.rewardPokemonId,t.celestial.rewardPokemonId,...Object.values(t).map(p=>p.rewardPokemonId)].filter(Boolean))]};
 CampaignManager.prototype.canChallenge=function(kind,id){if(trialDefinition[kind]){return this.isStarted()&&!this.data.pendingReward&&(Catalog.POSTGAME_TRIALS[kind]?!Catalog.getPostgameLockReason(kind,this.data):this.getBadgeCount()===18)}if(kind==='SUPER')return this.isStarted()&&!this.data.pendingReward&&this.getBadgeCount()===18&&this.getRosterIds().length>=24&&!this.data.superTrainer.defeated;return previousCanChallenge.call(this,kind,id)};
 CampaignManager.prototype.getBattleConfig=function(kind,id,teamIds,options){
    if(!trialDefinition[kind])return previousBattle.call(this,kind,id,teamIds);
    if(!this.canChallenge(kind))throw new Error('Desafio indisponível.');
    let actualTeamIds = teamIds;
    if(Array.isArray(id) && teamIds === undefined){
      actualTeamIds = id;
    }
    const rawList = (actualTeamIds || []).map(Number);
    const team = [...new Set(rawList)];
    if(rawList.length !== 3 || team.length !== 3 || team.some(x => !this.getRosterIds().includes(x))) {
      throw new Error('Escolha exatamente três Pokémon do elenco da campanha.');
    }
    const d=trialDefinition[kind];
    const enemy=d.team.map(p=>p.id);
    return {
      playerTeamIds:team,
      enemyTeamIds:enemy,
      metadata:{mode:'CAMPAIGN',kind,id:kind,opponentName:d.name},
      modifiers:{}
    };
  };
  CampaignManager.prototype.recordBattle=function(result){
    const kind=result&&result.kind;
    if(!trialDefinition[kind])return previousRecord.call(this,result);
    if(Catalog.POSTGAME_TRIALS[kind]&&Catalog.getPostgameLockReason(kind,this.data))return {processed:false,reason:'LOCKED'};
    const d=trialDefinition[kind],t=trials(this)[d.key],battleId=result.battleId;
    if(typeof battleId!=='string'||this.data.processedBattleIds.includes(battleId))return {processed:false,duplicate:true};
    this.data.processedBattleIds.push(battleId);
    this.data.processedBattleIds=this.data.processedBattleIds.slice(-C.MAX_PROCESSED);
    t.attempts++;
    if(result.winner==='player'&&!t.completed){
      t.completed=true;
      if(d.team.every(p=>this.getRosterIds().includes(p.id))){t.rewardClaimed=true;}
      else this.data.pendingReward={kind,challengeId:d.key,candidates:d.team.map(x=>x.id)};
    }
    this.save('TRIAL_RECORDED');
    return {processed:true,pendingReward:this.data.pendingReward};
  };
  CampaignManager.prototype.getRewardCandidates=function(){
    const p=this.data.pendingReward;
    if(p&&(trialDefinition[p.kind])){
      const d=trialDefinition[p.kind],owned=new Set(this.getRosterIds());
      const candidateIds=Array.isArray(p.candidates)&&p.candidates.length>0?p.candidates:d.team.map(x=>x.id);
      return candidateIds.map(x=>({id:x,owned:owned.has(x),selectable:!owned.has(x)}));
    }
    return previousCandidates.call(this);
  };
  CampaignManager.prototype.claimReward=function(pokemonId){
    const p=this.data.pendingReward;
    if(!(p&&(trialDefinition[p.kind])))return previousClaim.call(this,pokemonId);
    const d=trialDefinition[p.kind],id=Number(pokemonId),t=trials(this)[d.key];
    if(!d.team.some(x=>x.id===id)||this.getRosterIds().includes(id))return {ok:false,reason:'ALREADY_OWNED'};
    if(t.rewardClaimed)return {ok:false,reason:'REWARD_ALREADY_CLAIMED'};
    if(Array.isArray(p.candidates)&&!p.candidates.includes(id))return {ok:false,reason:'INVALID_REWARD'};
    t.rewardPokemonId=id;
    t.rewardClaimed=true;
    this.data.pendingReward=null;
    this.save('TRIAL_REWARD_CLAIMED');
    return {ok:true};
  };
 const api={CampaignManager};if(typeof module!=='undefined'&&module.exports)module.exports=api;else{window.PBACampaign=window.PBACampaign||{};Object.assign(window.PBACampaign,api)}
})();

/* PBA-015I — Shadow Final Stand: guests are derived at runtime from canonical trial teams. */
(function () {
  let CampaignManager, Catalog, C, Visuals;
  if (typeof module !== 'undefined' && module.exports) {
    CampaignManager = module.exports.CampaignManager;
    Catalog = require('./campaign-catalog.js');
    C = require('./campaign-constants.js');
    Visuals = require('./campaign-trainer-visuals.js');
  } else {
    CampaignManager = window.PBACampaign && window.PBACampaign.CampaignManager;
    Catalog = window.PBACampaign;
    C = window.PBACampaign;
    Visuals = window.PBACampaign;
  }
  if (!CampaignManager) return;
  const trialPools = Object.freeze([
    { key: 'legendary', label: 'Prova da Resistência', team: () => Catalog.LEGENDARY_TRIAL_TEAM || [] },
    { key: 'mythical', label: 'Prova das Sombras', team: () => Catalog.MYTHICAL_TRIAL_TEAM || [] },
    { key: 'titans', label: 'Prova das Chamas', team: () => Catalog.TITANS_TRIAL_TEAM || [] },
    { key: 'celestial', label: 'Prova Celestial', team: () => Catalog.CELESTIAL_TRIAL_TEAM || [] }
  ]);
  CampaignManager.prototype.getShadowGuests = function () {
    const trials = this.data.endgameTrials || {};
    const owned = new Set(this.getRosterIds());
    const guests = [];
    for (const definition of trialPools) {
      const progress = trials[definition.key] || {};
      if (!progress.completed || !progress.rewardClaimed || !Number.isInteger(Number(progress.rewardPokemonId))) continue;
      for (const pokemon of definition.team()) {
        if (pokemon.id === Number(progress.rewardPokemonId) || owned.has(pokemon.id) || guests.some(guest => guest.id === pokemon.id)) continue;
        guests.push({ ...pokemon, temporary: true, trialKey: definition.key, trialLabel: definition.label });
      }
    }
    return guests;
  };
  CampaignManager.prototype.getShadowFinalStandArmy = function (leaderId) {
    const permanent = this.getRosterIds().map(Catalog.byId).filter(pokemon => pokemon && !pokemon.collectionOnly);
    const candidates = [...permanent, ...this.getShadowGuests()];
    const unique = candidates.filter((pokemon, index, all) => all.findIndex(other => other.id === pokemon.id) === index);
    const leader = unique.find(pokemon => pokemon.id === Number(leaderId));
    if (!leader) throw new Error('Escolha um líder disponível para o Final Stand.');
    return [leader, ...unique.filter(pokemon => pokemon.id !== leader.id)];
  };
  CampaignManager.prototype.acknowledgeShadowReinforcements = function () {
    if (!this.data.shadowTrainer?.revealed || this.data.shadowTrainer?.reinforcementsSeen) return false;
    this.data.shadowTrainer.reinforcementsSeen = true;
    this.save('SHADOW_REINFORCEMENTS_SEEN');
    return true;
  };
  const previousBattleConfig = CampaignManager.prototype.getBattleConfig;
  CampaignManager.prototype.getBattleConfig = function (kind, id, teamIds) {
    if (kind !== 'SHADOW') return previousBattleConfig.call(this, kind, id, teamIds);
    if (!this.canChallenge(kind, id)) throw new Error('Desafio indisponível.');
    const leaders = [...new Set((teamIds || []).map(Number))];
    if (leaders.length < 1) throw new Error('Escolha exatamente um líder para o Final Stand.');
    const army = this.getShadowFinalStandArmy(leaders[0]);
    return {
      playerTeamIds: army.map(pokemon => pokemon.id),
      enemyTeamIds: Catalog.SHADOW_TEAM.map(pokemon => pokemon.id),
      metadata: {
        mode: 'CAMPAIGN', kind: 'SHADOW', battleFormat: 'FINAL_STAND',
        opponentName: 'Shadow Super Trainer', opponentTrainer: Visuals.getSpecialTrainerVisual('SHADOW'),
        permanentRosterCount: this.getRosterIds().length, temporaryGuestCount: this.getShadowGuests().length
      },
      modifiers: { SHADOW_AURA: true }
    };
  };
  if (typeof module !== 'undefined' && module.exports) module.exports.CampaignManager = CampaignManager;
})();

/* Phase 3 — player-owned campaign move preferences, without changing enemy loadouts. */
(function () {
  const Manager = typeof module !== 'undefined' && module.exports
    ? module.exports.CampaignManager : window.PBACampaign?.CampaignManager;
  const Options = typeof module !== 'undefined' && module.exports
    ? require('./campaign-move-options.js') : window.PBACampaign?.CampaignMoveOptions;
  if (!Manager || !Options) return;

  Manager.prototype.getEffectiveMoveIds = function (pokemonId) {
    const id = Number(pokemonId);
    const saved = this.data.movePreferences?.[id];
    return Options.resolveLoadout(id, saved,this.data.sketchMoves?.[id]).map(move => move.id);
  };
  Manager.prototype.getEffectiveMoves = function (pokemonId) {
    const id = Number(pokemonId);
    return Options.resolveLoadout(id, this.data.movePreferences?.[id],this.data.sketchMoves?.[id]);
  };
  Manager.prototype.getMovePreferencesForTeam = function (teamIds) {
    const owned = new Set(this.getRosterIds());
    const result = {};
    for (const value of teamIds || []) {
      const id = Number(value);
      if (owned.has(id) && (this.data.movePreferences?.[id]||this.data.sketchMoves?.[id])) {
        result[id] = this.getEffectiveMoveIds(id);
      }
    }
    return result;
  };
  Manager.prototype.setMovePreference = function (pokemonId, moveIds) {
    const id = Number(pokemonId);
    if (!this.getRosterIds().includes(id)) return { ok: false, reason: 'NOT_OWNED' };
    const moves = Options.validateSelection(id, moveIds,this.data.sketchMoves?.[id]);
    if (!moves) return { ok: false, reason: 'INVALID_MOVESET' };
    this.data.movePreferences = this.data.movePreferences || {};
    const ids = moves.map(move => move.id);
    if (JSON.stringify(ids) === JSON.stringify(Options.getDefaultMoveIds(id,this.data.sketchMoves?.[id]))) {
      delete this.data.movePreferences[id];
    } else {
      this.data.movePreferences[id] = ids;
    }
    this.save('MOVE_PREFERENCE_SAVED');
    return { ok: true };
  };
  Manager.prototype.resetMovePreference = function (pokemonId) {
    const id = Number(pokemonId);
    if (!this.getRosterIds().includes(id)) return { ok: false, reason: 'NOT_OWNED' };
    this.data.movePreferences = this.data.movePreferences || {};
    delete this.data.movePreferences[id];
    this.save('MOVE_PREFERENCE_RESET');
    return { ok: true };
  };
})();
/* P7 campaign loadout preferences. Equipped items are restored per battle, not inventory rewards. */
(function(){
 const Manager=typeof module!=='undefined'&&module.exports?module.exports.CampaignManager:window.PBACampaign?.CampaignManager;
 const Rules=typeof module!=='undefined'&&module.exports?require('../battle/battle-constants.js'):window.PBABattle;
 if(!Manager||!Rules?.P7)return;
 Manager.prototype.getBattlePreference=function(id){return Rules.P7.validatePreference(id,this.data.battlePreferences?.[id]||{})||{ability:Rules.P7.defaultAbility(id),item:null};};
 Manager.prototype.getBattlePreferencesForTeam=function(ids){const owned=new Set(this.getRosterIds()),result={};for(const id of ids||[])if(owned.has(id)&&this.data.battlePreferences?.[id])result[id]={...this.getBattlePreference(id)};return result;};
 Manager.prototype.setBattlePreference=function(id,raw){id=Number(id);if(!this.getRosterIds().includes(id))return {ok:false,reason:'NOT_OWNED'};const pref=Rules.P7.validatePreference(id,raw);if(!pref)return {ok:false,reason:'INVALID_BATTLE_LOADOUT'};this.data.battlePreferences||={};this.data.battlePreferences[id]=pref;this.save('BATTLE_LOADOUT_SAVED');return {ok:true};};
 Manager.prototype.resetBattlePreference=function(id){id=Number(id);if(!this.getRosterIds().includes(id))return {ok:false,reason:'NOT_OWNED'};delete this.data.battlePreferences?.[id];this.save('BATTLE_LOADOUT_RESET');return {ok:true};};
})();

/* Sketch commits only once through the normal completed-battle receipt. */
(function(){
const Manager=typeof module!=='undefined'&&module.exports?module.exports.CampaignManager:window.PBACampaign.CampaignManager;
const Rules=typeof module!=='undefined'&&module.exports?require('../battle/battle-constants.js'):window.PBABattle;
Manager.prototype.getSketchMovesForTeam=function(ids){const result={};if((ids||[]).includes(235)&&this.getRosterIds().includes(235)&&Rules.P8.canSketch(Rules,this.data.sketchMoves?.[235]))result[235]=this.data.sketchMoves[235];return result;};
Manager.prototype.applySketchChanges=function(receipt){if(receipt&&this.data.processedBattleIds.includes(receipt.battleId)&&['player','enemy'].includes(receipt.winner)&&Array.isArray(receipt.sketchChanges)&&this.getRosterIds().includes(235)){
const learned=receipt.sketchChanges.filter(n=>n.role==='player'&&n.pokemonId===235&&Number.isInteger(n.moveId)&&Rules.P8.canSketch(Rules,n.moveId)).at(-1);
if(learned){this.data.sketchMoves||={};this.data.sketchMoves[235]=learned.moveId;delete this.data.movePreferences?.[235];return true;}}return false;};
})();

(function(){const node=typeof module!=='undefined'&&module.exports;const facilities=node?require('./campaign-facilities'):window.PBACampaign.CampaignFacilities;facilities.installManager(node?module.exports.CampaignManager:window.PBACampaign.CampaignManager);})();

(function () {
  const Manager = typeof module !== 'undefined' && module.exports ? module.exports.CampaignManager : window.PBACampaign.CampaignManager;

  Manager.guardWrites = function (operations) {
    for (const [name, onFailure] of Object.entries(operations)) {
      const operation = Manager.prototype[name];
      Manager.prototype[name] = function (...args) {
        const previousReceipt = this.battleReceipt;
        if (name === 'recordBattle') this.battleReceipt = args[0];
        try {
          return operation.apply(this, args);
        } catch (error) {
          if (!['SAVE_CONFLICT', 'SAVE_UNAVAILABLE'].includes(error.reason)) throw error;
          this.notify('SAVE_FAILED', error);
          return onFailure(error);
        } finally {
          this.battleReceipt = previousReceipt;
        }
      };
    }
  };

  const rejectChange = error => ({ ok: false, reason: error.reason, message: error.message });
  const keepCurrent = () => false;
  Manager.guardWrites({
    start: rejectChange,
    reset: keepCurrent,
    importSave: rejectChange,
    recordBattle: error => ({ processed: false, reason: error.reason, message: error.message }),
    claimReward: rejectChange,
    acknowledgeSuperVictory: keepCurrent,
    acknowledgeShadowReveal: keepCurrent,
    acknowledgeShadowReinforcements: keepCurrent,
    setMovePreference: rejectChange,
    resetMovePreference: rejectChange,
    setBattlePreference: rejectChange,
    resetBattlePreference: rejectChange,
    startFacilityRun: rejectChange,
    abandonFacilityRun: keepCurrent
  });
})();
