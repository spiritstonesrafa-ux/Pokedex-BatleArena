/**
 * ====================================================================
 * VIEW DA ARENA DE BATALHA: (battle-view.js)
 * ====================================================================
 * Componente de interface responsável por renderizar todos os estados visuais
 * da aba Batalhar (PBA-013).
 *
 * Princípios:
 * - UI_DAMAGE_CALCULATION = 0
 * - UI_TYPE_CALCULATION = 0
 * - UI_WINNER_CALCULATION = 0
 * - UI_HP_MUTATION = 0
 * - UI_PP_MUTATION = 0
 * - DOUBLE_SUBMIT = NO
 * - Totalmente acessível e responsivo.
 *
 * Suporta Node.js (CommonJS) e Navegadores (window.PBABattleUi).
 */

(function () {
  const PowerRules=typeof module!=='undefined'&&module.exports?require('../battle/battle-constants.js'):window.PBABattle;
  const powerLabel=m=>PowerRules?.describeMovePower?.(m)||null;
  const STATUS_LABELS = Object.freeze({
    toxic: { short: 'VENENO GRAVE', aria: 'Gravemente envenenado', move: 'causa veneno progressivo' },
    confusion: { short: 'CONFUSÃO', aria: 'Confuso', move: 'confunde o alvo' },
    poison: { short: 'VENENO', aria: 'Envenenado', move: 'causa veneno' },
    burn: { short: 'QUEIMADURA', aria: 'Queimado', move: 'causa queimadura' },
    paralysis: { short: 'PARALISIA', aria: 'Paralisado', move: 'causa paralisia' },
    sleep: { short: 'SONO', aria: 'Dormindo', move: 'adormece o alvo' },
    freeze: { short: 'CONGELAMENTO', aria: 'Congelado', move: 'congela o alvo' }
  });
  const statusBadge = status => STATUS_LABELS[status] || null;
  const SUPPORT_MOVE_LABELS = {
    ...Object.fromEntries(Object.values(PowerRules.P7.statusMoves).map(m=>[m.id,{short:'CAMPO',move:m.name.replaceAll('-',' ')}])),
    ...Object.fromEntries(Object.values(PowerRules.P6.statusMoves).map(m=>[m.id,{short:'ESTRATÉGIA',move:m.name.replaceAll('-',' ')}])),
    156: { short: 'RECUPERAÇÃO', move: 'recupera HP e adormece o usuário' },
    214: { short: 'DURANTE O SONO', move: 'usa outro golpe enquanto dorme' },
    281: { short: 'SONOLÊNCIA', move: 'adormece o alvo ao fim do próximo turno' },
    743: { short: 'PROTEÇÃO MAX', move: 'bloqueia ataques neste turno' },
    182: { short: 'PROTEÇÃO', move: 'bloqueia ataques recebidos neste turno' },
    197: { short: 'PROTEÇÃO', move: 'bloqueia ataques recebidos neste turno' }
  };
  const STAT_STAGE_SHORT_LABELS = Object.freeze({
    attack: 'ATK',
    defense: 'DEF',
    specialAttack: 'SP.ATK',
    specialDefense: 'SP.DEF',
    speed: 'SPE'
  });

  function renderStatStagePills(statStages) {
    if (!statStages || typeof statStages !== 'object') return '';
    return Object.entries(statStages)
      .filter(([_, stage]) => stage !== 0 && Number.isInteger(stage))
      .map(([stat, stage]) => {
        const sign = stage > 0 ? `+${stage}` : `${stage}`;
        const className = stage > 0 ? 'stat-stage-boost' : 'stat-stage-drop';
        const label = STAT_STAGE_SHORT_LABELS[stat] || stat.toUpperCase();
        return `<span class="stat-stage-badge ${className}" data-stat="${stat}" data-stage="${stage}">${label} ${sign}</span>`;
      }).join('');
  }

  let arenaRegistryModule;
  let arenaControllerModule;
  if (typeof module !== 'undefined' && module.exports) {
    try {
      arenaRegistryModule = require('../arena/type-arena-registry.js');
      arenaControllerModule = require('../arena/type-arena-controller.js');
    } catch {
      arenaRegistryModule = null;
      arenaControllerModule = null;
    }
  } else if (typeof window !== 'undefined') {
    arenaRegistryModule = window.PBATypeArena || {};
    arenaControllerModule = window.PBATypeArena || {};
  }

  class BattleView {
    /**
     * @param {Object} [options]
     * @param {HTMLElement|string} [options.container] - Elemento ou seletor do container da view.
     * @param {Object} [options.sessionController] - Instância de BattleSessionController.
     * @param {Object} [options.arenaController] - Instância customizada de TypeArenaController.
     */
    constructor(options = {}) {
      this.container = typeof options.container === 'string'
        ? (typeof document !== 'undefined' ? document.querySelector(options.container) : null)
        : (options.container || (typeof document !== 'undefined' ? document.getElementById('futureModuleView') : null));
      this.sessionController = options.sessionController || (typeof window !== 'undefined' ? window.battleSessionController : null);
      this.campaignManager = options.campaignManager || (typeof window !== 'undefined' ? window.campaignManager : null);
      this.arenaController = options.arenaController || (
        arenaControllerModule && typeof arenaControllerModule.TypeArenaController === 'function'
          ? new arenaControllerModule.TypeArenaController()
          : (typeof window !== 'undefined' && window.PBATypeArena && window.PBATypeArena.TypeArenaController
            ? new window.PBATypeArena.TypeArenaController()
            : null)
      );
      this.currentArenaTheme = null;
      this.isSwitchModalOpen = false;
      this.isReplacementModalOpen = false;
      this.isMuted = false;
      this.isFieldDrawerOpen = false;
      this.isPseudoFullscreen = false;
      this.hasFullscreenListener = false;
      this.activeModal = null;
      this.activeModalCanClose = true;
      this.savedScrollY = 0;
      this.modalTrigger = null;
      this._lastCinematicResultBattleId = null;
      this.fullscreenChangeHandler = () => this.handleFullscreenChange();
      this.keydownHandler = (event) => {
        if (!this.activeModal) return;
        if (event.key === 'Escape' && this.activeModalCanClose) { this.closeModal(); return; }
        if (event.key !== 'Tab') return;
        const focusable = [...this.activeModal.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')];
        if (!focusable.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      };
    }

    init() {
      if (!this.container && typeof document !== 'undefined') {
        this.container = document.getElementById('futureModuleView');
      }
      if (this.sessionController) {
        this.sessionController.setView(this);
      }
      if (typeof document !== 'undefined' && !this.hasKeyboardListener) {
        document.addEventListener('keydown', this.keydownHandler);
        this.hasKeyboardListener = true;
      }
      if (typeof document !== 'undefined' && !this.hasFullscreenListener) {
        document.addEventListener('fullscreenchange', this.fullscreenChangeHandler);
        document.addEventListener('webkitfullscreenchange', this.fullscreenChangeHandler);
        this.hasFullscreenListener = true;
      }
    }

    render() {
      this.init();
      if (!this.sessionController) return;
      const campaignSession = this.sessionController.sessionOptions?.metadata?.mode === 'CAMPAIGN' && this.sessionController.battleState;
      if (campaignSession) {
        // Campaign owns its hydrated session; never replace it with the Quick Battle team.current guard.
        this.renderState(this.sessionController.uiState, { battleState: this.sessionController.battleState }, this.sessionController.battleState);
        return;
      }
      this.sessionController.checkTeamAndInit();
    }

    /**
     * Renderiza o estado atual solicitado pelo controlador de sessão.
     * @param {string} state - Um dos valores de BATTLE_UI_STATES.
     * @param {Object} [data] - Dados adicionais de contexto.
     * @param {Object} [battleState] - Estado canônico da batalha.
     */
    renderState(state, data = {}, battleState = null) {
      if (!this.container) return;
      this.setImmersiveMode(['BATTLE', 'AWAITING_PLAYER_ACTION', 'RESOLVING', 'AWAITING_PLAYER_REPLACEMENT', 'VICTORY', 'DEFEAT', 'ESCAPED'].includes(state));

      switch (state) {
        case 'NO_TEAM':
          this.renderNoTeamView(data);
          break;
        case 'READY':
          this.renderReadyView(data);
          break;
        case 'PREPARING':
          this.renderPreparingView();
          break;
        case 'BATTLE':
        case 'AWAITING_PLAYER_ACTION':
        case 'RESOLVING':
          this.renderActiveBattleView(battleState, state);
          break;
        case 'AWAITING_PLAYER_REPLACEMENT':
          this.renderActiveBattleView(battleState, state);
          this.openReplacementModal(battleState);
          break;
        case 'ESCAPED':
          this.renderEscapedView(data, battleState);
          break;
        case 'VICTORY':
        case 'DEFEAT':
          this.renderResultView(state, data, battleState);
          break;
        case 'ERROR':
          this.renderErrorView(data);
          break;
      }
    }

    resetArena() {
      if (this.arenaController && typeof this.arenaController.cleanup === 'function') {
        this.arenaController.cleanup();
      }
      this.currentArenaTheme = null;
    }

    setImmersiveMode(active) {
      if (typeof document === 'undefined') return;
      if (active) {
        if (!document.body.classList.contains('battle-immersive-active')) this.savedScrollY = window.scrollY || 0;
        document.documentElement.classList.add('battle-immersive-active');
        document.body.classList.add('battle-immersive-active');
        window.scrollTo(0, 0);
      } else {
        document.documentElement.classList.remove('battle-immersive-active');
        document.body.classList.remove('battle-immersive-active');
        const isCampaignActive = typeof window !== 'undefined' && window.PBACampaign?.CampaignFullscreen?.isActive;
        if (!isCampaignActive) {
          this.exitPseudoFullscreen();
        }
        this.toggleFieldDrawer(false);
        this.resetArena();
      }
    }

    toggleFullscreen() {
      if (typeof window !== 'undefined' && window.PBACampaign?.CampaignFullscreen) {
        window.PBACampaign.CampaignFullscreen.toggle();
        return;
      }
      if (typeof document === 'undefined') return;
      const isNative = !!(document.fullscreenElement || document.webkitFullscreenElement);
      if (isNative) {
        if (document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        } else if (document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        }
        this.updateFullscreenButton(false);
      } else if (this.isPseudoFullscreen) {
        this.exitPseudoFullscreen();
      } else {
        const docEl = document.documentElement;
        const requestFs = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
        if (requestFs && (document.fullscreenEnabled || document.webkitFullscreenEnabled !== false)) {
          requestFs.call(docEl)
            .then(() => {
              this.updateFullscreenButton(true);
            })
            .catch(() => {
              this.enterPseudoFullscreen();
            });
        } else {
          this.enterPseudoFullscreen();
        }
      }
    }

    enterPseudoFullscreen() {
      this.isPseudoFullscreen = true;
      if (typeof document !== 'undefined') {
        document.documentElement.classList.add('battle-fullscreen-mode');
        document.body.classList.add('battle-fullscreen-mode');
      }
      this.updateFullscreenButton(true);
    }

    exitPseudoFullscreen() {
      this.isPseudoFullscreen = false;
      if (typeof document !== 'undefined') {
        document.documentElement.classList.remove('battle-fullscreen-mode');
        document.body.classList.remove('battle-fullscreen-mode');
      }
      this.updateFullscreenButton(false);
    }

    handleFullscreenChange() {
      if (typeof document === 'undefined') return;
      const isNative = !!(document.fullscreenElement || document.webkitFullscreenElement);
      if (isNative) {
        document.documentElement.classList.add('battle-fullscreen-mode');
        document.body.classList.add('battle-fullscreen-mode');
        this.updateFullscreenButton(true);
      } else if (!this.isPseudoFullscreen) {
        document.documentElement.classList.remove('battle-fullscreen-mode');
        document.body.classList.remove('battle-fullscreen-mode');
        this.updateFullscreenButton(false);
      }
    }

    updateFullscreenButton(isFullscreen) {
      if (typeof document === 'undefined') return;
      const btn = document.getElementById('btnToggleFullscreen');
      if (!btn) return;
      const icon = btn.querySelector('i');
      if (isFullscreen) {
        btn.setAttribute('aria-label', 'Sair da tela cheia');
        btn.setAttribute('title', 'Sair da tela cheia');
        btn.classList.add('is-active');
        if (icon) icon.className = 'fa-solid fa-compress';
      } else {
        btn.setAttribute('aria-label', 'Alternar tela cheia');
        btn.setAttribute('title', 'Modo Imersivo Fullscreen');
        btn.classList.remove('is-active');
        if (icon) icon.className = 'fa-solid fa-expand';
      }
    }

    toggleFieldDrawer(forcedState) {
      const nextState = typeof forcedState === 'boolean' ? forcedState : !this.isFieldDrawerOpen;
      this.isFieldDrawerOpen = nextState;
      if (typeof document === 'undefined') return;
      const drawer = document.getElementById('battleFieldDrawer');
      const backdrop = document.getElementById('battleFieldBackdrop');
      const btn = document.getElementById('btnToggleFieldInfo');
      if (drawer) {
        if (nextState) {
          drawer.classList.add('is-open');
          drawer.setAttribute('aria-hidden', 'false');
        } else {
          drawer.classList.remove('is-open');
          drawer.setAttribute('aria-hidden', 'true');
        }
      }
      if (backdrop) {
        backdrop.classList.toggle('is-open', nextState);
        backdrop.setAttribute('aria-hidden', nextState ? 'false' : 'true');
      }
      if (btn) {
        btn.setAttribute('aria-expanded', nextState ? 'true' : 'false');
      }
    }

    requestExitBattle() {
      const state = this.sessionController ? this.sessionController.uiState : null;
      const completed = state === 'VICTORY' || state === 'DEFEAT';
      const meta = this.sessionController?.sessionOptions?.metadata;
      const isCampaign = meta?.mode === 'CAMPAIGN';

      if (completed) {
        if (isCampaign) {
          this.returnToCampaign();
        } else {
          this.returnToPreparation();
        }
        return true;
      }

      this.openExitConfirmModal();
      return false;
    }

    openExitConfirmModal() {
      this.modalTrigger = typeof document !== 'undefined' ? document.activeElement : null;
      const meta = this.sessionController?.sessionOptions?.metadata;
      const isCampaign = meta?.mode === 'CAMPAIGN';

      const contentHtml = `
        <div class="battle-exit-confirm-dialog">
          <p class="battle-exit-confirm-text">
            ${isCampaign ? 'Deseja sair da batalha e voltar para a campanha?' : 'Deseja realmente sair da batalha atual?'}
          </p>
          <p class="battle-exit-confirm-subtext">
            O progresso deste combate não será registrado.
          </p>
          <div class="battle-exit-actions">
            <button
              id="btnConfirmExitBattle"
              class="btn-battle-action-primary btn-battle-action-danger"
              onclick="if(window.battleView) { window.battleView.confirmExitBattle(); }"
              aria-label="${isCampaign ? 'Confirmar e voltar para a campanha' : 'Confirmar e sair da batalha'}"
            >
              <i class="fa-solid fa-arrow-right-from-bracket"></i> ${isCampaign ? 'Sair para Campanha' : 'Sair da Batalha'}
            </button>
            <button
              id="btnCancelExitBattle"
              class="btn-battle-action-secondary"
              onclick="if(window.battleView) { window.battleView.closeModal(); }"
              aria-label="Cancelar e continuar batalhando"
            >
              <i class="fa-solid fa-xmark"></i> Continuar Batalha
            </button>
          </div>
        </div>
      `;

      this.renderModal(
        '<i class="fa-solid fa-triangle-exclamation"></i> Sair da Batalha',
        contentHtml,
        true,
        isCampaign ? 'Modo Campanha' : 'Confirmação de desistência'
      );
    }

    confirmExitBattle() {
      this.closeModal();
      const meta = this.sessionController?.sessionOptions?.metadata;
      const isCampaign = meta?.mode === 'CAMPAIGN';
      if (isCampaign) {
        this.returnToCampaign();
      } else {
        this.returnToPreparation();
      }
    }

    returnToPreparation() {
      this.resetArena();
      if (this.sessionController && typeof this.sessionController.returnToPreparation === 'function') this.sessionController.returnToPreparation();
    }

    returnToCampaign(retryMaster = false) {
      const session = this.sessionController?.sessionOptions;
      const meta = session?.metadata;
      this.resetArena();
      if (this.sessionController) this.sessionController.leaveBattle();
      if (meta?.mode === 'CAMPAIGN' && meta?.kind === 'WILD') {
        const campaign = (typeof window !== 'undefined' ? window.campaignManager : null) || this.campaignManager || this.sessionController?.campaignManager;
        if (campaign && campaign.data?.wild?.active) {
          if (typeof campaign.recordWildEscape === 'function') {
            campaign.recordWildEscape(this.sessionController?.currentBattleId);
          } else if (typeof campaign.cancelWildEncounter === 'function') {
            campaign.cancelWildEncounter();
          }
        }
      }
      if (typeof window !== 'undefined' && window.campaignView && ['LEAGUE','TOWER'].includes(meta?.kind)) {
        window.campaignView.pending = { kind: meta.kind, id: null };
        window.campaignView.facilityCategory = meta.facilityCategory;
        window.campaignView.pick = [];
      }
      const view = typeof window !== 'undefined' ? window.campaignView : null;
      if (retryMaster && meta?.kind === 'MASTER' && view?.manager.canChallenge('MASTER', meta.id)) {
        const available = new Set(view.manager.getRoster().filter(pokemon => !pokemon.collectionOnly).map(pokemon => pokemon.id));
        view.pending = { kind: 'MASTER', id: meta.id };
        view.pick = (session.playerTeamIds || []).filter(id => available.has(id));
        view._activeMobileTab = 'team';
      }
      if (typeof window !== 'undefined' && window.switchAppTab) window.switchAppTab('campaign');
    }

    toggleBattleAudio() {
      const controller = this.sessionController && this.sessionController.compositeAdapter ? this.sessionController.compositeAdapter.audioController : null;
      const mixer = controller && controller.mixer;
      if (!mixer || typeof mixer.setMute !== 'function') return;
      this.isMuted = !this.isMuted;
      mixer.setMute(this.isMuted);
      const button = typeof document !== 'undefined' ? document.getElementById('battleAudioToggle') : null;
      if (button) {
        button.setAttribute('aria-pressed', String(this.isMuted));
        button.setAttribute('aria-label', this.isMuted ? 'Ativar áudio' : 'Silenciar áudio');
        button.innerHTML = '<i class="fa-solid ' + (this.isMuted ? 'fa-volume-xmark' : 'fa-volume-high') + '"></i>';
      }
    }
    /**
     * Resolve o contrato unificado de metadados visuais para qualquer combatente ou membro de equipe.
     * Prioridade estrita de renderização:
     * 1. Showdown animated GIF (se string válida e não vazia)
     * 2. Official Artwork PNG (se string válida e não vazia)
     * 3. Static Front Sprite PNG (PokéAPI)
     * 4. Defaults determinísticos baseados no ID oficial
     *
     * NUNCA retorna 'undefined', 'null' ou string vazia.
     *
     * @param {Object} combatant
     * @param {'player'|'enemy'} [side='player']
     * @returns {{ id: number, name: string, spriteUrl: string, artworkUrl: string, fallbackUrl: string, staticSprite: string, photo: string, animatedPhoto: string, cry: string }}
     */
    resolveCombatantVisual(combatant, side = 'player') {
      const defaultId = side === 'player' ? 25 : 1;
      if (!combatant || typeof combatant !== 'object') {
        const fallbackName = side === 'player' ? 'pikachu' : 'bulbasaur';
        return {
          id: defaultId,
          name: fallbackName,
          spriteUrl: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/showdown/${defaultId}.gif`,
          artworkUrl: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${defaultId}.png`,
          fallbackUrl: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${defaultId}.png`,
          staticSprite: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${defaultId}.png`,
          photo: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${defaultId}.png`,
          animatedPhoto: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/showdown/${defaultId}.gif`,
          cry: `https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest/${defaultId}.ogg`
        };
      }

      const id = Number(combatant.id || combatant.number) || defaultId;
      const name = String(combatant.name || `Pokémon #${id}`).trim().toLowerCase();

      // URLs padrão canônicas da PokéAPI baseadas no ID (ambos usam sprites frontais canônicos virados de frente)
      const cdnAnimated = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/showdown/${id}.gif`;
      const cdnAnimatedFront = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/showdown/${id}.gif`;
      const cdnArtwork = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
      const cdnStatic = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
      const cdnCry = `https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest/${id}.ogg`;

      const isValidUrl = (val) => typeof val === 'string' && val.trim().length > 0 && val !== 'undefined' && val !== 'null';

      // Se o controlador de sessão possuir dados hidratados originais para o ID, recupera como fonte primária
      let sessionMatch = null;
      if (this.sessionController) {
        const teamPool = side === 'player' ? this.sessionController.playerTeam : this.sessionController.enemyTeam;
        if (Array.isArray(teamPool)) {
          sessionMatch = teamPool.find(m => Number(m.id || m.number) === id) || null;
        }
      }

      const animatedCandidate = (isValidUrl(combatant.animatedPhoto) && combatant.animatedPhoto) ||
        (isValidUrl(combatant.animatedUrl) && combatant.animatedUrl) ||
        (sessionMatch && isValidUrl(sessionMatch.animatedPhoto) && sessionMatch.animatedPhoto) ||
        cdnAnimated;

      const artworkCandidate = (isValidUrl(combatant.photo) && combatant.photo) ||
        (isValidUrl(combatant.artworkUrl) && combatant.artworkUrl) ||
        (sessionMatch && isValidUrl(sessionMatch.photo) && sessionMatch.photo) ||
        cdnArtwork;

      const staticCandidate = (isValidUrl(combatant.spriteUrl) && combatant.spriteUrl) ||
        (isValidUrl(combatant.staticSprite) && combatant.staticSprite) ||
        cdnStatic;

      const cryCandidate = (isValidUrl(combatant.cry) && combatant.cry) ||
        (sessionMatch && isValidUrl(sessionMatch.cry) && sessionMatch.cry) ||
        cdnCry;

      return {
        id,
        name,
        spriteUrl: animatedCandidate,
        artworkUrl: artworkCandidate,
        fallbackUrl: artworkCandidate,
        staticSprite: staticCandidate,
        photo: artworkCandidate,
        animatedPhoto: animatedCandidate,
        animatedPhotoFront: cdnAnimatedFront,
        cry: cryCandidate
      };
    }

    /**
     * Estado: Time incompleto (< 3 Pokémon).
     */
    renderNoTeamView(data = {}) {
      this.resetArena();
      const teamSize = data.teamSize !== undefined ? data.teamSize : 0;
      this.container.innerHTML = `
        <div class="battle-view-container">
          <div class="battle-card-panel">
            <div class="battle-panel-icon">
              <i class="fa-solid fa-shield-halved"></i>
            </div>
            <h2 class="battle-panel-title">Monte sua Equipe de Batalha</h2>
            <p class="battle-panel-desc">
              Você possui atualmente <strong>${teamSize}/3 Pokémon</strong> selecionados.
              Para participar da Battle Arena 3x3 é obrigatório ter uma equipe completa com exatamente 3 integrantes.
            </p>
            <button id="btnGoToTeam" class="btn-battle-action-primary" onclick="if(window.switchAppTab) window.switchAppTab('team');">
              <i class="fa-solid fa-users"></i> Ir para Meu Time
            </button>
          </div>
        </div>
      `;
    }

    /**
     * Estado: Equipe completa (3/3) pronta para iniciar o combate.
     */
    renderReadyView(data = {}) {
      this.resetArena();
      const playerTeam = data.playerTeam || (this.sessionController && this.sessionController.playerTeam) || null;
      let playerRosterHtml = '';

      if (playerTeam && Array.isArray(playerTeam)) {
        playerRosterHtml = playerTeam.map((p, idx) => {
          const visual = this.resolveCombatantVisual(p, 'player');
          return `
          <div class="prebattle-mini-card">
            <img
              src="${visual.artworkUrl}"
              data-fallback-src="${visual.staticSprite}"
              alt="${visual.name}"
              onerror="if(this.dataset.fallbackSrc && this.src !== this.dataset.fallbackSrc){ this.src = this.dataset.fallbackSrc; } else { this.onerror = null; }"
            >
            <span>${idx === 0 ? '👑 ' : ''}${visual.name}</span>
          </div>
        `;
        }).join('');
      } else {
        const teamIds = data.teamIds || (this.sessionController ? this.sessionController.getPlayerTeamIds() : [1, 4, 7]);
        playerRosterHtml = teamIds.map((id, idx) => {
          const visual = this.resolveCombatantVisual({ id }, 'player');
          return `
          <div class="prebattle-mini-card">
            <img
              src="${visual.artworkUrl}"
              data-fallback-src="${visual.staticSprite}"
              alt="Pokémon #${id}"
              onerror="if(this.dataset.fallbackSrc && this.src !== this.dataset.fallbackSrc){ this.src = this.dataset.fallbackSrc; } else { this.onerror = null; }"
            >
            <span>${idx === 0 ? '👑 Líder' : `Slot #${idx + 1}`}</span>
          </div>
        `;
        }).join('');
      }

      const incompatibilityError = data.incompatibilityError || (this.sessionController && this.sessionController.incompatibilityError) || null;

      let actionAreaHtml = '';
      if (incompatibilityError) {
        actionAreaHtml = `
          <div class="prebattle-incompatibility-box" style="margin-top: 20px; padding: 16px 20px; background: rgba(239, 68, 68, 0.12); border: 1px solid rgba(239, 68, 68, 0.4); border-radius: 12px; text-align: center;">
            <div style="font-size: 1.05rem; font-weight: 600; color: #fca5a5; margin-bottom: 8px;">
              <i class="fa-solid fa-triangle-exclamation" style="margin-right: 6px;"></i> Pokémon Incompatível com o Engine
            </div>
            <p style="color: #cbd5e1; font-size: 0.95rem; line-height: 1.5; margin: 0 0 16px 0;">
              ${incompatibilityError}
            </p>
            <button id="btnBackToTeamIncompatible" class="btn-battle-action-primary" style="background: linear-gradient(135deg, #3b82f6, #1d4ed8); margin: 0 auto; display: inline-flex;" onclick="if(window.switchAppTab) window.switchAppTab('team');">
              <i class="fa-solid fa-users" style="margin-right: 8px;"></i> Voltar para Meu Time
            </button>
          </div>
        `;
      } else {
        actionAreaHtml = `
          <button id="btnStartBattle" class="btn-battle-action-primary" onclick="if(window.battleSessionController) window.battleSessionController.startBattle();">
            <i class="fa-solid fa-play"></i> INICIAR BATALHA
          </button>
        `;
      }

      this.container.innerHTML = `
        <div class="battle-view-container">
          <div class="battle-card-panel">
            <div class="battle-panel-icon" style="background: linear-gradient(135deg, #f59e0b, #ef4444);">
              <i class="fa-solid fa-swords"></i>
            </div>
            <h2 class="battle-panel-title">Battle Arena 3x3</h2>
            <p class="battle-panel-desc">
              Sua equipe está escalada! Enfrente uma equipe adversária equilibrada comandada pela <strong>SMART AI</strong> com cálculos de vantagem tática em tempo real.
            </p>

            <div class="prebattle-matchup-container">
              <div class="prebattle-side-box">
                <div class="prebattle-side-title"><i class="fa-solid fa-user"></i> Sua Equipe</div>
                <div class="prebattle-team-mini-grid">
                  ${playerRosterHtml}
                </div>
              </div>

              <div class="prebattle-vs-badge">VS</div>

              <div class="prebattle-side-box">
                <div class="prebattle-side-title"><i class="fa-solid fa-robot"></i> Adversário (SMART AI)</div>
                <div class="prebattle-team-mini-grid">
                  <div class="prebattle-mini-card">
                    <i class="fa-solid fa-question" style="font-size: 32px; color: #94a3b8; height: 48px; display: flex; align-items: center;"></i>
                    <span>Líder</span>
                  </div>
                  <div class="prebattle-mini-card">
                    <i class="fa-solid fa-question" style="font-size: 32px; color: #94a3b8; height: 48px; display: flex; align-items: center;"></i>
                    <span>Reserva</span>
                  </div>
                  <div class="prebattle-mini-card">
                    <i class="fa-solid fa-question" style="font-size: 32px; color: #94a3b8; height: 48px; display: flex; align-items: center;"></i>
                    <span>Reserva</span>
                  </div>
                </div>
              </div>
            </div>

            ${actionAreaHtml}
          </div>
        </div>
      `;
    }

    /**
     * Estado: Preparando e hidratando equipes da PokéAPI.
     */
    renderPreparingView() {
      this.resetArena();
      this.container.innerHTML = `
        <div class="battle-view-container">
          <div class="battle-card-panel">
            <div class="battle-spinner"></div>
            <h2 class="battle-panel-title">Preparando Batalha...</h2>
            <p class="battle-panel-desc">
              Carregando dados dos Pokémon, selecionando golpes compatíveis e convocando o adversário. Aguarde um instante!
            </p>
          </div>
        </div>
      `;
    }

    /**
     * Estado: Batalha Ativa (Arena de Combate).
     */
    renderActiveBattleView(battleState, uiState) {
      if (!battleState) return;

      const player = battleState.player;
      const enemy = battleState.enemy;

      const playerActive = player.team[player.activeIndex] || player.team[0];
      const enemyActive = enemy.team[enemy.activeIndex] || enemy.team[0];

      const playerVisual = this.resolveCombatantVisual(playerActive, 'player');
      const enemyVisual = this.resolveCombatantVisual(enemyActive, 'enemy');

      const isResolving = uiState === 'RESOLVING';
      const isCampaignBattle = this.sessionController?.sessionOptions?.metadata?.mode === 'CAMPAIGN';
      const shadowAura = this.sessionController?.sessionOptions?.metadata?.kind === 'SHADOW' || !!battleState?.modifiers?.SHADOW_AURA;
      const finalStand = this.sessionController?.sessionOptions?.metadata?.battleFormat === 'FINAL_STAND';
      const playerRemaining = player.team.filter(p => p.currentHp > 0).length;
      const enemyRemaining = enemy.team.filter(p => p.currentHp > 0).length;
      const opponentTrainer = this.sessionController?.sessionOptions?.metadata?.opponentTrainer || null;
      const trainerAvatarMarkup = opponentTrainer && typeof window !== 'undefined' && window.PBACampaign?.renderTrainerAvatar ? window.PBACampaign.renderTrainerAvatar(opponentTrainer, { size: 'SMALL', shape: 'CIRCLE', decorative: true }) : '';

      // Resolução segura de Arena Temática (PBA-018A)
      const battleMetadata = this.sessionController?.sessionOptions?.metadata || battleState?.metadata || null;
      const resolveTheme = (arenaRegistryModule && arenaRegistryModule.resolveArenaTheme) ||
        (typeof window !== 'undefined' && window.PBATypeArena?.resolveArenaTheme) ||
        (() => ({
          key: 'default',
          type: 'default',
          themeClass: 'arena-theme-default',
          backgroundSrc: null,
          accentColor: '#38bdf8',
          particleCount: 0
        }));

      const arenaTheme = resolveTheme(battleMetadata);
      this.currentArenaTheme = arenaTheme;

      // Cores para barras de HP
      const playerHpPct = Math.max(0, Math.min(100, Math.round((playerActive.currentHp / playerActive.maxHp) * 100)));
      const enemyHpPct = Math.max(0, Math.min(100, Math.round((enemyActive.currentHp / enemyActive.maxHp) * 100)));

      const getHpClass = (pct) => pct > 50 ? 'status-healthy' : (pct > 20 ? 'status-warning' : 'status-danger');

      const fieldNames={spikes:'Espinhos',toxicSpikes:'Espinhos venenosos',stealthRock:'Pedras de entrada',stickyWeb:'Teia pegajosa',reflect:'Barreira física',lightScreen:'Barreira especial',safeguard:'Proteção contra condições',mist:'Névoa protetora',auroraVeil:'Véu protetor'};
      const fieldSummary=role=>Object.entries(battleState.p6Sides?.[role]||{}).filter(([key,value])=>value&&fieldNames[key]).map(([key,value])=>fieldNames[key]+(key==='spikes'||key==='toxicSpikes'?' ×'+value:'')).join(' · ');
      const p7Names={sun:'Sol intenso',rain:'Chuva',sand:'Tempestade de areia',snow:'Neve',hail:'Granizo',electric:'Terreno elétrico',grassy:'Terreno de grama',misty:'Terreno de névoa',psychic:'Terreno psíquico'};
      const p7Field=['weather','terrain'].filter(k=>battleState[k]).map(k=>p7Names[battleState[k].id]+(k==='weather'&&!PowerRules.P7.fieldWeather(battleState)?' (efeito suspenso)':'')+' · '+battleState[k].turns+' turnos').join(' / ');
      const p7Loadout=[playerActive,enemyActive].map(m=>m.name+(m.dynamax?' [Dynamax · '+m.dynamax.turns+' turnos]':m.tera?' [Tera '+m.tera+']':'')+(m.transformedName?' → '+m.transformedName:'')+': '+(m.ability||'sem habilidade')+(m.ability&&![...PowerRules.P7.abilityNames,...PowerRules.P8.abilityNames,...PowerRules.Completion.abilityNames].includes(m.ability)?' (efeito pendente)':'')+(m.abilitySuppressed?' (suprimida)':'')+' · '+(m.item||'sem item')).join(' / ');
      const fieldHtml='<p role="status">'+p7Field+'</p><p>'+p7Loadout+'</p>'+['player','enemy'].map(role=>fieldSummary(role)?`<p role="status">${role==='player'?'Seu campo':'Campo adversário'}: ${fieldSummary(role)}</p>`:'').join('');
      const activeWeatherName = battleState.weather ? (p7Names[battleState.weather.id] || battleState.weather.id) : null;
      const activeTerrainName = battleState.terrain ? (p7Names[battleState.terrain.id] || battleState.terrain.id) : null;
      const fieldChipText = [activeWeatherName, activeTerrainName].filter(Boolean).join(' · ');
      const fieldBadgeHtml = fieldChipText ? `<span class="battle-field-chip" title="${fieldChipText}">${fieldChipText}</span>` : '';
      // Botões de golpes do Pokémon ativo do jogador
      const activationOptions=['dynamax','tera'].filter(kind=>PowerRules.P8.canActivate(battleState,'player',kind));
      const p8Activation=activationOptions.length?'<label>Mecânica especial <select id="p8Activation"><option value="">Batalhar normalmente</option>'+activationOptions.map(kind=>'<option value="'+kind+'" '+(kind===playerActive.specialMechanic?'selected':'')+'>'+(kind==='dynamax'?'Dynamax · três turnos':'Terastallizar · '+playerActive.teraType)+'</option>').join('')+'</select></label><p>Uma mecânica especial por equipe nesta batalha.</p>':'';
      const zAvailable=PowerRules.P8.canActivate(battleState,'player','z');
      const zButton=zAvailable?'<button class="move-action-btn" '+(isResolving?'disabled':'')+' onclick="window.battleSessionController.submitPlayerMove(722,{special: &quot;z&quot;});">Golpe Z · Light That Burns the Sky</button>':'';
      const isReplacementPending = uiState === 'AWAITING_PLAYER_REPLACEMENT' || playerActive.currentHp === 0;
      const movesHtml = (PowerRules.P6.mustStruggle(playerActive)||PowerRules.P7.mustStruggle(playerActive)||PowerRules.P8.mustStruggle(playerActive)) ? `<button id="btnConsecutiveFallback" class="move-action-btn" ${(isResolving||isReplacementPending)?'disabled':''} onclick="if(window.battleSessionController) window.battleSessionController.submitPlayerMove(165);">Struggle · sem golpe disponível</button>` : playerActive.rechargeMoveId ? `<button id="btnRecharge" class="move-action-btn" ${(isResolving||isReplacementPending)?'disabled':''} onclick="if(window.battleSessionController) window.battleSessionController.submitPlayerMove(${playerActive.rechargeMoveId});"><span class="move-btn-name">Recarregar energia</span><span>Este turno é de descanso obrigatório · sem gasto de PP</span></button>` : playerActive.twoTurnMove ? `<button id="btnTwoTurnContinue" class="move-action-btn" ${(isResolving||isReplacementPending)?'disabled':''} onclick="if(window.battleSessionController) window.battleSessionController.submitPlayerMove(${playerActive.twoTurnMove.id});"><span class="move-btn-name">Executar ${(playerActive.twoTurnMove.name || 'GOLPE').toUpperCase()}</span><span>Continuação obrigatória · sem gasto de PP</span></button>` : playerActive.lockedMove ? `<button id="btnRampageContinue" class="move-action-btn" ${(isResolving||isReplacementPending)?'disabled':''} onclick="if(window.battleSessionController) window.battleSessionController.submitPlayerMove(${playerActive.lockedMove.id});">Continuar sequência</button>` : playerActive.moves.map(m => {
        const isZeroPp = m.currentPp === 0 && !(playerActive.bideState && m.id===117);
        const isDisabled = isResolving || isReplacementPending || isZeroPp || !PowerRules.P7.legalMove(playerActive,m) || Boolean(PowerRules.P6.consecutive.includes(m.id)&&playerActive.lastP6Move===m.id) || Boolean(playerActive.bideState && m.id!==117);
        const shown=PowerRules.P8.activeMove(playerActive,m,PowerRules);const displayType=PowerRules.P8.moveType(playerActive,shown,PowerRules.P7.moveType(battleState,playerActive,shown,PowerRules.P5.type(shown,playerActive)))||shown.type;
        const typeColor = `var(--type-${displayType}, #38bdf8)`;

        return `
          <button
            id="moveBtn_${m.id}"
            class="move-action-btn"
            style="--move-accent-color: ${typeColor};"
            ${isDisabled ? 'disabled' : ''}
            onclick="if(window.battleSessionController) window.battleSessionController.submitPlayerMove(${m.id},{special:document.getElementById('p8Activation')?.value||undefined});"
            aria-label="${(playerActive.dynamax?PowerRules.P8.activeMove(playerActive,m,PowerRules):m).name}, Tipo ${displayType}, ${(statusBadge(shown.statusEffect) || SUPPORT_MOVE_LABELS[shown.id])?.move || powerLabel(shown) || `Poder ${shown.power}`}, PP ${m.currentPp} de ${m.maxPp}"
          >
            <div class="move-btn-top-row">
              <span class="move-btn-name">${shown.name}</span>
              <span class="move-btn-type move-btn-type-desktop" style="background: ${typeColor};">${displayType}</span>
            </div>
            <div class="move-btn-bottom-row">
              <span class="move-btn-type move-btn-type-badge" style="background: ${typeColor};">${displayType}</span>
              <span class="move-btn-category">
                <i class="${shown.damageClass === 'special' ? 'fa-solid fa-burst' : 'fa-solid fa-fist-raised'}"></i>
                ${(statusBadge(shown.statusEffect) || SUPPORT_MOVE_LABELS[shown.id]) ? `STATUS · ${(statusBadge(shown.statusEffect) || SUPPORT_MOVE_LABELS[shown.id]).short}` : powerLabel(shown) || `${shown.damageClass} (Pwr ${shown.power})`}
              </span>
              <span id="ppLabel_${m.id}" class="move-btn-pp">PP ${m.currentPp}/${m.maxPp}</span>
            </div>
          </button>
        `;
      }).join('');

      // Status dots da equipe (Jogador e Inimigo)
      const renderDots = (team, activeIdx) => team.map((p, idx) => {
        let status = 'bench';
        if (p.currentHp === 0) status = 'fainted';
        else if (idx === activeIdx) status = 'active';
        return `<span class="team-dot ${status}" title="${p.name} (${status})"></span>`;
      }).join('');

      this.container.innerHTML = `
        <div class="battle-view-container battle-immersive-shell">
          <div class="battle-arena-layout ${isCampaignBattle ? 'campaign-battle-layout' : ''} ${shadowAura ? 'shadow-aura-active' : ''} ${finalStand ? 'final-stand-active' : ''} ${arenaTheme.themeClass}">
          ${shadowAura ? '<div class="shadow-aura-indicator" role="status"><strong>AURA SOMBRIA</strong><span>Todos os ataques inimigos são no mínimo Super Efetivos.</span></div>' : ''}
            <!-- Barra Superior com Utilitários -->
            <div class="battle-top-bar">
              ${trainerAvatarMarkup ? '<div class="battle-opponent-trainer">' + trainerAvatarMarkup + '<span class="battle-opponent-trainer__name">' + opponentTrainer.displayName + '</span></div>' : ''}
              <button id="btnExitBattle" class="battle-exit-btn" onclick="if(window.battleView) window.battleView.requestExitBattle();" aria-label="Sair da batalha">
                <i class="fa-solid fa-arrow-left"></i><span>SAIR</span>
              </button>
              <div class="team-status-dots" id="playerTeamDots" title="Status da sua equipe" aria-label="Status da sua equipe">
                <i class="fa-solid fa-user"></i>${renderDots(player.team, player.activeIndex)}
              </div>
              <span id="turnIndicator" class="battle-turn-tag">${finalStand ? `SEU EXÉRCITO ${playerRemaining} · SHADOW ${enemyRemaining}` : `Turno ${battleState.turn}`}</span>
              <div class="team-status-dots" id="enemyTeamDots" title="Status da equipe adversária" aria-label="Status da equipe adversária">
                ${renderDots(enemy.team, enemy.activeIndex)}<i class="fa-solid fa-robot"></i>
              </div>
              <div class="battle-top-actions">
                <button id="battleAudioToggle" class="battle-audio-toggle-btn" onclick="if(window.battleView) window.battleView.toggleBattleAudio();" aria-label="Silenciar áudio" aria-pressed="false" title="Alternar áudio">
                  <i class="fa-solid fa-volume-high"></i>
                </button>
                ${isCampaignBattle ? `<button id="btnToggleFullscreen" class="battle-fullscreen-toggle-btn ${(typeof window !== 'undefined' && window.PBACampaign?.CampaignFullscreen?.isActive) || this.isPseudoFullscreen || (typeof document !== 'undefined' && Boolean(document.fullscreenElement || document.webkitFullscreenElement)) ? 'is-active' : ''}" onclick="if(window.battleView) window.battleView.toggleFullscreen();" aria-label="${(typeof window !== 'undefined' && window.PBACampaign?.CampaignFullscreen?.isActive) ? 'Sair da tela cheia' : 'Alternar tela cheia'}" title="${(typeof window !== 'undefined' && window.PBACampaign?.CampaignFullscreen?.isActive) ? 'Sair da tela cheia' : 'Modo Imersivo Fullscreen'}">
                  <i class="fa-solid ${(typeof window !== 'undefined' && window.PBACampaign?.CampaignFullscreen?.isActive) || this.isPseudoFullscreen || (typeof document !== 'undefined' && Boolean(document.fullscreenElement || document.webkitFullscreenElement)) ? 'fa-compress' : 'fa-expand'}"></i>
                </button>` : ''}
              </div>
            </div>

            <!-- HUD do Pokémon Adversário -->
            <div class="combatant-hud enemy-hud">
              <div class="hud-info-row">
                <span id="enemyPokemonName" class="hud-pokemon-name">${enemyActive.name}</span>
                <span id="enemyStatusBadge" class="battle-status-badge" data-status="${enemyActive.statusCondition || ''}" ${statusBadge(enemyActive.statusCondition) ? '' : 'hidden'} aria-label="${statusBadge(enemyActive.statusCondition)?.aria || ''}">${statusBadge(enemyActive.statusCondition)?.short || ''}</span>
                <div id="enemyPokemonTypes" class="hud-pokemon-types">
                  ${(enemyActive.types || []).map(t => `<span class="hud-type-badge" style="background: var(--type-${t}, #64748b);">${t}</span>`).join('')}
                </div>
              </div>
              <div id="enemyStatStages" class="hud-stat-stages">${renderStatStagePills(enemyActive.statStages)}</div>
              <div class="hp-track">
                <div
                  id="enemyHpFill"
                  class="hp-fill ${getHpClass(enemyHpPct)}"
                  style="width: ${enemyHpPct}%;"
                  role="progressbar"
                  aria-valuemin="0"
                  aria-valuemax="${enemyActive.maxHp}"
                  aria-valuenow="${enemyActive.currentHp}"
                  aria-label="HP de ${enemyActive.name}"
                ></div>
              </div>
              <div class="hp-values-row">
                <span>HP</span>
                <span id="enemyHpText">${enemyActive.currentHp} / ${enemyActive.maxHp}</span>
              </div>
            </div>

            <!-- Palco de Batalha e Câmera Isolada -->
            <div class="battle-camera-wrapper" data-battle-camera id="battleCameraWrapper">
              <div class="battle-stage ${arenaTheme.themeClass} arena-transitioning" data-battle-stage id="battleStage">
                ${arenaTheme.backgroundSrc ? '<div class="arena-backdrop" id="arenaBackdrop"></div>' : ''}
                <div class="stage-ground-platform"></div>
                <div class="arena-ambient-container" id="arenaAmbientContainer" aria-hidden="true"></div>

                <!-- Slot do Pokémon do Jogador -->
                <div class="combatant-slot player-slot" data-battle-side="player" data-pokemon-target="player" id="playerCombatantTarget" data-semi-state="${playerActive.twoTurnMove?.state||''}">
                  <img
                    id="playerSpriteImg"
                    class="combatant-sprite-img ${playerActive.currentHp === 0 ? 'fainted' : ''}"
                    src="${playerVisual.spriteUrl}"
                    data-primary-src="${playerVisual.spriteUrl}"
                    data-front-src="${playerVisual.animatedPhotoFront || ''}"
                    data-fallback-src="${playerVisual.artworkUrl}"
                    data-static-src="${playerVisual.staticSprite}"
                    alt="${playerVisual.name}"
                    onerror="if(this.dataset.frontSrc && this.src !== this.dataset.frontSrc){ this.src = this.dataset.frontSrc; } else if(this.dataset.fallbackSrc && this.src !== this.dataset.fallbackSrc){ this.src = this.dataset.fallbackSrc; } else if(this.dataset.staticSrc && this.src !== this.dataset.staticSrc){ this.src = this.dataset.staticSrc; } else { this.onerror = null; }"
                  >
                </div>

                <!-- Slot do Pokémon Adversário -->
                <div class="combatant-slot enemy-slot" data-battle-side="enemy" data-pokemon-target="enemy" id="enemyCombatantTarget" data-semi-state="${enemyActive.twoTurnMove?.state||''}">
                  <img
                    id="enemySpriteImg"
                    class="combatant-sprite-img ${enemyActive.currentHp === 0 ? 'fainted' : ''} ${finalStand ? 'shadow-pokemon-aura' : ''}"
                    src="${enemyVisual.spriteUrl}"
                    data-primary-src="${enemyVisual.spriteUrl}"
                    data-fallback-src="${enemyVisual.artworkUrl}"
                    data-static-src="${enemyVisual.staticSprite}"
                    alt="${enemyVisual.name}"
                    onerror="if(this.dataset.fallbackSrc && this.src !== this.dataset.fallbackSrc){ this.src = this.dataset.fallbackSrc; } else if(this.dataset.staticSrc && this.src !== this.dataset.staticSrc){ this.src = this.dataset.staticSrc; } else { this.onerror = null; }"
                  >
                </div>

                <!-- Camada de VFX e Flash Overlay da Câmera -->
                <div class="battle-vfx-container" data-vfx-container id="battleVfxContainer"></div>
                <div class="hit-flash-overlay" data-camera-flash id="battleHitFlash"></div>
              </div>
            </div>

            <!-- HUD do Pokémon do Jogador -->
            <div class="combatant-hud player-hud">
              <div class="hud-player-team-balls" aria-hidden="true">${renderDots(player.team, player.activeIndex)}</div>
              <div class="hud-info-row">
                <span id="playerPokemonName" class="hud-pokemon-name">${playerActive.name}</span>
                <span id="playerStatusBadge" class="battle-status-badge" data-status="${playerActive.statusCondition || ''}" ${statusBadge(playerActive.statusCondition) ? '' : 'hidden'} aria-label="${statusBadge(playerActive.statusCondition)?.aria || ''}">${statusBadge(playerActive.statusCondition)?.short || ''}</span>
                <div id="playerPokemonTypes" class="hud-pokemon-types">
                  ${(playerActive.types || []).map(t => `<span class="hud-type-badge" style="background: var(--type-${t}, #64748b);">${t}</span>`).join('')}
                </div>
              </div>
              <div id="playerStatStages" class="hud-stat-stages">${renderStatStagePills(playerActive.statStages)}</div>
              <div class="hp-track">
                <div
                  id="playerHpFill"
                  class="hp-fill ${getHpClass(playerHpPct)}"
                  style="width: ${playerHpPct}%;"
                  role="progressbar"
                  aria-valuemin="0"
                  aria-valuemax="${playerActive.maxHp}"
                  aria-valuenow="${playerActive.currentHp}"
                  aria-label="HP de ${playerActive.name}"
                ></div>
              </div>
              <div class="hp-values-row">
                <span>HP</span>
                <span id="playerHpText">${playerActive.currentHp} / ${playerActive.maxHp}</span>
              </div>
            </div>

            <!-- Caixa de Narrativa / Mensagens de Batalha -->
            <div id="battleNarrativeBox" class="battle-narrative-box ${isReplacementPending ? 'narrative-fainted-alert' : ''}" aria-live="polite">
              ${isReplacementPending ? `<i class="fa-solid fa-skull"></i> <strong>${playerActive.name} foi nocauteado!</strong> Escolha o próximo Pokémon para entrar em campo.` : `O que ${playerActive.name} deve fazer?`}
            </div>

            <!-- Painel de Ação do Jogador -->
            <div class="battle-action-panel ${isReplacementPending ? 'is-replacement-pending' : ''}">
              <div class="action-controls-row">
                ${!PowerRules.P7.isTrainerEncounter(battleState) ? `
                <button id="btnEscape" class="btn-battle-action-secondary" type="button" ${isResolving || isReplacementPending ? 'disabled' : ''} onclick="if(window.battleSessionController) window.battleSessionController.submitPlayerEscape();" aria-label="Fugir da batalha" title="Fugir da batalha selvagem"><i class="fa-solid fa-person-running"></i> <span>FUGIR</span></button>
                <button id="btnThrowBall" class="btn-battle-action-secondary" type="button" ${isResolving || isReplacementPending ? 'disabled' : ''} onclick="if(window.battleSessionController) window.battleSessionController.submitPlayerBall('pokeball');" aria-label="Lançar Pokébola" title="Lançar Pokébola"><i class="fa-solid fa-circle-dot"></i> <span>CAPTURAR</span></button>
                ` : ''}
                <button
                  id="btnOpenSwitch"
                  class="btn-switch-action ${isReplacementPending ? 'is-forced-switch' : ''}"
                  ${isResolving || (!isReplacementPending && PowerRules.P6.switchBlocked(battleState,'player')) ? 'disabled' : ''}
                  onclick="if(window.battleView) { ${isReplacementPending ? 'window.battleView.openReplacementModal(window.battleSessionController?.battleState);' : 'window.battleView.openSwitchModal();'} }"
                  aria-label="${isReplacementPending ? 'Escolher Pokémon Substituto' : 'Trocar Pokémon'}"
                >
                  <i class="fa-solid ${isReplacementPending ? 'fa-arrow-right-to-bracket' : 'fa-repeat'}"></i> ${isReplacementPending ? 'ESCOLHER SUBSTITUTO' : 'TROCAR POKÉMON'}
                </button>
                <button
                  id="btnToggleFieldInfo"
                  class="btn-field-info-toggle"
                  type="button"
                  onclick="if(window.battleView) window.battleView.toggleFieldDrawer();"
                  aria-label="Condições de campo e habilidades"
                  aria-expanded="${this.isFieldDrawerOpen ? 'true' : 'false'}"
                  title="Condições de campo e habilidades"
                >
                  <i class="fa-solid fa-shield-halved"></i> <span>CAMPO</span>${fieldBadgeHtml}
                </button>
                ${p8Activation}
              </div>

              <div class="moves-action-grid" id="movesGrid">
                ${zButton}${movesHtml}
              </div>
            </div>
          </div>

          <!-- Gaveta recolhível de Condições de Campo & Habilidades -->
          <div id="battleFieldBackdrop" class="battle-field-backdrop ${this.isFieldDrawerOpen ? 'is-open' : ''}" onclick="if(window.battleView) window.battleView.toggleFieldDrawer(false);" aria-hidden="${this.isFieldDrawerOpen ? 'false' : 'true'}"></div>
          <aside id="battleFieldDrawer" class="battle-field-drawer ${this.isFieldDrawerOpen ? 'is-open' : ''}" role="dialog" aria-modal="false" aria-label="Condições de campo e habilidades" aria-hidden="${this.isFieldDrawerOpen ? 'false' : 'true'}">
            <div class="battle-field-drawer-header">
              <div class="battle-field-drawer-title">
                <i class="fa-solid fa-shield-halved"></i>
                <span>Condições de Campo & Habilidades</span>
              </div>
              <button type="button" class="battle-field-drawer-close-btn" onclick="if(window.battleView) window.battleView.toggleFieldDrawer(false);" aria-label="Fechar informações de campo">
                <i class="fa-solid fa-xmark"></i>
              </button>
            </div>
            <div class="battle-field-summary">${fieldHtml}</div>
          </aside>
        </div>
      `;

      // Sincroniza alvos DOM com os registros dos subsistemas (Animation, VFX, Camera)
      this.syncRegistries();

      // Monta efeitos e partículas da arena temática ativa (PBA-018A)
      if (this.arenaController && this.container && typeof this.container.querySelector === 'function') {
        const stageElement = this.container.querySelector('#battleStage');
        if (stageElement) {
          this.arenaController.mount(stageElement, arenaTheme);
        }
      }
    }

    /**
     * Sincroniza referências do DOM da arena ativa com os controladores de animação, VFX e câmera.
     */
    syncRegistries() {
      if (typeof document === 'undefined') return;

      const playerTarget = document.getElementById('playerCombatantTarget');
      const enemyTarget = document.getElementById('enemyCombatantTarget');
      const playerImg = document.getElementById('playerSpriteImg');
      const enemyImg = document.getElementById('enemySpriteImg');
      const cameraWrapper = document.getElementById('battleCameraWrapper');
      const stage = document.getElementById('battleStage');
      const flashOverlay = document.getElementById('battleHitFlash');

      const compositeAdapter = this.sessionController && this.sessionController.compositeAdapter;

      if (compositeAdapter) {
        // 1. Registro de Animação
        if (compositeAdapter.pokemonController && compositeAdapter.pokemonController.registry) {
          const animReg = compositeAdapter.pokemonController.registry;
          const battleState = this.sessionController && this.sessionController.battleState;
          const playerActive = battleState && battleState.player && battleState.player.team ? (battleState.player.team[battleState.player.activeIndex] || battleState.player.team[0]) : null;
          const enemyActive = battleState && battleState.enemy && battleState.enemy.team ? (battleState.enemy.team[battleState.enemy.activeIndex] || battleState.enemy.team[0]) : null;
          const playerVisual = this.resolveCombatantVisual(playerActive, 'player');
          const enemyVisual = this.resolveCombatantVisual(enemyActive, 'enemy');

          if (playerTarget && playerImg) animReg.register('player', { container: playerTarget, sprite: playerImg, metadata: playerVisual });
          if (enemyTarget && enemyImg) animReg.register('enemy', { container: enemyTarget, sprite: enemyImg, metadata: enemyVisual });
        }

        // 2. Registro de VFX
        if (compositeAdapter.vfxController && compositeAdapter.vfxController.registry) {
          const vfxReg = compositeAdapter.vfxController.registry;
          if (stage && typeof vfxReg.registerStage === 'function') vfxReg.registerStage(stage);
          if (playerTarget && typeof vfxReg.registerTarget === 'function') vfxReg.registerTarget('player', playerTarget);
          if (enemyTarget && typeof vfxReg.registerTarget === 'function') vfxReg.registerTarget('enemy', enemyTarget);
        }

        // 3. Registro de Câmera
        if (compositeAdapter.cameraController && compositeAdapter.cameraController.registry) {
          const camReg = compositeAdapter.cameraController.registry;
          if (cameraWrapper && typeof camReg.registerCamera === 'function') camReg.registerCamera(cameraWrapper);
          if (stage && typeof camReg.registerStage === 'function') camReg.registerStage(stage);
          if (flashOverlay && typeof camReg.registerFlashOverlay === 'function') camReg.registerFlashOverlay(flashOverlay);
        }

        // 4. Registro e Sincronização Contínua de Efeitos de Status (PBA-020)
        if (compositeAdapter.statusController) {
          const battleState = this.sessionController && this.sessionController.battleState;
          compositeAdapter.statusController.syncFromBattleState(battleState);
        }
      }
    }

    /**
     * Abre o modal de troca voluntária de Pokémon.
     */
    openSwitchModal() {
      this.modalTrigger = typeof document !== 'undefined' ? document.activeElement : null;
      const battleState = this.sessionController ? this.sessionController.battleState : null;
      if (!battleState) return;

      const player = battleState.player;
      const activeIdx = player.activeIndex;
      if(PowerRules.P6.switchBlocked(battleState,'player'))return;

      const itemsHtml = player.team.map((p, idx) => {
        const visual = this.resolveCombatantVisual(p, 'player');
        const isActive = idx === activeIdx;
        const isFainted = p.currentHp === 0;
        const isDisabled = isActive || isFainted;

        let badge = '';
        if (isActive) badge = '<span class="switch-item-status-tag active">EM CAMPO</span>';
        else if (isFainted) badge = isFainted?'<span class="switch-item-status-tag fainted">NOCAUTEADO</span>':'<span class="switch-item-status-tag">EM CAMPO</span>';

        return `
          <button
            class="switch-pokemon-item"
            ${isDisabled ? 'disabled' : ''}
            onclick="if(window.battleView){ window.battleView.closeModal(); } if(window.battleSessionController){ window.battleSessionController.submitPlayerSwitch(${p.id}); }"
          >
            <div class="switch-item-info">
              <img
                class="switch-item-sprite"
                src="${visual.spriteUrl}"
                data-fallback-src="${visual.artworkUrl}"
                data-static-src="${visual.staticSprite}"
                alt="${visual.name}"
                onerror="if(this.dataset.fallbackSrc && this.src !== this.dataset.fallbackSrc){ this.src = this.dataset.fallbackSrc; } else if(this.dataset.staticSrc && this.src !== this.dataset.staticSrc){ this.src = this.dataset.staticSrc; } else { this.onerror = null; }"
              >
              <div class="switch-item-text">
                <span class="switch-item-name">${visual.name}</span>
                <span class="switch-item-hp-bar">HP ${p.currentHp}/${p.maxHp}</span>
              </div>
            </div>
            ${badge}
          </button>
        `;
      }).join('');

      this.renderModal('Trocar Pokémon', itemsHtml, true);
    }

    /**
     * Abre o modal de substituição forçada após nocaute do ativo.
     */
    openReplacementModal(battleState) {
      this.modalTrigger = typeof document !== 'undefined' ? document.activeElement : null;
      if (!battleState) return;

      const player = battleState.player;
      const activeIdx = player.activeIndex;

      const itemsHtml = player.team.map((p, idx) => {
        const visual = this.resolveCombatantVisual(p, 'player');
        const isActive = idx === activeIdx;
        const isFainted = p.currentHp === 0;
        const isDisabled = isActive || isFainted;

        let badge = '';
        if (isActive || isFainted) {
          badge = '<span class="switch-item-status-tag fainted">NOCAUTEADO</span>';
        } else {
          badge = '<span class="switch-item-status-tag ready"><i class="fa-solid fa-arrow-right-to-bracket"></i> ESCOLHER</span>';
        }

        return `
          <button
            class="switch-pokemon-item ${isDisabled ? 'is-disabled' : 'is-available'}"
            ${isDisabled ? 'disabled' : ''}
            onclick="if(!${isDisabled}) { if(window.battleView){ window.battleView.closeModal(); } if(window.battleSessionController){ window.battleSessionController.submitPlayerReplacement(${p.id}); } }"
            aria-label="${visual.name}, HP ${p.currentHp} de ${p.maxHp}, ${isDisabled ? 'Nocauteado' : 'Disponível para substituição'}"
          >
            <div class="switch-item-info">
              <img
                class="switch-item-sprite"
                src="${visual.spriteUrl}"
                data-fallback-src="${visual.artworkUrl}"
                data-static-src="${visual.staticSprite}"
                alt="${visual.name}"
                onerror="if(this.dataset.fallbackSrc && this.src !== this.dataset.fallbackSrc){ this.src = this.dataset.fallbackSrc; } else if(this.dataset.staticSrc && this.src !== this.dataset.staticSrc){ this.src = this.dataset.staticSrc; } else { this.onerror = null; }"
              >
              <div class="switch-item-text">
                <span class="switch-item-name">${visual.name}</span>
                <span class="switch-item-hp-bar">HP ${p.currentHp}/${p.maxHp}</span>
              </div>
            </div>
            ${badge}
          </button>
        `;
      }).join('');

      this.renderModal(
        '<i class="fa-solid fa-triangle-exclamation"></i> Seu Pokémon foi nocauteado!',
        itemsHtml,
        false,
        'Escolha o próximo Pokémon para entrar em campo:'
      );
    }

    /**
     * Helper genérico para renderizar modal acessível sobreposto.
     */
    renderModal(title, contentHtml, canClose = true, subtitle = null) {
      this.closeModal();

      if (typeof document === 'undefined') {
        if (this.container) {
          this.container.innerHTML += `<div class="battle-modal-backdrop" id="battleActiveModal"><div class="switch-pokemon-list">${contentHtml}</div></div>`;
          this.activeModal = { id: 'battleActiveModal', innerHTML: contentHtml, parentNode: this.container };
        }
        return;
      }

      const modalDiv = document.createElement('div');
      modalDiv.className = 'battle-modal-backdrop';
      modalDiv.id = 'battleActiveModal';

      const cleanTitle = String(title).replace(/<[^>]*>/g, '').trim();

      modalDiv.innerHTML = `
        <div class="battle-modal-card ${!canClose ? 'is-forced-replacement' : ''}" role="dialog" aria-modal="true" aria-label="${cleanTitle}">
          <div class="battle-modal-header">
            <div class="battle-modal-titles">
              <h3 class="battle-modal-title">${title}</h3>
              ${subtitle ? `<p class="battle-modal-subtitle">${subtitle}</p>` : ''}
            </div>
            ${canClose ? `
              <button class="battle-modal-close-btn" onclick="if(window.battleView) window.battleView.closeModal();" aria-label="Fechar">
                <i class="fa-solid fa-xmark"></i>
              </button>
            ` : ''}
          </div>
          <div class="switch-pokemon-list">
            ${contentHtml}
          </div>
        </div>
      `;

      const mountTarget = (this.container && this.container.isConnected) ? this.container : document.body;
      mountTarget.appendChild(modalDiv);
      this.activeModal = modalDiv;

      // Foco automático no primeiro botão interativo
      const firstBtn = modalDiv.querySelector('button:not(:disabled)');
      if (firstBtn) firstBtn.focus();
    }

    closeModal() {
      if (this.activeModal && this.activeModal.parentNode) {
        if (typeof this.activeModal.parentNode.removeChild === 'function') this.activeModal.parentNode.removeChild(this.activeModal);
        this.activeModal = null;
        this.activeModalCanClose = true;
        const trigger = this.modalTrigger;
        this.modalTrigger = null;
        if (trigger && trigger.isConnected && typeof trigger.focus === 'function') trigger.focus();

      }
    }

    /**
     * Renderiza tela final de resultado (Vitória ou Derrota).
     */
    renderResultView(state, data = {}, battleState = null) {
      const isVictory = state === 'VICTORY';
      const campaignMeta = this.sessionController?.sessionOptions?.metadata;
      const campaignBattle = campaignMeta?.mode === 'CAMPAIGN';
      const campaign = this.campaignManager || (typeof window !== 'undefined' ? window.campaignManager : null);
      const reward = campaignBattle ? campaign?.getState?.().pendingReward : null;
      const master = campaignBattle && campaignMeta.kind === 'MASTER' ? campaign?.getMaster?.(campaignMeta.id) : null;
      const earnedBadge = isVictory && master && reward?.kind === 'MASTER' && reward.challengeId === campaignMeta.id;
      const retryMaster = !isVictory && Boolean(master);
      const unsaved = this.sessionController?.pendingCampaignReceipt;
      const title = earnedBadge ? master.badgeName : isVictory ? (campaignBattle && campaignMeta.kind === 'SUPER' ? 'SUPER TREINADOR DERROTADO!' : 'VITÓRIA!') : 'DERROTA!';
      let returnLabel = 'VOLTAR AO MAPA';
      if (campaignBattle && ['LEAGUE', 'TOWER'].includes(campaignMeta.kind)) returnLabel = 'VOLTAR À LIGA / TORRE';
      else if (earnedBadge) returnLabel = 'RECEBER INSÍGNIA';
      else if (reward) returnLabel = 'ESCOLHER RECOMPENSA';
      else if (campaignBattle && campaignMeta.kind === 'WILD') returnLabel = 'VOLTAR À EXPLORAÇÃO';
      else if (campaignBattle && campaignMeta.kind === 'SHADOW' && isVictory) returnLabel = 'VER A CONCLUSÃO';
      const badgeClass = isVictory ? 'victory' : 'defeat';
      const icon = isVictory ? 'fa-trophy' : 'fa-heart-crack';

      this.closeModal();
      this.resetArena();

      this.container.innerHTML = `
        <div class="battle-view-container battle-immersive-shell battle-result-shell">
          <div class="battle-card-panel battle-result-card">
            <div class="battle-panel-icon" style="background: ${isVictory ? 'linear-gradient(135deg, #10b981, #059669)' : 'linear-gradient(135deg, #ef4444, #b91c1c)'};">
              <i class="fa-solid ${icon}"></i>
            </div>
            <div class="battle-result-badge ${badgeClass}">${title}</div>
            <p class="battle-panel-desc">
              ${earnedBadge ? `${master.trainerName} foi derrotado. A insígnia é sua, e um novo aliado pode entrar para o seu elenco.`
                : retryMaster ? `Você pode mudar o líder ou ajustar o trio antes de enfrentar ${master.trainerName} de novo.`
                : isVictory
                ? 'Parabéns, Treinador! Sua equipe derrotou todos os Pokémon adversários com maestria técnica.'
                : 'Sua equipe foi totalmente derrotada desta vez. Reveja sua estratégia de tipos e tente novamente!'}
            </p>

            <div class="battle-result-buttons-row">
              ${unsaved ? '<p id="battleSaveStatus" role="alert"></p><button type="button" id="btnSaveBattleAgain" class="btn-battle-action-primary">Tentar salvar resultado</button>' : ''}
              ${retryMaster && !unsaved ? '<button id="btnCampaignRetry" class="btn-battle-action-primary" onclick="window.battleView?.returnToCampaign(true);"><i class="fa-solid fa-rotate-right" aria-hidden="true"></i> AJUSTAR TRIO E TENTAR DE NOVO</button>' : ''}
              ${campaignBattle ? `<button id="btnCampaignReturn" ${unsaved ? 'disabled' : ''} class="btn-battle-action-${retryMaster ? 'secondary' : 'primary'}" onclick="if(window.battleView) window.battleView.returnToCampaign();"><i class="fa-solid ${earnedBadge ? 'fa-award' : 'fa-arrow-left'}" aria-hidden="true"></i> ${returnLabel}</button>` : `<button id="btnRematch" class="btn-battle-action-primary" onclick="if(window.battleSessionController) window.battleSessionController.rematch();"><i class="fa-solid fa-rotate-right"></i> Jogar Novamente</button><button id="btnBackToBattle" class="btn-battle-action-secondary" onclick="if(window.battleView) window.battleView.returnToPreparation();"><i class="fa-solid fa-arrow-left"></i> Voltar</button>`}
            </div>
          </div>
        </div>
      `;

      if (unsaved) this.bindBattleSaveRetry(unsaved, () => this.renderResultView(state, data, battleState));

      // PBA — Diálogo Cinematográfico Pós-Combate (Mestres, Super e Shadow)
      if (campaignBattle && campaignMeta) {
        const sceneKey = campaignMeta.id || campaignMeta.kind;
        const moment = isVictory ? 'VICTORY' : 'DEFEAT';
        const battleId = this.sessionController?.currentBattleId || ('btl_' + Date.now());
        if (this._lastCinematicResultBattleId !== battleId) {
          const cinematic = (typeof window !== 'undefined' && window.cinematicDialogue) || null;
          if (cinematic && typeof cinematic.hasScene === 'function' && cinematic.hasScene(sceneKey, moment)) {
            this._lastCinematicResultBattleId = battleId;
            const resultShell = this.container?.querySelector?.('.battle-result-shell');
            resultShell?.classList?.add?.('is-awaiting-dialogue');
            cinematic.play(sceneKey, moment).catch(err => {
              console.warn('Cinematic result dialogue failed to play:', err);
            }).finally(() => {
              resultShell?.classList?.remove?.('is-awaiting-dialogue');
            });
          }
        }
      }
    }

    bindBattleSaveRetry(pending, rerender) {
      const status = this.container.querySelector('#battleSaveStatus');
      const retry = this.container.querySelector('#btnSaveBattleAgain');
      status.textContent = pending.failure?.message || 'O resultado ainda precisa ser salvo.';
      retry.onclick = async () => {
        retry.disabled = true;
        try {
          const reloaded = ['SAVE_CONFLICT', 'STALE_RESULT'].includes(pending.failure?.reason);
          await this.sessionController.saveCampaignReceipt(reloaded);
          rerender();
        } catch (error) {
          status.textContent = error.message;
          retry.disabled = false;
        }
      };
    }

    /**
     * Renderiza tela de encerramento por fuga bem-sucedida em batalhas selvagens.
     * @param {Object} [data={}]
     * @param {Object} [battleState=null]
     */
    renderEscapedView(data = {}, battleState = null) {
      const campaignMeta = this.sessionController?.sessionOptions?.metadata;
      const campaignBattle = campaignMeta?.mode === 'CAMPAIGN';
      const unsaved = this.sessionController?.pendingCampaignReceipt;

      this.closeModal();
      this.resetArena();

      this.container.innerHTML = `
        <div class="battle-view-container battle-immersive-shell battle-result-shell">
          <div class="battle-card-panel battle-result-card">
            <div class="battle-panel-icon" style="background: linear-gradient(135deg, #64748b, #475569);">
              <i class="fa-solid fa-person-running"></i>
            </div>
            <div class="battle-result-badge escape" style="background: #64748b; color: #fff;">FUGA BEM-SUCEDIDA!</div>
            <p class="battle-panel-desc">
              Você conseguiu fugir do encontro selvagem em segurança! A batalha foi encerrada sem alterações de pontuação.
            </p>

            <div class="battle-result-buttons-row">
              ${unsaved ? '<p id="battleSaveStatus" role="alert"></p><button type="button" id="btnSaveBattleAgain" class="btn-battle-action-primary">Tentar salvar resultado</button>' : ''}
              ${campaignBattle
                ? `<button id="btnCampaignReturn" ${unsaved ? 'disabled' : ''} class="btn-battle-action-primary" onclick="if(window.battleView) window.battleView.returnToCampaign();"><i class="fa-solid fa-compass"></i> VOLTAR À EXPLORAÇÃO</button>`
                : `<button id="btnBackToBattle" class="btn-battle-action-secondary" onclick="if(window.battleView) window.battleView.returnToPreparation();"><i class="fa-solid fa-arrow-left"></i> Voltar</button>`
              }
            </div>
          </div>
        </div>
      `;
      if (unsaved) this.bindBattleSaveRetry(unsaved, () => this.renderEscapedView(data, battleState));
    }

    /**
     * Renderiza tela de erro com recuperação.
     */
    renderErrorView(data = {}) {
      this.resetArena();
      this.container.innerHTML = `
        <div class="battle-view-container">
          <div class="battle-card-panel">
            <div class="battle-panel-icon" style="background: #ef4444;">
              <i class="fa-solid fa-triangle-exclamation"></i>
            </div>
            <h2 class="battle-panel-title">Falha na Preparação</h2>
            <p class="battle-panel-desc">
              ${data.error || 'Não foi possível preparar os dados da batalha. Verifique sua conexão e tente novamente.'}
            </p>
            <button class="btn-battle-action-primary" onclick="if(window.battleSessionController) window.battleSessionController.startBattle();">
              <i class="fa-solid fa-rotate"></i> Tentar Novamente
            </button>
          </div>
        </div>
      `;
    }

    // ====================================================================
    // MÉTODOS DE ATUALIZAÇÃO DINÂMICA VIA BATTLE-UI-ADAPTER
    // ====================================================================

    updateTurnIndicator(turnNumber) {
      if (typeof document === 'undefined') return;
      const el = document.getElementById('turnIndicator');
      if (el) el.textContent = `Turno ${turnNumber}`;
    }

    displayMessage(msg) {
      if (typeof document === 'undefined') return;
      const el = document.getElementById('battleNarrativeBox');
      if (el) el.textContent = msg;
    }

    updateStatusBadge(target, statusCondition) {
      if (typeof document === 'undefined') return;
      const badge = document.getElementById(`${target}StatusBadge`);
      if (badge) {
        const label = statusBadge(statusCondition);
        badge.hidden = !label;
        badge.textContent = label?.short || '';
        badge.setAttribute('aria-label', label?.aria || '');
        badge.dataset.status = statusCondition || '';
      }
    }

    updateStatStages(target, statStages) {
      if (typeof document === 'undefined') return;
      const container = document.getElementById(`${target}StatStages`);
      if (container) {
        container.innerHTML = renderStatStagePills(statStages);
      }
    }

    updateMovePp(moveId, currentPp, maxPp) {
      if (typeof document === 'undefined') return;
      const btn = document.getElementById(`moveBtn_${moveId}`);
      const label = document.getElementById(`ppLabel_${moveId}`);
      if (label) label.textContent = `PP ${currentPp}/${maxPp}`;
      if (btn && currentPp === 0) {
        btn.disabled = true;
      }
    }

    async updateHpBar(target, currentHp, previousHp, maxHp) {
      if (typeof document === 'undefined') return;

      const fill = document.getElementById(`${target}HpFill`);
      const text = document.getElementById(`${target}HpText`);
      if (!fill) return;

      const pct = Math.max(0, Math.min(100, Math.round((currentHp / maxHp) * 100)));
      fill.style.width = `${pct}%`;
      fill.setAttribute('aria-valuenow', currentHp);

      fill.classList.remove('status-healthy', 'status-warning', 'status-danger');
      if (pct > 50) fill.classList.add('status-healthy');
      else if (pct > 20) fill.classList.add('status-warning');
      else fill.classList.add('status-danger');

      if (text) {
        text.textContent = `${currentHp} / ${maxHp}`;
      }

      // Pequena pausa para a animação da barra de HP acompanhar a timeline
      return new Promise(resolve => setTimeout(resolve, 250));
    }

    handleFaint(target, pokemonId, pokemonName) {
      if (typeof document === 'undefined') return;

      const sprite = document.getElementById(`${target}SpriteImg`);
      if (sprite) sprite.classList.add('fainted');

      // Atualiza os dots da equipe
      const dotsContainer = document.getElementById(`${target}TeamDots`);
      if (dotsContainer) {
        const activeDot = dotsContainer.querySelector('.team-dot.active');
        if (activeDot) {
          activeDot.classList.remove('active');
          activeDot.classList.add('fainted');
        }
      }
    }

    handleSwitchIn(side, pokemonId, pokemonName) {
      // Re-sincroniza a arena inteira com o novo Pokémon ativo
      if (this.sessionController && this.sessionController.battleState) {
        this.renderActiveBattleView(this.sessionController.battleState, this.sessionController.uiState);
      }
    }

    showBattleResult(winner, reason) {
      const state = winner === 'player' ? 'VICTORY' : 'DEFEAT';
      this.renderResultView(state, { winner, reason });
    }
  }

  const doublesView=typeof module!=='undefined'&&module.exports?require('./doubles-battle-view.js'):window.PBADoublesView;
  doublesView.install(BattleView,PowerRules);
  const exportsObj = {
    BattleView,
    createBattleView: (opts) => new BattleView(opts)
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  } else if (typeof window !== 'undefined') {
    window.PBABattleUi = window.PBABattleUi || {};
    Object.assign(window.PBABattleUi, exportsObj);
  }
})();
