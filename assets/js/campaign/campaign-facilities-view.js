/* Facility screens use the existing battle coordinator and presentation pipeline. */
(function(){
 const C=window.PBACampaign,View=C.CampaignView,F=C.CampaignFacilities;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const cap=s=>String(s).replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
 const playSfx=cue=>C.CampaignGameAudio?.play?.(cue,window.battleSessionController?.compositeAdapter?.audioController);
 const team=ids=>`<div class="mini-team">${ids.map(id=>{const p=C.byId(id);return `<figure><img src="${esc(p.sprite)}" alt="${esc(cap(p.name))}" width="72" height="72"><figcaption>${esc(cap(p.name))}</figcaption></figure>`;}).join('')}</div>`;
 const leagueLadder=(round=0)=>{
  const steps=[
   {label:'Elite I',icon:'🪨',arena:'Dunas'},
   {label:'Elite II',icon:'💧',arena:'Marés'},
   {label:'Elite III',icon:'👻',arena:'Crepúsculo'},
   {label:'Elite IV',icon:'🐉',arena:'Dragões'},
   {label:'Campeão',icon:'🏆',arena:'Glória'}
  ];
  return `<div class="facility-league-ladder" aria-label="Escada da Liga da Glória Eterna">${steps.map((step,idx)=>`<div class="facility-ladder-step ${idx<round?'is-cleared':idx===round?'is-current':'is-upcoming'}"><span class="facility-ladder-step__icon" aria-hidden="true">${step.icon}</span><strong>${step.label}</strong><small>${step.arena}</small></div>`).join('')}</div>`;
 };
 const towerHud=(round=0,best=0,category='CLASSIC')=>`<div class="facility-tower-hud"><div class="facility-tower-badge is-floor"><span>ANDAR ATUAL</span><strong>${round+1}</strong></div><div class="facility-tower-badge is-record"><span>RECORDE (${category==='FREE'?'LIVRE':'EQUILIBRADA'})</span><strong>${best}</strong></div>${round>0?`<div class="facility-tower-badge is-streak"><span>SEQUÊNCIA</span><strong>🔥 ${round}</strong></div>`:''}</div>`;
 const rentalButton=(d,i,active)=>`<button type="button" class="campaign-secondary facility-rental-card" data-rental="${i}" aria-pressed="${active}"><span class="facility-rental-card__title">${esc(d.name)} · emprestada</span><span class="facility-rental-card__team">${d.team.map((id,idx)=>{const p=C.byId(id);return `<span class="facility-rental-card__mon"><img src="${esc(p?.sprite||'')}" alt="" width="40" height="40"><small>${esc(cap(p?.name||id))}</small><em>${esc(cap(d.items[idx]))}</em></span>`;}).join('')}</span></button>`;
 const previous=View.prototype.renderPicker;
 View.prototype.openFacility=function(kind){this.pending={kind,id:null};this.pick=[];this.facilityCategory='CLASSIC';this.facilityRental=null;this.render();};
 View.prototype.renderPicker=function(){
  const kind=this.pending?.kind;if(!F.isFacility(kind))return previous.call(this);
  const category=kind==='LEAGUE'?'FREE':this.facilityCategory||'CLASSIC',state=this.manager.getFacilityState(kind,category),run=state.run,enemy=this.manager.getFacilityOpponent(kind,category),name=kind==='LEAGUE'?'Liga da Glória Eterna':'Torre de Batalha';
  const available=this.manager.canChallenge(kind);
  const roster=this.manager.getRoster().filter(p=>F.allowed(p.id,category));
  const lineup=run?run.team:this.facilityRental!==null&&this.facilityRental!==undefined?F.rentals[this.facilityRental].team:this.pick;
  const rules=kind==='LEAGUE'?'Vença quatro integrantes da Elite e o campeão em sequência. Uma derrota ou sair da batalha encerra a tentativa.':'Vença para subir de andar. Uma derrota ou sair da batalha encerra a sequência; o recorde permanece. Cada categoria tem seu próprio recorde.';
  const categories=kind==='TOWER'?`<label class="facility-category-picker">Categoria <select id="facilityCategory"><option value="CLASSIC" ${category==='CLASSIC'?'selected':''}>Equilibrada — sem lendários/míticos, força-base até 600, sem Mega/Primal</option><option value="FREE" ${category==='FREE'?'selected':''}>Livre — todos os Pokémon aptos do elenco</option></select></label>`:'';
  const progress=kind==='LEAGUE'?`Etapa ${run?run.round+1:1}/5 · Títulos: ${state.championships}`:`Andar ${run?run.round+1:1} · Recorde: ${state.best} vitórias`;
  const ladderHtml=kind==='LEAGUE'?leagueLadder(run?run.round:0):towerHud(run?run.round:0,state.best,category);
  const selection=run?`<div class="facility-active-run"><p>Equipe e preparação fixadas nesta sequência. Para mudar, encerre a tentativa.</p>${team(lineup)}<div class="facility-run-actions"><button id="facilityNext" class="campaign-primary" ${available?'':'disabled'}>Enfrentar ${esc(enemy.name)}</button><button id="facilityAbandon" class="campaign-secondary">Encerrar sequência</button></div></div>`:
   `<div class="facility-selection-box"><h3>Use seu elenco ou uma equipe emprestada</h3><p>Emprestados são temporários: não entram no elenco nem liberam capturas.</p><div class="facility-rental-grid"><button type="button" class="campaign-secondary facility-own-btn" data-rental="own" aria-pressed="${this.facilityRental===null||this.facilityRental===undefined}">Usar meu elenco</button>${F.rentals.map((d,i)=>rentalButton(d,i,this.facilityRental===i)).join('')}</div>${this.facilityRental!==null&&this.facilityRental!==undefined?`<div class="facility-selected-rental">${team(lineup)}</div>`:`<p>Selecione três. O primeiro será o líder.</p><div class="campaign-grid">${roster.map(p=>this.card(p,this.pick.includes(p.id))).join('')}</div>`}<div id="pickerActionBar"><button id="startCampaignBattle" class="campaign-primary" ${lineup.length===3&&available?'':'disabled'}>Iniciar sequência</button></div></div>`;
  this.container.innerHTML=`<section class="campaign-shell campaign-facilities campaign-facilities--${kind.toLowerCase()}"><button id="facilityBack" class="campaign-secondary">← Voltar à campanha</button><div class="campaign-hero facility-banner"><p class="eyebrow">REGIÃO DA GLÓRIA ETERNA</p><h2>${name}</h2><p>${rules}</p><p class="facility-rules-meta">3 contra 3 · HP, PP e condições restaurados antes de cada luta · uma mecânica especial por equipe por luta.</p><p class="facility-rules-meta">Vitórias rendem recordes e reconhecimento, sem duplicar Pokémon de recompensa.</p>${categories}<strong class="facility-progress-pill">${progress}</strong>${ladderHtml}${kind==='LEAGUE'&&state.championships?'<p class="facility-honor-badge">🏆 Campeão da Glória Eterna</p>':''}${kind==='TOWER'&&state.best>=10?'<p class="facility-honor-badge">🏅 Veterano da Torre · 10 ou mais vitórias</p>':''}</div><section class="campaign-hero facility-opponent-card"><p class="eyebrow">PRÓXIMO DESAFIO</p><h3>Próximo adversário: ${esc(enemy.name)}</h3>${team(enemy.team)}</section>${selection}<p id="facilityError" role="alert"></p></section>`;
  this.container.querySelector('#facilityBack').onclick=()=>{playSfx('cancel');this.pending=null;this.pick=[];this.render();};
  this.container.querySelector('#facilityCategory')?.addEventListener('change',event=>{playSfx('click');this.facilityCategory=event.target.value;this.pick=[];this.facilityRental=null;this.render();});
  this.container.querySelectorAll('[data-rental]').forEach(button=>button.onclick=()=>{playSfx('select');this.facilityRental=button.dataset.rental==='own'?null:Number(button.dataset.rental);this.pick=[];this.render();});
  this.container.querySelectorAll('.campaign-mon[data-id]').forEach(button=>button.onclick=()=>{const id=Number(button.dataset.id);const removing=this.pick.includes(id);playSfx(removing?'cancel':'select');this.pick=removing?this.pick.filter(n=>n!==id):this.pick.length<3?[...this.pick,id]:this.pick;this.render();});
  const launch=async button=>{button.disabled=true;playSfx('battleLaunch');try{if(!run){const result=await this.commitCampaign(()=>this.manager.startFacilityRun(kind,this.pick,{category,rental:this.facilityRental}));if(!result.ok)throw Error(result.message||'Escolha três Pokémon válidos ou uma equipe emprestada.');}await this.coordinator.start(kind,category,lineup,{category});this.pending=null;this.pick=[];window.switchAppTab?.('battle');}catch(error){this.render();const feedback=this.container.querySelector('#facilityError');if(feedback)feedback.textContent=error.message;}};
  for(const id of ['#facilityNext','#startCampaignBattle']){const button=this.container.querySelector(id);if(button)button.onclick=()=>launch(button);}
  const abandon=this.container.querySelector('#facilityAbandon');if(abandon)abandon.onclick=()=>{playSfx('cancel');this.commitCampaign(()=>{if(this.manager.abandonFacilityRun(kind,category)){this.pick=[];this.render();}});};
 };
 const complete=View.prototype.renderComplete;
 View.prototype.renderComplete=function(){complete.call(this);if(!this.manager.getState().shadowTrainer?.defeated)return;
  const state=this.manager.getState().facilities;
  this.container.insertAdjacentHTML?.('beforeend',`<section class="campaign-shell"><div class="campaign-hero facility-epilogue-card"><p class="eyebrow">BATTLE FRONTIER</p><h2>Liga e Torre da Glória Eterna</h2><p>Liga: ${state.league.championships} títulos · Torre Equilibrada: ${state.tower.CLASSIC.best} · Torre Livre: ${state.tower.FREE.best}</p><div class="facility-epilogue-actions"><button class="campaign-primary" data-facility="LEAGUE">Liga — Elite e campeão</button><button class="campaign-secondary" data-facility="TOWER">Torre de Batalha</button></div></div></section>`);
  this.container.querySelectorAll('[data-facility]').forEach(button=>button.onclick=()=>{playSfx('select');this.openFacility(button.dataset.facility);});
 };
})();
