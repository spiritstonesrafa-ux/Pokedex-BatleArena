(function (C) {
  'use strict';

  const starters = [
    { id: 257, role: 'Pressão física', detail: 'Golpes de Fogo e Lutador.', team: [257, 350, 407, 135, 472, 282] },
    { id: 260, role: 'Linha de frente', detail: 'Água e Terra com boa resistência.', team: [260, 59, 448, 407, 430, 468] },
    { id: 254, role: 'Ataques velozes', detail: 'Golpes especiais de Planta.', team: [254, 350, 448, 405, 461, 468] }
  ];

  const briefings = {
    normal: 'Blissey aguenta bem ataques especiais. Traga um golpe físico do tipo Lutador para abrir espaço.',
    fire: 'Chandelure é imune a golpes Normais e Lutadores. Um golpe de Água ameaça os três adversários.',
    water: 'Gastrodon é imune a golpes Elétricos e tem fraqueza dupla a Planta. Guarde uma resposta para ele.',
    electric: 'Golpes de Terra atingem com vantagem todo o time de Volt.',
    grass: 'Roserade e Lilligant sofrem contra Fogo. Contra Flapple, que também é Dragão, prefira Gelo.',
    ice: 'Avalugg tem Defesa física alta. Um ataque especial de Fogo, Aço ou Lutador explora o outro lado.',
    fighting: 'Hawlucha combina Lutador e Voador. Golpes Psíquicos ameaçam os três adversários.',
    poison: 'Crobat é imune a Terra. Reserve um golpe Psíquico para ter vantagem contra os três.',
    ground: 'Flygon tem fraqueza dupla a Gelo. Água é uma opção contra Krookodile e Mudsdale.',
    flying: 'Skarmory resiste a Gelo. Um golpe Elétrico tem vantagem contra os três voadores.',
    psychic: 'Slowking também é Água e sofre contra Elétrico. Golpes Fantasmas têm vantagem contra os três.',
    bug: 'Scizor tem fraqueza dupla a Fogo. Contra Heracross, Voador explora outra fraqueza dupla.',
    rock: 'Gigalith tem Defesa física alta. Golpes especiais de Água ou Planta exploram sua Defesa Especial.',
    ghost: 'Mimikyu é imune a Dragão e a Lutador. Golpes Fantasmas têm vantagem contra os três.',
    dragon: 'Dragonite e Garchomp têm fraqueza dupla a Gelo. Leve cobertura para os dois.',
    dark: 'Kingambit tem fraqueza dupla a Lutador. Esse tipo também ameaça Houndoom e Liepard.',
    steel: 'Metagross e Excadrill são vulneráveis a Terra. Contra Aegislash, golpes Lutadores passam em falso.',
    fairy: 'Mawile é imune a Veneno por ser de Aço. Leve Terra ou Fogo para enfrentá-la.'
  };

  const statRoles = {
    hp: ['HP', 'Boa reserva de HP para absorver dano.'],
    attack: ['Ataque', 'Encaixa em um trio que precisa de dano físico.'],
    defense: ['Defesa', 'Ajuda a segurar golpes físicos.'],
    specialAttack: ['Ataque Especial', 'Encaixa em um trio que precisa de dano especial.'],
    specialDefense: ['Defesa Especial', 'Ajuda a segurar golpes especiais.'],
    speed: ['Velocidade', 'Tem velocidade para agir cedo em muitos confrontos.']
  };

  function describeRecruit(id) {
    const stats = C.CampaignFixedBattleCatalog.byId[id]?.stats;
    if (!stats) return '';
    const [key, value] = Object.entries(stats).reduce((best, entry) => entry[1] > best[1] ? entry : best);
    const [label, role] = statRoles[key];
    return `${role} ${label} base ${value}.`;
  }

  function renderOpening(view) {
    const selected = starters.find(starter => starter.id === view.openingPartnerId);
    const region = C.CampaignMapCatalog.regions[0];
    const choice = selected ? selected.team.map(C.byId) : [];
    view.container.innerHTML = `
      <section class="campaign-shell campaign-opening" aria-labelledby="campaignOpeningTitle">
        <header class="campaign-opening__cover">
          <img src="${region.bgImage}" alt="" fetchpriority="high">
          <div class="campaign-opening__copy">
            <p>${region.name}</p>
            <h2 id="campaignOpeningTitle" tabindex="-1">Circuito dos Mestres</h2>
            <p>Aster espera na primeira arena. Escolha um parceiro para disputar a Insígnia do Horizonte.</p>
          </div>
        </header>
        <div class="campaign-opening__choices">
          ${starters.map(({ id, role, detail }) => {
            const pokemon = C.byId(id);
            return `<button class="campaign-partner" type="button" data-partner-id="${id}" aria-pressed="${id === selected?.id}">
              <span class="campaign-partner__image" data-partner-type="${pokemon.types[0]}"><img src="${pokemon.sprite}" width="96" height="96" alt=""></span>
              <span class="campaign-partner__name">${view.cap(pokemon.name)}</span>
              <strong>${role}</strong><span class="campaign-partner__detail">${detail}</span>
            </button>`;
          }).join('')}
        </div>
        <section class="campaign-opening__team" aria-label="Equipe inicial sugerida">
          <p aria-live="polite">${selected ? 'Sua equipe sugerida' : 'Escolha um parceiro para ver os cinco aliados sugeridos.'}</p>
          ${choice.length ? `<ul>${choice.map(pokemon => `<li><img src="${pokemon.sprite}" width="44" height="44" alt=""><span>${view.cap(pokemon.name)}</span></li>`).join('')}</ul>` : ''}
        </section>
        <div class="campaign-opening__actions">
          <button id="campaignConfirmDraft" type="button" class="campaign-primary" ${selected ? '' : 'disabled'}>Revisar equipe e começar</button>
          <button id="campaignOpenCatalog" type="button" class="campaign-secondary">${selected ? 'Ajustar equipe no catálogo' : 'Montar equipe pelo catálogo'}</button>
        </div>
      </section>`;
    view.container.querySelectorAll('[data-partner-id]').forEach(button => {
      button.onclick = () => {
        const id = Number(button.dataset.partnerId);
        const starter = starters.find(candidate => candidate.id === id);
        view.openingPartnerId = id;
        view.draft = [...starter.team];
        view.render();
        view.container.querySelector(`[data-partner-id="${id}"]`)?.focus({ preventScroll: true });
      };
    });
    view.container.querySelector('#campaignConfirmDraft').onclick = () => view.confirmDraft();
    view.container.querySelector('#campaignOpenCatalog').onclick = () => {
      view.openingCatalog = true;
      view.render();
      view.container.querySelector('#draftSearch')?.focus();
    };
  }

  C.CampaignJourney = { starters, briefings, describeRecruit, renderOpening };
})(window.PBACampaign);
