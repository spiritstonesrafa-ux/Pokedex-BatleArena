(function () {
  class CampaignView {
    constructor({ manager, coordinator, container }) { this.manager = manager; this.coordinator = coordinator; this.container = container || document.getElementById('campaignView'); this.draft = []; this.pick = []; this.pending = null; this.draftDebounceTimer = null; manager.onChange(event => {
      if (event === 'RESET') {
        this.draft = [];
        this.pick = [];
        this.pending = null;
        this.openingPartnerId = null;
        this.openingCatalog = false;
        this.lastMasterTeam = null;
      }
      this.render();
    }) } cap(s) { return String(s).replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) } clearDraftDebounce() { if (this.draftDebounceTimer) { clearTimeout(this.draftDebounceTimer); this.draftDebounceTimer = null; } } render() { if (!this.container) return; const d = this.manager.getState(); if (this.manager.isStarted()) { this.clearDraftDebounce(); } if (!this.manager.isStarted()) { this.postgameMap = false; if (this.mapView && typeof this.mapView.destroy === 'function') this.mapView.destroy(); return this.renderDraft(); } if (d.pendingReward) { if (this.mapView && typeof this.mapView.destroy === 'function') this.mapView.destroy(); return this.renderReward(d.pendingReward); } if (d.status === 'COMPLETED' && !this.pending && !this.postgameMap) { if (this.mapView && typeof this.mapView.destroy === 'function') this.mapView.destroy(); return this.renderComplete(); } if (this.pending) { if (this.mapView && typeof this.mapView.destroy === 'function') this.mapView.destroy(); return this.renderPicker(); } this.renderHome() } card(p, selected = false) { if (!p) return ''; const rec = p.recommendedForEndgame ? '<span class="recommended-badge" title="Recomendado para desafios finais"><i class="fa-solid fa-star"></i> Recomendado</span>' : ''; const pickIdx = Array.isArray(this.pick) ? this.pick.indexOf(p.id) : -1; const orderBadge = pickIdx === 0 ? '<span class="picker-order-badge is-leader"><i class="fa-solid fa-crown"></i> Líder</span>' : (pickIdx > 0 ? `<span class="picker-order-badge">${pickIdx + 1}º</span>` : ''); return `<button class="campaign-mon ${selected ? 'selected' : ''} ${p.recommendedForEndgame ? 'is-recommended' : ''}" data-id="${p.id}" aria-pressed="${selected}">${orderBadge}<img src="${p.sprite}" alt="${p.name}" loading="lazy"><strong>${this.cap(p.name)}</strong><span>${p.types.map(t => `<i class="type-chip type-${t}">${t}</i>`).join('')}</span><small>BST ${p.bst}</small>${rec}</button>` } renderDraft() { const C = window.PBACampaign; this.container.innerHTML = `<section class="campaign-shell"><div class="campaign-hero"><p class="eyebrow">NOVA JORNADA</p><h2>Circuito dos Mestres</h2><p>Escolha 6 Pokémon para começar sua campanha. Essa escolha será permanente. Novos Pokémon entram no elenco ao vencer Mestres, concluir provas ou capturar Pokémon selvagens.</p><strong>Selecionados ${this.draft.length}/6</strong></div><div class="campaign-grid draft-grid">${C.DRAFT.map(p => this.card(p, this.draft.includes(p.id))).join('')}</div><button id="campaignConfirmDraft" class="campaign-primary" ${this.draft.length === 6 ? '' : 'disabled'}>Confirmar equipe</button></section>`; this.container.querySelectorAll('.campaign-mon').forEach(b => b.onclick = () => { const id = Number(b.dataset.id); this.draft = this.draft.includes(id) ? this.draft.filter(x => x !== id) : (this.draft.length < 6 ? [...this.draft, id] : this.draft); this.render() }); this.container.querySelector('#campaignConfirmDraft').onclick = () => { this.confirmDraft() } } renderHome() { if (typeof document !== 'undefined' && document.body) document.body.classList.remove('campaign-mobile-open'); this._activeMobileTab = 'team'; if (!this.mapView || this.mapView._isDestroyed || this.mapView.container !== this.container) { const MapViewClass = (window.PBACampaign && window.PBACampaign.CampaignMapView) || (typeof require !== 'undefined' ? require('./campaign-map-view.js').CampaignMapView : null); if (MapViewClass) { this.mapView = new MapViewClass({ manager: this.manager, container: this.container, onChallenge: ({ kind, id }) => { if (this.mapView && typeof this.mapView.destroy === 'function') this.mapView.destroy(); this.pending = { kind, id, opponentId: null }; this.pick = []; this.render() }, onReset: () => { if (confirm('Resetar somente o progresso da campanha? Seu Perfil, Meu Time e preferências serão preservados.')) this.manager.reset() } }) } } if (this.mapView) { this.mapView.container = this.container; this.mapView.render() } } renderPicker() { const roster = this.manager.getRoster(); this.container.innerHTML = `<section class="campaign-shell"><button id="pickerBack" class="campaign-secondary">← Voltar</button><div class="campaign-hero"><p class="eyebrow">PREPARAR DESAFIO</p><h2>Escolha exatamente 3 Pokémon</h2><p>O primeiro selecionado será o líder. ${this.pick.length}/3 selecionados.</p></div><div class="campaign-grid draft-grid">${roster.map(p => this.card(p, this.pick.includes(p.id))).join('')}</div><button id="startCampaignBattle" class="campaign-primary" ${this.pick.length === 3 ? '' : 'disabled'}>Iniciar batalha</button></section>`; this.container.querySelector('#pickerBack').onclick = () => { this.pending = null; this.render() }; this.container.querySelectorAll('.campaign-mon').forEach(b => b.onclick = () => { const id = Number(b.dataset.id); this.pick = this.pick.includes(id) ? this.pick.filter(x => x !== id) : (this.pick.length < 3 ? [...this.pick, id] : this.pick); this.render() }); this.container.querySelector('#startCampaignBattle').onclick = async () => { try { await this.coordinator.start(this.pending.kind, this.pending.id, this.pick); this.pending = null; window.switchAppTab('battle') } catch (e) { alert(e.message) } } } renderReward(reward) { const C = window.PBACampaign; this.container.innerHTML = `<section class="campaign-shell is-reward"><div class="campaign-hero"><p class="eyebrow">RECOMPENSA</p><h2>Escolha seu novo recruta</h2><p>Esta decisão é permanente.</p></div><div class="campaign-grid draft-grid">${reward.candidates.map(id => this.card(C.byId(id))).join('')}</div></section>`; this.container.querySelectorAll('.campaign-mon').forEach(b => b.onclick = () => { this.confirmRecruit(Number(b.dataset.id)) }) } renderComplete() { this.container.innerHTML = '<section class="campaign-shell"><div class="campaign-hero"><p class="eyebrow">JORNADA CONCLUÍDA</p><h2>True Ending</h2><p>Você dominou o Circuito dos Mestres e deixou sua marca.</p></div><button id="campaignReset" class="campaign-reset">Resetar campanha</button></section>'; this.container.querySelector('#campaignReset').onclick = () => { if (confirm('Resetar somente a campanha?')) this.manager.reset() } } deactivate() { if (typeof document !== 'undefined' && document.body) document.body.classList.remove('campaign-mobile-open'); this.clearDraftDebounce(); if (this.mapView && typeof this.mapView.destroy === 'function') this.mapView.destroy(); }
  }
  const api = { CampaignView }; if (typeof window !== 'undefined') { window.PBACampaign = window.PBACampaign || {}; Object.assign(window.PBACampaign, api) } if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
(function () {
  const View = window.PBACampaign && window.PBACampaign.CampaignView; if (!View) return;
  View.prototype.filterDraft = function (items, query, generation, type, recommendedOnly) { const q = String(query || '').trim().toLowerCase(); return (items || []).filter(p => (!q || p.name.toLowerCase().includes(q) || String(p.id) === q) && (!generation || Number(p.generation) === Number(generation)) && (!type || (Array.isArray(p.types) && p.types.includes(type))) && (!recommendedOnly || Boolean(p.recommendedForEndgame))) };
  View.prototype.renderDraft = function () { const C = window.PBACampaign; this.draftQuery = this.draftQuery || ''; this.draftGeneration = this.draftGeneration !== undefined ? this.draftGeneration : ''; this.draftType = this.draftType || ''; this.draftRecommended = Boolean(this.draftRecommended); this.draftPage = Number.isInteger(this.draftPage) && this.draftPage >= 1 ? this.draftPage : 1; this.draftPageSize = 50; const items = this.filterDraft(C.DRAFT, this.draftQuery, this.draftGeneration, this.draftType, this.draftRecommended); const totalPages = Math.max(1, Math.ceil(items.length / this.draftPageSize)); if (this.draftPage > totalPages) this.draftPage = totalPages; if (this.draftPage < 1) this.draftPage = 1; const startIndex = (this.draftPage - 1) * this.draftPageSize; const pagedItems = items.slice(startIndex, startIndex + this.draftPageSize); const chosen = this.draft.map(C.byId).filter(Boolean); const emptyState = items.length === 0 ? `<div class="draft-empty-state" role="status"><p><i class="fa-solid fa-circle-exclamation"></i> Nenhum Pokémon encontrado com os filtros selecionados.</p></div>` : `<div class="campaign-grid draft-grid">${pagedItems.map(p => this.card(p, this.draft.includes(p.id))).join('')}</div>`; const pagination = items.length > this.draftPageSize ? `<div class="draft-pagination" role="navigation" aria-label="Paginação do catálogo"><button id="draftPrevPage" class="draft-page-btn" ${this.draftPage <= 1 ? 'disabled' : ''} aria-label="Página anterior">← Anterior</button><span class="draft-page-info">Página ${this.draftPage} de ${totalPages} (${items.length} Pokémon)</span><button id="draftNextPage" class="draft-page-btn" ${this.draftPage >= totalPages ? 'disabled' : ''} aria-label="Próxima página">Próxima →</button></div>` : ''; this.container.innerHTML = `<section class="campaign-shell"><div class="campaign-hero"><p class="eyebrow">NOVA JORNADA</p><h2>Circuito dos Mestres</h2><p>Escolha seis Pokémon permanentes para começar a sua campanha. Revise os seis antes de seguir para o mapa.</p><div class="draft-tools"><input id="draftSearch" placeholder="Buscar nome ou número" aria-label="Buscar Pokémon por nome ou número"><select id="draftGen" aria-label="Filtrar por geração"><option value="">Todas as gerações</option>${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(g => `<option value="${g}" ${String(g) === String(this.draftGeneration) ? 'selected' : ''}>Gen ${g}</option>`).join('')}</select><select id="draftType" aria-label="Filtrar por tipo"><option value="">Todos os tipos</option>${['normal', 'fire', 'water', 'electric', 'grass', 'ice', 'fighting', 'poison', 'ground', 'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy'].map(t => `<option value="${t}" ${t === this.draftType ? 'selected' : ''}>${t}</option>`).join('')}</select><label class="draft-recommended-toggle" for="draftRecommended"><input type="checkbox" id="draftRecommended" ${this.draftRecommended ? 'checked' : ''}><span>⭐ Recomendados para o final</span></label></div><p id="draftResultsCount" role="status" aria-live="polite">${items.length} Pokémon encontrados</p><h3>Seus Pokémon iniciais — ${this.draft.length}/6</h3><div class="campaign-roster">${chosen.map(p => `<button class="draft-remove" data-remove="${p.id}" aria-label="Remover ${this.cap(p.name)} da equipe"><img src="${p.sprite}" alt="${p.name}">${this.cap(p.name)} ×</button>`).join('') || '<span>Nenhum selecionado</span>'}</div></div><div id="draftMessage" role="status" aria-live="assertive"></div>${emptyState}${pagination}<button id="campaignConfirmDraft" class="campaign-primary" ${this.draft.length === 6 ? '' : 'disabled'}>Confirmar equipe</button></section>`; const rerender = () => { this.clearDraftDebounce(); if (this.manager.isStarted()) return this.render(); this.render(); }; const searchInput = this.container.querySelector('#draftSearch'); if (searchInput) { searchInput.value = this.draftQuery; searchInput.oninput = e => { this.clearDraftDebounce(); const val = e.target.value; this.draftDebounceTimer = setTimeout(() => { this.draftDebounceTimer = null; if (this.manager.isStarted()) return this.render(); this.draftQuery = val; this.draftPage = 1; this.render(); const next = this.container.querySelector('#draftSearch'); if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); } }, 180); }; } const genSelect = this.container.querySelector('#draftGen'); if (genSelect) genSelect.onchange = e => { this.clearDraftDebounce(); this.draftGeneration = e.target.value; this.draftPage = 1; rerender(); }; const typeSelect = this.container.querySelector('#draftType'); if (typeSelect) typeSelect.onchange = e => { this.clearDraftDebounce(); this.draftType = e.target.value; this.draftPage = 1; rerender(); }; const recCheckbox = this.container.querySelector('#draftRecommended'); if (recCheckbox) recCheckbox.onchange = e => { this.clearDraftDebounce(); this.draftRecommended = e.target.checked; this.draftPage = 1; rerender(); }; const prevBtn = this.container.querySelector('#draftPrevPage'); if (prevBtn) prevBtn.onclick = () => { this.clearDraftDebounce(); if (this.draftPage > 1) { this.draftPage--; rerender(); } }; const nextBtn = this.container.querySelector('#draftNextPage'); if (nextBtn) nextBtn.onclick = () => { this.clearDraftDebounce(); if (this.draftPage < totalPages) { this.draftPage++; rerender(); } }; this.container.querySelectorAll('[data-remove]').forEach(b => b.onclick = () => { this.clearDraftDebounce(); this.draft = this.draft.filter(x => x !== Number(b.dataset.remove)); rerender(); }); this.container.querySelectorAll('.campaign-mon').forEach(b => b.onclick = () => { this.clearDraftDebounce(); const id = Number(b.dataset.id); if (this.draft.includes(id)) { this.draft = this.draft.filter(x => x !== id); return rerender(); } if (this.draft.length === 6) return; const candidate = [...this.draft, id]; if (C.MASTERS.some(m => m.team.every(p => candidate.includes(p.id)))) { const msg = this.container.querySelector('#draftMessage'); if (msg) msg.textContent = 'Você pode começar com no máximo 2 Pokémon da equipe de um mesmo Mestre para garantir uma recompensa futura.'; return; } this.draft = candidate; rerender(); }); const confirmBtn = this.container.querySelector('#campaignConfirmDraft'); if (confirmBtn) confirmBtn.onclick = () => { this.clearDraftDebounce(); this.confirmDraft() }; };
  View.prototype.renderReward = function (reward) { const C = window.PBACampaign, candidates = this.manager.getRewardCandidates(); if (!candidates.some(x => x.selectable)) throw new Error('Nenhuma recompensa nova disponível.'); this.container.innerHTML = `<section class="campaign-shell"><div class="campaign-hero"><p class="eyebrow">RECOMPENSA</p><h2>${reward.kind === 'SUPER' ? 'Escolha um Pokémon de elite' : 'Escolha seu novo recruta'}</h2></div><div class="campaign-grid draft-grid">${candidates.map(c => { const p = C.byId(c.id); return `<button class="campaign-mon ${c.owned ? 'owned' : ''}" data-id="${c.id}" ${c.owned ? 'disabled' : ''}><img src="${p.sprite}" alt="${p.name}"><strong>${this.cap(p.name)}</strong><small>${c.owned ? 'JÁ NO ELENCO' : 'Selecionar'}</small></button>` }).join('')}</div></section>`; this.container.querySelectorAll('.campaign-mon:not(:disabled)').forEach(b => b.onclick = () => { this.confirmRecruit(Number(b.dataset.id)) }) };
})();

(function () { const View = window.PBACampaign && window.PBACampaign.CampaignView; if (!View) return; const original = View.prototype.render; View.prototype.render = function () { const d = this.manager.getState(); if (d.status === 'SUPER_REWARD_PENDING' && !d.superTrainer.victorySeen) { this.container.innerHTML = '<section class="campaign-shell"><div class="campaign-hero"><p class="eyebrow">SUPER TREINADOR DERROTADO</p><h2>18 / 18 INSÍGNIAS</h2><p>VOCÊ É O CAMPEÃO DO CIRCUITO</p><button id="receiveElite" class="campaign-primary">RECEBER RECOMPENSA</button></div></section>'; this.container.querySelector('#receiveElite').onclick = () => this.manager.acknowledgeSuperVictory(); return } return original.call(this) }; })();
(function () { const View = window.PBACampaign && window.PBACampaign.CampaignView; if (!View) return; const prior = View.prototype.render; View.prototype.render = function () { const d = this.manager.getState(); if (d.status === 'SHADOW_AVAILABLE' && d.shadowTrainer.revealed && !d.shadowTrainer.revealSeen) { this.container.innerHTML = '<section class="campaign-shell shadow-reveal"><div class="campaign-hero"><p class="eyebrow">...</p><h2>ANOMALIA DETECTADA</h2><p>O DESAFIO AINDA NÃO TERMINOU</p><h2>SHADOW SUPER TRAINER</h2><button id="ackShadowReveal" class="campaign-danger">ENFRENTAR O DESAFIO FINAL</button></div></section>'; this.container.querySelector('#ackShadowReveal').onclick = () => this.manager.acknowledgeShadowReveal(); return } return prior.call(this) }; View.prototype.renderComplete = function () { const d = this.manager.getState(), attempts = Object.values(d.challenges).reduce((n, x) => n + (x.attempts || 0), 0) + (d.superTrainer.attempts || 0) + (d.shadowTrainer.attempts || 0); this.container.innerHTML = `<section class="campaign-shell"><div class="campaign-hero"><p class="eyebrow">CAMPEÃO DO CIRCUITO</p><h2>CAMPANHA 100% CONCLUÍDA</h2><p>Insígnias: ${this.manager.getBadgeCount()} / 18</p><p>Mestres derrotados: ${this.manager.getBadgeCount()} / 18</p><p>Elenco final: ${this.manager.getRosterIds().length} Pokémon</p><p>Super Trainer: DERROTADO</p><p>Shadow Super Trainer: DERROTADO</p><p>Tentativas da campanha: ${attempts}</p></div><button id="campaignReset" class="campaign-reset">Resetar campanha</button></section>`; this.container.querySelector('#campaignReset').onclick = () => { if (confirm('Resetar somente a campanha?')) this.manager.reset() } } })();

(function () {
  const View = window.PBACampaign && window.PBACampaign.CampaignView;
  if (!View) return;
  View.prototype.renderPicker = function () {
    const C = window.PBACampaign, roster = this.manager.getRoster();
    const master = this.pending && this.pending.kind === 'MASTER' ? this.manager.getMaster(this.pending.id) : null;
    const guide = master ? C.getTypeGuide(master.type) : null;
    const typeList = types => types.length
      ? `<div class="type-guide-list">${types.map(type => `<span class="type-guide-chip type-${type}">${C.TYPE_ICONS[type]} ${C.TYPE_LABELS[type]}</span>`).join('')}</div>`
      : '<p class="type-guide-empty">Normal não possui vantagem Super Efetiva por tipo.</p>';
    const context = master ? `<section class="master-context"><p class="eyebrow">PREPARAR DESAFIO</p><h2>${master.trainerName}</h2><p>${master.trainerTitle}</p><p><strong>Tipo:</strong> ${C.TYPE_LABELS[master.type]} · <strong>${master.badgeName}</strong></p></section><section class="type-guide" aria-label="Guia do tipo ${guide.label}"><h3>GUIA DO TIPO — ${guide.label.toUpperCase()}</h3><p><strong>${guide.label} é forte contra:</strong></p>${typeList(guide.offensiveStrengths)}<p><strong>${guide.label} é fraca contra:</strong></p>${typeList(guide.defensiveWeaknesses)}<p class="type-guide-disclaimer">Tipos secundários podem alterar essas relações.</p></section>` : `<div class="campaign-hero"><p class="eyebrow">PREPARAR DESAFIO</p><h2>${this.pending?.kind === 'SHADOW' ? 'Desafio Final' : 'Super Treinador'}</h2></div>`;
    this.container.innerHTML = `<section class="campaign-shell"><button id="pickerBack" class="campaign-secondary">← Voltar</button>${context}<div class="campaign-hero picker-choice"><div class="picker-header-block"><h2 class="picker-main-title">Escolha 3 Pokémon</h2><p class="picker-subtitle"><i class="fa-solid fa-crown"></i> O primeiro selecionado será o líder.</p></div><div class="picker-counter-badge ${this.pick.length === 3 ? 'is-ready' : ''}" role="status" aria-live="polite"><span class="counter-num">${this.pick.length}/3</span> selecionados</div></div><div class="campaign-grid draft-grid">${roster.map(p => this.card(p, this.pick.includes(p.id))).join('')}</div><div class="picker-action-bar compact-picker-dock" id="pickerActionBar"><div class="picker-dock-info"><i class="fa-solid fa-shield-halved"></i> Equipe: <strong>${this.pick.length}/3</strong></div><button id="startCampaignBattle" class="campaign-primary picker-dock-btn ${this.pick.length === 3 ? 'ready-to-battle' : ''}" ${this.pick.length === 3 ? '' : 'disabled'}>${this.pick.length === 3 ? '<i class="fa-solid fa-play"></i> INICIAR BATALHA' : `<i class="fa-solid fa-lock"></i> Iniciar batalha (${this.pick.length}/3)`}</button></div></section>`;
    this.container.querySelector('#pickerBack').onclick = () => { this.pending = null; this.render(); };
    this.container.querySelectorAll('.campaign-mon').forEach(button => button.onclick = () => {
      const id = Number(button.dataset.id);
      this.pick = this.pick.includes(id) ? this.pick.filter(value => value !== id) : (this.pick.length < 3 ? [...this.pick, id] : this.pick);
      this.render();
    });
    this.container.querySelector('#startCampaignBattle').onclick = async () => {
      try {
        await this.coordinator.start(this.pending.kind, this.pending.id, this.pick);
        this.pending = null;
        window.switchAppTab('battle');
      } catch (error) { alert(error.message); }
    };
  };
})();
(function () {
  const View = window.PBACampaign && window.PBACampaign.CampaignView;
  if (!View) return;
  const C = window.PBACampaign;
  const avatar = (visual, size, shape, surface) => C.renderTrainerAvatar(visual, { size, shape, surface, decorative: true });


  const renderPicker = View.prototype.renderPicker;
  View.prototype.renderPicker = function () {
    renderPicker.call(this);
    if (!this.pending) return;
    const visual = this.pending.kind === 'MASTER'
      ? C.getMasterVisual(this.pending.id)
      : C.getSpecialTrainerVisual(this.pending.kind === 'SHADOW' ? 'SHADOW' : 'SUPER');
    const context = this.container.querySelector('.master-context, .campaign-hero');
    if (context) context.insertAdjacentHTML('afterbegin', avatar(visual, 'LARGE', 'PORTRAIT'));
  };

  const renderReward = View.prototype.renderReward;
  View.prototype.renderReward = function (reward) {
    renderReward.call(this, reward);
    const visual = reward && reward.kind === 'MASTER'
      ? C.getMasterVisual(reward.id)
      : C.getSpecialTrainerVisual('SUPER');
    const hero = this.container.querySelector('.campaign-hero');
    if (hero && visual) hero.insertAdjacentHTML('afterbegin', avatar(visual, 'SMALL', 'CIRCLE'));
  };

  const render = View.prototype.render;
  View.prototype.render = function () {
    const result = render.call(this);
    const state = this.manager.getState();
    const superPending = state.status === 'SUPER_REWARD_PENDING' && !state.superTrainer.victorySeen;
    const shadowReveal = state.status === 'SHADOW_AVAILABLE' && state.shadowTrainer.revealed && !state.shadowTrainer.revealSeen;
    if (superPending || shadowReveal) {
      const hero = this.container.querySelector('.campaign-hero');
      const visual = C.getSpecialTrainerVisual(shadowReveal ? 'SHADOW' : 'SUPER');
      if (hero && visual && !hero.querySelector('.trainer-avatar')) {
        hero.insertAdjacentHTML('afterbegin', avatar(visual, 'LARGE', 'PORTRAIT'));
      }
    }
    return result;
  };
})();


(function () {
  const View = window.PBACampaign && window.PBACampaign.CampaignView;
  if (!View) return;
  const C = window.PBACampaign;
  const trialInfo = kind => kind === 'LEGENDARY_TRIAL'
    ? { title: 'Prova da Resistência', team: C.LEGENDARY_TRIAL_TEAM, reward: 'Escolha seu aliado da Resistência' }
    : kind === 'MYTHICAL_TRIAL'
      ? { title: 'Prova das Sombras', team: C.MYTHICAL_TRIAL_TEAM, reward: 'Escolha seu aliado das Sombras' }
      : null;
  const portrait = (visual, size = 'LARGE') => visual
    ? C.renderTrainerAvatar(visual, { size, shape: 'PORTRAIT', decorative: true })
    : '';

  View.prototype.setupBattleStart = function (isReady, requiredCount, onStart) {
    const bar = this.container.querySelector('#pickerActionBar');
    if (bar) {
      bar.onclick = () => {
        const currentCount = this.pending?.kind === 'SHADOW' && this.pick.length ? 1 : this.pick.length;
        if (!isReady) {
          const b = bar.querySelector('#startCampaignBattle');
          const h = bar.querySelector('.picker-status-hint');
          if (b) { b.classList.remove('btn-shake'); void b.offsetWidth; b.classList.add('btn-shake'); }
          if (h) {
            h.classList.add('warning-pulse');
            const remaining = Math.max(1, requiredCount - currentCount);
            h.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> Escolha ${requiredCount} Pokémon acima! (Faltam ${remaining})`;
            setTimeout(() => {
              h.classList.remove('warning-pulse');
              if (this.pick.length < requiredCount) {
                h.innerHTML = `<i class="fa-solid fa-circle-info"></i> Selecione mais ${remaining} Pokémon (${currentCount}/${requiredCount})`;
              }
            }, 1800);
          }
        }
      };
    }
    const startBtn = this.container.querySelector('#startCampaignBattle');
    if (startBtn) {
      startBtn.onclick = async (e) => {
        e.stopPropagation();
        if (!isReady || startBtn.disabled || this._launchingBattle) return;
        this._launchingBattle = true;
        const label = startBtn.innerHTML;
        this.container.querySelector('.campaign-launch-error')?.remove?.();
        startBtn.classList.add('is-loading');
        startBtn.disabled = true;
        startBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> ENTRANDO NA ARENA...';
        if (typeof document !== 'undefined') {
          const flash = document.createElement('div');
          flash.className = 'battle-launch-overlay';
          document.body.appendChild(flash);
          setTimeout(() => flash.remove(), 750);
        }
        try {
          await onStart();
        } catch (error) {
          startBtn.classList.remove('is-loading');
          startBtn.disabled = false;
          startBtn.innerHTML = label;
          const message = document.createElement('p');
          message.className = 'campaign-launch-error';
          message.setAttribute('role', 'alert');
          message.textContent = error.message || 'A batalha não pôde começar. Tente novamente.';
          startBtn.insertAdjacentElement('beforebegin', message);
        } finally {
          this._launchingBattle = false;
        }
      };
    }
  };

  View.prototype.renderPicker = function () {
    const roster = this.manager.getRoster();
    const master = this.pending && this.pending.kind === 'MASTER' ? this.manager.getMaster(this.pending.id) : null;
    const trial = trialInfo(this.pending && this.pending.kind);
    const guide = master ? C.getTypeGuide(master.type) : null;
    const typeList = types => types.length ? `<div class="type-guide-list">${types.map(type => `<span class="type-guide-chip type-${type}">${C.TYPE_ICONS[type]} ${C.TYPE_LABELS[type]}</span>`).join('')}</div>` : '<p class="type-guide-empty">Normal não possui vantagem Super Efetiva por tipo.</p>';
    let context;
    if (master) {
      const briefing = C.CampaignJourney?.briefings[master.type];
      const opponents = master.team.map(pokemon => `<li><img src="${pokemon.sprite}" alt="" width="52" height="52"><span>${this.cap(pokemon.name)}</span></li>`).join('');
      context = `<section class="master-context campaign-master-briefing">
        ${portrait(C.getMasterVisual(master.challengeId))}
        <div class="campaign-master-briefing__body"><p>${master.trainerTitle}</p><h2>${master.trainerName}</h2>
        <p class="campaign-master-briefing__badge"><i class="fa-solid fa-award" aria-hidden="true"></i> ${master.badgeName}</p>
        ${briefing ? `<p class="campaign-master-briefing__tip">${briefing}</p>` : ''}
        <ul aria-label="Equipe adversária">${opponents}</ul></div>
      </section><details class="type-guide"><summary>Guia do tipo ${guide.label}</summary>
        <p><strong>${guide.label} tem vantagem ofensiva contra</strong></p>${typeList(guide.offensiveStrengths)}
        <p><strong>${guide.label} tem fraqueza defensiva contra</strong></p>${typeList(guide.defensiveWeaknesses)}
        <p class="type-guide-disclaimer">O tipo secundário de um Pokémon pode alterar essas relações.</p>
      </details>`;
    } else if (trial) {
      context = `<section class="master-context trial-context"><p class="eyebrow">PROVA ESPECIAL</p><h2>${trial.title}</h2><p>Equipe adversária possui múltiplos tipos.</p><div class="mini-team">${trial.team.map(p => `<img src="${p.sprite}" alt="${this.cap(p.name)}">`).join('')}</div></section>`;
    } else {
      const shadow = this.pending && this.pending.kind === 'SHADOW';
      context = `<div class="campaign-hero">${portrait(C.getSpecialTrainerVisual(shadow ? 'SHADOW' : 'SUPER'))}<p class="eyebrow">PREPARAR DESAFIO</p><h2>${shadow ? 'Desafio Final' : 'Super Treinador'}</h2></div>`;
    }
    const isReady = this.pick.length === 3;
    const previousTeam = master && !this.pick.length && this.lastMasterTeam?.every(id => roster.some(pokemon => pokemon.id === id && !pokemon.collectionOnly));
    this.container.innerHTML = `<section class="campaign-shell"><button id="pickerBack" class="campaign-secondary">← Voltar</button>${context}<div class="campaign-hero picker-choice"><div class="picker-header-block"><h2 class="picker-main-title">Escolha 3 Pokémon</h2><p class="picker-subtitle"><i class="fa-solid fa-crown"></i> O primeiro selecionado será o líder.</p></div><div class="picker-counter-badge ${isReady ? 'is-ready' : ''}" role="status" aria-live="polite"><span class="counter-num">${this.pick.length}/3</span> selecionados</div></div><div class="campaign-grid draft-grid">${roster.map(p => this.card(p, this.pick.includes(p.id))).join('')}</div><div class="picker-action-bar compact-picker-dock" id="pickerActionBar"><div class="picker-dock-info"><i class="fa-solid fa-shield-halved"></i> Equipe: <strong>${this.pick.length}/3</strong></div><button id="startCampaignBattle" class="campaign-primary picker-dock-btn ${isReady ? 'ready-to-battle' : ''}" ${this.pick.length === 3 ? '' : 'disabled'}>${isReady ? '<i class="fa-solid fa-play"></i> INICIAR BATALHA' : `<i class="fa-solid fa-lock"></i> Iniciar batalha (${this.pick.length}/3)`}</button></div></section>`;
    this.container.querySelector('#pickerBack').onclick = () => {
      if (this._launchingBattle) return;
      this.pending = null;
      this.render();
    };
    if (previousTeam) {
      this.container.querySelector('.picker-header-block')?.insertAdjacentHTML?.('beforeend', '<button id="campaignReuseTrio" class="campaign-secondary" type="button">Usar último trio</button>');
      const reuse = this.container.querySelector('#campaignReuseTrio');
      if (reuse) reuse.onclick = () => {
        this.pick = [...this.lastMasterTeam];
        this.render();
        this.container.querySelector('#startCampaignBattle')?.focus();
      };
    }
    this.container.querySelectorAll('.campaign-mon').forEach(button => button.onclick = () => {
      if (this._launchingBattle) return;
      const id = Number(button.dataset.id);
      this.pick = this.pick.includes(id) ? this.pick.filter(value => value !== id) : (this.pick.length < 3 ? [...this.pick, id] : this.pick);
      this.render();
      this.container.querySelector(`[data-id="${id}"]`)?.focus?.({ preventScroll: true });
    });
    this.setupBattleStart(isReady, 3, async () => {
      const team = [...this.pick];
      await this.coordinator.start(this.pending.kind, this.pending.id, team);
      if (master) this.lastMasterTeam = team;
      this.pending = null;
      window.switchAppTab('battle');
    });
  };

  View.prototype.renderReward = function (reward) {
    const candidates = this.manager.getRewardCandidates();
    const trial = trialInfo(reward.kind);
    const title = trial ? trial.reward : reward.kind === 'SUPER' ? 'Escolha um Pokémon de elite' : 'Escolha seu novo recruta';
    const visual = reward.kind === 'MASTER' ? C.getMasterVisual(reward.challengeId) : reward.kind === 'SUPER' ? C.getSpecialTrainerVisual('SUPER') : null;
    const master = reward.kind === 'MASTER' ? this.manager.getMaster?.(reward.challengeId) : null;
    if (master) {
      this.container.innerHTML = `<section class="campaign-shell campaign-badge-reward" aria-labelledby="campaignBadgeTitle">
        <header class="campaign-badge-reward__ceremony">
          ${portrait(visual)}
          <div><p>${master.trainerName} reconhece sua vitória</p>
          <h2 id="campaignBadgeTitle" tabindex="-1"><i class="fa-solid fa-award" aria-hidden="true"></i> ${master.badgeName}</h2>
          <p>${this.manager.getBadgeCount()} de 18 insígnias</p></div>
        </header>
        <h3>${title}</h3><p>Um dos Pokémon do Mestre pode seguir viagem com você.</p>
        <div class="campaign-grid draft-grid">${candidates.map(candidate => {
          const pokemon = C.byId(candidate.id);
          const role = C.CampaignJourney?.describeRecruit(pokemon.id);
          return `<button type="button" class="campaign-mon ${candidate.owned ? 'owned' : ''}" data-id="${pokemon.id}" ${candidate.owned ? 'disabled' : ''}>
            <img src="${pokemon.sprite}" alt=""><strong>${this.cap(pokemon.name)}</strong>
            <span>${pokemon.types.map(type => `<i class="type-chip type-${type}">${C.TYPE_LABELS[type]}</i>`).join('')}</span>
            <small>${candidate.owned ? 'Já está no seu elenco' : role || 'Selecionar'}</small>
          </button>`;
        }).join('')}</div>
      </section>`;
      this.container.querySelectorAll('.campaign-mon:not(:disabled)').forEach(button => {
        button.onclick = () => this.confirmRecruit(Number(button.dataset.id));
      });
      return;
    }
    this.container.innerHTML = `<section class="campaign-shell"><div class="campaign-hero">${portrait(visual, 'SMALL')}<p class="eyebrow">RECOMPENSA</p><h2>${title}</h2><p>Esta decisão é permanente.</p></div><div class="campaign-grid draft-grid">${candidates.map(candidate => { const p = C.byId(candidate.id); return `<button class="campaign-mon ${candidate.owned ? 'owned' : ''}" data-id="${candidate.id}" ${candidate.owned ? 'disabled' : ''}><img src="${p.sprite}" alt="${this.cap(p.name)}"><strong>${this.cap(p.name)}</strong><span>${p.types.map(type => `<i class="type-chip type-${type}">${type}</i>`).join('')}</span><small>${candidate.owned ? 'JÁ NO ELENCO' : 'Selecionar'}</small></button>`; }).join('')}</div></section>`;
    this.container.querySelectorAll('.campaign-mon:not(:disabled)').forEach(button => button.onclick = () => { this.confirmRecruit(Number(button.dataset.id)); });
  };
})();
/* PBA-015F — presentation-only endgame boss headers. */
(function () {
  const View = window.PBACampaign && window.PBACampaign.CampaignView;
  if (!View) return;
  const C = window.PBACampaign;
  const cap = value => String(value).replace(/-/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
  const preview = (team, className = '') => `<section class="opponent-team-preview ${className}" aria-label="Equipe adversária"><p class="eyebrow">EQUIPE ADVERSÁRIA</p><div class="opponent-team-preview__grid">${team.map(pokemon => `<article class="opponent-preview-card"><img src="${pokemon.sprite}" alt="${cap(pokemon.name)}"><strong>${cap(pokemon.name)}</strong><span>${pokemon.types.map(type => `<i class="type-chip type-${type}">${type}</i>`).join('')}</span><small>BST ${pokemon.bst}</small></article>`).join('')}</div></section>`;
  const portrait = () => C.renderTrainerAvatar(C.getSpecialTrainerVisual('SUPER'), { size: 'LARGE', shape: 'PORTRAIT', decorative: true });


  const previousPicker = View.prototype.renderPicker;
  View.prototype.renderPicker = function () {
    const kind = this.pending && this.pending.kind;
    if (kind !== 'SUPER' && kind !== 'LEGENDARY_TRIAL' && kind !== 'MYTHICAL_TRIAL') return previousPicker.call(this);
    const roster = this.manager.getRoster();
    const trial = kind === 'LEGENDARY_TRIAL'
      ? { title: 'PROVA DA RESISTÊNCIA', team: C.LEGENDARY_TRIAL_TEAM }
      : kind === 'MYTHICAL_TRIAL'
        ? { title: 'PROVA DAS SOMBRAS', team: C.MYTHICAL_TRIAL_TEAM }
        : null;
    const isSuper = kind === 'SUPER';
    const header = isSuper
      ? `<section class="campaign-preparation campaign-preparation--super">${portrait()}<div class="campaign-preparation__copy"><p class="eyebrow">PREPARAR DESAFIO FINAL</p><h2>SUPER TREINADOR</h2><p>O Mestre dos Mais Fortes</p><strong class="boss-difficulty">DIFICULDADE: EXTREMA</strong></div>${preview(C.SUPER_TEAM)}</section>`
      : `<section class="campaign-preparation campaign-preparation--trial"><div class="campaign-preparation__copy"><p class="eyebrow">PROVA ESPECIAL</p><h2>${trial.title}</h2><p>Equipe adversária possui múltiplos tipos.</p></div>${preview(trial.team)}</section>`;
    const isReady = this.pick.length === 3;
    const countText = isReady ? 'Equipe completa (3/3) — Pronto para a batalha!' : `Selecione mais ${3 - this.pick.length} Pokémon (${this.pick.length}/3)`;
    this.container.innerHTML = `<section class="campaign-shell"><button id="pickerBack" class="campaign-secondary">← Voltar</button>${header}<div class="campaign-hero picker-choice"><div class="picker-header-block"><h2 class="picker-main-title">Escolha 3 Pokémon</h2><p class="picker-subtitle"><i class="fa-solid fa-crown"></i> O primeiro selecionado será o líder.</p></div><div class="picker-counter-badge ${isReady ? 'is-ready' : ''}" role="status" aria-live="polite"><span class="counter-num">${this.pick.length}/3</span> selecionados</div></div><div class="campaign-grid draft-grid">${roster.map(pokemon => this.card(pokemon, this.pick.includes(pokemon.id))).join('')}</div><div class="picker-action-bar compact-picker-dock" id="pickerActionBar"><div class="picker-dock-info"><i class="fa-solid fa-shield-halved"></i> Equipe: <strong>${this.pick.length}/3</strong></div><button id="startCampaignBattle" class="campaign-primary picker-dock-btn ${isReady ? 'ready-to-battle' : ''}" ${this.pick.length === 3 ? '' : 'disabled'}>${isReady ? '<i class="fa-solid fa-play"></i> INICIAR BATALHA' : `<i class="fa-solid fa-lock"></i> Iniciar batalha (${this.pick.length}/3)`}</button></div></section>`;
    this.container.querySelector('#pickerBack').onclick = () => { this.pending = null; this.render(); };
    this.container.querySelectorAll('.campaign-mon').forEach(button => button.onclick = () => {
      const id = Number(button.dataset.id);
      this.pick = this.pick.includes(id) ? this.pick.filter(value => value !== id) : (this.pick.length < 3 ? [...this.pick, id] : this.pick);
      this.render();
    });
    this.setupBattleStart(isReady, 3, async () => {
      await this.coordinator.start(this.pending.kind, this.pending.id, this.pick);
      this.pending = null;
      window.switchAppTab('battle');
    });
  };
})();
/* PBA-015G — two additional optional elite trials, presentation reuses PBA-015F. */
(function () {
  const View = window.PBACampaign && window.PBACampaign.CampaignView;
  if (!View) return;
  const C = window.PBACampaign;
  const cap = value => String(value).replace(/-/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
  const trial = {
    MEWTWO_TRIAL: { key: 'mewtwo', title: 'DESAFIO MEWTWO', label: 'Desafio Mewtwo', team: C.MEWTWO_TRIAL_TEAM, difficulty: 'EXTREMA' },
    LEGENDARY_TRIAL: { key: 'legendary', title: 'PROVA DA RESISTÊNCIA', label: 'Prova da Resistência', team: C.LEGENDARY_TRIAL_TEAM, difficulty: 'DIFÍCIL' },
    MYTHICAL_TRIAL: { key: 'mythical', title: 'PROVA DAS SOMBRAS', label: 'Prova das Sombras', team: C.MYTHICAL_TRIAL_TEAM, difficulty: 'DIFÍCIL' },
    TITANS_TRIAL: { key: 'titans', title: 'PROVA DAS CHAMAS', label: 'Prova das Chamas', team: C.TITANS_TRIAL_TEAM, difficulty: 'MUITO DIFÍCIL' },
    CELESTIAL_TRIAL: { key: 'celestial', title: 'PROVA CELESTIAL', label: 'Prova Celestial', team: C.CELESTIAL_TRIAL_TEAM, difficulty: 'MUITO DIFÍCIL' }
  };
  Object.assign(trial, Object.fromEntries(Object.entries(C.POSTGAME_TRIALS).map(([kind, d]) => [kind, { ...d, title: d.name.toLocaleUpperCase('pt-BR'), label: d.name, difficulty: 'EXTREMA', postgame: true }])));
  const preview = team => `<section class="opponent-team-preview" aria-label="Equipe adversária"><p class="eyebrow">EQUIPE ADVERSÁRIA</p><div class="opponent-team-preview__grid">${team.map(pokemon => `<article class="opponent-preview-card"><img src="${pokemon.sprite}" alt="${cap(pokemon.name)}"><strong>${cap(pokemon.name)}</strong><span>${pokemon.types.map(type => `<i class="type-chip type-${type}">${type}</i>`).join('')}</span><small>BST ${pokemon.bst}</small></article>`).join('')}</div></section>`;
  const card = (kind, definition, state) => `<article class="endgame-trial endgame-trial--${definition.key}"><h3>${definition.title}</h3><p>Desafio opcional de elite para ampliar seu elenco estratégico.</p><small class="trial-difficulty">DIFICULDADE: ${definition.difficulty}</small><strong>${state.rewardClaimed ? 'CONCLUÍDA' : state.completed ? 'VITÓRIA — RECOMPENSA PENDENTE' : 'RECOMPENSA DISPONÍVEL'}</strong><button class="campaign-secondary" data-trial="${kind}">${state.rewardClaimed ? 'REENFRENTAR' : state.completed ? 'ESCOLHER RECOMPENSA' : 'ENFRENTAR'}</button></article>`;

  const renderPicker = View.prototype.renderPicker;
  View.prototype.renderPicker = function () {
    const definition = trial[this.pending && this.pending.kind];
    if (!definition) return renderPicker.call(this);

    const roster = this.manager.getRoster();
    const trialState = this.manager.getState().endgameTrials?.[definition.key] || {};
    const isRewardClaimed = Boolean(trialState.rewardClaimed);

    const previewCards = definition.team.map(pokemon => `
      <article class="opponent-preview-card">
        <img src="${pokemon.sprite}" alt="${cap(pokemon.name)}" loading="lazy">
        <strong>${cap(pokemon.name)}</strong>
        <span>${pokemon.types.map(type => `<i class="type-chip type-${type}">${type}</i>`).join('')}</span>
        <small>BST ${pokemon.bst}</small>
      </article>
    `).join('');

    let rewardCallout = '';
    if (isRewardClaimed && !trialState.rewardPokemonId) {
      rewardCallout = '<div class="trial-reward-callout claimed">Você já possui as três formas. Revanche disponível sem novo recrutamento.</div>';
    } else if (isRewardClaimed) {
      const claimedMon = C.byId(trialState.rewardPokemonId);
      rewardCallout = `<div class="trial-reward-callout claimed"><i class="fa-solid fa-trophy"></i> Recompensa desta Prova já resgatada (${claimedMon ? cap(claimedMon.name) : 'Pokémon'}). Esta batalha é uma revanche sem nova recompensa.</div>`;
    } else {
      rewardCallout = `<div class="trial-reward-callout highlight"><i class="fa-solid fa-gift"></i> <strong>Recompensa ao vencer:</strong> Escolha um dos três guardiões da Prova para o seu elenco permanente.</div>`;
    }

    const tacticalTip = {
      LEGENDARY_TRIAL: 'Para enfrentar Eternamax: recrute Calyrex Cavaleiro Glacial. Na preparação do elenco, escolha Assault Vest e Tera Terrestre; coloque-o primeiro na equipe e ative a Terastalização na batalha.',
      MYTHICAL_TRIAL: 'Para enfrentar Calyrex Shadow: recrute Incineroar e prepare Leftovers. Darkest Lariat é sua opção de dano Sombrio. Ele pode acompanhar Calyrex Glacial na equipe contra o Super.',
      TITANS_TRIAL: 'Para enfrentar Zacian: recrute Reshiram e prepare Choice Specs. Blue Flare pressiona o adversário, mas pode errar. O item prende a escolha de golpe até a troca.'
    }[this.pending.kind];
    if (tacticalTip) rewardCallout += `<p class="trial-reward-callout">${tacticalTip}</p>`;
    const previewSection = `<section class="opponent-team-preview" aria-label="Equipe adversária"><div class="opponent-team-preview__head"><p class="eyebrow">EQUIPE ADVERSÁRIA</p></div><div class="opponent-team-preview__grid">${previewCards}</div>${rewardCallout}</section>`;

    const isReady = this.pick.length === 3;
    const countText = isReady
      ? 'Equipe completa (3/3) — Pronto para a batalha!'
      : `Selecione mais ${3 - this.pick.length} Pokémon (${this.pick.length}/3)`;

    const btnText = isReady
      ? '<i class="fa-solid fa-play"></i> INICIAR BATALHA'
      : `<i class="fa-solid fa-lock"></i> Iniciar batalha (${this.pick.length}/3)`;

    this.container.innerHTML = `<section class="campaign-shell"><button id="pickerBack" class="campaign-secondary">← Voltar</button><section class="campaign-preparation campaign-preparation--trial"><div class="campaign-preparation__copy"><p class="eyebrow">PROVA ESPECIAL</p><h2>${definition.title}</h2><span class="trial-format-badge"><i class="fa-solid fa-shield-halved"></i> FORMATO: 3 CONTRA 3</span><p>Batalha de equipe: vença os três guardiões da Prova.</p><strong class="trial-difficulty">DIFICULDADE: ${definition.difficulty}</strong></div>${previewSection}</section><div class="campaign-hero picker-choice"><div class="picker-header-block"><p class="eyebrow">SUA EQUIPE</p><h2 class="picker-main-title">Escolha 3 Pokémon</h2><p class="picker-subtitle"><i class="fa-solid fa-crown"></i> O primeiro selecionado será o líder.</p></div><div class="picker-counter-badge ${isReady ? 'is-ready' : ''}" role="status" aria-live="polite"><span class="counter-num">${this.pick.length}/3</span> selecionados</div></div><div class="campaign-grid draft-grid">${roster.map(pokemon => this.card(pokemon, this.pick.includes(pokemon.id))).join('')}</div><div class="picker-action-bar compact-picker-dock" id="pickerActionBar"><div class="picker-dock-info"><i class="fa-solid fa-shield-halved"></i> Equipe: <strong>${this.pick.length}/3</strong></div><button id="startCampaignBattle" class="campaign-primary picker-dock-btn ${isReady ? 'ready-to-battle' : ''}" ${isReady ? '' : 'disabled'}>${btnText}</button></div></section>`;

    this.container.querySelector('#pickerBack').onclick = () => { this.pending = null; this.pick = []; this.render(); };
    this.container.querySelectorAll('.draft-grid .campaign-mon').forEach(button => {
      button.onclick = () => {
        const id = Number(button.dataset.id);
        this.pick = this.pick.includes(id) ? this.pick.filter(value => value !== id) : (this.pick.length < 3 ? [...this.pick, id] : this.pick);
        this.render();
      };
    });
    this.setupBattleStart(isReady, 3, async () => {
      try {
        if (this.pick.length !== 3) throw new Error('Selecione exatamente 3 Pokémon.');
        await this.coordinator.start(this.pending.kind, null, this.pick);
        this.pending = null;
        window.switchAppTab('battle');
      } catch (error) { alert(error.message); }
    });
  };

  const renderReward = View.prototype.renderReward;
  View.prototype.renderReward = function (reward) {
    const definition = trial[reward && reward.kind];
    if (!definition) return renderReward.call(this, reward);

    const candidates = this.manager.getRewardCandidates();
    if (candidates.length === 1) {
      const candidate = candidates[0];
      const p = C.byId(candidate.id);
      this.container.innerHTML = `
        <section class="campaign-shell">
          <div class="campaign-hero">
            <p class="eyebrow">RECOMPENSA DA PROVA CONQUISTADA</p>
            <h2>${definition.label}: ${cap(p.name)}</h2>
            <p>Confirme o resgate deste Pokémon conquistado na Prova para o seu elenco permanente.</p>
          </div>
          <div class="trial-reward-confirm-container">
            <div class="campaign-mon trial-single-reward-card">
              <img src="${p.sprite}" alt="${cap(p.name)}">
              <strong>${cap(p.name)}</strong>
              <span>${p.types.map(type => `<i class="type-chip type-${type}">${type}</i>`).join('')}</span>
              <small>BST ${p.bst}</small>
              <button id="btnClaimTrialReward" class="campaign-primary ready-to-battle" style="margin-top: 1rem; width: 100%;">
                <i class="fa-solid fa-gift"></i> Confirmar e Resgatar ${cap(p.name)}
              </button>
            </div>
          </div>
        </section>
      `;
      this.container.querySelector('#btnClaimTrialReward').onclick = () => {
        this.confirmRecruit(p.id);
      };
      return;
    }

    renderReward.call(this, reward);
    const heroH2 = this.container.querySelector('.campaign-hero h2');
    if (heroH2) heroH2.textContent = `Escolha seu Pokémon — ${definition.label}`;
  };
})();
/* PBA-015H — Shadow presentation only; no campaign or battle rules are changed. */
(function () {
  const View = window.PBACampaign && window.PBACampaign.CampaignView;
  if (!View) return;
  const C = window.PBACampaign;
  const cap = value => String(value).replace(/-/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
  const team = C.SHADOW_TEAM;
  const preview = `<section class="opponent-team-preview shadow-team-preview" aria-label="Equipe adversária Shadow"><p class="eyebrow">EQUIPE ADVERSÁRIA</p><div class="opponent-team-preview__grid">${team.map(pokemon => `<article class="opponent-preview-card"><img src="${pokemon.sprite}" alt="${cap(pokemon.name)}"><strong>${cap(pokemon.name)}</strong><span>${pokemon.types.map(type => `<i class="type-chip type-${type}">${type}</i>`).join('')}</span><small>BST ${pokemon.bst}</small></article>`).join('')}</div></section>`;
  const portrait = () => C.renderTrainerAvatar(C.getSpecialTrainerVisual('SHADOW'), { size: 'LARGE', shape: 'PORTRAIT', decorative: true });
  const aura = '<aside class="shadow-aura-callout" role="note"><strong>AURA SOMBRIA</strong><span>Todos os ataques inimigos são no mínimo Super Efetivos.</span></aside>';
  /* shadow-spotlight presentation is delegated to CampaignMapView */
  const renderPicker = View.prototype.renderPicker;
  View.prototype.renderPicker = function () {
    if (!this.pending || this.pending.kind !== 'SHADOW') return renderPicker.call(this);
    const roster = this.manager.getRoster();
    const isReady = this.pick.length === 3;
    const countText = isReady ? 'Equipe completa (3/3) — Pronto para o confronto final!' : `Selecione mais ${3 - this.pick.length} Pokémon (${this.pick.length}/3)`;
    this.container.innerHTML = `<section class="campaign-shell"><button id="pickerBack" class="campaign-secondary">← Voltar</button><section class="campaign-preparation campaign-preparation--shadow">${portrait()}<div class="campaign-preparation__copy"><p class="eyebrow">PREPARAR DESAFIO FINAL</p><h2>SHADOW SUPER TRAINER</h2><p>O verdadeiro desafio final.</p>${aura}</div>${preview}</section><div class="campaign-hero picker-choice"><div class="picker-header-block"><h2 class="picker-main-title">Escolha 3 Pokémon</h2><p class="picker-subtitle"><i class="fa-solid fa-crown"></i> O primeiro selecionado será o líder.</p></div><div class="picker-counter-badge ${isReady ? 'is-ready' : ''}" role="status" aria-live="polite"><span class="counter-num">${this.pick.length}/3</span> selecionados</div></div><div class="campaign-grid draft-grid">${roster.map(pokemon => this.card(pokemon, this.pick.includes(pokemon.id))).join('')}</div><div class="picker-action-bar compact-picker-dock" id="pickerActionBar"><div class="picker-dock-info"><i class="fa-solid fa-skull"></i> Equipe: <strong>${this.pick.length}/3</strong></div><button id="startCampaignBattle" class="campaign-danger picker-dock-btn ${isReady ? 'ready-to-battle' : ''}" ${this.pick.length === 3 ? '' : 'disabled'}>${isReady ? '<i class="fa-solid fa-skull"></i> INICIAR DESAFIO FINAL' : `<i class="fa-solid fa-lock"></i> Iniciar desafio final (${this.pick.length}/3)`}</button></div></section>`;
    this.container.querySelector('#pickerBack').onclick = () => { this.pending = null; this.render(); };
    this.container.querySelectorAll('.campaign-mon').forEach(button => button.onclick = () => { const id = Number(button.dataset.id); this.pick = this.pick.includes(id) ? this.pick.filter(value => value !== id) : (this.pick.length < 3 ? [...this.pick, id] : this.pick); this.render(); });
    this.setupBattleStart(isReady, 3, async () => { try { await this.coordinator.start(this.pending.kind, this.pending.id, this.pick); this.pending = null; window.switchAppTab('battle'); } catch (error) { alert(error.message); } });
  };
})();
/* PBA-015I — Final Stand narrative and one-leader preparation. */
(function () {
  const View = window.PBACampaign && window.PBACampaign.CampaignView;
  if (!View) return;
  const C = window.PBACampaign;
  const cap = value => String(value).replace(/-/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
  const portrait = () => C.renderTrainerAvatar(C.getSpecialTrainerVisual('SHADOW'), { size: 'LARGE', shape: 'PORTRAIT', decorative: true });
  const aura = '<aside class="shadow-aura-callout" role="note"><strong>AURA SOMBRIA</strong><span>Todos os ataques inimigos são no mínimo Super Efetivos.</span></aside>';
  const enemyPreview = () => `<section class="opponent-team-preview shadow-team-preview" aria-label="Equipe adversária Shadow"><p class="eyebrow">EQUIPE ADVERSÁRIA</p><div class="opponent-team-preview__grid">${C.SHADOW_TEAM.map(pokemon => `<article class="opponent-preview-card"><img src="${pokemon.sprite}" alt="${cap(pokemon.name)}"><strong>${cap(pokemon.name)}</strong><span>${pokemon.types.map(type => `<i class="type-chip type-${type}">${type}</i>`).join('')}</span></article>`).join('')}</div></section>`;
  const render = View.prototype.render;
  View.prototype.render = function () {
    const state = this.manager.getState();
    if (state.status === 'SHADOW_AVAILABLE' && state.shadowTrainer.revealed && state.shadowTrainer.revealSeen && !state.shadowTrainer.reinforcementsSeen && !this.pending) {
      const guests = this.manager.getShadowGuests();
      this.container.innerHTML = `<section class="campaign-shell shadow-reinforcements"><section class="campaign-preparation campaign-preparation--shadow">${portrait()}<div class="campaign-preparation__copy"><p class="eyebrow">ANOMALIA CRÍTICA</p><h2>REFORÇOS CHEGARAM</h2><p>Os Pokémon das Provas retornaram para lutar ao seu lado.</p>${aura}</div></section><section class="final-stand-rule" role="note"><strong>BATALHA FINAL — REGRA ESPECIAL</strong><span>Todos os Pokémon do seu elenco poderão lutar. Quando um cair, escolha o próximo.</span></section><h3>REFORÇOS TEMPORÁRIOS — ${guests.length}</h3><div class="campaign-grid draft-grid guest-grid">${guests.map(pokemon => `<article class="campaign-mon guest-card"><img src="${pokemon.sprite}" alt="${cap(pokemon.name)}"><strong>${cap(pokemon.name)}</strong><span>${pokemon.types.map(type => `<i class="type-chip type-${type}">${type}</i>`).join('')}</span><small>REFORÇO TEMPORÁRIO · ${pokemon.trialLabel}</small></article>`).join('') || '<p>Nenhuma Prova concluída ainda. Seu elenco permanente continua disponível.</p>'}</div><button id="ackShadowReinforcements" class="campaign-danger">PREPARAR O FINAL STAND</button></section>`;
      this.container.querySelector('#ackShadowReinforcements').onclick = () => this.manager.acknowledgeShadowReinforcements();
      return;
    }
    return render.call(this);
  };
  const renderPicker = View.prototype.renderPicker;
  View.prototype.renderPicker = function () {
    if (!this.pending || this.pending.kind !== 'SHADOW') return renderPicker.call(this);
    const permanent = this.manager.getRoster();
    const guests = this.manager.getShadowGuests();
    const army = [...permanent, ...guests];
    const selected = this.pick[0];
    const armyCard = pokemon => `<button class="campaign-mon ${selected === pokemon.id ? 'selected' : ''} ${pokemon.temporary ? 'guest-card' : ''}" data-id="${pokemon.id}"><img src="${pokemon.sprite}" alt="${cap(pokemon.name)}"><strong>${cap(pokemon.name)}</strong><span>${pokemon.types.map(type => `<i class="type-chip type-${type}">${type}</i>`).join('')}</span><small>${pokemon.temporary ? `REFORÇO · ${pokemon.trialLabel}` : 'ELENCO PERMANENTE'}</small></button>`;
    const isReady = Boolean(selected);
    const countText = isReady ? 'Líder selecionado — Pronto para o Final Stand!' : 'Selecione 1 Líder para seu exército';
    this.container.innerHTML = `<section class="campaign-shell"><button id="pickerBack" class="campaign-secondary">← Voltar</button><section class="campaign-preparation campaign-preparation--shadow">${portrait()}<div class="campaign-preparation__copy"><p class="eyebrow">PREPARAR DESAFIO FINAL</p><h2>SHADOW SUPER TRAINER</h2><p>O verdadeiro desafio final.</p>${aura}</div>${enemyPreview()}</section><section class="final-stand-army"><p class="eyebrow">SEU EXÉRCITO</p><strong>Pokémon permanentes: ${permanent.length}</strong><strong>Reforços temporários: ${guests.length}</strong><strong>Total disponível: ${army.length}</strong></section><div class="campaign-hero picker-choice"><h2>ESCOLHA SEU LÍDER</h2><p>Todos os demais Pokémon disponíveis entrarão como reservas. ${selected ? 'Líder selecionado.' : 'Selecione 1 Pokémon.'}</p></div><div class="campaign-grid draft-grid final-stand-army-grid">${army.map(armyCard).join('')}</div><div class="picker-action-bar" id="pickerActionBar"><div class="picker-status-hint ${isReady ? 'complete' : 'incomplete'}"><i class="fa-solid ${isReady ? 'fa-circle-check' : 'fa-circle-info'}"></i><span>${countText}</span></div><button id="startCampaignBattle" class="campaign-danger ${isReady ? 'ready-to-battle' : ''}" ${selected ? '' : 'disabled'}>${isReady ? '<i class="fa-solid fa-shield-halved"></i> INICIAR FINAL STAND' : '<i class="fa-solid fa-lock"></i> SELECIONE O LÍDER'}</button></div></section>`;
    this.container.querySelector('#pickerBack').onclick = () => { this.pending = null; this.pick = []; this.render(); };
    this.container.querySelectorAll('.campaign-mon').forEach(button => button.onclick = () => { this.pick = [Number(button.dataset.id)]; this.render(); });
    this.setupBattleStart(isReady, 1, async () => { try { await this.coordinator.start('SHADOW', null, this.pick); this.pending = null; window.switchAppTab('battle'); } catch (error) { alert(error.message); } });
  };
})();

if (typeof window !== 'undefined') {
  window.PBACampaign = window.PBACampaign || {};
  window.PBACampaign.MOBILE_UI_VERSION = '2.3-mobile';
}

/* PBA-015M — Mobile Game UI Architecture (FASE 1 – FASE 12) */
(function () {
  const View = window.PBACampaign && window.PBACampaign.CampaignView;
  if (!View) return;
  const C = window.PBACampaign;
  const cap = value => String(value || '').replace(/-/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, char =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

  const trialInfo = {
    MEWTWO_TRIAL: { title: 'DESAFIO MEWTWO', subtitle: 'As Três Faces do Poder · 3 contra 3', difficulty: 'EXTREMA' },
    LEGENDARY_TRIAL: { title: 'PROVA DA RESISTÊNCIA', subtitle: '3 contra 3 · Elite', difficulty: 'DIFÍCIL' },
    MYTHICAL_TRIAL: { title: 'PROVA DAS SOMBRAS', subtitle: '3 contra 3 · Elite', difficulty: 'DIFÍCIL' },
    TITANS_TRIAL: { title: 'PROVA DAS CHAMAS', subtitle: '3 contra 3 · Elite', difficulty: 'MUITO DIFÍCIL' },
    CELESTIAL_TRIAL: { title: 'PROVA CELESTIAL', subtitle: '3 contra 3 · Elite', difficulty: 'MUITO DIFÍCIL' }
  };

  Object.assign(trialInfo, Object.fromEntries(Object.entries(window.PBACampaign.POSTGAME_TRIALS).map(([kind, d]) => [kind, { title: d.name.toLocaleUpperCase('pt-BR'), subtitle: d.subtitle + ' · 3 contra 3', difficulty: 'EXTREMA' }])));
  View.prototype.enhanceMobilePicker = function () {
    if (!this.container) return;
    const shell = this.container.querySelector('.campaign-shell');
    if (!shell || typeof shell.setAttribute !== 'function' || typeof shell.insertAdjacentHTML !== 'function') return;
    shell.classList.add('is-picker');

    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.add('campaign-mobile-open');
    }

    const state = this.manager ? this.manager.getState() : {};
    const kind = this.pending?.kind;
    const isShadowFinalStand = kind === 'SHADOW' && state.shadowTrainer?.reinforcementsSeen;
    const requiredCount = isShadowFinalStand ? 1 : 3;

    let title = 'PREPARAR DESAFIO';
    let subtitle = `${requiredCount} contra ${kind === 'WILD' ? 1 : 3}`;
    if (kind === 'MASTER') {
      const master = this.pending?.id ? this.manager.getMaster(this.pending.id) : null;
      if (master) {
        title = master.trainerName;
        subtitle = `${master.trainerTitle} · 3 contra 3`;
      }
    } else if (kind && trialInfo[kind]) {
      title = trialInfo[kind].title;
      subtitle = trialInfo[kind].subtitle;
    } else if (kind === 'SUPER') {
      title = 'SUPER TREINADOR';
      subtitle = 'O Mestre dos Mais Fortes · 3 contra 3';
    } else if (kind === 'SHADOW') {
      title = 'SHADOW SUPER TRAINER';
      subtitle = isShadowFinalStand ? 'Final Stand · 1 Líder' : 'Desafio Final · 3 contra 3';
    } else if (kind === 'WILD') {
      const wild = state.wild;
      const mon = wild?.active?.pokemonId ? (C.byId ? C.byId(wild.active.pokemonId) : null) : null;
      if (mon) {
        title = cap(mon.name);
        subtitle = 'Encontro Selvagem · 3 contra 1';
      }
    }

    if (!this._activeMobileTab) this._activeMobileTab = 'team';
    shell.setAttribute('data-mobile-active-tab', this._activeMobileTab);

    const roster = [
      ...this.manager.getRoster(),
      ...(kind === 'SHADOW' && this.manager.getShadowGuests ? this.manager.getShadowGuests() : [])
    ];
    const pickedMons = (this.pick || []).map(id => roster.find(m => m.id === id) || (C && C.byId && C.byId(id))).filter(Boolean);

    const slotsHtml = Array.from({ length: requiredCount }).map((_, i) => {
      const mon = pickedMons[i];
      if (mon) {
        return `
          <div class="mobile-team-slot is-filled" data-slot-id="${mon.id}" data-slot-index="${i}" role="button" tabindex="0" aria-label="${cap(mon.name)}, ${i === 0 ? 'Líder' : `Slot ${i + 1}`}. Toque para remover.">
            <span class="mobile-slot-badge">${i === 0 ? '👑 Líder' : `Slot ${i + 1}`}</span>
            <img src="${mon.sprite}" alt="${cap(mon.name)}" class="mobile-slot-sprite">
            <span class="mobile-slot-name">${cap(mon.name)}</span>
            <button type="button" class="mobile-slot-remove-btn" data-remove-slot="${mon.id}" aria-label="Remover ${cap(mon.name)}">×</button>
          </div>
        `;
      }
      return `
        <div class="mobile-team-slot is-empty" data-slot-index="${i}" role="button" tabindex="0" aria-label="${i === 0 ? 'Líder' : `Slot ${i + 1}`} vazio. Selecione um Pokémon abaixo.">
          <span class="mobile-slot-badge">${i === 0 ? '👑 Líder' : `Slot ${i + 1}`}</span>
          <div class="mobile-slot-empty-icon">?</div>
          <span class="mobile-slot-name">Vazio</span>
        </div>
      `;
    }).join('');

    const countText = `${this.pick.length}/${requiredCount} selecionados`;
    const isReady = this.pick.length === requiredCount;

    const topSectionHtml = `
      <div class="mobile-picker-top-section" id="mobilePickerTopSection">
        <div class="mobile-picker-header-row">
          <button type="button" class="mobile-picker-back-btn" id="mobilePickerBackBtn" aria-label="Voltar ao mapa">
            <i class="fa-solid fa-arrow-left"></i> <span>Voltar</span>
          </button>
          <div class="mobile-picker-title-block">
            <h3>${escape(title)}</h3>
            <small>${escape(subtitle)}</small>
          </div>
        </div>

        <div class="mobile-team-slots" role="region" aria-label="Sua equipe para a batalha">
          <div class="mobile-team-slots__bar">
            <span class="mobile-team-slots__title">SUA EQUIPE</span>
            <span class="mobile-team-slots__count ${isReady ? 'is-complete' : ''}">${countText}</span>
          </div>
          <div class="mobile-team-slots__grid ${requiredCount === 1 ? 'is-single' : ''}">
            ${slotsHtml}
          </div>
        </div>

        <nav class="mobile-picker-tabs-bar" role="tablist" aria-label="Abas da preparação">
          <button type="button" role="tab" class="mobile-picker-tab-btn ${this._activeMobileTab === 'team' ? 'is-active' : ''}" data-target-tab="team" aria-selected="${this._activeMobileTab === 'team'}" aria-controls="mobile-tab-team">
            <i class="fa-solid fa-users"></i>
            <span>Equipe</span>
          </button>
          <button type="button" role="tab" class="mobile-picker-tab-btn ${this._activeMobileTab === 'enemy' ? 'is-active' : ''}" data-target-tab="enemy" aria-selected="${this._activeMobileTab === 'enemy'}" aria-controls="mobile-tab-enemy">
            <i class="fa-solid fa-crosshairs"></i>
            <span>Adversário</span>
          </button>
          <button type="button" role="tab" class="mobile-picker-tab-btn ${this._activeMobileTab === 'moves' ? 'is-active' : ''}" data-target-tab="moves" aria-selected="${this._activeMobileTab === 'moves'}" aria-controls="mobile-tab-moves">
            <i class="fa-solid fa-bolt"></i>
            <span>Golpes</span>
          </button>
          <button type="button" role="tab" class="mobile-picker-tab-btn ${this._activeMobileTab === 'guide' ? 'is-active' : ''}" data-target-tab="guide" aria-selected="${this._activeMobileTab === 'guide'}" aria-controls="mobile-tab-guide">
            <i class="fa-solid fa-chart-pie"></i>
            <span>Análise</span>
          </button>
        </nav>
      </div>
    `;

    const existingTop = shell.querySelector('#mobilePickerTopSection');
    if (existingTop) existingTop.remove();

    shell.insertAdjacentHTML('afterbegin', topSectionHtml);

    if (!shell.querySelector('.mobile-tab-empty-hint.for-moves')) {
      const hint = document.createElement('div');
      hint.className = 'mobile-tab-empty-hint for-moves';
      hint.innerHTML = '<i class="fa-solid fa-bolt"></i><p>Selecione pelo menos 1 Pokémon na aba <strong>Equipe</strong> para personalizar seus golpes.</p>';
      const actionBar = shell.querySelector('#pickerActionBar') || shell.querySelector('#startCampaignBattle');
      if (actionBar) shell.insertBefore(hint, actionBar);
      else shell.appendChild(hint);
    }
    if (!shell.querySelector('.mobile-tab-empty-hint.for-guide')) {
      const hint = document.createElement('div');
      hint.className = 'mobile-tab-empty-hint for-guide';
      hint.innerHTML = '<i class="fa-solid fa-chart-pie"></i><p>Selecione Pokémon na aba <strong>Equipe</strong> para ver a análise tática completa contra este adversário.</p>';
      const actionBar = shell.querySelector('#pickerActionBar') || shell.querySelector('#startCampaignBattle');
      if (actionBar) shell.insertBefore(hint, actionBar);
      else shell.appendChild(hint);
    }

    const mobileBack = shell.querySelector('#mobilePickerBackBtn');
    const originalBack = shell.querySelector('#pickerBack');
    if (mobileBack && originalBack) {
      mobileBack.onclick = (e) => {
        e.preventDefault();
        if (typeof document !== 'undefined' && document.body) {
          document.body.classList.remove('campaign-mobile-open');
        }
        this._activeMobileTab = 'team';
        originalBack.click();
      };
    }

    if (originalBack) {
      const origOnClick = originalBack.onclick;
      originalBack.onclick = (e) => {
        if (typeof document !== 'undefined' && document.body) {
          document.body.classList.remove('campaign-mobile-open');
        }
        this._activeMobileTab = 'team';
        if (typeof origOnClick === 'function') origOnClick.call(originalBack, e);
      };
    }

    shell.querySelectorAll('.mobile-picker-tab-btn').forEach(btn => {
      btn.onclick = (e) => {
        e.preventDefault();
        const target = btn.dataset.targetTab;
        this._activeMobileTab = target;
        shell.setAttribute('data-mobile-active-tab', target);
        shell.querySelectorAll('.mobile-picker-tab-btn').forEach(t => {
          const active = t.dataset.targetTab === target;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', String(active));
        });
      };
    });

    shell.querySelectorAll('[data-remove-slot]').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = Number(btn.dataset.removeSlot);
        this.pick = this.pick.filter(x => x !== id);
        this.render();
      };
    });

    shell.querySelectorAll('.mobile-team-slot.is-filled').forEach(slot => {
      slot.onclick = () => {
        const id = Number(slot.dataset.slotId);
        this.pick = this.pick.filter(x => x !== id);
        this.render();
      };
    });

    shell.querySelectorAll('.mobile-team-slot.is-empty').forEach(slot => {
      slot.onclick = () => {
        this._activeMobileTab = 'team';
        shell.setAttribute('data-mobile-active-tab', 'team');
        shell.querySelectorAll('.mobile-picker-tab-btn').forEach(t => {
          const active = t.dataset.targetTab === 'team';
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', String(active));
        });
      };
    });
  };

  const prevPicker = View.prototype.renderPicker;
  View.prototype.renderPicker = function () {
    const res = prevPicker.call(this);
    try {
      this.enhanceMobilePicker();
    } catch (error) {
      console.error('[Campaign Mobile UI] Failed to enhance battle picker; using standard campaign picker.', error);
    }
    return res;
  };
})();


/* Confirmação de recompensa dentro da própria tela da campanha. */
(function () {
  const View = window.PBACampaign && window.PBACampaign.CampaignView;
  if (!View) return;
  View.prototype.confirmRecruit = function (pokemonId) {
    const candidate = this.manager.getRewardCandidates().find(item => item.id === pokemonId && item.selectable);
    const pokemon = candidate && window.PBACampaign.byId(pokemonId);
    if (!pokemon || !this.container) return;
    const name = this.cap(pokemon.name);
    this.container.innerHTML = `<section class="campaign-shell recruit-confirmation" aria-labelledby="recruitConfirmTitle">
      <div class="campaign-hero"><p class="eyebrow">NOVO RECRUTA</p><h2 id="recruitConfirmTitle" tabindex="-1">Recrutar ${name}?</h2>
      <p>Este Pokémon entrará no seu elenco permanente. Depois de confirmar, você não poderá trocar esta recompensa.</p></div>
      <div class="recruit-confirmation__pokemon"><img src="${pokemon.sprite}" alt="${name}"><strong>${name}</strong>
      <div>${pokemon.types.map(type => `<span class="type-chip type-${type}">${type}</span>`).join('')}</div></div>
      <p id="recruitConfirmStatus" role="status"></p>
      <div class="recruit-confirmation__actions"><button id="recruitConfirmBack" class="campaign-secondary">Voltar</button>
      <button id="recruitConfirmAccept" class="campaign-primary">Confirmar recruta</button></div>
    </section>`;
    const back = this.container.querySelector('#recruitConfirmBack');
    const accept = this.container.querySelector('#recruitConfirmAccept');
    let settled = false;
    const cancel = () => {
      if (settled) return;
      settled = true;
      this.render();
      this.container.querySelector(`[data-id="${pokemonId}"]`)?.focus?.();
    };
    back.onclick = cancel;
    accept.onclick = () => {
      if (settled) return;
      settled = true;
      accept.disabled = true;
      const result = this.manager.claimReward(pokemonId);
      if (result?.ok) this.container.querySelector('#campaignJourneyDestination')?.focus?.({ preventScroll: true });
      if (!result?.ok) {
        settled = false;
        accept.disabled = false;
        this.container.querySelector('#recruitConfirmStatus').textContent = 'Não foi possível recrutar este Pokémon. Volte e escolha uma recompensa disponível.';
      }
    };
    this.container.querySelector('.recruit-confirmation').onkeydown = event => {
      if (event.key === 'Escape') { event.preventDefault(); cancel(); }
    };
    this.container.querySelector('#recruitConfirmTitle')?.focus?.();
  };
})();

/* Colecionáveis permanecem visíveis no elenco, mas não podem ser escalados. */
(function () {
  const View = window.PBACampaign?.CampaignView;
  if (!View) return;
  const card = View.prototype.card;
  View.prototype.card = function (pokemon, selected) {
    const html = card.call(this, pokemon, selected);
    return pokemon?.collectionOnly ? html.replace('<button ', '<button disabled aria-disabled="true" title="Somente coleção" ').replace('</button>', '<small>Somente coleção</small></button>') : html;
  };
})();

/* Confirmação da equipe inicial dentro da campanha, como a confirmação de recruta. */
(function () {
  const View = window.PBACampaign && window.PBACampaign.CampaignView;
  if (!View) return;
  View.prototype.confirmDraft = function () {
    this.clearDraftDebounce();
    const C = window.PBACampaign;
    const ids = [...new Set(this.draft.map(Number))];
    const team = ids.map(id => C.DRAFT.find(pokemon => pokemon.id === id));
    if (!this.container || ids.length !== 6 || team.some(pokemon => !pokemon)) return;
    this.container.innerHTML = `<section class="campaign-shell recruit-confirmation draft-confirmation" aria-labelledby="draftConfirmTitle">
      <div class="campaign-hero"><p class="eyebrow">SUA JORNADA COMEÇA AQUI</p>
      <h2 id="draftConfirmTitle" tabindex="-1">Confirmar sua equipe inicial?</h2>
      <p>Estes serão seus seis Pokémon iniciais. A escolha é permanente: depois de começar, você não poderá substituir este elenco inicial. Novos aliados poderão entrar durante a campanha.</p></div>
      <div class="draft-confirmation__team">${team.map(pokemon => `<article class="draft-confirmation__pokemon"><img src="${pokemon.sprite}" alt="${this.cap(pokemon.name)}"><strong>${this.cap(pokemon.name)}</strong><div>${pokemon.types.map(type => `<span class="type-chip type-${type}">${type}</span>`).join('')}</div></article>`).join('')}</div>
      <p id="draftConfirmStatus" role="status"></p>
      <div class="recruit-confirmation__actions"><button id="draftConfirmBack" class="campaign-secondary">Voltar e ajustar</button><button id="draftConfirmAccept" class="campaign-primary">Confirmar e começar</button></div>
    </section>`;
    const accept = this.container.querySelector('#draftConfirmAccept');
    let settled = false;
    const cancel = () => {
      if (settled) return;
      settled = true;
      this.render();
      this.container.querySelector('#campaignConfirmDraft')?.focus?.();
    };
    this.container.querySelector('#draftConfirmBack').onclick = cancel;
    accept.onclick = () => {
      if (settled) return;
      settled = true;
      accept.disabled = true;
      const result = this.manager.start(ids);
      if (result?.ok) this.container.querySelector('#campaignJourneyDestination')?.focus?.({ preventScroll: true });
      if (!result?.ok) {
        settled = false;
        accept.disabled = false;
        const message = result?.reason === 'MASTER_REWARD_CONFLICT'
          ? 'A equipe contém todos os Pokémon de um mesmo Mestre. Volte e ajuste sua seleção para garantir uma recompensa futura.'
          : 'Não foi possível iniciar com esta equipe. Volte e confira os seis Pokémon selecionados.';
        this.container.querySelector('#draftConfirmStatus').textContent = message;
      }
    };
    this.container.querySelector('.draft-confirmation').onkeydown = event => {
      if (event.key === 'Escape') { event.preventDefault(); cancel(); }
    };
    this.container.querySelector('#draftConfirmTitle')?.focus?.();
  };
})();

/* A abertura reutiliza a confirmação e o catálogo integral da seleção inicial. */
(function () {
  const C = window.PBACampaign;
  const View = C?.CampaignView;
  if (!View || !C.CampaignJourney) return;
  const renderCatalog = View.prototype.renderDraft;
  View.prototype.renderDraft = function () {
    if (!this.openingCatalog) return C.CampaignJourney.renderOpening(this);

    renderCatalog.call(this);
    const shell = this.container.querySelector('.campaign-shell');
    shell.classList.add('campaign-draft-catalog');
    shell.insertAdjacentHTML('afterbegin', '<button id="campaignBackToOpening" class="campaign-secondary" type="button">← Voltar à chegada</button>');
    this.container.querySelector('#campaignBackToOpening').onclick = () => {
      this.clearDraftDebounce();
      this.openingCatalog = false;
      if (!C.CampaignJourney.starters.some(starter => starter.id === this.openingPartnerId &&
        starter.team.every((id, index) => id === this.draft[index]))) {
        this.openingPartnerId = null;
      }
      this.render();
      this.container.querySelector('#campaignOpenCatalog')?.focus();
    };
  };
})();

/* Post-Shadow epilogue: unlocks use the same rules as the battle manager. */
(function () {
  const C = window.PBACampaign, View = C?.CampaignView; if (!View) return;
  const complete = View.prototype.renderComplete, home = View.prototype.renderHome;
  View.prototype.renderComplete = function () {
    complete.call(this); const state = this.manager.getState(); if (!state.shadowTrainer?.defeated) return;
    const cap = value => String(value).replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    const cards = Object.entries(C.POSTGAME_TRIALS).map(([kind, d]) => {
      const progress = state.endgameTrials?.[d.key] || {}, reason = C.getPostgameLockReason(kind, state), available = this.manager.canChallenge(kind), label = reason ? 'BLOQUEADO' : progress.rewardClaimed ? 'CONCLUÍDO · REVANCHE DISPONÍVEL' : 'DESAFIO DISPONÍVEL';
      return `<article class="postgame-card postgame-card--${d.key} ${reason ? 'is-locked' : ''}"><p class="eyebrow">${label}</p><h3>${d.name}</h3><p>${d.subtitle}</p><div class="postgame-card__team">${d.team.map(p => `<figure><img src="${p.sprite}" alt="${cap(p.name)}" loading="lazy"><figcaption>${cap(p.name)}</figcaption></figure>`).join('')}</div><p id="postgame-${d.key}-requirement">${reason || 'Primeira vitória: escolha um dos três Pokémon ainda não possuídos. Revanches não repetem recompensas.'}</p><button ${kind === 'MEWTWO_TRIAL' ? 'id="postgameMewtwo"' : ''} class="campaign-primary" data-postgame="${kind}" aria-describedby="postgame-${d.key}-requirement" ${available ? '' : 'disabled'}>${reason ? 'Bloqueado' : progress.rewardClaimed ? 'Reenfrentar' : 'Enfrentar'}</button></article>`;
    }).join('');
    this.container.insertAdjacentHTML?.('beforeend', `<section class="campaign-shell postgame-hub" aria-label="Desafios após Shadow"><div class="campaign-hero"><p class="eyebrow">ALÉM DO ECLIPSE</p><h2>Uma nova jornada de desafios</h2><p>Mewtwo e Zygarde são seus primeiros caminhos. Vença um deles para abrir Zero Absoluto, avance até Necrozma e conclua os quatro para enfrentar a Ruptura da Criação.</p></div><div class="postgame-grid">${cards}</div><button id="postgameMap" class="campaign-secondary">Explorar a Glória Eterna</button></section>`);
    this.container.querySelectorAll('[data-postgame]').forEach(button => button.onclick = () => { if (!this.manager.canChallenge(button.dataset.postgame)) return; const d = C.POSTGAME_TRIALS[button.dataset.postgame]; this.pending = { kind: d.kind, id: d.key }; this.pick = []; this.render(); });
    const map = this.container.querySelector('#postgameMap'); if (map) map.onclick = () => { this.postgameMap = true; this.render(); if (this.mapView) { this.mapView.activeRegionId = 'region-postgame'; this.mapView.selectedNodeId = 'node-mewtwo'; this.mapView.render(); } };
  };
  View.prototype.renderHome = function () { home.call(this); if (this.mapView) this.mapView.onPostgame = () => { this.postgameMap = false; this.pending = null; this.render(); }; };
  const origDeactivate = View.prototype.deactivate;
  View.prototype.deactivate = function () {
    if (typeof origDeactivate === 'function') {
      origDeactivate.call(this);
    } else {
      if (typeof document !== 'undefined' && document.body) document.body.classList.remove('campaign-mobile-open');
      if (typeof this.clearDraftDebounce === 'function') this.clearDraftDebounce();
      if (this.mapView && typeof this.mapView.destroy === 'function') this.mapView.destroy();
    }
    if (typeof window !== 'undefined' && window.PBACampaign?.CampaignFullscreen?.isActive) {
      window.PBACampaign.CampaignFullscreen.exit();
    }
  };
})();

/* Old exploration saves may already own every new Super reward. */
(function () {
  const View = window.PBACampaign?.CampaignView; if (!View) return;
  const previous = View.prototype.renderReward;
  View.prototype.renderReward = function (reward) {
    const candidates = this.manager.getRewardCandidates();
    if (reward.kind !== 'SUPER' || !candidates.length || candidates.some(c => !c.owned)) return previous.call(this, reward);
    this.container.innerHTML = '<section class="campaign-shell"><div class="campaign-hero"><p class="eyebrow">VITÓRIA RECONHECIDA</p><h2>Seu elenco já reúne os três campeões</h2><p>Você já possui todas as opções de recompensa. Seu elenco será preservado e o próximo desafio será liberado.</p></div><button id="superOwnedContinue" class="campaign-primary">Continuar jornada</button></section>';
    this.container.querySelector('#superOwnedContinue').onclick = () => this.manager.claimReward(candidates[0].id);
  };
})();
