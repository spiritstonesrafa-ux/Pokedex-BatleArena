(function () {
  'use strict';

  let CatalogModule, ModelModule, VisualsModule, Wild;
  if (typeof module !== 'undefined' && module.exports) {
    CatalogModule = require('./campaign-map-catalog.js');
    ModelModule = require('./campaign-map-model.js');
    VisualsModule = require('./campaign-trainer-visuals.js');
    Wild = require('./campaign-wild-encounters.js');
  } else {
    CatalogModule = window.PBACampaign || {};
    ModelModule = window.PBACampaign || {};
    VisualsModule = window.PBACampaign || {};
    Wild = window.PBACampaign?.CampaignWildEncounters;
  }

  const Catalog = CatalogModule.CAMPAIGN_MAP_CATALOG || CatalogModule.CampaignMapCatalog || CatalogModule;
  const Model = (ModelModule && typeof ModelModule.buildMapViewModel === 'function')
    ? ModelModule
    : ((ModelModule && (ModelModule.CampaignMapModel || ModelModule.CAMPAIGN_MAP_MODEL)) || ModelModule);

  const TYPE_ICONS = Object.freeze({
    normal: '⚪', fire: '🔥', water: '💧', electric: '⚡', grass: '🌿',
    ice: '❄️', fighting: '🥊', poison: '☠️', ground: '🏜️', flying: '🌪️',
    psychic: '🔮', bug: '🪲', rock: '🪨', ghost: '👻', dragon: '🐉',
    dark: '🌑', steel: '⚙️', fairy: '✨'
  });

  const TRIAL_ICONS = Object.freeze({
    LEAGUE:'🏆', TOWER:'🏯',
    ZYGARDE_TRIAL:'🧩', KYUREM_TRIAL:'❄️', NECROZMA_TRIAL:'🌘', CREATION_TRIAL:'🌌',
    MEWTWO_TRIAL: '🧬',
    LEGENDARY_TRIAL: '👑',
    MYTHICAL_TRIAL: '🔮',
    TITANS_TRIAL: '🛡️',
    CELESTIAL_TRIAL: '🌟'
  });

  const SPECIAL_ICONS = Object.freeze({
    SUPER: '⭐',
    SHADOW: '👁️'
  });

  const AVATAR_PROGRESS_KEY = 'campaign_map_avatar_progress_v1';

  function isTrialKind(kind) {
    if (kind === 'SUPER' || kind === 'SHADOW') return false;
    if (Model && typeof Model.isTrial === 'function') {
      return Model.isTrial(kind);
    }
    return ['LEGENDARY_TRIAL', 'MYTHICAL_TRIAL', 'TITANS_TRIAL', 'CELESTIAL_TRIAL', 'MEWTWO_TRIAL','ZYGARDE_TRIAL','KYUREM_TRIAL','NECROZMA_TRIAL','CREATION_TRIAL'].includes(kind);
  }

  function getTrialKey(node) {
    if (!node) return null;
    const kind = typeof node === 'string' ? node : node.challengeKind;
    const id = typeof node === 'object' ? node.challengeId : null;
    if (kind === 'SUPER' || kind === 'SHADOW' || id === 'SUPER' || id === 'SHADOW') {
      return null;
    }
    if (Model && typeof Model.getTrialKind === 'function') {
      const derived = Model.getTrialKind(node);
      if (derived && TRIAL_ICONS[derived]) return derived;
    }
    if (TRIAL_ICONS[kind]) return kind;
    if (id && TRIAL_ICONS[id]) return id;
    if (id && TRIAL_ICONS[`${id.toUpperCase()}_TRIAL`]) return `${id.toUpperCase()}_TRIAL`;
    return null;
  }

  function cap(s) {
    return String(s || '').replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }

  function getGameAudio() {
    return typeof window !== 'undefined' ? window.PBACampaign?.CampaignGameAudio : null;
  }

  function getGameUI() {
    return typeof window !== 'undefined' ? window.PBACampaign?.CampaignGameUI : null;
  }

  function getAudioCtrl() {
    return typeof window !== 'undefined' ? window.battleSessionController?.compositeAdapter?.audioController : null;
  }

  function resolveCatalogPokemon(id) {
    if (!id) return null;
    if (typeof window !== 'undefined' && typeof window.PBACampaign?.byId === 'function') {
      return window.PBACampaign.byId(id);
    }
    if (CatalogModule && typeof CatalogModule.byId === 'function') {
      return CatalogModule.byId(id);
    }
    return null;
  }

  function renderAtmosphereMotes(regionId) {
    const motes = Array.from({ length: 10 }, (_, i) => {
      const x = ((i * 19 + 7) % 92) + 4;
      const y = ((i * 29 + 11) % 86) + 6;
      const dur = (5.5 + (i % 4) * 1.4).toFixed(1);
      const delay = (i * 0.55).toFixed(2);
      const size = 4 + (i % 3) * 2;
      return `<i style="--x:${x}%;--y:${y}%;--dur:${dur}s;--delay:${delay}s;--sz:${size}px;"></i>`;
    }).join('');
    return `<div class="map-atmosphere-layer" data-region="${regionId}" aria-hidden="true">${motes}</div>`;
  }

  class CampaignMapView {
    constructor({ manager, container, onChallenge, onWildEncounter, onReset, initialRegionId, initialViewMode, assetPrefix } = {}) {
      this.manager = manager;
      this.container = container || (typeof document !== 'undefined' ? document.getElementById('campaignView') : null);
      this.onChallenge = typeof onChallenge === 'function' ? onChallenge : () => {};
      this.onWildEncounter = typeof onWildEncounter === 'function' ? onWildEncounter : () => {};
      this.onReset = typeof onReset === 'function' ? onReset : () => {};
      this.assetPrefix = typeof assetPrefix === 'string' ? assetPrefix : '';

      this.activeRegionId = initialRegionId || 'region-1';
      this.viewMode = initialViewMode || this._getStoredViewMode();
      this.selectedNodeId = null;
      this.isDrawerOpen = false;
      this.mobileNavTab = 'MAP';
      this.lastFocusedNodeId = null;
      this.lastFocusedAction = 'map-node';
      this.ariaLiveMessage = '';
      this.pendingAriaAnnouncement = '';
      this._ariaTimer = null;
      this._renderVersion = 0;

      // Pan & Zoom state
      this.zoomLevel = 1.0;
      this.panX = 0;
      this.panY = 0;
      this.hasDragged = false;

      // Phase 4: Controlled transitions, lifecycle & cleanup
      this._isDestroyed = false;
      this.transitionCause = 'REGION_CHANGE';
      this.lastTransitionCause = 'REGION_CHANGE';
      this._pendingRafIds = new Set();
      this._pendingTimeoutIds = new Set();
      this._fallbackRafTimeoutIds = new Set();

      this._drawerOpenRafId = null;
      this._drawerTransitionToken = 0;
      this._drawerCloseFallbackTimer = null;
      this._drawerCloseElement = null;
      this._drawerCloseHandler = null;
      this._drawerClosingToken = 0;

      // Phase 1: visual position is retained per region while this view lives.
      this.avatarNodeByRegion = new Map();
      this._travel = null;
      this._travelRafId = null;
      this._avatarCampaignId = this._getAvatarCampaignId();
      this._restoreAvatarProgress(Boolean(initialRegionId));

      this._handleKeyDown = this._handleKeyDown.bind(this);
    }

    _isReducedMotion() {
      if (typeof document !== 'undefined' && document.documentElement && typeof document.documentElement.getAttribute === 'function') {
        if (document.documentElement.getAttribute('data-simulate-reduced-motion') === 'true') {
          return true;
        }
      }
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        try {
          return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        } catch (e) {
          return false;
        }
      }
      return false;
    }

    _safeTimeout(fn, ms) {
      if (this._isDestroyed) return null;
      let timerId;
      timerId = setTimeout(() => {
        this._pendingTimeoutIds.delete(timerId);
        if (!this._isDestroyed) {
          fn();
        }
      }, ms);
      this._pendingTimeoutIds.add(timerId);
      return timerId;
    }

    _clearTimeout(timerId) {
      if (timerId !== null && timerId !== undefined) {
        clearTimeout(timerId);
        this._pendingTimeoutIds.delete(timerId);
        if (this._fallbackRafTimeoutIds) {
          this._fallbackRafTimeoutIds.delete(timerId);
        }
      }
    }

    _safeRaf(fn) {
      if (this._isDestroyed) return null;
      if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
        let timerId;
        timerId = setTimeout(() => {
          this._pendingTimeoutIds.delete(timerId);
          this._fallbackRafTimeoutIds.delete(timerId);
          if (!this._isDestroyed) {
            fn(Date.now());
          }
        }, 16);
        this._pendingTimeoutIds.add(timerId);
        this._fallbackRafTimeoutIds.add(timerId);
        return timerId;
      }
      let rafId;
      rafId = window.requestAnimationFrame(timestamp => {
        this._pendingRafIds.delete(rafId);
        if (!this._isDestroyed) {
          fn(timestamp);
        }
      });
      this._pendingRafIds.add(rafId);
      return rafId;
    }

    _clearRaf(rafId) {
      if (rafId !== null && rafId !== undefined) {
        if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
          window.cancelAnimationFrame(rafId);
        }
        this._pendingRafIds.delete(rafId);
        if (this._fallbackRafTimeoutIds && this._fallbackRafTimeoutIds.has(rafId)) {
          clearTimeout(rafId);
          this._fallbackRafTimeoutIds.delete(rafId);
          this._pendingTimeoutIds.delete(rafId);
        }
      }
    }

    _cancelDrawerOpening() {
      this._drawerTransitionToken++;
      if (this._drawerOpenRafId !== null && this._drawerOpenRafId !== undefined) {
        this._clearRaf(this._drawerOpenRafId);
        this._drawerOpenRafId = null;
      }
    }

    _cancelDrawerClosing() {
      this._drawerClosingToken++;
      if (this._drawerCloseFallbackTimer !== null && this._drawerCloseFallbackTimer !== undefined) {
        this._clearTimeout(this._drawerCloseFallbackTimer);
        this._drawerCloseFallbackTimer = null;
      }
      if (this._drawerCloseElement && this._drawerCloseHandler) {
        if (typeof this._drawerCloseElement.removeEventListener === 'function') {
          this._drawerCloseElement.removeEventListener('transitionend', this._drawerCloseHandler);
        }
      }
      this._drawerCloseElement = null;
      this._drawerCloseHandler = null;
    }

    _clearAllPendingWork() {
      this._cancelDrawerOpening();
      this._cancelDrawerClosing();

      if (this._ariaTimer !== null && this._ariaTimer !== undefined) {
        this._clearTimeout(this._ariaTimer);
        this._ariaTimer = null;
      }
      for (const timerId of this._pendingTimeoutIds) {
        clearTimeout(timerId);
      }
      this._pendingTimeoutIds.clear();
      if (this._fallbackRafTimeoutIds) {
        this._fallbackRafTimeoutIds.clear();
      }

      if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        for (const rafId of this._pendingRafIds) {
          window.cancelAnimationFrame(rafId);
        }
      }
      this._pendingRafIds.clear();
    }

    _getStoredViewMode() {
      try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          const stored = window.sessionStorage.getItem('campaign_view_mode');
          if (stored === 'LIST' || stored === 'MAP') return stored;
        }
      } catch (e) { /* ignore storage access errors */ }
      return 'MAP';
    }

    _setStoredViewMode(mode) {
      try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          window.sessionStorage.setItem('campaign_view_mode', mode);
        }
      } catch (e) { /* ignore */ }
    }

    destroy() {
      this._cancelTravel();
      getGameAudio()?.stopMapMusic?.();
      if (this.manager && typeof this.manager.isStarted === 'function' && !this.manager.isStarted()) {
        this._clearAvatarProgress();
      }
      this._isDestroyed = true;
      this._clearAllPendingWork();
      this.pendingAriaAnnouncement = '';
      this.isDrawerOpen = false;
      this.selectedNodeId = null;
      this.mobileNavTab = 'MAP';
      if (typeof document !== 'undefined') {
        document.removeEventListener('keydown', this._handleKeyDown);
      }
      if (this.container && typeof this.container.querySelector === 'function') {
        const drawer = this.container.querySelector('#trainerDetailsDrawer');
        if (drawer && drawer.classList && typeof drawer.classList.remove === 'function') {
          drawer.classList.remove('is-open');
          if (drawer.style) drawer.style.display = 'none';
          if (typeof drawer.setAttribute === 'function') drawer.setAttribute('aria-hidden', 'true');
        }
        const backdrop = this.container.querySelector('#detailsBackdrop');
        if (backdrop && backdrop.classList && typeof backdrop.classList.remove === 'function') {
          backdrop.classList.remove('is-open');
          if (typeof backdrop.setAttribute === 'function') backdrop.setAttribute('aria-hidden', 'true');
        }
      }
    }

    zoomIn() {
      this.zoomLevel = Math.min(1.8, +(this.zoomLevel + 0.2).toFixed(1));
      const clamped = this._clampPan(this.panX, this.panY);
      this.panX = clamped.x;
      this.panY = clamped.y;
      this._applyStageTransform();
      this.announce(`Zoom do mapa: ${Math.round(this.zoomLevel * 100)}%`);
    }

    zoomOut() {
      this.zoomLevel = Math.max(0.8, +(this.zoomLevel - 0.2).toFixed(1));
      const clamped = this._clampPan(this.panX, this.panY);
      this.panX = clamped.x;
      this.panY = clamped.y;
      this._applyStageTransform();
      this.announce(`Zoom do mapa: ${Math.round(this.zoomLevel * 100)}%`);
    }

    recenterMap() {
      this.zoomLevel = 1.0;
      this.panX = 0;
      this.panY = 0;
      this._applyStageTransform();
      this.announce('Mapa recentralizado.');
    }

    _clampPan(x, y) {
      if (!this.container) return { x: 0, y: 0 };
      const viewport = this.container.querySelector('.campaign-map-viewport');
      if (!viewport) return { x: 0, y: 0 };
      const w = viewport.clientWidth || 600;
      const h = viewport.clientHeight || 350;
      const maxPanX = Math.max(180, Math.round(w * 0.45) + Math.max(0, ((this.zoomLevel - 1) * w) / 2));
      const maxPanY = Math.max(160, Math.round(h * 0.55) + Math.max(0, ((this.zoomLevel - 1) * h) / 2));
      return {
        x: Math.max(-maxPanX, Math.min(maxPanX, x)),
        y: Math.max(-maxPanY, Math.min(maxPanY, y))
      };
    }

    _applyStageTransform() {
      if (!this.container) return;
      const stage = this.container.querySelector('.campaign-map-stage');
      if (!stage) return;
      stage.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoomLevel})`;
    }

    announce(message) {
      if (this._isDestroyed || !message) return;
      this.ariaLiveMessage = message;
      this.pendingAriaAnnouncement = message;
      this._deliverPendingAriaAnnouncement();
    }

    _deliverPendingAriaAnnouncement() {
      if (this._isDestroyed || !this.pendingAriaAnnouncement) return;
      if (this._ariaTimer !== null && this._ariaTimer !== undefined) {
        this._clearTimeout(this._ariaTimer);
        this._ariaTimer = null;
      }
      const messageToDeliver = this.pendingAriaAnnouncement;
      const currentVersion = this._renderVersion;

      this._ariaTimer = this._safeTimeout(() => {
        if (this._isDestroyed || this._renderVersion !== currentVersion) return;
        const live = this.container ? this.container.querySelector('#mapAriaLive') : null;
        if (live && live.isConnected !== false) {
          live.textContent = messageToDeliver;
          this.pendingAriaAnnouncement = '';
        }
      }, 50);
    }

    _handleKeyDown(e) {
      if (!this.isDrawerOpen) {
        if (e.key === 'Escape' && this.container) {
          const pop = this.container.querySelector('#campaignSystemMenuPopover');
          if (pop && pop.classList?.contains('is-open')) {
            pop.classList.remove('is-open');
            this.container.querySelector('#btnCampaignSystemMenu')?.setAttribute?.('aria-expanded', 'false');
          }
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.closeDrawer();
        return;
      }
      if (e.key === 'Tab') {
        const drawer = this.container ? this.container.querySelector('#trainerDetailsDrawer') : null;
        if (!drawer) return;
        const focusables = Array.from(drawer.querySelectorAll('button:not([disabled]), [tabindex]:not([tabindex="-1"])'));
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    render() {
      if (!this.container) return;
      if (this._travel?.renderVersion) this._cancelTravel();
      this._isDestroyed = false;

      const campaignState = this.manager ? this.manager.getState() : {};
      const masters = (window.PBACampaign && window.PBACampaign.MASTERS) || [];

      const viewModel = Model.buildMapViewModel({
        catalog: Catalog,
        campaignState,
        masters,
        manager: this.manager,
        activeRegionId: this.activeRegionId,
        selectedNodeId: this.selectedNodeId
      });

      if (viewModel.activeRegion) {
        this.activeRegionId = viewModel.activeRegion.id;
      }

      this._renderVersion = (this._renderVersion || 0) + 1;
      if (this._ariaTimer !== null && this._ariaTimer !== undefined) {
        this._clearTimeout(this._ariaTimer);
        this._ariaTimer = null;
      }

      const activeRegion = viewModel.activeRegion || viewModel.regions[0];
      this._activeRegion = activeRegion;
      const selectedNode = viewModel.selectedNode;

      const isSwitchingView = this.transitionCause === 'VIEW_MODE_CHANGE' && !this._isReducedMotion();
      const shouldAnimateDrawerOpen = this.transitionCause === 'DRAWER_OPEN' && !this._isReducedMotion();

      let stageContentHtml = '';
      if (this.viewMode === 'LIST') {
        stageContentHtml = this._renderListView(activeRegion, viewModel);
      } else {
        stageContentHtml = this._renderMapView(activeRegion, viewModel);
      }

      const panelClasses = ['campaign-map-panel'];
      if (isSwitchingView) {
        panelClasses.push('is-switching-view');
      }

      const backdropOpenClass = (this.isDrawerOpen && !shouldAnimateDrawerOpen) ? 'is-open' : '';

      this.container.innerHTML = `
        <section class="campaign-map-shell ${this._travel ? 'is-traveling' : ''}">
          <div id="mapAriaLive" class="campaign-map-live-region" role="status" aria-live="polite" aria-atomic="true"></div>

          ${this._renderHeader(viewModel)}
          ${this._renderJourneyObjective(viewModel, campaignState)}

          <!-- Tabpanel dinâmico estável: ID único com aria-labelledby apontando para a aba ativa -->
          <div id="campaign-map-region-panel"
               class="${panelClasses.join(' ')}"
               role="tabpanel"
               aria-labelledby="tab-${activeRegion.id}"
               tabindex="0">
            ${stageContentHtml}
          </div>

          <div id="detailsBackdrop"
               class="campaign-details-backdrop ${backdropOpenClass}"
               aria-hidden="true"></div>

          ${this._renderDrawer(selectedNode, viewModel)}
          ${this._renderMobileNav(viewModel)}
          ${this._renderMobileSheets(viewModel)}
        </section>
      `;

      this._attachEventListeners(viewModel, activeRegion);

      if (this.pendingAriaAnnouncement) {
        this._deliverPendingAriaAnnouncement();
      }
    }

    _renderJourneyObjective(viewModel, campaignState) {
      if (this._travel || campaignState.pendingReward) return '';

      const recommendation = viewModel.recommendedMaster;
      const region = viewModel.regions.find(item => item.id === (recommendation?.regionId || 'region-endgame'));
      if (!region || region.isLocked) return '';
      const destination = recommendation
        ? region.nodes.find(node => node.challengeId === recommendation.challengeId && node.canChallenge)
        : region.nodes.find(node => ['SUPER', 'SHADOW'].includes(node.challengeKind) && node.canChallenge && !node.isHidden);
      if (!destination) return '';

      const showForest = viewModel.badgeCount === 0 && viewModel.activeRegionId === 'region-1'
        && Wild?.getPointCaptureCount(campaignState.wild, 'region-1', 'r1-forest') < Wild?.getCaptureLimit(campaignState, 'region-1', 'r1-forest');
      return `<section class="campaign-journey-objective" aria-label="Próximo objetivo">
        <i class="fa-solid fa-compass" aria-hidden="true"></i>
        <div><small>${viewModel.badgeCount === 0 ? 'Primeira insígnia' : 'Próximo desafio sugerido'}</small>
          <strong>${destination.trainerName} <span>· ${destination.biomeLabel}</span></strong></div>
        <button type="button" id="campaignJourneyDestination" data-journey-region="${region.id}" data-journey-node="${destination.nodeId}">Ver destino</button>
        ${showForest ? '<div class="campaign-journey-objective__detour"><p>Na mata, você pode encontrar Pokémon de Planta e Inseto para recrutar.</p><button type="button" id="campaignJourneyForest">Explorar mata</button></div>' : ''}
      </section>`;
    }

    _renderHeader(viewModel) {
      const isMap = this.viewMode === 'MAP';
      const audio = getGameAudio();
      const audioOn = audio ? audio.isMusicEnabled() : true;
      return `
        <header class="campaign-map-header">
          <div class="campaign-map-hud-row-main">
            <div class="campaign-map-hud-group campaign-map-hud-group--left">
              <button type="button"
                      id="btnCampaignFullscreen"
                      class="campaign-view-toggle-btn campaign-fullscreen-btn"
                      aria-pressed="false"
                      aria-label="Modo imersivo horizontal"
                      title="Modo Imersivo Horizontal">
                <i class="fa-solid fa-expand" aria-hidden="true"></i> <span class="fullscreen-btn-label">Tela Cheia</span>
              </button>
              <div class="campaign-map-header__titles">
                <p class="eyebrow">CIRCUITO DOS MESTRES</p>
                <h2>Mapa de Campanha</h2>
              </div>
            </div>

            <div class="campaign-map-hud-group campaign-map-hud-group--right">
              <div class="campaign-map-header__meta">
                <button type="button"
                        id="btnOpenBadgeCase"
                        class="campaign-map-stat-badge campaign-map-stat-btn"
                        title="Abrir Estojo de Insígnias"
                        aria-label="Abrir Estojo de Insígnias (${viewModel.badgeCount} de 18)">
                  <span class="stat-icon" aria-hidden="true">🏅</span>
                  <span class="stat-label">Insígnias:</span>
                  <strong>${viewModel.badgeCount}/18</strong>
                  <span class="campaign-map-stat-btn__hint" aria-hidden="true">Estojo</span>
                </button>
                <button type="button"
                        id="btnOpenRosterBox"
                        class="campaign-map-stat-badge campaign-map-stat-btn"
                        title="Abrir Meu Elenco e Preparação"
                        aria-label="Abrir Meu Elenco (${viewModel.rosterCount} Pokémon)">
                  <span class="stat-icon" aria-hidden="true">👥</span>
                  <span class="stat-label">Elenco:</span>
                  <strong>${viewModel.rosterCount}</strong>
                  <span class="stat-suffix"> Pokémon</span>
                  <span class="campaign-map-stat-btn__hint" aria-hidden="true">Box</span>
                </button>
              </div>

              <div class="campaign-map-header__controls">
                ${this.manager.getState().shadowTrainer?.defeated?'<button id="returnPostgameHub" class="campaign-secondary">← Desafios após Shadow</button>':''}
                <div class="campaign-view-toggle-group" role="group" aria-label="Modo de visualização">
                  <button type="button"
                          id="viewModeMapBtn"
                          class="campaign-view-toggle-btn"
                          aria-pressed="${isMap}"
                          title="Exibir mapa com rotas">
                    <i class="fa-solid fa-map" aria-hidden="true"></i> <span class="btn-text">Mapa</span>
                  </button>
                  <button type="button"
                          id="viewModeListBtn"
                          class="campaign-view-toggle-btn"
                          aria-pressed="${!isMap}"
                          title="Exibir lista de mestres e desafios">
                    <i class="fa-solid fa-list-ul" aria-hidden="true"></i> <span class="btn-text">Lista</span>
                  </button>
                </div>

                <button type="button"
                        id="btnCampaignAudio"
                        class="campaign-hud-icon-btn ${audioOn ? '' : 'is-muted'}"
                        aria-pressed="${audioOn}"
                        aria-label="${audioOn ? 'Silenciar música e efeitos da campanha' : 'Ativar música e efeitos da campanha'}"
                        title="${audioOn ? 'Som da Campanha: Ligado' : 'Som da Campanha: Desligado'}">
                  <i class="fa-solid ${audioOn ? 'fa-volume-high' : 'fa-volume-xmark'}" aria-hidden="true"></i>
                </button>

                <div class="campaign-system-menu-wrap">
                  <button type="button"
                          id="btnCampaignSystemMenu"
                          class="campaign-hud-icon-btn"
                          aria-expanded="false"
                          aria-haspopup="true"
                          aria-label="Menu do sistema da campanha"
                          title="Opções e Backup de Save">
                    <i class="fa-solid fa-gear" aria-hidden="true"></i>
                  </button>
                  <div id="campaignSystemMenuPopover" class="campaign-system-menu-popover" role="menu">
                    <span class="campaign-system-menu-title">Sistema da Campanha</span>
                    <button type="button" id="sysExportSave" class="campaign-system-menu-item" role="menuitem">
                      <i class="fa-solid fa-file-export" aria-hidden="true"></i> Exportar save (.json)
                    </button>
                    <button type="button" id="sysImportSave" class="campaign-system-menu-item" role="menuitem">
                      <i class="fa-solid fa-file-import" aria-hidden="true"></i> Importar save
                    </button>
                    <button type="button"
                            id="campaignResetBtn"
                            class="campaign-map-reset-btn"
                            role="menuitem"
                            title="Reiniciar campanha">
                      Resetar campanha
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="campaign-map-hud-group campaign-map-hud-group--center">
            ${this._renderTabs(viewModel)}
          </div>
        </header>
      `;
    }

    _renderTabs(viewModel) {
      const tabsHtml = viewModel.regions.map(region => {
        const isActive = region.id === viewModel.activeRegionId;
        const isLocked = Boolean(region.isLocked);
        const lockNote = isLocked ? (region.id==='region-postgame'?' (Bloqueada: derrote o Shadow)':` (Bloqueada: ${viewModel.badgeCount}/18)`) : '';
        const recBadge = region.hasRecommended && !isLocked
          ? '<span class="tab-badge-hint" title="Próximo Mestre sugerido nesta região">★ Sugerido</span>'
          : '';
        const lockIcon = isLocked
          ? '<span class="tab-lock-icon" aria-hidden="true"><i class="fa-solid fa-lock"></i></span>'
          : '';

        return `
          <button type="button"
                  role="tab"
                  id="tab-${region.id}"
                  class="campaign-map-tab ${isLocked ? 'is-locked' : ''}"
                  aria-selected="${isActive}"
                  aria-disabled="${isLocked ? 'true' : 'false'}"
                  aria-controls="campaign-map-region-panel"
                  data-region-id="${region.id}"
                  data-is-locked="${isLocked}"
                  tabindex="${isActive ? '0' : '-1'}"
                  aria-label="${region.name}${lockNote}">
            ${lockIcon}
            <span>${region.shortName}</span>
            ${recBadge}
          </button>
        `;
      }).join('');

      return `
        <nav class="campaign-map-tabs" role="tablist" aria-label="Regiões do Circuito">
          ${tabsHtml}
        </nav>
      `;
    }

    _renderMapView(region, viewModel) {
      const nodeMap = new Map(region.nodes.map(n => [n.nodeId, n]));
      const avatarNode = this._getAvatarNode(region);

      const routesHtml = (region.routes || []).map(route => {
        const fromNode = nodeMap.get(route.from);
        const toNode = nodeMap.get(route.to);

        // Respect hidden routes: do not render SVG path if hidden or connected to hidden node
        if (route.status === 'hidden' || !fromNode || !toNode || fromNode.isHidden || toNode.isHidden || fromNode.state === 'HIDDEN' || toNode.state === 'HIDDEN') {
          return '';
        }

        let routeClass = 'map-route-path';
        if (route.status === 'completed' || (fromNode.isDefeated && toNode.isDefeated)) {
          routeClass += ' is-completed';
        } else if (route.status === 'locked') {
          routeClass += ' is-locked';
        } else if (route.status === 'active' || fromNode.isDefeated || toNode.isDefeated || fromNode.isRecommended || toNode.isRecommended) {
          routeClass += ' is-active';
        }

        return `<path class="map-route-bed" d="${route.pathD}" aria-hidden="true" /><path id="${route.routeId}" class="${routeClass}" d="${route.pathD}" /><path class="map-route-pips ${routeClass}" d="${route.pathD}" aria-hidden="true" />`;
      }).join('');

      let visibleNodeIndex = 0;
      const nodesHtml = region.nodes.map(node => {
        if (node.isHidden || (node.challengeKind === 'SHADOW' && node.state === 'HIDDEN')) {
          return ''; // Shadow completely hidden before reveal
        }

        const staggerIndex = visibleNodeIndex++;
        const isSelected = node.nodeId === this.selectedNodeId;
        const left = Number(node.position.x).toFixed(1);
        const top = Number(node.position.y).toFixed(1);

        let kindClass = 'node-kind-master';
        let fallbackIcon = TYPE_ICONS[node.type] || '★';

        const isSuper = node.challengeKind === 'SUPER';
        const isShadow = node.challengeKind === 'SHADOW';
        const trialType = getTrialKey(node);
        const isTrial = !isSuper && !isShadow && Boolean(trialType || isTrialKind(node.challengeKind));

        if (isSuper) {
          kindClass = 'node-kind-super';
          fallbackIcon = SPECIAL_ICONS.SUPER;
        } else if (isShadow) {
          kindClass = 'node-kind-shadow';
          fallbackIcon = SPECIAL_ICONS.SHADOW;
        } else if (isTrial) {
          kindClass = 'node-kind-trial';
          fallbackIcon = TRIAL_ICONS[trialType] || '🛡️';
        }

        let stateClass = '';
        if (node.isDefeated) stateClass += ' is-defeated';
        if (node.isRecommended) stateClass += ' is-recommended';
        if (isSelected) stateClass += ' is-selected';
        if (!node.canChallenge) stateClass += ' is-locked';

        let typeCrest = '';
        if (node.type && TYPE_ICONS[node.type]) {
          typeCrest = `<span class="node-type-gem type-${node.type}" title="Especialidade: Tipo ${node.type}"><i class="node-type-icon">${TYPE_ICONS[node.type]}</i></span>`;
        }

        let badgeOverlay = '';
        if (node.isDefeated) {
          badgeOverlay = `<span class="node-status-badge is-defeated" title="Derrotado"><i class="fa-solid fa-check"></i></span>`;
        } else if (node.isRecommended) {
          badgeOverlay = `
            <span class="node-recommended-pill">★ Sugerido</span>
            <div class="node-objective-beacon" aria-hidden="true">
              <span class="objective-beacon-gem"><i class="fa-solid fa-exclamation"></i></span>
            </div>
            <div class="node-destination-flag" aria-hidden="true">
              <span class="destination-flag-pennant"><i class="fa-solid fa-flag"></i> DESTINO</span>
              <span class="destination-flag-pole"></span>
            </div>
          `;
        } else if (!node.canChallenge) {
          badgeOverlay = `<span class="node-status-badge is-locked" title="${node.cannotChallengeReason || 'Bloqueado'}"><i class="fa-solid fa-lock"></i></span>`;
        }

        let innerImage = '';
        if (node.thumbnailSrc) {
          innerImage = `
            <img class="campaign-map-node__thumb"
                 src="${this.assetPrefix}${node.thumbnailSrc}"
                 alt=""
                 loading="lazy"
                 decoding="async"
                 onerror="this.style.display='none'; this.nextElementSibling.style.display='grid';">
            <span class="campaign-map-node__fallback" style="display:none;">${fallbackIcon}</span>
          `;
        } else {
          innerImage = `<span class="campaign-map-node__fallback">${fallbackIcon}</span>`;
        }

        const titleAttr = node.cannotChallengeReason ? `${node.biomeLabel} — ${node.cannotChallengeReason}` : node.biomeLabel;

        return `
          <button type="button"
                  id="${node.nodeId}"
                  class="campaign-map-node ${kindClass} ${stateClass}"
                  style="left: ${left}%; top: ${top}%; --node-index: ${staggerIndex};"
                  data-node-id="${node.nodeId}"
                  data-node-index="${staggerIndex}"
                  aria-label="${node.ariaLabel}"
                  title="${titleAttr}">
            <span class="campaign-map-node__frame" aria-hidden="true"></span>
            ${typeCrest}
            <span class="campaign-map-node__avatar-wrap">
              ${innerImage}
            </span>
            ${badgeOverlay}
            <span class="node-biome-plate" aria-hidden="true">${node.biomeLabel}</span>
          </button>
        `;
      }).join('');

      const gatewayIds = new Set(Object.values(Catalog.regionTravelLinks?.[region.id] || {}).map(link => link.exitNodeId));
      const gatewaysHtml = region.nodes
        .filter(node => gatewayIds.has(node.nodeId) && !node.isHidden && node.state !== 'HIDDEN')
        .map(node => `<span class="campaign-map-gateway" style="left: ${node.position.x}%; top: ${node.position.y}%;" aria-hidden="true">↗ Saída</span>`)
        .join('');
      const wildConfig = Wild?.REGIONS?.[region.id];
      const campaignState = wildConfig ? this.manager?.getState?.() : null;
      const wildZoneHtml = wildConfig
        ? wildConfig.points.map(point => {
          const count = Wild.getPointCaptureCount(campaignState?.wild, region.id, point.id);
          const limit = Wild.getCaptureLimit(campaignState, region.id, point.id);
          const completed = count >= limit;
          const buttonId = point.id === wildConfig.defaultPointId
            ? 'wildEncounterZone' : `wildEncounterZone-${point.id}`;
          return `<button type="button" id="${buttonId}" class="campaign-map-wild-zone ${completed ? 'is-completed' : 'is-active'}"
             data-region="${region.id}" data-wild-point="${point.id}"
             style="left: ${point.zonePosition.x}%; top: ${point.zonePosition.y}%;"
             aria-label="${completed
               ? `Área explorada em ${point.name}: ${limit} capturas`
               : `${point.zoneLabel} e procurar um Pokémon selvagem. ${count} de ${limit} capturas`}"
             ${completed || campaignState?.pendingReward ? 'disabled' : ''}>
             <span aria-hidden="true">✦</span> ${completed ? `${point.name} · Área explorada`
               : `${point.zoneLabel} · ${count}/${limit}`}
           </button>`;
        }).join('')
        : '';

      let selectedMarkerHtml = '';
      if (this.selectedNodeId) {
        const sel = region.nodes.find(n => n.nodeId === this.selectedNodeId);
        if (sel && !(sel.isHidden || (sel.challengeKind === 'SHADOW' && sel.state === 'HIDDEN'))) {
          selectedMarkerHtml = `
            <div class="map-selection-marker"
                 style="left: ${sel.position.x}%; top: ${sel.position.y}%;"
                 aria-hidden="true">
              <i class="fa-solid fa-caret-down fa-2x"></i>
            </div>
          `;
        }
      }

      const isRegionEntering = this.transitionCause === 'REGION_CHANGE' && !this._isReducedMotion();
      const stageClasses = ['campaign-map-stage', region.themeClass || 'theme-region-verdant'];
      if (isRegionEntering) {
        stageClasses.push('is-entering');
      }

      return `
        <div class="campaign-map-viewport">
          <div class="campaign-map-zoom-controls" role="toolbar" aria-label="Controles de navegação do mapa">
            <button type="button" id="btnMapZoomIn" class="campaign-map-ctrl-btn" aria-label="Aumentar zoom do mapa" title="Aumentar zoom"><i class="fa-solid fa-plus"></i></button>
            <button type="button" id="btnMapZoomOut" class="campaign-map-ctrl-btn" aria-label="Diminuir zoom do mapa" title="Diminuir zoom"><i class="fa-solid fa-minus"></i></button>
            <button type="button" id="btnMapRecenter" class="campaign-map-ctrl-btn" aria-label="Recentralizar mapa" title="Recentralizar mapa"><i class="fa-solid fa-crosshairs"></i></button>
          </div>
          <div class="${stageClasses.join(' ')}">
            ${region.bgImage ? `
              <img class="campaign-map-bg-image"
                   src="${this.assetPrefix}${region.bgImage}"
                   alt=""
                   aria-hidden="true"
                   width="1280"
                   height="720"
                   loading="eager"
                   decoding="async">
            ` : ''}
            <div class="map-contrast-overlay" aria-hidden="true"></div>
            <div class="map-ambient-grid" aria-hidden="true"></div>
            ${renderAtmosphereMotes(region.id)}

            <div class="map-region-info-overlay">
              <h3 class="region-name">${region.name} <span class="map-region-badge-pill">${region.badgeLabel || ''}</span></h3>
              <p class="region-subtitle">${region.subtitle}</p>
            </div>

            <svg class="campaign-map-routes" viewBox="0 0 1000 562.5" preserveAspectRatio="none" aria-hidden="true">
              ${routesHtml}
            </svg>

            ${selectedMarkerHtml}
            ${nodesHtml}
            ${gatewaysHtml}
            ${wildZoneHtml}
            ${avatarNode ? `
              <div class="campaign-map-avatar-pedestal ${this._travel ? 'is-walking' : ''}" style="left: ${avatarNode.position.x}%; top: ${avatarNode.position.y}%;" aria-hidden="true">
                <span class="avatar-pedestal-ring"></span>
              </div>
              <div id="campaignPlayerAvatar" class="campaign-map-player-avatar ${this._travel ? 'is-walking' : ''} is-direction-down"
                   style="left: ${avatarNode.position.x}%; top: ${avatarNode.position.y}%;" aria-hidden="true">
                <span class="avatar-locator-marker" aria-hidden="true">▼</span>
                <span class="avatar-position-badge" aria-hidden="true"><i class="fa-solid fa-location-arrow"></i> Sua posição</span>
                <img class="campaign-map-player-avatar__stride-a" data-direction="horizontal" data-step="a" src="${this.assetPrefix}assets/images/campaign/player-traveler.png" alt="" width="48" height="48" draggable="false">
                <img class="campaign-map-player-avatar__stride-b" data-direction="horizontal" data-step="b" src="${this.assetPrefix}assets/images/campaign/player-traveler-step-b.png" alt="" width="48" height="48" draggable="false">
                <img class="campaign-map-player-avatar__stride-a" data-direction="down" data-step="a" src="${this.assetPrefix}assets/images/campaign/player-traveler-down-a.png" alt="" width="48" height="48" draggable="false">
                <img class="campaign-map-player-avatar__stride-b" data-direction="down" data-step="b" src="${this.assetPrefix}assets/images/campaign/player-traveler-down-b.png" alt="" width="48" height="48" draggable="false">
                <img class="campaign-map-player-avatar__stride-a" data-direction="up" data-step="a" src="${this.assetPrefix}assets/images/campaign/player-traveler-up-a.png" alt="" width="48" height="48" draggable="false">
                <img class="campaign-map-player-avatar__stride-b" data-direction="up" data-step="b" src="${this.assetPrefix}assets/images/campaign/player-traveler-up-b.png" alt="" width="48" height="48" draggable="false">
              </div>
            ` : ''}
          </div>
        </div>
        ${this._travel ? '<button id="skipMapTravel" class="campaign-map-travel-skip" type="button">Pular caminhada</button>' : ''}
        <span class="campaign-map-scroll-hint" aria-hidden="true">Arraste para explorar o mapa ↔</span>
      `;
    }

    _renderListView(region, viewModel) {
      const cardsHtml = region.nodes.map(node => {
        if (node.isHidden || (node.challengeKind === 'SHADOW' && node.state === 'HIDDEN')) return '';

        const isSuper = node.challengeKind === 'SUPER';
        const isShadow = node.challengeKind === 'SHADOW';
        const trialType = getTrialKey(node);
        const isTrial = !isSuper && !isShadow && Boolean(trialType || isTrialKind(node.challengeKind));
        const isDefeated = node.isDefeated;
        const isRecommended = node.isRecommended;
        const canChallenge = Boolean(node.canChallenge);

        let statusTag = '';
        let btnText = 'Desafiar';
        let btnClass = 'details-action-btn btn-challenge';

        if (isDefeated) {
          statusTag = '<span class="master-status-tag completed"><i class="fa-solid fa-check"></i> Derrotado</span>';
          btnText = 'Revanche';
          btnClass = 'details-action-btn btn-rematch';
        } else if (!canChallenge) {
          statusTag = `<span class="master-status-tag locked"><i class="fa-solid fa-lock"></i> Bloqueado</span>`;
          btnText = 'Bloqueado';
          btnClass = 'details-action-btn btn-disabled';
        } else if (isRecommended) {
          statusTag = '<span class="master-status-tag pending" style="border-color:#38bdf8;color:#38bdf8;">★ Sugerido</span>';
        } else {
          statusTag = '<span class="master-status-tag pending">Disponível</span>';
        }

        let typeIcon = TYPE_ICONS[node.type] || '★';
        let typeChip = '';
        if (isSuper) {
          typeIcon = SPECIAL_ICONS.SUPER;
          typeChip = `<span class="type-chip type-special">${typeIcon} Desafio Final</span>`;
        } else if (isShadow) {
          typeIcon = SPECIAL_ICONS.SHADOW;
          typeChip = `<span class="type-chip type-special">${typeIcon} Desafio Final Verdadeiro</span>`;
        } else if (isTrial) {
          typeIcon = TRIAL_ICONS[trialType] || '🛡️';
          typeChip = `<span class="type-chip type-special">${typeIcon} Prova Especial</span>`;
        } else if (node.type) {
          typeChip = `<span class="type-chip type-${node.type}">${typeIcon} ${cap(node.type)}</span>`;
        }

        const titleText = isSuper
          ? 'Desafio Final'
          : (isShadow ? 'Desafio Final Verdadeiro' : (node.trainerTitle || node.label || node.biomeLabel));
        const nameText = node.trainerName || node.title;
        const challengeDisabledAttr = canChallenge ? '' : `disabled aria-disabled="true" title="${node.cannotChallengeReason || 'Desafio indisponível'}"`;

        return `
          <article class="campaign-list-card ${isDefeated ? 'is-defeated' : ''} ${isRecommended ? 'is-recommended' : ''} ${!canChallenge ? 'is-locked' : ''}">
            <div class="campaign-list-card__header">
              ${node.thumbnailSrc ? `<img class="campaign-list-card__thumb" src="${this.assetPrefix}${node.thumbnailSrc}" alt="" loading="lazy">` : `<div class="campaign-list-card__thumb" style="display:grid;place-items:center;">${typeIcon}</div>`}
              <div class="campaign-list-card__titles">
                <h4>${nameText}</h4>
                <p>${titleText}</p>
              </div>
            </div>

            <div class="campaign-list-card__meta">
              <div>${typeChip}</div>
              <div>${statusTag}</div>
            </div>

            <div class="campaign-list-card__actions">
              <button type="button"
                      class="campaign-list-card__btn campaign-list-card__btn-details"
                      data-node-open="${node.nodeId}"
                      aria-label="Ver detalhes de ${nameText}">
                <i class="fa-solid fa-circle-info"></i> Detalhes
              </button>
              <button type="button"
                      class="campaign-list-card__btn ${btnClass}"
                      data-node-challenge="${node.nodeId}"
                      ${challengeDisabledAttr}>
                ${btnText}
              </button>
            </div>
          </article>
        `;
      }).join('');

      const wildConfig = Wild?.REGIONS?.[region.id];
      const state = wildConfig && this.manager.getState();
      const wildPoints = (wildConfig?.points || []).map(point => {
        const count = Wild.getPointCaptureCount(state.wild, region.id, point.id);
        const limit = Wild.getCaptureLimit(state, region.id, point.id);
        const id = point.id === wildConfig.defaultPointId ? 'wildEncounterZone' : `wildEncounterZone-${point.id}`;
        return `<button type="button" id="${id}" class="campaign-secondary campaign-wild-list__point"
          ${count >= limit || state.pendingReward ? 'disabled' : ''}>${point.zoneLabel} <small>${count}/${limit} capturas</small></button>`;
      }).join('');
      return `
        ${wildPoints ? `<section class="campaign-wild-list" aria-label="Áreas de exploração">${wildPoints}</section>` : ''}
        <div class="campaign-list-view">
          ${cardsHtml}
        </div>
      `;
    }

    _renderDrawer(selectedNode, viewModel) {
      if (!selectedNode || !this.isDrawerOpen) {
        return `
          <aside id="trainerDetailsDrawer"
                 class="campaign-details-drawer"
                 role="dialog"
                 aria-modal="true"
                 aria-hidden="true"
                 style="display:none;">
          </aside>
        `;
      }

      const isSuper = selectedNode.challengeKind === 'SUPER';
      const isShadow = selectedNode.challengeKind === 'SHADOW';
      const trialType = getTrialKey(selectedNode);
      const isTrial = !isSuper && !isShadow && Boolean(trialType || isTrialKind(selectedNode.challengeKind));
      const isMaster = selectedNode.challengeKind === 'MASTER';
      const isDefeated = selectedNode.isDefeated;
      const canChallenge = Boolean(selectedNode.canChallenge);
      const trainerName = selectedNode.trainerName || selectedNode.title || 'Desafio';
      const trainerTitle = isSuper
        ? 'Desafio Final'
        : (isShadow ? 'Anomalia Sombria — Desafio Final Verdadeiro' : (selectedNode.trainerTitle || selectedNode.label || selectedNode.biomeLabel));
      const type = selectedNode.type;

      let typeLabel = '';
      let typeIcon = '';
      let pillChipHtml = '';

      if (isSuper) {
        typeLabel = 'Desafio Final';
        typeIcon = SPECIAL_ICONS.SUPER;
        pillChipHtml = `<span class="type-chip type-special">${typeIcon} Desafio Final</span>`;
      } else if (isShadow) {
        typeLabel = 'Desafio Final Verdadeiro';
        typeIcon = SPECIAL_ICONS.SHADOW;
        pillChipHtml = `<span class="type-chip type-special">${typeIcon} Anomalia Sombria</span>`;
      } else if (isTrial) {
        typeLabel = 'Prova de Elite';
        typeIcon = TRIAL_ICONS[trialType] || '🛡️';
        pillChipHtml = `<span class="type-chip type-special">${typeIcon} Prova de Elite</span>`;
      } else if (type) {
        typeLabel = cap(type);
        typeIcon = TYPE_ICONS[type] || '';
        pillChipHtml = `<span class="type-chip type-${type}">${typeIcon} ${typeLabel}</span>`;
      }

      const portraitSrc = selectedNode.avatarSrc || selectedNode.thumbnailSrc || '';
      const portraitHtml = portraitSrc ? `
        <div class="details-portrait-wrap">
          <img class="details-portrait-img"
               src="${this.assetPrefix}${portraitSrc}"
               alt="Retrato de ${trainerName}"
               decoding="async"
               onerror="this.style.display='none';">
        </div>
      ` : '';

      let teamPreviewHtml = '';
      if (Array.isArray(selectedNode.team) && selectedNode.team.length) {
        teamPreviewHtml = `
          <div class="details-team-preview">
            <p class="eyebrow">EQUIPE ADVERSÁRIA</p>
            <div class="details-team-grid">
              ${selectedNode.team.map(mon => `
                <div class="details-team-card">
                  <img src="${mon.sprite}" alt="${cap(mon.name)}" loading="lazy">
                  <strong>${cap(mon.name)}</strong>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      }

      let typeGuideHtml = '';
      if (isMaster && selectedNode.typeGuide) {
        const guide = selectedNode.typeGuide;
        const strongChips = (guide.offensiveStrengths || []).map(t => `<span class="type-chip type-${t}">${TYPE_ICONS[t] || ''} ${cap(t)}</span>`).join(' ') || '<em>Nenhum tipo</em>';
        const weakChips = (guide.defensiveWeaknesses || []).map(t => `<span class="type-chip type-${t}">${TYPE_ICONS[t] || ''} ${cap(t)}</span>`).join(' ') || '<em>Nenhuma fraqueza direta</em>';

        typeGuideHtml = `
          <div class="details-type-guide" aria-label="Guia do tipo ${typeLabel}">
            <h5><i class="fa-solid fa-shield-halved"></i> Guia Compacto: ${typeLabel}</h5>
            <div class="type-guide-compact-row">
              <span><strong>Forte contra:</strong></span>
              <div>${strongChips}</div>
            </div>
            <div class="type-guide-compact-row">
              <span><strong>Fraco contra:</strong></span>
              <div>${weakChips}</div>
            </div>
            <p class="details-type-disclaimer">Tipos secundários podem alterar essas relações.</p>
          </div>
        `;
      }

      let ctaText = 'DESAFIAR';
      let ctaClass = 'btn-challenge';
      let ctaIcon = 'fa-bolt';

      if (isDefeated) {
        ctaText = 'REVANCHE';
        ctaClass = 'btn-rematch';
        ctaIcon = 'fa-rotate-right';
      }
      if (selectedNode.challengeKind === 'SHADOW') {
        ctaText = 'ENFRENTAR O DESAFIO FINAL';
        ctaClass = 'btn-danger';
        ctaIcon = 'fa-skull';
      }
      if (!canChallenge) {
        ctaText = 'INDISPONÍVEL';
        ctaClass = 'btn-disabled';
        ctaIcon = 'fa-lock';
      }

      const cannotChallengeNotice = (!canChallenge && selectedNode.cannotChallengeReason)
        ? `<div class="details-locked-notice" role="note" style="margin-top:0.75rem;padding:0.6rem 0.8rem;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.3);border-radius:8px;color:#fca5a5;font-size:0.85rem;display:flex;align-items:center;gap:0.5rem;"><i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i> <span>${selectedNode.cannotChallengeReason}</span></div>`
        : '';

      const shouldAnimateOpen = this.transitionCause === 'DRAWER_OPEN' && !this._isReducedMotion();
      const drawerOpenClass = shouldAnimateOpen ? '' : 'is-open';
      const drawerAriaHidden = shouldAnimateOpen ? 'true' : 'false';

      return `
        <aside id="trainerDetailsDrawer"
               class="campaign-details-drawer ${drawerOpenClass}"
               role="dialog"
               aria-modal="true"
               aria-hidden="${drawerAriaHidden}"
               aria-labelledby="drawerTrainerTitle">
          <div class="details-drawer-handle" aria-hidden="true"></div>

          <div class="details-drawer-header">
            <h3 id="drawerTrainerTitle">${trainerName}</h3>
            <button type="button"
                    id="detailsCloseBtn"
                    class="details-close-btn"
                    aria-label="Fechar painel de detalhes">
              <i class="fa-solid fa-xmark" aria-hidden="true"></i>
            </button>
          </div>

          <div class="details-drawer-body">
            ${portraitHtml}

            <div class="details-trainer-heading">
              <p class="eyebrow">${trainerTitle}</p>
              <h4>${trainerName}</h4>
              <div class="details-pill-row">
                ${pillChipHtml}
                ${selectedNode.badgeName ? `<span class="campaign-map-stat-badge" style="padding:0.2rem 0.6rem;font-size:0.75rem;"><i class="fa-solid fa-award"></i> ${selectedNode.badgeName}</span>` : ''}
              </div>
            </div>

            <div class="details-meta-stats">
              <div class="details-meta-stat">
                <span>Dificuldade</span>
                <strong>${typeof selectedNode.difficulty === 'number' ? '★'.repeat(selectedNode.difficulty) : (selectedNode.difficultyLabel || 'EXTREMA')}</strong>
              </div>
              <div class="details-meta-stat">
                <span>Estado</span>
                <strong>${isDefeated ? 'Derrotado' : (canChallenge ? 'Disponível' : 'Bloqueado')}</strong>
              </div>
              ${selectedNode.attempts ? `
                <div class="details-meta-stat">
                  <span>Tentativas</span>
                  <strong>${selectedNode.attempts}</strong>
                </div>
              ` : ''}
              ${selectedNode.rewardPokemonId ? (() => {
                const recMon = resolveCatalogPokemon(selectedNode.rewardPokemonId);
                return `
                <div class="details-meta-stat">
                  <span>Recruta Obtido</span>
                  <strong class="details-recruit-pill">${recMon
                    ? `<img src="${recMon.sprite}" alt="" loading="lazy"> ${cap(recMon.name)}`
                    : `#${selectedNode.rewardPokemonId}`}</strong>
                </div>
              `;
              })() : ''}
            </div>

            ${cannotChallengeNotice}
            ${teamPreviewHtml}
            ${typeGuideHtml}
          </div>

          <div class="details-drawer-footer">
            <button type="button"
                    id="drawerActionBtn"
                    class="details-action-btn ${ctaClass}"
                    data-action-kind="${selectedNode.challengeKind}"
                    data-action-id="${selectedNode.challengeId}"
                    ${canChallenge ? '' : 'disabled aria-disabled="true"'}>
              <i class="fa-solid ${ctaIcon}"></i> ${ctaText}
            </button>
          </div>
        </aside>
      `;
    }

    _renderMobileNav(viewModel) {
      const activeTab = this.mobileNavTab || 'MAP';
      return `
        <nav class="campaign-mobile-nav" aria-label="Navegação da Campanha">
          <button type="button" class="campaign-mobile-nav-btn ${activeTab === 'MAP' ? 'is-active' : ''}" data-mobile-nav="MAP" aria-label="Mapa da Campanha">
            <i class="fa-solid fa-map-location-dot"></i>
            <span>MAPA</span>
          </button>
          <button type="button" class="campaign-mobile-nav-btn ${activeTab === 'TEAM' ? 'is-active' : ''}" data-mobile-nav="TEAM" aria-label="Equipe da Campanha">
            <i class="fa-solid fa-shield-halved"></i>
            <span>EQUIPE</span>
          </button>
          <button type="button" class="campaign-mobile-nav-btn ${activeTab === 'ROSTER' ? 'is-active' : ''}" data-mobile-nav="ROSTER" aria-label="Elenco Completo">
            <i class="fa-solid fa-box-archive"></i>
            <span>ELENCO</span>
          </button>
        </nav>
      `;
    }

    _renderMobileSheets(viewModel) {
      const activeTab = this.mobileNavTab;
      const isTeamOpen = activeTab === 'TEAM';
      const isRosterOpen = activeTab === 'ROSTER';
      const roster = this.manager ? this.manager.getRoster() : [];
      const C = window.PBACampaign;
      const byId = (id) => (CatalogModule && typeof CatalogModule.byId === 'function')
        ? CatalogModule.byId(id)
        : (C && typeof C.byId === 'function')
          ? C.byId(id)
          : (typeof require !== 'undefined' ? require('./campaign-catalog.js').byId(id) : null);
      const state = this.manager ? this.manager.getState() : {};
      const starters = Array.isArray(state.starterDraft) ? state.starterDraft.map(byId).filter(Boolean) : [];
      const displayTeam = starters.length ? starters : roster.slice(0, 6);

      return `
        <div id="mobileSheetBackdrop" class="campaign-mobile-sheet-backdrop ${(isTeamOpen || isRosterOpen) ? 'is-open' : ''}" aria-hidden="true"></div>

        <div id="mobileTeamSheet" class="campaign-mobile-sheet ${isTeamOpen ? 'is-open' : ''}" role="dialog" aria-modal="true" aria-label="Equipe da Campanha">
          <div class="campaign-mobile-sheet__header">
            <h3><i class="fa-solid fa-shield-halved"></i> Equipe da Campanha</h3>
            <button type="button" class="campaign-mobile-sheet__close" data-close-sheet="TEAM" aria-label="Fechar painel de equipe">×</button>
          </div>
          <p class="campaign-mobile-sheet__desc">Sua equipe inicial de ${displayTeam.length} Pokémon selecionada para a jornada.</p>
          <div class="campaign-mobile-sheet__team-grid">
            ${displayTeam.map(p => `
              <article class="mobile-sheet-mon-card">
                <img src="${p.sprite}" alt="${cap(p.name)}" loading="lazy">
                <div class="mobile-sheet-mon-info">
                  <strong>${cap(p.name)}</strong>
                  <span>${(p.types || []).map(t => `<i class="type-chip type-${t}">${t}</i>`).join('')}</span>
                  <small>${p.collectionOnly ? 'Somente coleção' : 'BST ' + (p.bst || p.baseStats?.total || '—')}</small>
                </div>
              </article>
            `).join('')}
          </div>
        </div>

        <div id="mobileRosterSheet" class="campaign-mobile-sheet ${isRosterOpen ? 'is-open' : ''}" role="dialog" aria-modal="true" aria-label="Elenco Completo de Pokémon">
          <div class="campaign-mobile-sheet__header">
            <h3><i class="fa-solid fa-box-archive"></i> Elenco (${roster.length} Pokémon)</h3>
            <button type="button" class="campaign-mobile-sheet__close" data-close-sheet="ROSTER" aria-label="Fechar painel de elenco">×</button>
          </div>
          <div class="campaign-mobile-sheet__search">
            <input type="text" id="mobileRosterFilter" placeholder="Buscar no elenco..." aria-label="Buscar Pokémon no elenco">
          </div>
          <div class="campaign-mobile-sheet__roster-grid" id="mobileRosterGrid">
            ${roster.map(p => `
              <article class="mobile-sheet-mon-card mobile-roster-item" data-name="${(p.name || '').toLowerCase()}">
                <img src="${p.sprite}" alt="${cap(p.name)}" loading="lazy">
                <div class="mobile-sheet-mon-info">
                  <strong>${cap(p.name)}</strong>
                  <span>${(p.types || []).map(t => `<i class="type-chip type-${t}">${t}</i>`).join('')}</span>
                  <small>BST ${p.bst || p.baseStats?.total || '—'}</small>
                </div>
              </article>
            `).join('')}
          </div>
        </div>
      `;
    }

    _attachEventListeners(viewModel, activeRegion) {
      if (typeof document === 'undefined') return;

      document.removeEventListener('keydown', this._handleKeyDown);
      document.addEventListener('keydown', this._handleKeyDown);

      const destination = this.container.querySelector('#campaignJourneyDestination');
      if (destination) {
        destination.onclick = () => {
          if (this._travel) return;
          const { journeyRegion, journeyNode } = destination.dataset;
          if (journeyRegion !== this.activeRegionId && !this._switchRegion(journeyRegion)) return;
          this.openNode(journeyNode, destination, 'journey');
        };
      }

      const mapBtn = this.container.querySelector('#viewModeMapBtn');
      const listBtn = this.container.querySelector('#viewModeListBtn');
      if (mapBtn) {
        mapBtn.onclick = () => {
          if (this._travel) return;
          if (this.viewMode !== 'MAP') {
            this._cancelDrawerOpening();
            this._cancelDrawerClosing();
            this.isDrawerOpen = false;
            this.selectedNodeId = null;
            this.viewMode = 'MAP';
            this._setStoredViewMode('MAP');
            this.transitionCause = 'VIEW_MODE_CHANGE';
            this.announce('Visualização alterada para Modo Mapa.');
            this.render();
          }
        };
      }
      if (listBtn) {
        listBtn.onclick = () => {
          if (this._travel) return;
          if (this.viewMode !== 'LIST') {
            this._cancelDrawerOpening();
            this._cancelDrawerClosing();
            this.isDrawerOpen = false;
            this.selectedNodeId = null;
            this.viewMode = 'LIST';
            this._setStoredViewMode('LIST');
            this.transitionCause = 'VIEW_MODE_CHANGE';
            this.announce('Visualização alterada para Modo Lista.');
            this.render();
          }
        };
      }

      // Single confirmation: delegate directly to this.onReset()
      const postgameButton=this.container.querySelector('#returnPostgameHub');
      if(postgameButton)postgameButton.onclick=()=>{if(!this._travel)this.onPostgame?.();};

      const audio = getGameAudio();
      const ctrl = getAudioCtrl();
      const ensureAudio = () => {
        if (!audio) return;
        Promise.resolve(audio.unlock(ctrl)).then(() => {
          if (audio.isMusicEnabled() && !audio.isMapMusicPlaying()) {
            audio.startMapMusic(this.activeRegionId, ctrl);
          }
        }).catch(() => {});
      };

      const badgeCaseBtn = this.container.querySelector('#btnOpenBadgeCase');
      if (badgeCaseBtn) {
        badgeCaseBtn.onclick = () => {
          if (this._travel) return;
          ensureAudio();
          audio?.play?.('click', ctrl);
          getGameUI()?.openBadgeCase?.(this.manager);
        };
      }

      const rosterBoxBtn = this.container.querySelector('#btnOpenRosterBox');
      if (rosterBoxBtn) {
        rosterBoxBtn.onclick = () => {
          if (this._travel) return;
          ensureAudio();
          audio?.play?.('click', ctrl);
          getGameUI()?.openRosterBox?.(this.manager);
        };
      }

      const audioBtn = this.container.querySelector('#btnCampaignAudio');
      if (audioBtn && audio) {
        audioBtn.onclick = () => {
          const next = !audio.isMusicEnabled();
          audio.setMusicEnabled(next);
          audioBtn.classList.toggle('is-muted', !next);
          audioBtn.setAttribute('aria-pressed', String(next));
          const icon = audioBtn.querySelector('i');
          if (icon) icon.className = `fa-solid ${next ? 'fa-volume-high' : 'fa-volume-xmark'}`;
          if (next) {
            Promise.resolve(audio.unlock(ctrl)).then(() => {
              audio.play('select', ctrl);
              audio.startMapMusic(this.activeRegionId, ctrl);
            }).catch(() => {});
          } else {
            audio.stopMapMusic();
          }
        };
      }

      const sysBtn = this.container.querySelector('#btnCampaignSystemMenu');
      const sysPopover = this.container.querySelector('#campaignSystemMenuPopover');
      if (sysBtn && sysPopover) {
        sysBtn.onclick = (e) => {
          e.stopPropagation();
          audio?.play?.('click', ctrl);
          const open = sysPopover.classList.toggle('is-open');
          sysBtn.setAttribute('aria-expanded', String(open));
        };
      }

      const sysExport = this.container.querySelector('#sysExportSave');
      if (sysExport) {
        sysExport.onclick = () => {
          sysPopover?.classList?.remove?.('is-open');
          document.getElementById('campaignSaveExport')?.click?.();
        };
      }

      const sysImport = this.container.querySelector('#sysImportSave');
      if (sysImport) {
        sysImport.onclick = () => {
          sysPopover?.classList?.remove?.('is-open');
          document.getElementById('campaignSaveImport')?.click?.();
        };
      }

      const resetBtn = this.container.querySelector('#campaignResetBtn');
      if (resetBtn) {
        resetBtn.onclick = () => {
          if (this._travel) return;
          sysPopover?.classList?.remove?.('is-open');
          this.onReset();
        };
      }

      const tabs = Array.from(this.container.querySelectorAll('.campaign-map-tab'));
      tabs.forEach((tab, index) => {
        tab.onclick = () => {
          if (this._travel) return;
          const regionId = tab.dataset.regionId;
          const targetRegion = viewModel.regions.find(region => region.id === regionId);
          const isLocked = !targetRegion || targetRegion.isLocked || tab.dataset.isLocked === 'true';

          if (isLocked) {
            this.announce(regionId==='region-postgame'?'Derrote o Shadow para acessar esta região.':`Região Final bloqueada. Requer 18 insígnias conquistadas (você possui ${viewModel.badgeCount}/18).`);
            return;
          }

          if (this.activeRegionId !== regionId) {
            const link = Catalog.regionTravelLinks?.[this.activeRegionId]?.[regionId];
            const exit = link && activeRegion.nodes.find(node => node.nodeId === link.exitNodeId && !node.isHidden);
            const entry = link && targetRegion.nodes.find(node => node.nodeId === link.entryNodeId && !node.isHidden);
            if (this.viewMode === 'MAP' && !this._isReducedMotion() && exit && entry) {
              const origin = this._getAvatarNode(activeRegion);
              const transfer = { destinationRegionId: regionId, entryNodeId: entry.nodeId };
              if (origin?.nodeId === exit.nodeId) {
                this._completeRegionTravel({ ...transfer, node: exit });
                return;
              }
              if (this._startTravel(exit, null, transfer)) return;
            }
            // List, reduced motion, or missing SVG geometry retain direct navigation.
            this._switchRegion(regionId);
          }
        };

        tab.onkeydown = e => {
          let targetIndex = -1;
          if (e.key === 'ArrowRight') {
            targetIndex = (index + 1) % tabs.length;
          } else if (e.key === 'ArrowLeft') {
            targetIndex = (index - 1 + tabs.length) % tabs.length;
          } else if (e.key === 'Home') {
            targetIndex = 0;
          } else if (e.key === 'End') {
            targetIndex = tabs.length - 1;
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            tab.click();
            return;
          }

          if (targetIndex >= 0) {
            e.preventDefault();
            tabs[targetIndex].focus();
          }
        };
      });

      // Pan, Zoom and Fullscreen events
      const zoomInBtn = this.container.querySelector('#btnMapZoomIn');
      const zoomOutBtn = this.container.querySelector('#btnMapZoomOut');
      const recenterBtn = this.container.querySelector('#btnMapRecenter');
      const fullscreenBtn = this.container.querySelector('#btnCampaignFullscreen');

      if (zoomInBtn) zoomInBtn.onclick = () => this.zoomIn();
      if (zoomOutBtn) zoomOutBtn.onclick = () => this.zoomOut();
      if (recenterBtn) recenterBtn.onclick = () => this.recenterMap();
      if (fullscreenBtn) {
        fullscreenBtn.onclick = () => {
          if (typeof window !== 'undefined' && window.PBACampaign?.CampaignFullscreen) {
            window.PBACampaign.CampaignFullscreen.toggle();
          }
        };
      }
      if (typeof window !== 'undefined' && window.PBACampaign?.CampaignFullscreen) {
        window.PBACampaign.CampaignFullscreen.syncUI();
      }

      // Drag / Pan on viewport
      const viewport = this.container.querySelector('.campaign-map-viewport');
      if (viewport) {
        let isDown = false;
        let startClientX = 0;
        let startClientY = 0;
        let initialPanX = 0;
        let initialPanY = 0;

        const onDown = (clientX, clientY) => {
          isDown = true;
          this.hasDragged = false;
          startClientX = clientX;
          startClientY = clientY;
          initialPanX = this.panX;
          initialPanY = this.panY;
        };

        const onMove = (clientX, clientY) => {
          if (!isDown) return;
          const dx = clientX - startClientX;
          const dy = clientY - startClientY;
          if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
            this.hasDragged = true;
            const clamped = this._clampPan(initialPanX + dx, initialPanY + dy);
            this.panX = clamped.x;
            this.panY = clamped.y;
            this._applyStageTransform();
          }
        };

        const onUp = () => {
          isDown = false;
          setTimeout(() => { this.hasDragged = false; }, 60);
        };

        viewport.onmousedown = (e) => {
          if (e.button !== 0) return;
          onDown(e.clientX, e.clientY);
        };
        viewport.onmousemove = (e) => onMove(e.clientX, e.clientY);
        viewport.onmouseup = onUp;
        viewport.onmouseleave = onUp;

        viewport.ontouchstart = (e) => {
          if (e.touches.length === 1) {
            onDown(e.touches[0].clientX, e.touches[0].clientY);
          }
        };
        viewport.ontouchmove = (e) => {
          if (e.touches.length === 1) {
            onMove(e.touches[0].clientX, e.touches[0].clientY);
          }
        };
        viewport.ontouchend = onUp;
        viewport.ontouchcancel = onUp;
      }

      this.container.querySelectorAll('.campaign-map-node').forEach(nodeBtn => {
        nodeBtn.onclick = () => {
          if (this.hasDragged) return;
          const nodeId = nodeBtn.dataset.nodeId;
          this.openNode(nodeId, nodeBtn, 'map-node');
        };
      });

      const wildConfig = Wild?.REGIONS?.[activeRegion.id];
      for (const point of wildConfig?.points || []) {
        const buttonId = point.id === wildConfig.defaultPointId ? 'wildEncounterZone' : `wildEncounterZone-${point.id}`;
        const wildZone = this.container.querySelector(`#${buttonId}`);
        if (!wildZone) continue;
        const explore = () => {
          if (this._travel || wildZone.disabled) return;
          const target = activeRegion.nodes.find(node => node.nodeId === point.zoneNodeId);
          if (!target) return;
          if (!this._startTravel(target, null, { wildEncounter: true, pointId: point.id })) {
            this._completeWildTravel({ node: target, pointId: point.id });
          }
        };
        wildZone.onclick = explore;
        const forest = point.id === 'r1-forest' && this.container.querySelector('#campaignJourneyForest');
        if (forest) forest.onclick = explore;
      }

      this.container.querySelectorAll('[data-node-open]').forEach(btn => {
        btn.onclick = () => {
          const nodeId = btn.dataset.nodeOpen;
          this.openNode(nodeId, btn, 'list-details');
        };
      });

      this.container.querySelectorAll('[data-node-challenge]').forEach(btn => {
        btn.onclick = () => {
          const nodeId = btn.dataset.nodeChallenge;
          const node = activeRegion.nodes.find(n => n.nodeId === nodeId);
          if (node && node.canChallenge) {
            this.lastFocusedNodeId = nodeId;
            this.lastFocusedAction = 'list-challenge';
            this.triggerChallenge(node);
          }
        };
      });

      const closeBtn = this.container.querySelector('#detailsCloseBtn');
      if (closeBtn) {
        closeBtn.onclick = () => this.closeDrawer();
      }

      const backdrop = this.container.querySelector('#detailsBackdrop');
      if (backdrop) {
        backdrop.onclick = () => this.closeDrawer();
      }

      const actionBtn = this.container.querySelector('#drawerActionBtn');
      if (actionBtn) {
        actionBtn.onclick = () => {
          if (viewModel.selectedNode && viewModel.selectedNode.canChallenge) {
            this.triggerChallenge(viewModel.selectedNode);
          }
        };
      }

      const currentVer = this._renderVersion;
      const wasRegionEntering = this.transitionCause === 'REGION_CHANGE' && !this._isReducedMotion();
      const wasSwitchingView = this.transitionCause === 'VIEW_MODE_CHANGE' && !this._isReducedMotion();
      const wasDrawerOpening = this.transitionCause === 'DRAWER_OPEN' && !this._isReducedMotion();

      if (wasRegionEntering) {
        this._safeTimeout(() => {
          if (this._renderVersion !== currentVer) return;
          const stage = this.container ? this.container.querySelector('.campaign-map-stage') : null;
          if (stage && stage.classList) stage.classList.remove('is-entering');
        }, 360);
      }

      if (wasSwitchingView) {
        this._safeTimeout(() => {
          if (this._renderVersion !== currentVer) return;
          const panel = this.container ? this.container.querySelector('.campaign-map-panel') : null;
          if (panel && panel.classList) panel.classList.remove('is-switching-view');
        }, 250);
      }

      if (wasDrawerOpening) {
        const openToken = ++this._drawerTransitionToken;
        this._drawerOpenRafId = this._safeRaf(() => {
          this._drawerOpenRafId = null;
          if (this._isDestroyed) return;
          if (this._renderVersion !== currentVer) return;
          if (this._drawerTransitionToken !== openToken) return;
          if (!this.isDrawerOpen) return;

          const drawer = this.container ? this.container.querySelector('#trainerDetailsDrawer') : null;
          const backdropEl = this.container ? this.container.querySelector('#detailsBackdrop') : null;
          if (drawer && drawer.classList) {
            drawer.classList.add('is-open');
            if (typeof drawer.setAttribute === 'function') {
              drawer.setAttribute('aria-hidden', 'false');
            }
          }
          if (backdropEl && backdropEl.classList) {
            backdropEl.classList.add('is-open');
          }
          const drawerClose = drawer ? drawer.querySelector('#detailsCloseBtn') : null;
          if (drawerClose && typeof drawerClose.focus === 'function') {
            drawerClose.focus();
          }
        });
      } else if (this.isDrawerOpen) {
        const drawer = this.container ? this.container.querySelector('#trainerDetailsDrawer') : null;
        const drawerClose = drawer ? drawer.querySelector('#detailsCloseBtn') : null;
        if (drawerClose && typeof drawerClose.focus === 'function') {
          if (this._isReducedMotion()) {
            drawerClose.focus();
          } else {
            this._safeTimeout(() => {
              if (this._isDestroyed || this._renderVersion !== currentVer || !this.isDrawerOpen) return;
              drawerClose.focus();
            }, 50);
          }
        }
      }

      // Mobile Navigation & Sheets Event Listeners
      this.container.querySelectorAll('[data-mobile-nav]').forEach(btn => {
        btn.onclick = () => {
          if (this._travel) return;
          const tab = btn.dataset.mobileNav;
          this.mobileNavTab = (this.mobileNavTab === tab && tab !== 'MAP') ? 'MAP' : tab;
          this.render();
        };
      });

      this.container.querySelectorAll('[data-close-sheet]').forEach(btn => {
        btn.onclick = () => {
          this.mobileNavTab = 'MAP';
          this.render();
        };
      });

      const sheetBackdrop = this.container.querySelector('#mobileSheetBackdrop');
      if (sheetBackdrop) {
        sheetBackdrop.onclick = () => {
          this.mobileNavTab = 'MAP';
          this.render();
        };
      }

      const rosterFilterInput = this.container.querySelector('#mobileRosterFilter');
      if (rosterFilterInput) {
        rosterFilterInput.oninput = (e) => {
          const q = (e.target.value || '').trim().toLowerCase();
          this.container.querySelectorAll('.mobile-roster-item').forEach(card => {
            const name = card.dataset.name || '';
            card.style.display = (!q || name.includes(q)) ? '' : 'none';
          });
        };
      }

      this._setupBackgroundImageFallback();

      // Clear transient cause after scheduling animations
      this.lastTransitionCause = this.transitionCause;
      this.transitionCause = 'NONE';
    }

    _setupBackgroundImageFallback() {
      if (!this.container) return;
      const bgImg = this.container.querySelector('.campaign-map-bg-image');
      if (!bgImg) return;

      const markLoaded = () => {
        if (bgImg.classList) {
          if (typeof bgImg.classList.remove === 'function') {
            bgImg.classList.remove('is-loading');
            bgImg.classList.remove('is-hidden');
          }
          if (typeof bgImg.classList.add === 'function') {
            bgImg.classList.add('is-loaded');
          }
        }
      };

      const markError = () => {
        if (bgImg.classList) {
          if (typeof bgImg.classList.remove === 'function') {
            bgImg.classList.remove('is-loading');
            bgImg.classList.remove('is-loaded');
          }
          if (typeof bgImg.classList.add === 'function') {
            bgImg.classList.add('is-hidden');
          }
        }
      };

      const isReduced = this._isReducedMotion();

      if (bgImg.complete) {
        if (typeof bgImg.naturalWidth === 'number' && bgImg.naturalWidth === 0) {
          markError();
        } else {
          markLoaded();
        }
        return;
      }

      if (isReduced) {
        markLoaded();
      } else {
        if (bgImg.classList && typeof bgImg.classList.add === 'function') {
          bgImg.classList.add('is-loading');
        }
      }

      if (typeof bgImg.addEventListener === 'function') {
        bgImg.addEventListener('load', markLoaded, { once: true });
        bgImg.addEventListener('error', markError, { once: true });
      }
    }

    openNode(nodeId, originElement, originAction = 'map-node') {
      if (this._isDestroyed || this._travel) return;
      this._cancelDrawerOpening();
      this._cancelDrawerClosing();

      const audio = getGameAudio();
      const ctrl = getAudioCtrl();
      if (audio) {
        Promise.resolve(audio.unlock(ctrl)).then(() => {
          audio.play('nodeOpen', ctrl);
          if (audio.isMusicEnabled() && !audio.isMapMusicPlaying()) {
            audio.startMapMusic(this.activeRegionId, ctrl);
          }
        }).catch(() => {});
      }

      const wasOpen = this.isDrawerOpen;
      this.selectedNodeId = nodeId;
      this.isDrawerOpen = true;
      this.lastFocusedNodeId = nodeId;
      this.lastFocusedAction = originAction;
      this.transitionCause = wasOpen ? 'NODE_SELECTION' : 'DRAWER_OPEN';
      this.render();
    }

    closeDrawer() {
      if (this._isDestroyed) return;

      // 1. Cancel pending opening RAF and invalidate opening tokens
      this._cancelDrawerOpening();

      if (!this.isDrawerOpen) {
        this._cancelDrawerClosing();
        return;
      }

      // 2. Cancel previous closing cycle if one was already in progress
      this._cancelDrawerClosing();

      const drawer = this.container ? this.container.querySelector('#trainerDetailsDrawer') : null;
      const backdrop = this.container ? this.container.querySelector('#detailsBackdrop') : null;

      const isVisuallyOpen = Boolean(drawer && drawer.classList && typeof drawer.classList.contains === 'function' && drawer.classList.contains('is-open'));

      if (this._isReducedMotion() || !drawer || !isVisuallyOpen) {
        if (drawer && drawer.classList) {
          drawer.classList.remove('is-open');
          if (typeof drawer.setAttribute === 'function') {
            drawer.setAttribute('aria-hidden', 'true');
          }
        }
        if (backdrop && backdrop.classList) {
          backdrop.classList.remove('is-open');
        }
        this.isDrawerOpen = false;
        this.selectedNodeId = null;
        this.transitionCause = 'DRAWER_CLOSE';
        this.render();
        this._restoreFocus();
        return;
      }

      if (drawer.classList) {
        drawer.classList.remove('is-open');
      }
      if (typeof drawer.setAttribute === 'function') {
        drawer.setAttribute('aria-hidden', 'true');
      }
      if (backdrop && backdrop.classList) {
        backdrop.classList.remove('is-open');
      }

      const closingToken = ++this._drawerClosingToken;
      const currentVer = this._renderVersion;

      let finished = false;
      const finishClose = () => {
        if (finished) return;
        finished = true;

        if (this._isDestroyed) {
          this._cancelDrawerClosing();
          return;
        }
        if (this._drawerClosingToken !== closingToken) {
          return;
        }

        this._cancelDrawerClosing();

        if (this._renderVersion !== currentVer) return;

        this.isDrawerOpen = false;
        this.selectedNodeId = null;
        this.transitionCause = 'DRAWER_CLOSE';
        this.render();
        this._restoreFocus();
      };

      const onTransitionEnd = (e) => {
        if (!e) {
          finishClose();
          return;
        }
        if (e.target === drawer) {
          if (!e.propertyName || e.propertyName === 'transform') {
            finishClose();
          }
        }
      };

      this._drawerCloseElement = drawer;
      this._drawerCloseHandler = onTransitionEnd;

      if (typeof drawer.addEventListener === 'function') {
        drawer.addEventListener('transitionend', onTransitionEnd);
      }

      this._drawerCloseFallbackTimer = this._safeTimeout(finishClose, 320);
    }

    _restoreFocus() {
      if (this._isDestroyed || this.isDrawerOpen) return;
      if (!this.lastFocusedNodeId || !this.container) return;
      let target = null;
      if (this.lastFocusedAction === 'journey') {
        target = this.container.querySelector('#campaignJourneyDestination');
      } else if (this.lastFocusedAction === 'list-details') {
        target = this.container.querySelector(`[data-node-open="${this.lastFocusedNodeId}"]`);
      } else if (this.lastFocusedAction === 'list-challenge') {
        target = this.container.querySelector(`[data-node-challenge="${this.lastFocusedNodeId}"]`);
      } else {
        target = this.container.querySelector(`#${this.lastFocusedNodeId}`);
      }

      if (target && typeof target.focus === 'function') {
        if (this._isReducedMotion()) {
          target.focus();
        } else {
          const currentVer = this._renderVersion;
          this._safeTimeout(() => {
            if (this._isDestroyed || this._renderVersion !== currentVer || this.isDrawerOpen) return;
            if (target && typeof target.focus === 'function') {
              target.focus();
            }
          }, 50);
        }
      }
    }

    _getAvatarNode(region) {
      if (!region) return null;
      const visible = node => !node.isHidden && node.state !== 'HIDDEN';
      const remembered = this.avatarNodeByRegion.get(region.id);
      const node = region.nodes.find(item => item.nodeId === remembered && visible(item))
        || region.nodes.find(visible);
      if (node) this.avatarNodeByRegion.set(region.id, node.nodeId);
      if (remembered && remembered !== node?.nodeId) this._persistAvatarProgress();
      return node || null;
    }

    _getAvatarCampaignId() {
      if (!this.manager || typeof this.manager.getState !== 'function') return null;
      if (typeof this.manager.isStarted === 'function' && !this.manager.isStarted()) return null;
      const startedAt = this.manager.getState()?.startedAt;
      return typeof startedAt === 'string' && startedAt.length > 0 ? startedAt : null;
    }

    _restoreAvatarProgress(hasExplicitRegion) {
      if (!this._avatarCampaignId || typeof localStorage === 'undefined') return;
      try {
        const raw = localStorage.getItem(AVATAR_PROGRESS_KEY);
        if (!raw) return;
        const saved = JSON.parse(raw);
        if (saved?.version !== 1 || saved.campaignId !== this._avatarCampaignId) {
          localStorage.removeItem(AVATAR_PROGRESS_KEY);
          return;
        }
        const regions = new Map((Catalog.regions || []).map(region => [region.id, region]));
        if (!hasExplicitRegion && regions.has(saved.activeRegionId)) this.activeRegionId = saved.activeRegionId;
        if (saved.positions && typeof saved.positions === 'object' && !Array.isArray(saved.positions)) {
          for (const [regionId, nodeId] of Object.entries(saved.positions)) {
            if (regions.get(regionId)?.nodes.some(node => node.nodeId === nodeId)) {
              this.avatarNodeByRegion.set(regionId, nodeId);
            }
          }
        }
      } catch (e) {
        // A malformed snapshot is disposable; storage access errors remain non-fatal.
        try { localStorage.removeItem(AVATAR_PROGRESS_KEY); } catch (ignore) { /* ignore */ }
      }
    }

    _persistAvatarProgress() {
      const campaignId = this._getAvatarCampaignId();
      if (!campaignId || typeof localStorage === 'undefined') return;
      if (campaignId !== this._avatarCampaignId) {
        if (this._avatarCampaignId) this.avatarNodeByRegion.clear();
        this._avatarCampaignId = campaignId;
      }
      const positions = {};
      for (const region of Catalog.regions || []) {
        const nodeId = this.avatarNodeByRegion.get(region.id);
        if (region.nodes.some(node => node.nodeId === nodeId)) positions[region.id] = nodeId;
      }
      try {
        localStorage.setItem(AVATAR_PROGRESS_KEY, JSON.stringify({
          version: 1, campaignId, activeRegionId: this.activeRegionId, positions
        }));
      } catch (e) { /* Storage can be disabled without affecting gameplay. */ }
    }

    _clearAvatarProgress() {
      this.avatarNodeByRegion.clear();
      this._avatarCampaignId = null;
      this.activeRegionId = 'region-1';
      if (typeof localStorage !== 'undefined') {
        try { localStorage.removeItem(AVATAR_PROGRESS_KEY); } catch (e) { /* ignore */ }
      }
    }

    _cancelTravel() {
      if (this._travelRafId !== null) this._clearRaf(this._travelRafId);
      this._travelRafId = null;
      this._travel = null;
    }

    _switchRegion(regionId, entryNodeId = null) {
      const region = Catalog.getRegionById?.(regionId);
      if (!region) return false;
      const requiredBadges = region.unlockCondition?.count || region.unlockCondition?.badgesRequired || 18;
      if (['BADGE_COUNT', 'BADGES_COUNT'].includes(region.unlockCondition?.kind)
        && (this.manager?.getBadgeCount?.() || 0) < requiredBadges) return false;
      this._cancelDrawerOpening();
      this._cancelDrawerClosing();
      if (entryNodeId && region.nodes.some(node => node.nodeId === entryNodeId)) {
        this.avatarNodeByRegion.set(regionId, entryNodeId);
      }
      this.activeRegionId = regionId;
      this.selectedNodeId = null;
      this.isDrawerOpen = false;
      this.transitionCause = 'REGION_CHANGE';
      this.announce(`Região selecionada: ${region.name}`);
      this.render();
      this._persistAvatarProgress();
      const audio = getGameAudio();
      const ctrl = getAudioCtrl();
      if (audio) {
        audio.play?.('regionChange', ctrl);
        if (audio.isMusicEnabled() && audio.isMapMusicPlaying()) {
          audio.startMapMusic(regionId, ctrl);
        }
      }
      getGameUI()?.checkRegionMilestone?.(this.manager, regionId);
      const currentVer = this._renderVersion;
      const focusTab = () => {
        if (this._isDestroyed || this._renderVersion !== currentVer) return;
        const tab = this.container?.querySelector(`#tab-${regionId}`);
        if (tab && typeof tab.focus === 'function') tab.focus();
      };
      if (this._isReducedMotion()) focusTab();
      else this._safeTimeout(focusTab, 50);
      return true;
    }

    _completeRegionTravel(travel) {
      if (this._isDestroyed || !travel || !this._activeRegion) return;
      this._cancelDrawerOpening();
      this._cancelDrawerClosing();
      this.isDrawerOpen = false;
      this.selectedNodeId = null;
      if (travel.node?.nodeId) {
        this.avatarNodeByRegion.set(this._activeRegion.id, travel.node.nodeId);
        this._persistAvatarProgress();
      }
      const stage = this.container?.querySelector('.campaign-map-stage');
      if (this._isReducedMotion() || !stage?.classList?.add) {
        this._switchRegion(travel.destinationRegionId, travel.entryNodeId);
        return;
      }
      const fade = { kind: 'REGION_FADE', renderVersion: this._renderVersion };
      this._travel = fade;
      stage.classList.add('is-leaving');
      this._safeTimeout(() => {
        if (this._travel !== fade) return;
        this._cancelTravel();
        this._switchRegion(travel.destinationRegionId, travel.entryNodeId);
      }, 220);
    }

    _completeWildTravel(travel) {
      const regionId = this._activeRegion?.id;
      const pointId = travel.pointId || Wild?.defaultPointId?.(regionId);
      if (this._isDestroyed || !Wild?.isPointId?.(regionId, pointId)) return;
      this.avatarNodeByRegion.set(regionId, travel.node.nodeId);
      this._persistAvatarProgress();
      this._cancelDrawerOpening();
      this._cancelDrawerClosing();
      this.isDrawerOpen = false;
      this.selectedNodeId = null;
      this.transitionCause = 'NONE';
      this.render();
      this.onWildEncounter(regionId, pointId);
    }

    _orientAvatar(travel, dx, dy) {
      const classes = travel.avatar?.classList;
      if (!classes || typeof classes.toggle !== 'function' || Math.hypot(dx, dy) < 0.1) return;
      const direction = Math.abs(dx) >= Math.abs(dy) ? 'horizontal' : (dy < 0 ? 'up' : 'down');
      travel.direction = direction;
      classes.toggle('is-direction-horizontal', direction === 'horizontal');
      classes.toggle('is-direction-up', direction === 'up');
      classes.toggle('is-direction-down', direction === 'down');
      classes.toggle('is-facing-left', direction === 'horizontal' && dx < 0);
    }

    _paintTravelPoint(travel, point) {
      const avatar = travel.avatar;
      if (!avatar || !point) return;
      avatar.style.left = `${point.x / 10}%`;
      avatar.style.top = `${point.y / 5.625}%`;
      if (travel.lastPoint) this._orientAvatar(travel, point.x - travel.lastPoint.x, point.y - travel.lastPoint.y);
      travel.lastPoint = point;
    }

    _stepTravel(timestamp) {
      const travel = this._travel;
      if (!travel || this._isDestroyed || travel.renderVersion !== this._renderVersion) return;
      if (travel.startedAt === null) travel.startedAt = timestamp;
      const progress = Math.min(1, Math.max(0, (timestamp - travel.startedAt) / travel.duration));
      let remaining = progress * travel.totalLength;
      let point = null;
      for (const segment of travel.segments) {
        if (remaining <= segment.length) {
          point = segment.path.getPointAtLength(segment.reversed ? segment.length - remaining : remaining);
          break;
        }
        remaining -= segment.length;
      }
      if (!point) {
        const last = travel.segments[travel.segments.length - 1];
        point = last.path.getPointAtLength(last.reversed ? 0 : last.length);
      }
      this._paintTravelPoint(travel, point);
      if (travel.avatar.classList && typeof travel.avatar.classList.toggle === 'function') {
        // A pose changes per distance traveled, so feet keep pace even on longer routes.
        const stepB = Math.floor(progress * travel.totalLength / 48) % 2 === 1;
        if (travel.lastStepB !== stepB) {
          travel.lastStepB = stepB;
          getGameAudio()?.play?.('step', getAudioCtrl());
        }
        travel.avatar.classList.toggle('is-step-b', stepB);
      }
      if (progress >= 1) {
        this._finishTravel();
      } else {
        this._travelRafId = this._safeRaf(nextTimestamp => this._stepTravel(nextTimestamp));
      }
    }

    _finishTravel() {
      const travel = this._travel;
      if (!travel || travel.kind === 'REGION_FADE') return;
      this._cancelTravel();
      if (travel.kind === 'REGION') this._completeRegionTravel(travel);
      else if (travel.kind === 'WILD') this._completeWildTravel(travel);
      else this._completeChallenge(travel.payload, travel.node);
    }

    _startTravel(node, payload, regionTransfer = null) {
      if (this.viewMode !== 'MAP' || this._isReducedMotion() || !this.container || !this._activeRegion
        || typeof Model.findTravelPath !== 'function'
        || !this.container.querySelector('.campaign-map-stage')) return false;
      const origin = this._getAvatarNode(this._activeRegion);
      if (!origin || origin.nodeId === node.nodeId) return false;
      const path = Model.findTravelPath(this._activeRegion, origin.nodeId, node.nodeId);
      if (!path || !path.length) return false;

      this._cancelDrawerOpening();
      this._cancelDrawerClosing();
      this.isDrawerOpen = false;
      this.selectedNodeId = null;
      this.transitionCause = 'NONE';
      this._travel = {
        kind: regionTransfer?.wildEncounter ? 'WILD' : regionTransfer ? 'REGION' : 'CHALLENGE',
        payload, node, regionId: this._activeRegion.id, renderVersion: 0,
        ...regionTransfer
      };
      this.render();

      const avatar = this.container.querySelector('#campaignPlayerAvatar');
      const skip = this.container.querySelector('#skipMapTravel');
      const segments = path.map(edge => {
        const svgPath = this.container.querySelector(`#${edge.routeId}`);
        if (!svgPath || typeof svgPath.getTotalLength !== 'function' || typeof svgPath.getPointAtLength !== 'function') return null;
        const length = svgPath.getTotalLength();
        return Number.isFinite(length) && length > 0 ? { path: svgPath, length, reversed: edge.reversed } : null;
      });
      if (!avatar || !skip || segments.some(segment => !segment)) {
        this._cancelTravel();
        return false;
      }

      const totalLength = segments.reduce((sum, segment) => sum + segment.length, 0);
      const travel = this._travel;
      Object.assign(travel, {
        avatar, segments, totalLength, startedAt: null,
        duration: Math.max(650, Math.min(2600, totalLength / 330 * 1000)),
        renderVersion: this._renderVersion,
        lastPoint: null
      });
      const first = segments[0];
      const startLength = first.reversed ? first.length : 0;
      const leadLength = first.reversed ? Math.max(0, first.length - 8) : Math.min(first.length, 8);
      const startPoint = first.path.getPointAtLength(startLength);
      const leadPoint = first.path.getPointAtLength(leadLength);
      this._paintTravelPoint(travel, startPoint);
      this._orientAvatar(travel, leadPoint.x - startPoint.x, leadPoint.y - startPoint.y);
      skip.onclick = () => this._finishTravel();
      if (typeof skip.focus === 'function') skip.focus();
      this.announce(regionTransfer
        ? (regionTransfer.wildEncounter
          ? 'Caminhando até a área de exploração. Use Pular caminhada para avançar imediatamente.'
          : 'Caminhando até a saída da região. Use Pular caminhada para avançar imediatamente.')
        : 'Caminhando até o desafio. Use Pular caminhada para avançar imediatamente.');
      this._travelRafId = this._safeRaf(timestamp => this._stepTravel(timestamp));
      return true;
    }

    _completeChallenge(payload, node) {
      if (this._activeRegion && node?.nodeId) {
        this.avatarNodeByRegion.set(this._activeRegion.id, node.nodeId);
        this._persistAvatarProgress();
      }
      this.isDrawerOpen = false;
      this.selectedNodeId = null;
      this.destroy();
      this.onChallenge(payload);
    }

    triggerChallenge(node) {
      if (this._travel) return false;
      if (!node || node.canChallenge === false) {
        if (node && node.cannotChallengeReason) {
          this.announce(node.cannotChallengeReason);
        }
        return false;
      }

      // Resolver payload sem efeitos colaterais
      let payload = null;
      const trialKey = getTrialKey(node);

      if(['LEAGUE','TOWER'].includes(node.challengeKind)){payload={kind:node.challengeKind,id:null};}
      else if (node.challengeKind === 'MASTER') {
        if (typeof node.challengeId === 'string' && node.challengeId.trim().length > 0) {
          payload = { kind: 'MASTER', id: node.challengeId.trim() };
        }
      } else if (node.challengeKind === 'SUPER') {
        payload = { kind: 'SUPER', id: null };
      } else if (node.challengeKind === 'SHADOW') {
        payload = { kind: 'SHADOW', id: null };
      } else if (trialKey || isTrialKind(node.challengeKind)) {
        const kind = trialKey || node.challengeKind;
        const validTrials = ['LEGENDARY_TRIAL', 'MYTHICAL_TRIAL', 'TITANS_TRIAL', 'CELESTIAL_TRIAL', 'MEWTWO_TRIAL','ZYGARDE_TRIAL','KYUREM_TRIAL','NECROZMA_TRIAL','CREATION_TRIAL'];
        if (validTrials.includes(kind)) {
          payload = { kind, id: null };
        }
      }

      // Se a ação não for reconhecida ou for inválida, aborta sem desmontar o mapa
      if (!payload) {
        return false;
      }

      // In map mode, walk along existing SVG routes before team selection.
      // List mode, reduced motion and unavailable SVG geometry keep the direct flow.
      if (this._startTravel(node, payload)) return true;
      this._completeChallenge(payload, node);
      return true;
    }
  }

  const api = { CampaignMapView };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (typeof window !== 'undefined') {
    window.PBACampaign = window.PBACampaign || {};
    Object.assign(window.PBACampaign, api);
    window.PBACampaign.CampaignMapView = CampaignMapView;
  }
})();
