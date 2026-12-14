/* Diegetic RPG overlays for Campaign Mode: confirm/alert dialogs, Badge Case, Roster Box, and region milestones. */
(function () {
  'use strict';

  const MILESTONE_KEY = 'campaign_region_milestones_v1';

  const TYPE_ICONS = Object.freeze({
    normal: '⚪', fire: '🔥', water: '💧', electric: '⚡', grass: '🌿',
    ice: '❄️', fighting: '🥊', poison: '☠️', ground: '🏜️', flying: '🌪️',
    psychic: '🔮', bug: '🪲', rock: '🪨', ghost: '👻', dragon: '🐉',
    dark: '🌑', steel: '⚙️', fairy: '✨'
  });

  const REGION_BADGE_GROUPS = Object.freeze([
    {
      id: 'region-1',
      name: 'Planícies & Costas',
      shortName: 'Região 1',
      masters: ['master-normal', 'master-grass', 'master-bug', 'master-water', 'master-electric', 'master-flying']
    },
    {
      id: 'region-2',
      name: 'Fendas & Picos',
      shortName: 'Região 2',
      masters: ['master-fighting', 'master-ground', 'master-poison', 'master-rock', 'master-fire', 'master-ice']
    },
    {
      id: 'region-3',
      name: 'Domínios Arcanos',
      shortName: 'Região 3',
      masters: ['master-fairy', 'master-psychic', 'master-dark', 'master-ghost', 'master-steel', 'master-dragon']
    }
  ]);

  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);

  const cap = value => String(value || '').replace(/-/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase());

  function getCatalog() {
    if (typeof module !== 'undefined' && module.exports) {
      try { return require('./campaign-catalog.js'); } catch { return {}; }
    }
    return (typeof window !== 'undefined' && window.PBACampaign) || {};
  }

  function getGameAudio() {
    if (typeof window !== 'undefined' && window.PBACampaign?.CampaignGameAudio) {
      return window.PBACampaign.CampaignGameAudio;
    }
    return null;
  }

  function canRenderDomModal() {
    return typeof document !== 'undefined'
      && typeof document.createElement === 'function'
      && typeof document.body?.appendChild === 'function';
  }

  function confirmDialog({
    title = 'Confirmar ação',
    message = '',
    confirmLabel = 'Confirmar',
    cancelLabel = 'Cancelar',
    danger = false,
    onConfirm = null,
    onCancel = null
  } = {}) {
    if (!canRenderDomModal()) {
      const accepted = typeof confirm === 'function' ? Boolean(confirm(message || title)) : true;
      if (accepted) onConfirm?.();
      else onCancel?.();
      return Promise.resolve(accepted);
    }

    const existing = document.getElementById('campaignConfirmDialog');
    if (existing) existing.remove();

    getGameAudio()?.play?.('click');
    const previousFocus = document.activeElement;

    return new Promise(resolve => {
      const backdrop = document.createElement('div');
      backdrop.id = 'campaignConfirmDialog';
      backdrop.className = 'campaign-rpg-modal-backdrop';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.setAttribute('aria-labelledby', 'campaignConfirmTitle');

      backdrop.innerHTML = `
        <div class="campaign-rpg-dialog ${danger ? 'is-danger' : ''}">
          <div class="campaign-rpg-dialog__header">
            <span class="campaign-rpg-dialog__crest" aria-hidden="true">
              <i class="fa-solid ${danger ? 'fa-triangle-exclamation' : 'fa-shield-halved'}"></i>
            </span>
            <h3 id="campaignConfirmTitle">${esc(title)}</h3>
          </div>
          <p class="campaign-rpg-dialog__body">${esc(message)}</p>
          <div class="campaign-rpg-dialog__actions">
            <button type="button" id="campaignConfirmCancel" class="campaign-secondary">${esc(cancelLabel)}</button>
            <button type="button" id="campaignConfirmAccept" class="${danger ? 'campaign-danger' : 'campaign-primary'}">${esc(confirmLabel)}</button>
          </div>
        </div>
      `;

      let settled = false;
      const cleanup = (accepted) => {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKeyDown);
        backdrop.remove();
        if (previousFocus?.isConnected && typeof previousFocus.focus === 'function') {
          previousFocus.focus();
        }
        getGameAudio()?.play?.(accepted ? 'select' : 'cancel');
        if (accepted) onConfirm?.();
        else onCancel?.();
        resolve(accepted);
      };

      const onKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          cleanup(false);
        } else if (event.key === 'Enter' && document.activeElement === backdrop.querySelector('#campaignConfirmCancel')) {
          event.preventDefault();
          cleanup(false);
        } else if (event.key === 'Enter' && backdrop.contains(document.activeElement)) {
          event.preventDefault();
          cleanup(true);
        }
      };

      backdrop.onclick = (event) => {
        if (event.target === backdrop) cleanup(false);
      };
      backdrop.querySelector('#campaignConfirmCancel').onclick = () => cleanup(false);
      backdrop.querySelector('#campaignConfirmAccept').onclick = () => cleanup(true);
      document.addEventListener('keydown', onKeyDown);
      document.body.appendChild(backdrop);
      backdrop.querySelector(danger ? '#campaignConfirmCancel' : '#campaignConfirmAccept')?.focus?.();
    });
  }

  function alertDialog({
    title = 'Aviso',
    message = '',
    buttonLabel = 'Entendi'
  } = {}) {
    if (!canRenderDomModal()) {
      if (typeof alert === 'function') alert(message || title);
      return Promise.resolve();
    }

    const existing = document.getElementById('campaignConfirmDialog');
    if (existing) existing.remove();

    const previousFocus = document.activeElement;
    return new Promise(resolve => {
      const backdrop = document.createElement('div');
      backdrop.id = 'campaignConfirmDialog';
      backdrop.className = 'campaign-rpg-modal-backdrop';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.setAttribute('aria-labelledby', 'campaignConfirmTitle');

      backdrop.innerHTML = `
        <div class="campaign-rpg-dialog">
          <div class="campaign-rpg-dialog__header">
            <span class="campaign-rpg-dialog__crest" aria-hidden="true">
              <i class="fa-solid fa-circle-info"></i>
            </span>
            <h3 id="campaignConfirmTitle">${esc(title)}</h3>
          </div>
          <p class="campaign-rpg-dialog__body">${esc(message)}</p>
          <div class="campaign-rpg-dialog__actions">
            <button type="button" id="campaignConfirmAccept" class="campaign-primary">${esc(buttonLabel)}</button>
          </div>
        </div>
      `;

      const close = () => {
        document.removeEventListener('keydown', onKeyDown);
        backdrop.remove();
        if (previousFocus?.isConnected && typeof previousFocus.focus === 'function') {
          previousFocus.focus();
        }
        getGameAudio()?.play?.('click');
        resolve();
      };
      const onKeyDown = (event) => {
        if (event.key === 'Escape' || event.key === 'Enter') {
          event.preventDefault();
          close();
        }
      };

      backdrop.onclick = (event) => {
        if (event.target === backdrop) close();
      };
      backdrop.querySelector('#campaignConfirmAccept').onclick = close;
      document.addEventListener('keydown', onKeyDown);
      document.body.appendChild(backdrop);
      backdrop.querySelector('#campaignConfirmAccept')?.focus?.();
    });
  }

  function renderBadgeCaseMarkup(manager) {
    const Catalog = getCatalog();
    const state = manager?.getState?.() || {};
    const masters = Catalog.MASTERS || [];
    const masterById = Object.fromEntries(masters.map(m => [m.challengeId, m]));
    const challenges = state.challenges || {};
    const earnedCount = masters.filter(m => challenges[m.challengeId]?.badgeEarned).length;

    const groupsHtml = REGION_BADGE_GROUPS.map(group => {
      const slots = group.masters.map(id => masterById[id]).filter(Boolean);
      const groupEarned = slots.filter(m => challenges[m.challengeId]?.badgeEarned).length;
      const isGroupComplete = groupEarned === slots.length && slots.length > 0;
      const cardsHtml = slots.map(master => {
        const rec = challenges[master.challengeId] || {};
        const earned = Boolean(rec.badgeEarned);
        const recruit = rec.rewardPokemonId ? Catalog.byId?.(rec.rewardPokemonId) : null;
        const icon = TYPE_ICONS[master.type] || '🏅';
        return `
          <article class="badge-case-slot ${earned ? 'is-earned' : 'is-locked'} type-${esc(master.type)}">
            <div class="badge-case-medallion" aria-hidden="true">
              <span class="badge-case-medallion__icon">${icon}</span>
            </div>
            <div class="badge-case-slot__info">
              <strong>${esc(master.badgeName)}</strong>
              <small>${esc(master.trainerName)} · ${esc(cap(master.type))}</small>
              ${earned && recruit ? `
                <span class="badge-case-recruit">
                  <img src="${esc(recruit.sprite)}" alt="" width="24" height="24" loading="lazy">
                  <span>${esc(cap(recruit.name))}</span>
                </span>
              ` : `<span class="badge-case-status">${earned ? 'Conquistada' : 'Bloqueada'}</span>`}
            </div>
          </article>
        `;
      }).join('');

      return `
        <section class="badge-case-region ${isGroupComplete ? 'is-complete' : ''}">
          <header class="badge-case-region__head">
            <div>
              <span class="badge-case-region__eyebrow">${esc(group.shortName)}</span>
              <h4>${esc(group.name)}</h4>
            </div>
            <span class="badge-case-region__count">${groupEarned}/${slots.length}${isGroupComplete ? ' · ★ Completa' : ''}</span>
          </header>
          <div class="badge-case-grid">${cardsHtml}</div>
        </section>
      `;
    }).join('');

    const pct = Math.round((earnedCount / 18) * 100);
    return `
      <div class="campaign-rpg-panel campaign-badge-case" role="document">
        <header class="campaign-rpg-panel__header">
          <div>
            <p class="eyebrow">CIRCUITO DOS MESTRES</p>
            <h3 id="badgeCaseTitle">Estojo de Insígnias (${earnedCount}/18)</h3>
          </div>
          <button type="button" id="closeBadgeCaseModal" class="campaign-rpg-panel__close" aria-label="Fechar estojo de insígnias">
            <i class="fa-solid fa-xmark" aria-hidden="true"></i>
          </button>
        </header>
        <div class="badge-case-progress" aria-label="Progresso de insígnias: ${earnedCount} de 18">
          <div class="badge-case-progress__bar"><span style="width: ${pct}%"></span></div>
          <small>${earnedCount === 18 ? 'Todas as 18 Insígnias conquistadas!' : `Faltam ${18 - earnedCount} insígnias para liberar o Pináculo.`}</small>
        </div>
        <div class="badge-case-regions">${groupsHtml}</div>
      </div>
    `;
  }

  function openBadgeCase(manager) {
    if (!canRenderDomModal()) return null;
    const existing = document.getElementById('campaignBadgeCaseModal');
    if (existing) existing.remove();

    const previousFocus = document.activeElement;
    const backdrop = document.createElement('div');
    backdrop.id = 'campaignBadgeCaseModal';
    backdrop.className = 'campaign-rpg-modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'badgeCaseTitle');
    backdrop.innerHTML = renderBadgeCaseMarkup(manager);

    const close = () => {
      document.removeEventListener('keydown', onKeyDown);
      backdrop.remove();
      getGameAudio()?.play?.('cancel');
      if (previousFocus?.isConnected && typeof previousFocus.focus === 'function') {
        previousFocus.focus();
      }
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };

    backdrop.onclick = (event) => {
      if (event.target === backdrop) close();
    };
    backdrop.querySelector('#closeBadgeCaseModal').onclick = close;
    document.addEventListener('keydown', onKeyDown);
    document.body.appendChild(backdrop);
    backdrop.querySelector('#closeBadgeCaseModal')?.focus?.();
    return backdrop;
  }

  function getRosterOriginBuckets(manager) {
    const state = manager?.getState?.() || {};
    const starters = new Set(state.startingRosterIds || []);
    const masterRewards = new Set(Object.values(state.challenges || {}).map(c => c.rewardPokemonId).filter(Boolean));
    const wildCaptured = new Set(state.wild?.capturedIds || []);
    const trialRewards = new Set([
      ...Object.values(state.endgameTrials || {}).map(t => t.rewardPokemonId).filter(Boolean),
      ...(state.legacyTrialRewardIds || []),
      state.superTrainer?.rewardPokemonId
    ].filter(Boolean));

    return { starters, masterRewards, wildCaptured, trialRewards };
  }

  function renderRosterBoxMarkup(manager, { filter = 'all', query = '' } = {}) {
    const roster = manager?.getRoster?.() || [];
    const buckets = getRosterOriginBuckets(manager);
    const q = String(query || '').trim().toLowerCase();

    const matchesFilter = (mon) => {
      if (filter === 'starter') return buckets.starters.has(mon.id);
      if (filter === 'master') return buckets.masterRewards.has(mon.id);
      if (filter === 'wild') return buckets.wildCaptured.has(mon.id);
      if (filter === 'trial') return buckets.trialRewards.has(mon.id);
      return true;
    };

    const filtered = roster.filter(mon => {
      if (!matchesFilter(mon)) return false;
      if (!q) return true;
      return String(mon.name || '').toLowerCase().includes(q)
        || String(mon.id) === q
        || (mon.types || []).some(t => t.toLowerCase().includes(q));
    });

    const cardsHtml = filtered.map(mon => {
      const pref = manager?.getBattlePreference?.(mon.id) || {};
      const customMoves = manager?.getEffectiveMoveIds?.(mon.id);
      const isCustomMoves = Boolean(manager?.getState?.()?.movePreferences?.[mon.id]);
      const originLabel = buckets.starters.has(mon.id) ? 'Inicial'
        : buckets.masterRewards.has(mon.id) ? 'Mestre'
        : buckets.wildCaptured.has(mon.id) ? 'Selvagem'
        : buckets.trialRewards.has(mon.id) ? 'Prova / Elite'
        : 'Elenco';

      return `
        <article class="roster-box-card ${mon.collectionOnly ? 'is-collection' : ''}" data-roster-id="${mon.id}">
          <div class="roster-box-card__top">
            <span class="roster-box-card__origin">${originLabel}</span>
            <span class="roster-box-card__bst">BST ${mon.bst || '—'}</span>
          </div>
          <div class="roster-box-card__main">
            <img src="${esc(mon.sprite)}" alt="${esc(cap(mon.name))}" width="64" height="64" loading="lazy">
            <div class="roster-box-card__identity">
              <strong>${esc(cap(mon.name))}</strong>
              <div class="roster-box-card__types">
                ${(mon.types || []).map(t => `<span class="type-chip type-${esc(t)}">${esc(cap(t))}</span>`).join('')}
              </div>
            </div>
          </div>
          <div class="roster-box-card__loadout">
            <span><i class="fa-solid fa-briefcase" aria-hidden="true"></i> ${pref.item ? esc(cap(pref.item)) : 'Sem item'}</span>
            ${pref.ability ? `<span><i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i> ${esc(cap(pref.ability))}</span>` : ''}
            ${isCustomMoves ? `<span class="is-custom"><i class="fa-solid fa-bolt" aria-hidden="true"></i> Golpes personalizados (${customMoves?.length || 4})</span>` : ''}
          </div>
          ${mon.collectionOnly
            ? `<span class="roster-box-card__collection-tag">Somente coleção</span>`
            : `<button type="button" class="campaign-secondary roster-box-card__prep-btn" data-roster-prepare="${mon.id}">
                 <i class="fa-solid fa-sliders" aria-hidden="true"></i> Preparar
               </button>`}
        </article>
      `;
    }).join('') || `<p class="roster-box-empty">Nenhum Pokémon encontrado neste filtro.</p>`;

    return `
      <div class="campaign-rpg-panel campaign-roster-box" role="document">
        <header class="campaign-rpg-panel__header">
          <div>
            <p class="eyebrow">BOX DE TREINADOR</p>
            <h3 id="rosterBoxTitle">Meu Elenco (${roster.length} Pokémon)</h3>
          </div>
          <button type="button" id="closeRosterBoxModal" class="campaign-rpg-panel__close" aria-label="Fechar elenco">
            <i class="fa-solid fa-xmark" aria-hidden="true"></i>
          </button>
        </header>
        <div class="roster-box-toolbar">
          <div class="roster-box-tabs" role="tablist" aria-label="Filtrar origem do elenco">
            ${[
              ['all', `Todos (${roster.length})`],
              ['starter', 'Iniciais'],
              ['master', 'Mestres'],
              ['wild', 'Selvagens'],
              ['trial', 'Provas']
            ].map(([key, label]) => `
              <button type="button" role="tab" class="roster-box-tab ${filter === key ? 'is-active' : ''}" data-roster-filter="${key}" aria-selected="${filter === key}">${label}</button>
            `).join('')}
          </div>
          <input type="search" id="rosterBoxSearch" class="roster-box-search" value="${esc(query)}" placeholder="Buscar nome ou tipo..." aria-label="Buscar Pokémon no elenco">
        </div>
        <div class="roster-box-grid">${cardsHtml}</div>
      </div>
    `;
  }

  function openRosterBox(manager, { onPrepare } = {}) {
    if (!canRenderDomModal()) return null;
    const existing = document.getElementById('campaignRosterBoxModal');
    if (existing) existing.remove();

    const previousFocus = document.activeElement;
    let activeFilter = 'all';
    let searchQuery = '';

    const backdrop = document.createElement('div');
    backdrop.id = 'campaignRosterBoxModal';
    backdrop.className = 'campaign-rpg-modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'rosterBoxTitle');

    const close = () => {
      document.removeEventListener('keydown', onKeyDown);
      backdrop.remove();
      getGameAudio()?.play?.('cancel');
      if (previousFocus?.isConnected && typeof previousFocus.focus === 'function') {
        previousFocus.focus();
      }
    };

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };

    const paint = (refocusSearch = false) => {
      backdrop.innerHTML = renderRosterBoxMarkup(manager, { filter: activeFilter, query: searchQuery });
      backdrop.querySelector('#closeRosterBoxModal').onclick = close;
      backdrop.querySelectorAll('[data-roster-filter]').forEach(btn => {
        btn.onclick = () => {
          activeFilter = btn.dataset.rosterFilter;
          getGameAudio()?.play?.('click');
          paint(false);
        };
      });
      const input = backdrop.querySelector('#rosterBoxSearch');
      if (input) {
        input.oninput = (event) => {
          searchQuery = event.target.value || '';
          paint(true);
        };
        if (refocusSearch) {
          input.focus();
          try { input.setSelectionRange(searchQuery.length, searchQuery.length); } catch {}
        }
      }
      backdrop.querySelectorAll('[data-roster-prepare]').forEach(btn => {
        btn.onclick = () => {
          const monId = Number(btn.dataset.rosterPrepare);
          getGameAudio()?.play?.('click');
          if (typeof onPrepare === 'function') {
            onPrepare(monId, () => paint(false));
          } else if (typeof window !== 'undefined' && window.PBACampaign?.CampaignBattleCustomization?.openEquipmentModal) {
            const fakeView = { manager, pick: [monId], container: null };
            window.PBACampaign.CampaignBattleCustomization.openEquipmentModal(fakeView, monId);
          }
        };
      });
    };

    backdrop.onclick = (event) => {
      if (event.target === backdrop) close();
    };
    paint(false);
    document.addEventListener('keydown', onKeyDown);
    document.body.appendChild(backdrop);
    backdrop.querySelector('#closeRosterBoxModal')?.focus?.();
    return backdrop;
  }

  function showRegionBanner(regionName) {
    if (!canRenderDomModal() || !regionName) return null;
    const existing = document.getElementById('campaignRegionMilestoneToast');
    if (existing) existing.remove();

    const toast = document.createElement('aside');
    toast.id = 'campaignRegionMilestoneToast';
    toast.className = 'campaign-milestone-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.innerHTML = `
      <span class="campaign-milestone-toast__icon" aria-hidden="true"><i class="fa-solid fa-crown"></i></span>
      <div>
        <small>MARCO REGIONAL CONQUISTADO</small>
        <strong>${esc(regionName)} — 6/6 Insígnias!</strong>
      </div>
      <button type="button" class="campaign-milestone-toast__close" aria-label="Fechar aviso">&times;</button>
    `;
    toast.querySelector('.campaign-milestone-toast__close').onclick = () => toast.remove();
    document.body.appendChild(toast);
    getGameAudio()?.play?.('regionComplete');
    setTimeout(() => {
      if (toast.isConnected) toast.remove();
    }, 5200);
    return toast;
  }

  function checkRegionMilestone(manager, regionId = null) {
    const state = manager?.getState?.();
    if (!state?.startedAt) return null;
    const challenges = state.challenges || {};
    let seen = {};
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(MILESTONE_KEY) : null;
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.campaignId === state.startedAt && parsed.seen) {
        seen = parsed.seen;
      }
    } catch { seen = {}; }

    const groups = regionId
      ? REGION_BADGE_GROUPS.filter(g => g.id === regionId)
      : REGION_BADGE_GROUPS;

    let celebrated = null;
    for (const group of groups) {
      if (seen[group.id]) continue;
      if (group.masters.every(id => challenges[id]?.badgeEarned)) {
        seen[group.id] = true;
        celebrated = group.name;
        break;
      }
    }

    if (celebrated) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(MILESTONE_KEY, JSON.stringify({ campaignId: state.startedAt, seen }));
        }
      } catch {}
      showRegionBanner(celebrated);
    }
    return celebrated;
  }

  const api = Object.freeze({
    REGION_BADGE_GROUPS,
    confirmDialog,
    alertDialog,
    openBadgeCase,
    openRosterBox,
    renderBadgeCaseMarkup,
    renderRosterBoxMarkup,
    showRegionBanner,
    checkRegionMilestone
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (typeof window !== 'undefined') {
    window.PBACampaign = window.PBACampaign || {};
    window.PBACampaign.CampaignGameUI = api;
  }
})();
