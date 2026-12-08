/**
 * ====================================================================
 * CONTROLADOR DE SESSÃO DE BATALHA: (battle-session-controller.js)
 * ====================================================================
 * Coordena o ciclo de vida de uma batalha jogável 3x3 na interface pública (PBA-013).
 *
 * Responsabilidades:
 * - Validação da equipe do jogador a partir de team.current (TEAM_SIZE = 3);
 * - Preparação e hidratação assíncrona das equipes (Jogador e Adversário SMART AI);
 * - Recepção e validação de comandos do jogador (MOVE, SWITCH, REPLACEMENT);
 * - Gestão de bloqueio de duplo clique / concorrência (DOUBLE_SUBMIT = NO);
 * - Injeção de aleatoriedade externa para acurácia (BattleRandomSource);
 * - Integração determinística com BattleEngine e BattleAI;
 * - Despacho de eventos para a PresentationEngine e sincronização de UI;
 * - Limpeza e cancelamento de recursos ao sair da aba de batalha;
 * - ZERO cálculo de regras de combate (dano, efetividade, vencedor).
 *
 * Suporta Node.js (CommonJS) e Navegadores (window.PBABattleSession).
 */

(function () {
  let sessionConstants;
  let battleConstants;
  let randomSourceModule;
  let hydratorModule;
  let opponentFactoryModule;
  let engineModule;
  let aiModule;
  let presentationConstants;
  let presentationEngineModule;
  let compositeAdapterModule;
  let audioControllerModule;
  let campaignFixedCatalog;
  let campaignMoveOptions;

  if (typeof module !== 'undefined' && module.exports) {
    sessionConstants = require('./battle-session-constants.js');
    battleConstants = require('../battle/battle-constants.js');
    randomSourceModule = require('./battle-random-source.js');
    hydratorModule = require('./battle-team-hydrator.js');
    opponentFactoryModule = require('./battle-opponent-factory.js');
    engineModule = require('../battle/battle-engine.js');
    aiModule = require('../battle/battle-ai.js');
    presentationConstants = require('../presentation/battle-presentation-constants.js');
    presentationEngineModule = require('../presentation/battle-presentation-engine.js');
    compositeAdapterModule = require('../presentation/composite-battle-dom-adapter.js');
    try {
      audioControllerModule = require('../audio/battle-audio-controller.js');
    } catch {
      audioControllerModule = null;
    }
    campaignFixedCatalog = require('../campaign/campaign-fixed-battle-catalog.js');
    campaignMoveOptions = require('../campaign/campaign-move-options.js');
  } else if (typeof window !== 'undefined') {
    sessionConstants = window.PBABattleSession || {};
    battleConstants = (window.PBABattle && window.PBABattle.BattleConstants) || window.PBABattle || {};
    randomSourceModule = window.PBABattleSession || {};
    hydratorModule = window.PBABattleSession || {};
    opponentFactoryModule = window.PBABattleSession || {};
    engineModule = (window.PBABattle && window.PBABattle.BattleEngine) || window.PBABattle || {};
    aiModule = (window.PBABattle && window.PBABattle.BattleAI) || window.PBABattle || {};
    presentationConstants = window.PBABattlePresentation || {};
    presentationEngineModule = window.PBABattlePresentation || {};
    compositeAdapterModule = window.PBABattlePresentation || {};
    audioControllerModule = window.PBABattleAudio || {};
  }

  const {
    BATTLE_UI_STATES,
    SESSION_CONFIG,
    MOVESET_LOADOUT_SOURCE,
    MOVESET_LIMIT_REASON
  } = sessionConstants || {
    BATTLE_UI_STATES: {
      NO_TEAM: 'NO_TEAM',
      READY: 'READY',
      PREPARING: 'PREPARING',
      BATTLE: 'BATTLE',
      AWAITING_PLAYER_ACTION: 'AWAITING_PLAYER_ACTION',
      RESOLVING: 'RESOLVING',
      AWAITING_PLAYER_REPLACEMENT: 'AWAITING_PLAYER_REPLACEMENT',
      VICTORY: 'VICTORY',
      DEFEAT: 'DEFEAT',
      ERROR: 'ERROR'
    },
    SESSION_CONFIG: { TEAM_SIZE: 3 },
    MOVESET_LOADOUT_SOURCE: {
      API_MOVESET: 'API_MOVESET',
      LIMITED_API_MOVESET: 'LIMITED_API_MOVESET',
      UNSUPPORTED_ENGINE_MOVESET: 'UNSUPPORTED_ENGINE_MOVESET',
      NETWORK_FALLBACK_MOVESET: 'NETWORK_FALLBACK_MOVESET'
    },
    MOVESET_LIMIT_REASON: {
      NONE: 'NONE',
      ENGINE_CAPABILITY_LIMIT: 'ENGINE_CAPABILITY_LIMIT',
      ZERO_SUPPORTED_ENGINE_MOVES: 'ZERO_SUPPORTED_ENGINE_MOVES',
      NETWORK_FALLBACK: 'NETWORK_FALLBACK'
    }
  };

  /**
   * Gera um battleId criptograficamente seguro e exclusivo.
   * Prioriza crypto.randomUUID() e crypto.getRandomValues().
   * Não utiliza Math.random() no navegador.
   * @returns {string} Identificador único prefixado com 'btl_'
   */
  function generateCryptoBattleId() {
    if (typeof crypto !== 'undefined') {
      if (typeof crypto.randomUUID === 'function') {
        return 'btl_' + crypto.randomUUID();
      }
      if (typeof crypto.getRandomValues === 'function') {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        let hex = '';
        for (let i = 0; i < bytes.length; i++) {
          hex += bytes[i].toString(16).padStart(2, '0');
        }
        return 'btl_' + hex;
      }
    }
    // Fallback estritamente isolado para ambientes de teste headless sem crypto global
    return 'btl_headless_' + Date.now();
  }

  function canMoveApplySleep(move) {
    if (!move || typeof move !== 'object') return false;
    if (move.statusEffect === 'sleep' || move.id===281) return true;
    const getSec = (battleConstants && typeof battleConstants.getSecondaryEffect === 'function')
      ? battleConstants.getSecondaryEffect
      : (sessionConstants && typeof sessionConstants.getSecondaryEffect === 'function' ? sessionConstants.getSecondaryEffect : null);
    return Boolean(getSec && getSec(move)?.statusCondition === 'sleep');
  }

  function prepareCompoundSecondary(move, action, rng){
    const effect=battleConstants?.getSecondaryEffect?.(move)||sessionConstants?.getSecondaryEffect?.(move);
    if(effect?.statusChoices)action.secondaryStatusChoice=rng.rollSecondaryStatusChoice?.()??1;
    if(effect?.flinchChance)action.secondaryEffectRoll2=rng.rollSecondaryEffect?.()??100;
  }
  function canInflict(move,status){const effect=battleConstants?.getSecondaryEffect?.(move)||sessionConstants?.getSecondaryEffect?.(move);return move?.statusEffect===status||effect?.statusCondition===status||Boolean(effect?.statusChoices?.includes(status));}

  function canMoveApplyConfusion(move, active = null) {
    if (!move || typeof move !== 'object') return false;
    if (move.statusEffect === 'confusion') return true;
    const getSec = (battleConstants && typeof battleConstants.getSecondaryEffect === 'function')
      ? battleConstants.getSecondaryEffect
      : (sessionConstants && typeof sessionConstants.getSecondaryEffect === 'function' ? sessionConstants.getSecondaryEffect : null);
    if (Boolean(getSec && getSec(move)?.confusion === true)) return true;
    if (active && typeof active === 'object') {
      const hasPuppeteer = Boolean(
        battleConstants?.P7?.hasEffectiveAbility
          ? battleConstants.P7.hasEffectiveAbility(active, 'poison-puppeteer')
          : active.ability === 'poison-puppeteer' && !active.abilitySuppressed && !active.neutralizingGasSuppressed
      ) && !active.transformOriginal;
      if (hasPuppeteer && (canInflict(move, 'poison') || canInflict(move, 'toxic'))) {
        return true;
      }
    }
    return false;
  }

  function prepareMultiHit(active, action, rng) {
    action.abilityRoll=rng.rollAbility?.()??100;
    action.shedSkinRoll=(typeof rng.rollShedSkin==='function')?rng.rollShedSkin():(action.abilityRoll??100);
    if(action.moveId===290&&active.envTerrain==='grassy')action.sleepDuration=rng.rollSleepDuration?.()??2;
    if(active.lockedMove)action.moveId=active.lockedMove.id;
    if(active.twoTurnMove)action.moveId=active.twoTurnMove.id;
    const p6move=active.moves.find(m=>m.id===action.moveId);
    if(battleConstants.P6.binding.includes(p6move?.id))action.bindingDuration=rng.rollBindingDuration?.()??4;
    if(battleConstants.P6.rampage.includes(p6move?.id)){action.lockedDuration=rng.rollLockedDuration?.()??2;action.confusionDuration=rng.rollConfusionDuration?.()??3;}
    if(active.rechargeMoveId)return;
    let move = active.moves.find(m => m.id === action.moveId);
    if (move?.id === 214) {
      const candidates = active.moves.filter(m => m.id !== 214 && ![117,166,264,690,704].includes(m.id) && !battleConstants.isTwoTurnMove(m) && battleConstants.getMoveCapability(m)?.supportLevel === 'FULL');
      move = candidates[action.sleepTalkChoice ?? 0];
    }
    if(move?.id===290&&active.envTerrain==='grassy')action.sleepDuration=rng.rollSleepDuration?.()??2;
    if(move?.id===149)action.psywaveRoll=rng.rollPsywave?.()??100;
    if(!move&&action.moveId===165)move=battleConstants.P6.struggle;
    if(battleConstants.Critical.eligible(move,battleConstants))action.criticalRoll=rng.rollCritical?.()??24;
    const config = battleConstants.getMultiHitMove(move);
    if (!config) return;
    if (config.minHits !== config.maxHits) action.hitCountRoll = rng.rollHitCount?.() ?? 1;
    const count = battleConstants.getMultiHitCount(move, action.hitCountRoll);
    action.hitCriticalRolls=Array.from({length:count},(_,i)=>i?(rng.rollCritical?.()??24):(action.criticalRoll??24));
    if(config.multiAccuracy)action.hitAccuracyRolls=Array.from({length:count},(_,i)=>i?(rng.rollAccuracy?.()??1):(action.accuracyRoll??1));
    // Prepared externally even when an action later misses or is interrupted; only engine events count applied hits.
    action.hitDamageRolls = Array.from({length:count}, (_, i) => i ? (rng.rollDamage?.() ?? 100) : (action.damageRoll ?? 100));
    if (move.id === 41) action.hitSecondaryEffectRolls = Array.from({length:count}, (_, i) => i ? (rng.rollSecondaryEffect?.() ?? 100) : (action.secondaryEffectRoll ?? 100));
  }

  function prepareSleepCall(active, action, targetAction, rng){
    if(active.rechargeMoveId || action?.moveId!==214)return;
    const candidates=active.moves.filter(m=>m.id!==214&&![117,166,264,690,704].includes(m.id)&&!battleConstants.isTwoTurnMove(m)&&battleConstants.getMoveCapability(m)?.supportLevel==='FULL');
    if(!candidates.length)return;
    if (action.sleepTalkChoice === undefined) {
      action.sleepTalkChoice = rng.rollCalledMove?.(candidates.length) ?? 0;
    }
    const move=candidates[action.sleepTalkChoice];
    if(canMoveApplySleep(move))action.sleepDuration=rng.rollSleepDuration?.()??2;
    if(canMoveApplyConfusion(move, active)){action.confusionDuration=rng.rollConfusionDuration?.()??3;targetAction.confusionHitRoll??=rng.rollConfusionHit?.()??100;targetAction.confusionDamageRoll??=rng.rollConfusionDamage?.()??100;}
    if(battleConstants.isProtectMove(move)){
      const stall = Number(active.stallCount || 0);
      const denom = Math.min(729, Math.pow(3, stall));
      if (action.protectRoll === undefined) {
        action.protectRoll = rng.rollProtect ? rng.rollProtect(denom) : 1;
      }
    }
    if(battleConstants.P6.binding.includes(move.id))action.bindingDuration=rng.rollBindingDuration?.()??4;
    if(battleConstants.P6.rampage.includes(move.id)){action.lockedDuration=rng.rollLockedDuration?.()??2;action.confusionDuration=rng.rollConfusionDuration?.()??3;}
    prepareCompoundSecondary(move,action,rng);
    if(canInflict(move,'paralysis'))targetAction.statusRoll??=rng.rollStatus?.()??100;
    if(canInflict(move,'freeze'))targetAction.thawRoll??=rng.rollThaw?.()??100;
  }

  class BattleSessionController {
    /**
     * @param {Object} [options]
     * @param {Object} [options.teamStore] - Store de persistência (TeamStore).
     * @param {Object} [options.teamManager] - Gerenciador de time (TeamManager).
     * @param {Object} [options.hydrator] - Instância de BattleTeamHydrator.
     * @param {Object} [options.opponentFactory] - Instância de BattleOpponentFactory.
     * @param {Object} [options.randomSource] - Instância de BattleRandomSource.
     * @param {Object} [options.engine] - Referência ao BattleEngine.
     * @param {Object} [options.ai] - Referência à BattleAI.
     * @param {Object} [options.presentationEngine] - Instância de BattlePresentationEngine.
     * @param {Object} [options.compositeAdapter] - Instância de CompositeBattleDomAdapter.
     * @param {Object} [options.view] - Instância de BattleView.
     */
    constructor(options = {}) {
      this.teamStore = options.teamStore || (typeof window !== 'undefined' ? window.TeamStore : null);
      this.teamManager = options.teamManager || (typeof window !== 'undefined' ? window.teamManager : null);

      this.randomSource = options.randomSource || (
        randomSourceModule.BattleRandomSource ? new randomSourceModule.BattleRandomSource() : null
      );
      this.hydrator = options.hydrator || (
        hydratorModule.BattleTeamHydrator ? new hydratorModule.BattleTeamHydrator() : null
      );
      this.opponentFactory = options.opponentFactory || (
        opponentFactoryModule.BattleOpponentFactory
          ? new opponentFactoryModule.BattleOpponentFactory({ hydrator: this.hydrator, randomSource: this.randomSource })
          : null
      );

      this.engine = options.engine || (
        engineModule.BattleEngine ? engineModule.BattleEngine : engineModule
      );
      this.ai = options.ai || (
        aiModule.BattleAI ? aiModule.BattleAI : aiModule
      );

      this.compositeAdapter = options.compositeAdapter || (
        compositeAdapterModule.createCompositeBattleDomAdapter ? compositeAdapterModule.createCompositeBattleDomAdapter() : null
      );
      this.presentationEngine = options.presentationEngine || (
        presentationEngineModule.createPresentationEngine
          ? presentationEngineModule.createPresentationEngine({ adapter: this.compositeAdapter })
          : null
      );

      this.view = options.view || null;
      this.uiState = BATTLE_UI_STATES.NO_TEAM;
      this.sessionOptions = options && (options.metadata || options.playerTeamIds || options.campaignManager) ? options : null;
      this.currentBattleId = options.currentBattleId || options.battleId || null;
      this.battleState = null;
      this.playerTeam = null;
      this.enemyTeam = null;
      this.isResolving = false;
      this.listeners = [];
    }

    setView(view) {
      this.view = view;
      if (this.compositeAdapter && this.compositeAdapter.uiAdapter && typeof this.compositeAdapter.uiAdapter.setView === 'function') {
        this.compositeAdapter.uiAdapter.setView(view);
      }
    }

    onStateChange(callback) {
      if (typeof callback === 'function') {
        this.listeners.push(callback);
      }
    }

    notifyState(state, data = {}) {
      this.uiState = state;
      for (const listener of this.listeners) {
        try {
          listener(state, data, this.battleState);
        } catch (err) {
          console.error('Erro no listener de BattleSessionController:', err);
        }
      }
      if (this.view && typeof this.view.renderState === 'function') {
        this.view.renderState(state, data, this.battleState);
      }
    }

    /**
     * Obtém a lista atual de IDs do time do jogador a partir do TeamStore / TeamManager.
     * @returns {number[]}
     */
    getPlayerTeamIds() {
      if (this.teamManager && typeof this.teamManager.getTeamIds === 'function') {
        return this.teamManager.getTeamIds();
      }
      if (this.teamStore && typeof this.teamStore.load === 'function') {
        return this.teamStore.load();
      }
      return [];
    }

    /**
     * Verifica o time do jogador e inicializa o estado de visualização adequado.
     */
    checkTeamAndInit() {
      const teamIds = this.getPlayerTeamIds();
      const teamSize = teamIds.length;

      if (teamSize < SESSION_CONFIG.TEAM_SIZE) {
        this.notifyState(BATTLE_UI_STATES.NO_TEAM, { teamSize, requiredSize: SESSION_CONFIG.TEAM_SIZE });
        return false;
      }

      this.notifyState(BATTLE_UI_STATES.READY, { teamIds, teamSize });
      return true;
    }

    /**
     * Prepara atomicamente a batalha hidratando as equipes e instanciando o BattleState.
     * @param {Object} [options]
     * @param {number[]} [options.opponentPoolOverride] - Pool customizada para testes.
     * @returns {Promise<Object>} Battle State inicial v2.
     */
    async prepareBattle(options = {}) {
      const teamIds = Array.isArray(options.playerTeamIds) ? options.playerTeamIds.map(Number) : this.getPlayerTeamIds();

      const isFinalStand = options.metadata?.battleFormat === 'FINAL_STAND';
      const doublesMode=options.battleFormat==='DOUBLES'||options.metadata?.battleFormat==='DOUBLES';
      const teamIsValid = doublesMode?teamIds.length>=2&&teamIds.length<=6:isFinalStand ? teamIds.length >= 1 : teamIds.length === SESSION_CONFIG.TEAM_SIZE;
      if (!teamIsValid) {
        this.notifyState(BATTLE_UI_STATES.NO_TEAM, { teamSize: teamIds.length });
        throw new Error(isFinalStand ? 'O Final Stand requer ao menos um Pokémon disponível.' : `Time incompleto: requer exatamente ${SESSION_CONFIG.TEAM_SIZE} Pokémon.`);
      }

      this.notifyState(BATTLE_UI_STATES.PREPARING);
      this.currentBattleId = options.battleId || generateCryptoBattleId();
      this.sessionOptions = { ...options, playerTeamIds: teamIds };

      try {
        const campaignMode = options.metadata?.mode === 'CAMPAIGN';
        const fixedCatalog = (campaignMode||doublesMode)
          ? (campaignFixedCatalog || (typeof window !== 'undefined' && window.PBACampaign?.CampaignFixedBattleCatalog))
          : null;
        if (campaignMode && !fixedCatalog) throw new Error('Catálogo de golpes da campanha indisponível.');
        const moveOptions = (campaignMode||doublesMode)
          ? (campaignMoveOptions || (typeof window !== 'undefined' && window.PBACampaign?.CampaignMoveOptions))
          : null;
        const campaignInput = (ids, player = false) => (campaignMode||doublesMode)
          ? ids.map(id => fixedCatalog.byId[id]
            ? { ...(campaignMode&&!player?fixedCatalog.getOpponentSpecies(id,options.metadata?.kind):fixedCatalog.byId[id]),
              ...(doublesMode&&moveOptions&&fixedCatalog.byId[id].moves.length===4?{moves:[...new Map([...moveOptions.getPool(id).filter(m=>battleConstants.Completion.ids.includes(m.id)),...fixedCatalog.byId[id].moves].map(m=>[m.id,m])).values()].slice(0,4),campaignCustomMoves:true}:{}),
              ...(player&&options.playerBattlePreferences?.[id]?{battlePreference:options.playerBattlePreferences[id]}:{}),
              ...(!player&&options.enemyBattlePreferences?.[id]?{battlePreference:options.enemyBattlePreferences[id]}:{}),
              ...(player && moveOptions && options.playerMovePreferences?.[id]
                ? { moves: moveOptions.resolveLoadout(id, options.playerMovePreferences[id],options.playerSketchMoves?.[id]), campaignCustomMoves: true }
                : {}), campaignFixedMoves: true } : id)
          : ids;

        // 1. Hidrata o time do jogador
        this.playerTeam = await this.hydrator.hydrateTeam(campaignInput(teamIds, true));

        // 2. Constrói e hidrata o time adversário
        this.enemyTeam = Array.isArray(options.enemyTeamIds)
          ? await this.hydrator.hydrateTeam(campaignInput(options.enemyTeamIds))
          : await this.opponentFactory.createOpponentTeam(options.opponentPoolOverride, { playerTeamIds: teamIds });

        // Preflight de Compatibilidade com o Engine (PBA-014C-HARDENING):
        // Se qualquer Pokémon tiver 0 golpes suportados (ex: Ditto com Transform, Wobbuffet com Counter/Mirror Coat),
        // bloqueia a batalha de forma controlada sem crashar e sem acionar o BattleEngine.
        const incompatiblePlayer = (this.playerTeam || []).find(
          p => !p.moves || p.moves.length === 0 || p.moveLoadoutReason === MOVESET_LIMIT_REASON.ZERO_SUPPORTED_ENGINE_MOVES
        );
        const incompatibleEnemy = (this.enemyTeam || []).find(
          p => !p.moves || p.moves.length === 0 || p.moveLoadoutReason === MOVESET_LIMIT_REASON.ZERO_SUPPORTED_ENGINE_MOVES
        );

        if (incompatiblePlayer || incompatibleEnemy) {
          const incompatibleMon = incompatiblePlayer || incompatibleEnemy;
          const rawName = incompatibleMon.name || 'Pokémon';
          const capitalizedName = rawName.charAt(0).toUpperCase() + rawName.slice(1);
          const errorMessage = `${capitalizedName} ainda não é compatível com a Battle Arena porque seus golpes dependem de mecânicas que ainda não são suportadas.`;

          this.battleState = null;
          this.incompatibilityError = errorMessage;
          this.notifyState(BATTLE_UI_STATES.READY, {
            prepared: false,
            incompatibilityError: errorMessage,
            incompatiblePokemon: incompatibleMon,
            playerTeam: this.playerTeam,
            enemyTeam: this.enemyTeam
          });
          return null;
        }

        this.incompatibilityError = null;

        // 3. Cria a batalha 3x3 no Battle Engine
        this.battleState = this.engine.createTeamBattle(this.playerTeam, this.enemyTeam, { modifiers: options.modifiers || {}, metadata: options.metadata || null, battleFormat: options.battleFormat || options.metadata?.battleFormat || null });

        // 4. Sincroniza metadados visuais e sonoros nos combatentes do estado de batalha
        if (this.battleState && this.battleState.player && Array.isArray(this.battleState.player.team)) {
          this.battleState.player.team.forEach((combatant, idx) => {
            const source = (this.playerTeam && this.playerTeam[idx]) || {};
            if (!combatant.photo && source.photo) combatant.photo = source.photo;
            if (!combatant.animatedPhoto && source.animatedPhoto) combatant.animatedPhoto = source.animatedPhoto;
            if (!combatant.cry && source.cry) combatant.cry = source.cry;
          });
        }

        if (this.battleState && this.battleState.enemy && Array.isArray(this.battleState.enemy.team)) {
          this.battleState.enemy.team.forEach((combatant, idx) => {
            const source = (this.enemyTeam && this.enemyTeam[idx]) || {};
            if (!combatant.photo && source.photo) combatant.photo = source.photo;
            if (!combatant.animatedPhoto && source.animatedPhoto) combatant.animatedPhoto = source.animatedPhoto;
            if (!combatant.cry && source.cry) combatant.cry = source.cry;
          });
        }

        this.notifyState(BATTLE_UI_STATES.READY, {
          prepared: true,
          playerTeam: this.playerTeam,
          enemyTeam: this.enemyTeam,
          battleState: this.battleState
        });

        return this.battleState;
      } catch (err) {
        console.error('Falha ao preparar sessão de batalha:', err);
        this.notifyState(BATTLE_UI_STATES.ERROR, { error: err.message });
        throw err;
      }
    }

    /**
     * Inicia o combate ativo, tocando introdução e abrindo o painel de ações.
     */
    async startBattle() {
      if(this.isResolving)return;
      this.isResolving=true;
      try {
      // Retry/resume must respect the engine phase instead of reopening attack controls.
      if(this.battleState&&(this.battleState.status!=='IN_PROGRESS'||this.uiState!==BATTLE_UI_STATES.READY)){
        if(this.battleState.battleFormat==='DOUBLES')await this.finishDoublesStep();
        else await this.handlePostResolutionState();
        return;
      }
      if (!this.battleState) {
        await this.prepareBattle(this.sessionOptions || {});
      }

      if (!this.battleState) {
        // Preflight de compatibilidade bloqueou a batalha ou preparação falhou
        return;
      }

      const startingState=this.battleState;
      // Tenta desbloquear áudio se disponível no navegador
      if (this.compositeAdapter && this.compositeAdapter.audioController) {
        try {
          await Promise.race([
            this.compositeAdapter.audioController.unlock(),
            new Promise(resolve => setTimeout(resolve, 300))
          ]);
        } catch {
          // Continua normalmente mesmo se áudio falhar
        }
      }

      if(this.battleState!==startingState)return;
      this.notifyState(BATTLE_UI_STATES.BATTLE, { battleState: this.battleState });

      // Dispara comando BATTLE_INTRO via timeline
      if (this.presentationEngine && typeof this.presentationEngine.playCommands === 'function') {
        const introCmd = {
          type: (presentationConstants && presentationConstants.PRESENTATION_COMMANDS && presentationConstants.PRESENTATION_COMMANDS.BATTLE_INTRO) || 'BATTLE_INTRO',
          playerLead: this.battleState.player.team[0]?.name || 'Player',
          enemyLead: this.battleState.enemy.team[0]?.name || 'Enemy',
          shadowFinalStand: this.sessionOptions?.metadata?.battleFormat === 'FINAL_STAND'
        };
        await this.presentationEngine.playCommands([introCmd], { battleState: this.battleState });
      }

      if(this.battleState!==startingState)return;
      if(this.battleState.battleFormat==='DOUBLES')await this.finishDoublesStep();
      else await this.handlePostResolutionState();
      } finally {this.isResolving=false;}
    }

    /**
     * Executa a ação de golpe selecionada pelo jogador.
     * @param {number|string} moveId - ID do golpe escolhido.
     */
    async startDoublesBattle(){await this.prepareBattle({playerTeamIds:this.getPlayerTeamIds(),battleFormat:'DOUBLES',metadata:{mode:'QUICK',battleFormat:'DOUBLES'}});if(this.battleState)await this.startBattle();}

    async finishDoublesStep(){
      if(this.battleState.status==='AWAITING_REPLACEMENT'){
        if(!(this.battleState.pendingDoublesReplacements||[]).some(p=>p.role==='player'))return this.submitDoublesReplacement({},true);
        this.notifyState(BATTLE_UI_STATES.AWAITING_PLAYER_ACTION,{battleState:this.battleState});return;
      }
      if(this.battleState.status==='PLAYER_WIN'||this.battleState.status==='ENEMY_WIN')return this.handlePostResolutionState();
      this.notifyState(BATTLE_UI_STATES.AWAITING_PLAYER_ACTION,{battleState:this.battleState});
    }

    async submitDoublesReplacement(playerChoices={},internal=false){
      if(this.isResolving&&!internal)return;if(this.battleState?.battleFormat!=='DOUBLES'||this.battleState.status!=='AWAITING_REPLACEMENT')return;
      this.isResolving=true;try{const choices={player:playerChoices,enemy:{}},used=new Set();for(const p of this.battleState.pendingDoublesReplacements.filter(p=>p.role==='enemy')){const b=this.engine.doublesBench(this.battleState,'enemy').find(b=>!used.has(b.mon.id));if(b){choices.enemy[p.slot]=b.mon.id;used.add(b.mon.id);}}
        const result=this.engine.resolveDoublesReplacement(this.battleState,choices);this.battleState=result.state;if(this.presentationEngine)await this.presentationEngine.play(result.events,{battleState:this.battleState});await this.finishDoublesStep();
      }catch(error){this.notifyState(BATTLE_UI_STATES.AWAITING_PLAYER_ACTION,{error:error.message,battleState:this.battleState});this.view?.showDoublesError?.(error.message);this.view?.displayMessage?.(error.message);}finally{this.isResolving=false;}
    }

    async submitDoublesTurn(playerActions){
      if(this.isResolving||this.battleState?.battleFormat!=='DOUBLES'||this.battleState.status!=='IN_PROGRESS')return;
      this.isResolving=true;this.notifyState(BATTLE_UI_STATES.RESOLVING);try{
        const commands={player:JSON.parse(JSON.stringify(playerActions||{})),enemy:this.engine.chooseDoublesActions(this.battleState,'enemy')};
        for(const role of ['player','enemy'])for(const p of this.engine.doublesActive(this.battleState,role)){
          const action=commands[role][p.slot];if(!action||p.mon.commanding)continue;const rng=this.randomSource;
          if(action.type!=='MOVE'){if(action.abilityRoll===undefined)action.abilityRoll=rng.rollAbility?.()??100;if(action.shedSkinRoll===undefined)action.shedSkinRoll=(typeof rng.rollShedSkin==='function')?rng.rollShedSkin():100;continue;}
          action.accuracyRoll=rng.rollAccuracy();action.damageRoll=rng.rollDamage?.()??100;action.secondaryEffectRoll=rng.rollSecondaryEffect?.()??100;action.statusRoll=rng.rollStatus?.()??100;action.thawRoll=rng.rollThaw?.()??100;action.confusionHitRoll=rng.rollConfusionHit?.()??100;action.confusionDamageRoll=rng.rollConfusionDamage?.()??100;action.sleepDuration=rng.rollSleepDuration?.()??2;action.confusionDuration=rng.rollConfusionDuration?.()??3;
          prepareSleepCall(p.mon,action,{},rng);prepareCompoundSecondary(p.mon.moves.find(m=>m.id===action.moveId),action,rng);prepareMultiHit(p.mon,action,rng);
          const base=p.mon.moves.find(m=>m.id===action.moveId),preview={...this.battleState,[role]:{...this.battleState[role],activeIndex:p.index}};
          if(role==='enemy'&&battleConstants.P8.canActivate(preview,role,p.mon.specialMechanic)&&(p.mon.specialMechanic!=='z'||base?.id===722)&&!Object.values(commands[role]).some(a=>a.special))action.special=p.mon.specialMechanic;
          if(battleConstants.isProtectMove(base)||base?.damageClass==='status'&&(p.mon.dynamax||action.special==='dynamax'))action.protectRoll=rng.rollProtect?.(Math.min(729,Math.pow(3,p.mon.stallCount||0)))??1;
          const candidates=this.engine.doublesActive(this.battleState,role==='player'?'enemy':'player').filter(p=>!p.mon.commanding);action.randomTargetIndex=candidates.length?Math.min(candidates.length-1,Math.floor(((rng.rollAccuracy?.()??1)-1)/100*candidates.length)):0;
          action.targetRolls={};let first=true;for(const targetRole of ['player','enemy'])for(const t of this.engine.doublesActive(this.battleState,targetRole)){if(targetRole===role&&t.index===p.index)continue;if(first){first=false;continue;}action.targetRolls[targetRole+':'+t.slot]={accuracyRoll:rng.rollAccuracy(),damageRoll:rng.rollDamage?.()??100,criticalRoll:rng.rollCritical?.()??24,secondaryEffectRoll:rng.rollSecondaryEffect?.()??100,abilityRoll:rng.rollAbility?.()??100};}
        }
        const result=this.engine.resolveDoublesTurn(this.battleState,commands);this.battleState=result.state;if(this.presentationEngine)await this.presentationEngine.play(result.events,{battleState:this.battleState});await this.finishDoublesStep();
      }catch(error){this.notifyState(BATTLE_UI_STATES.AWAITING_PLAYER_ACTION,{error:error.message,battleState:this.battleState});this.view?.showDoublesError?.(error.message);this.view?.displayMessage?.(error.message);}finally{this.isResolving=false;}
    }

    async submitPlayerMove(moveId, specialOptions={}) {
      if (this.isResolving) return;
      if(this.battleState&&this.battleState.status!=='IN_PROGRESS'){await this.handlePostResolutionState();return;}
      if (this.uiState !== BATTLE_UI_STATES.AWAITING_PLAYER_ACTION) return;

      this.isResolving = true;
      this.notifyState(BATTLE_UI_STATES.RESOLVING);

      try {
        // 1. Gera rolagens externas independentes para o jogador (PBA-013: Acurácia, PBA-014B: Variância de Dano)
        const playerAccuracyRoll = this.randomSource.rollAccuracy();
        const playerDamageRoll = (typeof this.randomSource.rollDamage === 'function')
          ? this.randomSource.rollDamage()
          : 100;
        const playerSecondaryEffectRoll = (typeof this.randomSource.rollSecondaryEffect === 'function')
          ? this.randomSource.rollSecondaryEffect()
          : 100;

        // 2. Consulta ação da SMART AI para o adversário
        const aiDecision = this.ai.chooseAction(this.battleState, 'enemy', { strategy: 'SMART' });
        let enemyAction = aiDecision.action;
        if(enemyAction?.type==='MOVE'&&battleConstants.P8.canActivate(this.battleState,'enemy',this.engine.getActiveCombatant(this.battleState,'enemy').specialMechanic)&&(this.engine.getActiveCombatant(this.battleState,'enemy').specialMechanic!=='z'||Number(enemyAction.moveId)===722))enemyAction={...enemyAction,special:this.engine.getActiveCombatant(this.battleState,'enemy').specialMechanic};

        // Se a IA escolheu atacar, gera rolls externos independentes para ela
        if (enemyAction && enemyAction.type === 'MOVE') {
          const enemyAccuracyRoll = this.randomSource.rollAccuracy();
          const enemyDamageRoll = (typeof this.randomSource.rollDamage === 'function')
            ? this.randomSource.rollDamage()
            : 100;
          const enemySecondaryEffectRoll = (typeof this.randomSource.rollSecondaryEffect === 'function')
            ? this.randomSource.rollSecondaryEffect()
            : 100;
          enemyAction = {
            ...enemyAction,
            accuracyRoll: enemyAccuracyRoll,
            damageRoll: enemyDamageRoll,
            secondaryEffectRoll: enemySecondaryEffectRoll
          };
        }

        // Determina quem necessita de rolagem de impedimento por paralisia no turno.
        // Cobre combatentes já paralisados ou que possam sofrer paralisia antes de agir.
        const activePlayer = this.engine.getActiveCombatant(this.battleState, 'player');
        const activeEnemy = this.engine.getActiveCombatant(this.battleState, 'enemy');
        const playerMove = activePlayer.moves.find(move => move.id === Number(moveId));
        const enemyMove = enemyAction?.type === 'MOVE'
          ? activeEnemy.moves.find(move => move.id === Number(enemyAction.moveId)) : null;

        const getSec = (battleConstants && typeof battleConstants.getSecondaryEffect === 'function')
          ? battleConstants.getSecondaryEffect
          : (sessionConstants && typeof sessionConstants.getSecondaryEffect === 'function' ? sessionConstants.getSecondaryEffect : null);

        const playerCanParalyze = playerMove?.statusEffect === 'paralysis' ||
          canInflict(playerMove,'paralysis');
        const enemyCanParalyze = enemyMove?.statusEffect === 'paralysis' ||
          canInflict(enemyMove,'paralysis');

        const playerNeedsStatusRoll = activePlayer.statusCondition === 'paralysis' || enemyCanParalyze;
        const enemyNeedsStatusRoll = enemyAction?.type === 'MOVE' && (activeEnemy.statusCondition === 'paralysis' || playerCanParalyze);

        const playerStatusRoll = playerNeedsStatusRoll ? this.randomSource.rollStatus() : undefined;
        if (enemyNeedsStatusRoll) {
          enemyAction.statusRoll = this.randomSource.rollStatus();
        }

        // Determina geração de duração de sono quando o golpe puder aplicar sono
        const playerCanSleep = canMoveApplySleep(playerMove);
        const enemyCanSleep = canMoveApplySleep(enemyMove);

        const playerSleepDuration = (playerCanSleep && typeof this.randomSource.rollSleepDuration === 'function')
          ? this.randomSource.rollSleepDuration()
          : undefined;
        if (enemyCanSleep && typeof this.randomSource.rollSleepDuration === 'function') {
          enemyAction.sleepDuration = this.randomSource.rollSleepDuration();
        }

        // Determina quem necessita de rolagem de descongelamento no turno.
        // Cobre combatentes já congelados ou que possam sofrer congelamento antes de agir.
        const playerCanFreeze = canInflict(playerMove,'freeze');
        const enemyCanFreeze = canInflict(enemyMove,'freeze');

        const isPlayerSelfThaw = Boolean(
          (battleConstants?.isSelfThawingMove && battleConstants.isSelfThawingMove(playerMove)) ||
          (sessionConstants?.isSelfThawingMove && sessionConstants.isSelfThawingMove(playerMove))
        );
        const isEnemySelfThaw = Boolean(
          (battleConstants?.isSelfThawingMove && battleConstants.isSelfThawingMove(enemyMove)) ||
          (sessionConstants?.isSelfThawingMove && sessionConstants.isSelfThawingMove(enemyMove))
        );

        const playerNeedsThawRoll = (activePlayer.statusCondition === 'freeze' || enemyCanFreeze) &&
          !isPlayerSelfThaw && typeof this.randomSource.rollThaw === 'function';
        const enemyNeedsThawRoll = enemyAction?.type === 'MOVE' &&
          (activeEnemy.statusCondition === 'freeze' || playerCanFreeze) &&
          !isEnemySelfThaw && typeof this.randomSource.rollThaw === 'function';

        const playerThawRoll = playerNeedsThawRoll ? this.randomSource.rollThaw() : undefined;
        if (enemyNeedsThawRoll) {
          enemyAction.thawRoll = this.randomSource.rollThaw();
        }

        // Determina rolagens de confusão (duração, autoagressão e variância de dano)
        // Cobre combatentes já confusos ou que possam receber confusão antes de agir
        const playerCanConfuse = canMoveApplyConfusion(playerMove, activePlayer);
        const enemyCanConfuse = canMoveApplyConfusion(enemyMove, activeEnemy);

        const playerConfusionDuration = (playerCanConfuse && typeof this.randomSource.rollConfusionDuration === 'function')
          ? this.randomSource.rollConfusionDuration()
          : undefined;
        if (enemyCanConfuse && typeof this.randomSource.rollConfusionDuration === 'function') {
          enemyAction.confusionDuration = this.randomSource.rollConfusionDuration();
        }

        const playerNeedsConfusionCheck = (activePlayer.confusionTurns > 0 || enemyCanConfuse) &&
          typeof this.randomSource.rollConfusionHit === 'function';
        const enemyNeedsConfusionCheck = enemyAction?.type === 'MOVE' &&
          (activeEnemy.confusionTurns > 0 || playerCanConfuse) &&
          typeof this.randomSource.rollConfusionHit === 'function';

        const playerConfusionHitRoll = playerNeedsConfusionCheck ? this.randomSource.rollConfusionHit() : undefined;
        const playerConfusionDamageRoll = (playerNeedsConfusionCheck && typeof this.randomSource.rollConfusionDamage === 'function')
          ? this.randomSource.rollConfusionDamage()
          : undefined;

        if (enemyNeedsConfusionCheck) {
          enemyAction.confusionHitRoll = this.randomSource.rollConfusionHit();
          if (typeof this.randomSource.rollConfusionDamage === 'function') {
            enemyAction.confusionDamageRoll = this.randomSource.rollConfusionDamage();
          }
        }

        // 3. Resolve o turno de forma pura no BattleEngine
        const turnActions = {
          player: {
            type: 'MOVE',
            moveId: Number(moveId),
            ...(specialOptions.special?{special:specialOptions.special}:{}),
            accuracyRoll: playerAccuracyRoll,
            damageRoll: playerDamageRoll,
            secondaryEffectRoll: playerSecondaryEffectRoll,
            ...(playerStatusRoll !== undefined ? { statusRoll: playerStatusRoll } : {}),
            ...(playerSleepDuration !== undefined ? { sleepDuration: playerSleepDuration } : {}),
            ...(playerThawRoll !== undefined ? { thawRoll: playerThawRoll } : {}),
            ...(playerConfusionDuration !== undefined ? { confusionDuration: playerConfusionDuration } : {}),
            ...(playerConfusionHitRoll !== undefined ? { confusionHitRoll: playerConfusionHitRoll } : {}),
            ...(playerConfusionDamageRoll !== undefined ? { confusionDamageRoll: playerConfusionDamageRoll } : {})
          },
          enemy: enemyAction
        };

        prepareSleepCall(activePlayer,turnActions.player,enemyAction,this.randomSource);
        if(enemyAction?.type==='MOVE')prepareSleepCall(activeEnemy,enemyAction,turnActions.player,this.randomSource);
        prepareCompoundSecondary(playerMove,turnActions.player,this.randomSource);
        if(enemyAction?.type==='MOVE')prepareCompoundSecondary(enemyMove,enemyAction,this.randomSource);
        if (battleConstants.isProtectMove(playerMove)||playerMove?.damageClass==='status'&&(activePlayer.dynamax||specialOptions.special==='dynamax')) {
          const stall = Number(activePlayer.stallCount || 0);
          const denom = Math.min(729, Math.pow(3, stall));
          if (turnActions.player.protectRoll === undefined) {
            turnActions.player.protectRoll = (typeof this.randomSource.rollProtect === 'function')
              ? this.randomSource.rollProtect(denom)
              : 1;
          }
        }
        if (enemyAction?.type === 'MOVE' && battleConstants.isProtectMove(enemyMove)) {
          const stall = Number(activeEnemy.stallCount || 0);
          const denom = Math.min(729, Math.pow(3, stall));
          if (enemyAction.protectRoll === undefined) {
            enemyAction.protectRoll = (typeof this.randomSource.rollProtect === 'function')
              ? this.randomSource.rollProtect(denom)
              : 1;
          }
        }
        prepareMultiHit(activePlayer,turnActions.player,this.randomSource);
        if(enemyAction?.type==='MOVE')prepareMultiHit(activeEnemy,enemyAction,this.randomSource);
        const turnResult = this.engine.resolveTurn(this.battleState, turnActions);
        this.battleState = turnResult.state;

        // 4. Executa timeline sequencial de apresentação
        if (this.presentationEngine && turnResult.events && turnResult.events.length > 0) {
          await this.presentationEngine.play(turnResult.events, { battleState: this.battleState });
        }

        // 5. Avalia transição de estado pós-turno
        await this.handlePostResolutionState();
      } catch (err) {
        console.error('Erro ao resolver turno de combate:', err);
        this.notifyState(BATTLE_UI_STATES.ERROR, { error: err.message });
      } finally {
        this.isResolving = false;
      }
    }

    /**
     * Executa a troca voluntária de Pokémon selecionada pelo jogador.
     * @param {number} targetPokemonId - ID do Pokémon da reserva a entrar em campo.
     */
    async submitPlayerSwitch(targetPokemonId) {
      if (this.isResolving) return;
      if(this.battleState&&this.battleState.status!=='IN_PROGRESS'){await this.handlePostResolutionState();return;}
      if(this.battleState && battleConstants.P6.switchBlocked(this.battleState,'player'))return;
      if (this.uiState !== BATTLE_UI_STATES.AWAITING_PLAYER_ACTION) return;

      this.isResolving = true;
      this.notifyState(BATTLE_UI_STATES.RESOLVING);

      try {
        // Ação da SMART AI para o adversário
        const aiDecision = this.ai.chooseAction(this.battleState, 'enemy', { strategy: 'SMART' });
        let enemyAction = aiDecision.action;
        if(enemyAction?.type==='MOVE'&&battleConstants.P8.canActivate(this.battleState,'enemy',this.engine.getActiveCombatant(this.battleState,'enemy').specialMechanic)&&(this.engine.getActiveCombatant(this.battleState,'enemy').specialMechanic!=='z'||Number(enemyAction.moveId)===722))enemyAction={...enemyAction,special:this.engine.getActiveCombatant(this.battleState,'enemy').specialMechanic};

        if (enemyAction && enemyAction.type === 'MOVE') {
          const enemyAccuracyRoll = this.randomSource.rollAccuracy();
          const enemyDamageRoll = (typeof this.randomSource.rollDamage === 'function')
            ? this.randomSource.rollDamage()
            : 100;
          const enemySecondaryEffectRoll = (typeof this.randomSource.rollSecondaryEffect === 'function')
            ? this.randomSource.rollSecondaryEffect()
            : 100;
          enemyAction = {
            ...enemyAction,
            accuracyRoll: enemyAccuracyRoll,
            damageRoll: enemyDamageRoll,
            secondaryEffectRoll: enemySecondaryEffectRoll
          };
          const activeEnemy = this.engine.getActiveCombatant(this.battleState, 'enemy');
          if (activeEnemy.statusCondition === 'paralysis') {
            enemyAction.statusRoll = this.randomSource.rollStatus();
          }

          const enemyMove = activeEnemy?.moves?.find(move => move.id === Number(enemyAction.moveId));
          if (battleConstants.isProtectMove(enemyMove)||enemyMove?.damageClass==='status'&&(activeEnemy.dynamax||enemyAction?.special==='dynamax')) {
            const stall = Number(activeEnemy.stallCount || 0);
            const denom = Math.min(729, Math.pow(3, stall));
            if (enemyAction.protectRoll === undefined) {
              enemyAction.protectRoll = (typeof this.randomSource.rollProtect === 'function')
                ? this.randomSource.rollProtect(denom)
                : 1;
            }
          }
          prepareSleepCall(activeEnemy,enemyAction,{},this.randomSource);
          prepareCompoundSecondary(enemyMove,enemyAction,this.randomSource);
          prepareMultiHit(activeEnemy,enemyAction,this.randomSource);
          if (canMoveApplySleep(enemyMove) && typeof this.randomSource.rollSleepDuration === 'function') {
            enemyAction.sleepDuration = this.randomSource.rollSleepDuration();
          }

          if (activeEnemy.statusCondition === 'freeze' && typeof this.randomSource.rollThaw === 'function') {
            const isEnemySelfThaw = Boolean(
              (battleConstants?.isSelfThawingMove && battleConstants.isSelfThawingMove(enemyMove)) ||
              (sessionConstants?.isSelfThawingMove && sessionConstants.isSelfThawingMove(enemyMove))
            );
            if (!isEnemySelfThaw) {
              enemyAction.thawRoll = this.randomSource.rollThaw();
            }
          }

          if (activeEnemy.confusionTurns > 0 && typeof this.randomSource.rollConfusionHit === 'function') {
            enemyAction.confusionHitRoll = this.randomSource.rollConfusionHit();
            if (typeof this.randomSource.rollConfusionDamage === 'function') {
              enemyAction.confusionDamageRoll = this.randomSource.rollConfusionDamage();
            }
          }

          if (canMoveApplyConfusion(enemyMove, activeEnemy) && typeof this.randomSource.rollConfusionDuration === 'function') {
            enemyAction.confusionDuration = this.randomSource.rollConfusionDuration();
          }
        }

        const turnActions = {
          player: {
            type: 'SWITCH',
            targetPokemonId: Number(targetPokemonId),
            abilityRoll: (typeof this.randomSource.rollAbility === 'function') ? this.randomSource.rollAbility() : 100,
            shedSkinRoll: (typeof this.randomSource.rollShedSkin === 'function') ? this.randomSource.rollShedSkin() : 100
          },
          enemy: enemyAction
        };

        const turnResult = this.engine.resolveTurn(this.battleState, turnActions);
        this.battleState = turnResult.state;

        if (this.presentationEngine && turnResult.events && turnResult.events.length > 0) {
          await this.presentationEngine.play(turnResult.events, { battleState: this.battleState });
        }

        await this.handlePostResolutionState();
      } catch (err) {
        console.error('Erro ao executar troca voluntária:', err);
        this.notifyState(BATTLE_UI_STATES.ERROR, { error: err.message });
      } finally {
        this.isResolving = false;
      }
    }

    /**
     * Executa a substituição obrigatória de um Pokémon nocauteado pelo jogador.
     * @param {number} targetPokemonId - ID do substituto escolhido.
     */

    /**
     * Submete a ação de fuga do jogador em batalhas selvagens (Run Away / Smoke Ball / velocidade).
     */
    async submitPlayerEscape() {
      if (this.isResolving) return;
      if (this.battleState && this.battleState.status !== 'IN_PROGRESS') {
        await this.handlePostResolutionState();
        return;
      }
      if (this.uiState !== BATTLE_UI_STATES.AWAITING_PLAYER_ACTION) return;

      this.isResolving = true;
      this.notifyState(BATTLE_UI_STATES.RESOLVING);

      try {
        const turnActions = {
          player: { type: 'FLEE' },
          enemy: this.ai.chooseAction(this.battleState, 'enemy', { strategy: 'SMART' }).action
        };
        const turnResult = this.engine.resolveTurn(this.battleState, turnActions);
        this.battleState = turnResult.state;

        if (this.presentationEngine && turnResult.events && turnResult.events.length > 0) {
          await this.presentationEngine.play(turnResult.events, { battleState: this.battleState });
        }

        await this.handlePostResolutionState();
      } catch (err) {
        console.error('Erro ao resolver fuga:', err);
        this.notifyState(BATTLE_UI_STATES.ERROR, { error: err.message });
      } finally {
        this.isResolving = false;
      }
    }

    /**
     * Submete o arremesso de Pokébola pelo jogador em batalha.
     */
    async submitPlayerBall(ballType = 'pokeball', roll) {
      if (this.isResolving) return;
      if (this.battleState && this.battleState.status !== 'IN_PROGRESS') {
        await this.handlePostResolutionState();
        return;
      }
      if (this.uiState !== BATTLE_UI_STATES.AWAITING_PLAYER_ACTION) return;

      this.isResolving = true;
      this.notifyState(BATTLE_UI_STATES.RESOLVING);

      try {
        const turnActions = {
          player: { type: 'THROW_BALL', ball: ballType, roll: roll ?? this.randomSource.rollCapture?.() ?? 255 },
          enemy: this.ai.chooseAction(this.battleState, 'enemy', { strategy: 'SMART' }).action
        };
        const turnResult = this.engine.resolveTurn(this.battleState, turnActions);
        this.battleState = turnResult.state;

        if (this.presentationEngine && turnResult.events && turnResult.events.length > 0) {
          await this.presentationEngine.play(turnResult.events, { battleState: this.battleState });
        }

        await this.handlePostResolutionState();
      } catch (err) {
        console.error('Erro ao lançar pokébola:', err);
        this.notifyState(BATTLE_UI_STATES.ERROR, { error: err.message });
      } finally {
        this.isResolving = false;
      }
    }

    async submitPlayerReplacement(targetPokemonId) {
      if (this.isResolving) return;
      if (this.uiState !== BATTLE_UI_STATES.AWAITING_PLAYER_REPLACEMENT) return;

      this.isResolving = true;
      this.notifyState(BATTLE_UI_STATES.RESOLVING);

      try {
        const replacementActions = {
          player: { targetPokemonId: Number(targetPokemonId) }
        };

        // Se o oponente também estiver com o ativo nocauteado, resolve ambos
        const enemyActive = this.battleState.enemy.team[this.battleState.enemy.activeIndex];
        if (enemyActive.currentHp === 0 || this.battleState.pendingPivot?.role==='enemy') {
          const aiRepl = this.ai.chooseReplacement(this.battleState, 'enemy', { strategy: 'SMART' });
          replacementActions.enemy = { targetPokemonId: aiRepl.targetPokemonId };
        }

        const replResult = this.engine.resolveReplacement(this.battleState, replacementActions);
        this.battleState = replResult.state;

        if (this.presentationEngine && replResult.events && replResult.events.length > 0) {
          await this.presentationEngine.play(replResult.events, { battleState: this.battleState });
        }

        await this.handlePostResolutionState();
      } catch (err) {
        console.error('Erro ao executar substituição obrigatória:', err);
        this.notifyState(BATTLE_UI_STATES.ERROR, { error: err.message });
      } finally {
        this.isResolving = false;
      }
    }

    /**
     * Avalia o status da batalha após a resolução de turno ou substituição.
     * @private
     */
    async handlePostResolutionState() {
      const status = this.battleState?.status;

      if (status === 'ESCAPED') {
        try {
          const campaign = (typeof window !== 'undefined' ? window.campaignManager : null)
            || (typeof globalThis !== 'undefined' ? globalThis.campaignManager : null)
            || this.sessionOptions?.campaignManager;
          const meta = this.sessionOptions?.metadata;
          if (campaign && meta?.mode === 'CAMPAIGN' && meta?.kind === 'WILD') {
            if (typeof campaign.recordWildEscape === 'function') {
              const state = campaign.getState?.();
              this.pendingCampaignReceipt = {
                campaign,
                receipt: { kind: 'WILD', battleId: this.currentBattleId || ('btl_' + Date.now()) },
                startedAt: state?.startedAt, encounterId: state?.wild?.active?.encounterId, escaped: true
              };
              await this.saveCampaignReceipt();
            } else if (typeof campaign.cancelWildEncounter === 'function') {
              campaign.cancelWildEncounter();
            }
          }
        } catch (err) {
          console.warn('Erro ao processar fuga da campanha:', err);
        }
        this.notifyState(BATTLE_UI_STATES.ESCAPED, { winner: null, escaped: true, battleState: this.battleState });
        return;
      }

      if (status === 'BATTLE_ENDED' || status === 'PLAYER_WIN' || status === 'ENEMY_WIN') {
        const winner = this.battleState.winner || (status === 'PLAYER_WIN' ? 'player' : 'enemy');
        const isVictory = winner === 'player' || status === 'PLAYER_WIN';


        // Registro de estatística no Perfil do Treinador (PBA-014) com battleId e leaderId
        try {
          const tm = (typeof window !== 'undefined' && window.trainerManager) ? window.trainerManager : (typeof globalThis !== 'undefined' ? globalThis.trainerManager : null);
          if (tm && typeof tm.recordBattle === 'function') {
            const oppName = this.sessionOptions?.metadata?.opponentName || (this.enemyTeam && this.enemyTeam[0] ? `Treinador Rival (${this.enemyTeam[0].name})` : 'Desafiante da Arena');
            const leaderId = this.battleState?.player?.team?.[0]?.id || null;
            tm.recordBattle({
              battleId: this.currentBattleId || ('btl_' + Date.now()),
              result: isVictory ? 'VICTORY' : 'DEFEAT',
              turns: this.battleState && this.battleState.turn ? this.battleState.turn : 1,
              leaderId,
              opponentName: oppName,
              mode: this.sessionOptions?.metadata?.mode === 'CAMPAIGN' ? 'CAMPAIGN' : 'QUICK',
              campaignKind: this.sessionOptions?.metadata?.kind || null,
              campaignChallengeId: this.sessionOptions?.metadata?.id || null
            });
          }
        } catch (err) {
          console.warn('Não foi possível registrar a batalha no Perfil do Treinador:', err);
        }
        try {
          const campaign = (typeof window !== 'undefined' ? window.campaignManager : null)
            || (typeof globalThis !== 'undefined' ? globalThis.campaignManager : null)
            || this.sessionOptions?.campaignManager;
          const meta = this.sessionOptions?.metadata;
          if (campaign && meta?.mode === 'CAMPAIGN') {
            const opponentPokemonId = meta.opponentPokemonId || (meta.id && Number.isInteger(Number(meta.id)) ? Number(meta.id) : null) || (Array.isArray(this.sessionOptions?.enemyTeamIds) && this.sessionOptions.enemyTeamIds.length === 1 ? Number(this.sessionOptions.enemyTeamIds[0]) : null);
            const receipt = {
              battleId: this.currentBattleId || ('btl_' + Date.now()),
              kind: meta.kind,
              id: meta.id,
              opponentPokemonId,
              sketchChanges: this.battleState.sketchChanges || [],
              winner: isVictory ? 'player' : 'enemy',
              captured: Boolean(this.battleState?.capturedPokemon),
              capturedPokemon: this.battleState?.capturedPokemon || null,
              ballType: this.battleState?.lastBallType || this.battleState?.lastThrownBall || 'pokeball'
            };
            const state = campaign.getState?.();
            this.pendingCampaignReceipt = { campaign, receipt, startedAt: state?.startedAt, encounterId: state?.wild?.active?.encounterId };
            await this.saveCampaignReceipt();
          }
        } catch (err) { console.warn('Não foi possível registrar a progressão da campanha:', err); }

        if (isVictory) {
          try {
            const p7 = (this.battleConstants?.P7 || battleConstants?.P7);
            if (p7?.checkHoneyGather) {
              const hgEvents = [];
              p7.checkHoneyGather(this.battleState, 'player', (this.battleConstants || battleConstants), hgEvents);
              const campaign = (typeof window !== 'undefined' ? window.campaignManager : null)
                || (typeof globalThis !== 'undefined' ? globalThis.campaignManager : null)
                || this.sessionOptions?.campaignManager;
              const meta = this.sessionOptions?.metadata;
              if (campaign && meta?.mode === 'CAMPAIGN' && typeof campaign.getBattlePreference === 'function' && typeof campaign.setBattlePreference === 'function') {
                const playerTeam = this.battleState?.player?.team || [];
                for (const mon of playerTeam) {
                  if (mon && mon.item === 'honey') {
                    const existing = campaign.getBattlePreference(mon.id) || {};
                    const updated = { ...existing, item: 'honey' };
                    const prefResult = campaign.setBattlePreference(mon.id, updated);
                    if (!prefResult?.ok) {
                      console.warn(`[Honey Gather] Falha ao persistir preferência para o Pokémon #${mon.id}:`, prefResult?.reason || 'ERRO_DESCONHECIDO');
                      mon.item = existing.item || null;
                    }
                  }
                }
              }
            }
          } catch (e) { console.warn('Erro ao processar Honey Gather:', e); }
          this.notifyState(BATTLE_UI_STATES.VICTORY, { winner: 'player', battleState: this.battleState });
        } else {
          this.notifyState(BATTLE_UI_STATES.DEFEAT, { winner: 'enemy', battleState: this.battleState });
        }
        return;
      }

      if (status === 'AWAITING_REPLACEMENT') {
        const playerActive = this.battleState.player.team[this.battleState.player.activeIndex];
        const enemyActive = this.battleState.enemy.team[this.battleState.enemy.activeIndex];

        if (playerActive.currentHp === 0 || this.battleState.pendingPivot?.role==='player') {
          // Jogador precisa escolher substituto
          this.notifyState(BATTLE_UI_STATES.AWAITING_PLAYER_REPLACEMENT, { battleState: this.battleState });
          return;
        }

        if (enemyActive.currentHp === 0 || this.battleState.pendingPivot?.role==='enemy') {
          // Inimigo precisa de substituto (automático via SMART AI)
          await this.handleEnemyReplacement();
          return;
        }
      }

      this.notifyState(BATTLE_UI_STATES.AWAITING_PLAYER_ACTION, { battleState: this.battleState });
    }

    async saveCampaignReceipt(reload = false) {
      const pending = this.pendingCampaignReceipt;
      if (!pending) return true;
      const { campaign, receipt } = pending;
      const attempt = () => {
        if (reload) {
          const state = campaign.reloadSave();
          if (state.processedBattleIds.includes(receipt.battleId)) return { processed: false, duplicate: true };
          if (state.startedAt !== pending.startedAt || state.pendingReward ||
              (receipt.kind === 'WILD' && state.wild?.active?.encounterId !== pending.encounterId)) {
            return { reason: 'STALE_RESULT', message: 'O save atual mudou e não aceita o resultado desta batalha.' };
          }
        }
        return pending.escaped ? campaign.recordWildEscape(receipt.battleId) : campaign.recordBattle(receipt);
      };
      const result = campaign.withSaveLock ? await campaign.withSaveLock(attempt) : attempt();
      if (['SAVE_CONFLICT', 'SAVE_UNAVAILABLE', 'STALE_RESULT'].includes(result?.reason)) {
        pending.failure = result;
        return false;
      }
      this.pendingCampaignReceipt = null;
      return true;
    }

    /**
     * Trata substituição forçada automática da IA adversária.
     * @private
     */
    async handleEnemyReplacement() {
      const aiRepl = this.ai.chooseReplacement(this.battleState, 'enemy', { strategy: 'SMART' });
      const replResult = this.engine.resolveReplacement(this.battleState, {
        enemy: { targetPokemonId: aiRepl.targetPokemonId }
      });
      this.battleState = replResult.state;

      if (this.presentationEngine && replResult.events && replResult.events.length > 0) {
        await this.presentationEngine.play(replResult.events, { battleState: this.battleState });
      }

      await this.handlePostResolutionState();
    }

    /**
     * Inicia uma nova partida (Rematch) gerando um novo estado com HP e PP 100% restaurados.
     */
    async rematch() {
      this.leaveBattle();
      return this.prepareBattle(this.sessionOptions || {}).then(() => this.startBattle());
    }

    abandonBattle() {
      const meta = this.sessionOptions?.metadata;
      this.leaveBattle();
      if (meta?.mode === 'CAMPAIGN') {
        if (typeof window !== 'undefined' && typeof window.switchAppTab === 'function') {
          window.switchAppTab('campaign');
          return;
        }
      }
      return this.checkTeamAndInit();
    }

    returnToPreparation() {
      this.leaveBattle();
      return this.checkTeamAndInit();
    }

    /**
     * Cancela recursos ativos e reseta o controlador ao sair da aba ou reiniciar.
     */
    leaveBattle() {
      const meta=this.sessionOptions?.metadata;
      if(meta?.mode==='CAMPAIGN'&&['LEAGUE','TOWER'].includes(meta.kind)&&this.battleState&&['IN_PROGRESS','AWAITING_REPLACEMENT'].includes(this.battleState.status)){
        const campaign=typeof window!=='undefined'?window.campaignManager:null;
        campaign?.recordBattle({kind:meta.kind,id:meta.id,battleId:this.currentBattleId,winner:'enemy'});
      }
      this.isResolving = false;
      if (this.presentationEngine && typeof this.presentationEngine.cancel === 'function') {
        this.presentationEngine.cancel();
        this.presentationEngine.reset();
      }
      if (this.compositeAdapter && typeof this.compositeAdapter.cancel === 'function') {
        this.compositeAdapter.cancel();
        this.compositeAdapter.reset();
      }
      if (this.view) {
        if (typeof this.view.closeModal === 'function') this.view.closeModal();
        if (typeof this.view.setImmersiveMode === 'function') this.view.setImmersiveMode(false);
      }
      this.battleState = null;
      this.uiState = BATTLE_UI_STATES.NO_TEAM;
      this.sessionOptions = null;
      this.pendingCampaignReceipt = null;
    }
  }

  const exportsObj = {
    BattleSessionController,
    createBattleSessionController: (opts) => new BattleSessionController(opts),
    generateCryptoBattleId
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  } else if (typeof window !== 'undefined') {
    window.PBABattleSession = window.PBABattleSession || {};
    Object.assign(window.PBABattleSession, exportsObj);
  }
})();

