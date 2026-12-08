(function(){
 let C,Catalog;if(typeof module!=='undefined'&&module.exports){C=require('./campaign-constants.js');Catalog=require('./campaign-catalog.js')}else{C=window.PBACampaign;Catalog=window.PBACampaign}
 const ids=new Set(Object.keys(Catalog.CANONICAL_BY_ID).map(Number));
 const normalIds=new Set(Catalog.MASTERS.map(x=>x.challengeId));
 function base(){return {tacticalTrialsVersion:1,legacyTrialRewardIds:[],version:C.VERSION,status:C.CAMPAIGN_STATUS.NOT_STARTED,startedAt:null,startingRosterIds:[],challenges:{},superTrainer:{attempts:0,defeated:false,rewardPokemonId:null,rewardBattleId:null,victorySeen:false},shadowTrainer:{revealed:false,revealSeen:false,reinforcementsSeen:false,attempts:0,defeated:false,battleId:null},pendingReward:null,endgameTrials:{...Object.fromEntries(Object.values(Catalog.POSTGAME_TRIALS).map(d=>[d.key,{completed:false,rewardClaimed:false,rewardPokemonId:null,attempts:0}])),mewtwo:{completed:false,rewardClaimed:false,rewardPokemonId:null,attempts:0},legendary:{completed:false,rewardClaimed:false,rewardPokemonId:null,attempts:0},mythical:{completed:false,rewardClaimed:false,rewardPokemonId:null,attempts:0},titans:{completed:false,rewardClaimed:false,rewardPokemonId:null,attempts:0},celestial:{completed:false,rewardClaimed:false,rewardPokemonId:null,attempts:0}},processedBattleIds:[],updatedAt:null}}
 function cleanIds(a,allowed,max){const seen=new Set;return Array.isArray(a)?a.map(Number).filter(x=>Number.isInteger(x)&&allowed.has(x)&&!seen.has(x)&&(seen.add(x),true)).slice(0,max):[]}
 // Reopen the revised proofs once; old recruits remain permanent roster members.
 function migrateTacticalTrials(raw,clean){
   const legacyAllowed=new Set(Object.values(Catalog.LEGACY_TRIAL_REWARDS).flat());
   clean.legacyTrialRewardIds=cleanIds(raw.legacyTrialRewardIds,legacyAllowed,9);
   if(raw.tacticalTrialsVersion===1)return raw;
   const migrated=JSON.parse(JSON.stringify(raw));
   const kinds={legendary:'LEGENDARY_TRIAL',mythical:'MYTHICAL_TRIAL',titans:'TITANS_TRIAL'};
   for(const [key,allowed]of Object.entries(Catalog.LEGACY_TRIAL_REWARDS)){
     const previous=migrated.endgameTrials?.[key];
     const reward=Number(previous?.rewardPokemonId);
     if(previous?.rewardClaimed&&allowed.includes(reward)&&!clean.legacyTrialRewardIds.includes(reward))clean.legacyTrialRewardIds.push(reward);
     if(migrated.endgameTrials)migrated.endgameTrials[key]={completed:false,rewardClaimed:false,rewardPokemonId:null,attempts:0};
     const pending=migrated.pendingReward;
     const candidateIds=Array.isArray(pending?.candidates)?pending.candidates:[];
     if((pending?.challengeId===key||pending?.kind===kinds[key])&&[...candidateIds,pending.opponentPokemonId,pending.id].some(id=>allowed.includes(Number(id)))){
       // An earned but unclaimed victory grants a choice from the updated team.
       migrated.endgameTrials||={};
       migrated.endgameTrials[key]={completed:true,rewardClaimed:false,rewardPokemonId:null,attempts:0};
       pending.candidates=[];delete pending.opponentPokemonId;delete pending.id;
     }
   }
   return migrated;
 }
 function sanitize(raw){const d=base();if(!raw||typeof raw!=='object'||Number(raw.version)!==C.VERSION)return d;const start=cleanIds(raw.startingRosterIds,ids,C.START_SIZE);if(start.length!==C.START_SIZE)return d;raw=migrateTacticalTrials(raw,d);d.startedAt=typeof raw.startedAt==='string'?raw.startedAt:null;d.startingRosterIds=start;d.status=Object.values(C.CAMPAIGN_STATUS).includes(raw.status)?raw.status:C.CAMPAIGN_STATUS.ACTIVE;for(const master of Catalog.MASTERS){const r=raw.challenges&&raw.challenges[master.challengeId];if(!r||typeof r!=='object')continue;const reward=Number(r.rewardPokemonId);d.challenges[master.challengeId]={attempts:Math.max(0,Math.floor(Number(r.attempts)||0)),badgeEarned:!!r.badgeEarned,rewardPokemonId:master.team.some(x=>x.id===reward)?reward:null,rewardBattleId:typeof r.rewardBattleId==='string'?r.rewardBattleId:null};if(!d.challenges[master.challengeId].badgeEarned)d.challenges[master.challengeId].rewardPokemonId=null}
 const st=raw.superTrainer||{};d.superTrainer={attempts:Math.max(0,Math.floor(Number(st.attempts)||0)),defeated:!!st.defeated,rewardPokemonId:Catalog.SUPER_REWARD_IDS.includes(Number(st.rewardPokemonId))?Number(st.rewardPokemonId):null,rewardBattleId:typeof st.rewardBattleId==='string'?st.rewardBattleId:null,victorySeen:!!st.victorySeen};d.shadowTrainer={revealed:!!raw.shadowTrainer?.revealed,revealSeen:!!raw.shadowTrainer?.revealSeen,reinforcementsSeen:!!raw.shadowTrainer?.reinforcementsSeen,attempts:Math.max(0,Math.floor(Number(raw.shadowTrainer?.attempts)||0)),defeated:!!raw.shadowTrainer?.defeated,battleId:typeof raw.shadowTrainer?.battleId==='string'?raw.shadowTrainer.battleId:null};const trial=(key,team)=>{const t=raw.endgameTrials?.[key]||{};return {completed:!!t.completed,rewardClaimed:!!t.rewardClaimed,rewardPokemonId:team.some(x=>x.id===Number(t.rewardPokemonId))?Number(t.rewardPokemonId):null,attempts:Math.max(0,Math.floor(Number(t.attempts)||0))}};d.endgameTrials={mewtwo:d.shadowTrainer.defeated?trial('mewtwo',Catalog.MEWTWO_TRIAL_TEAM||[]):{completed:false,rewardClaimed:false,rewardPokemonId:null,attempts:0},legendary:trial('legendary',Catalog.LEGENDARY_TRIAL_TEAM||[]),mythical:trial('mythical',Catalog.MYTHICAL_TRIAL_TEAM||[]),titans:trial('titans',Catalog.TITANS_TRIAL_TEAM||[]),celestial:trial('celestial',Catalog.CELESTIAL_TRIAL_TEAM||[])};for(const [kind,def]of Object.entries(Catalog.POSTGAME_TRIALS)){if(def.key==='mewtwo')continue;d.endgameTrials[def.key]=!Catalog.getPostgameLockReason(kind,d)?trial(def.key,def.team):{completed:false,rewardClaimed:false,rewardPokemonId:null,attempts:0};}d.processedBattleIds=Array.isArray(raw.processedBattleIds)?[...new Set(raw.processedBattleIds.filter(x=>typeof x==='string'&&x.length<100))].slice(-C.MAX_PROCESSED):[];if(raw.pendingReward&&typeof raw.pendingReward==='object'){const kind=raw.pendingReward.kind,challengeId=raw.pendingReward.challengeId;const master=Catalog.MASTERS.find(m=>m.challengeId===challengeId);if(kind==='MASTER'&&master)d.pendingReward={kind,challengeId,candidates:master.team.map(x=>x.id)};if(kind==='SUPER'){const ids=Array.isArray(raw.pendingReward.candidates)?[...new Set(raw.pendingReward.candidates.map(Number))].filter(id=>Catalog.SUPER_REWARD_IDS.includes(id)):[];d.pendingReward={kind,challengeId:null,candidates:ids.length?ids:Catalog.SUPER_TEAM.map(x=>x.id)};}const sanitizeTrialPending=(k,cId,team)=>{const allowed=new Set(team.map(x=>x.id));const rawCand=raw.pendingReward.candidates;if(Array.isArray(rawCand)){const filtered=rawCand.map(Number).filter(id=>allowed.has(id));if(filtered.length>0){d.pendingReward={kind:k,challengeId:cId,candidates:filtered};return;}}const single=Number(raw.pendingReward.opponentPokemonId||raw.pendingReward.id);if(allowed.has(single)){d.pendingReward={kind:k,challengeId:cId,candidates:[single]};return;}d.pendingReward={kind:k,challengeId:cId,candidates:team.map(x=>x.id)};};const post=Catalog.POSTGAME_TRIALS[kind];if(post&&!Catalog.getPostgameLockReason(kind,d)&&d.endgameTrials[post.key].completed&&!d.endgameTrials[post.key].rewardClaimed)sanitizeTrialPending(kind,post.key,post.team);if(kind==='LEGENDARY_TRIAL')sanitizeTrialPending(kind,'legendary',Catalog.LEGENDARY_TRIAL_TEAM||[]);if(kind==='MYTHICAL_TRIAL')sanitizeTrialPending(kind,'mythical',Catalog.MYTHICAL_TRIAL_TEAM||[]);if(kind==='TITANS_TRIAL')sanitizeTrialPending(kind,'titans',Catalog.TITANS_TRIAL_TEAM||[]);if(kind==='CELESTIAL_TRIAL')sanitizeTrialPending(kind,'celestial',Catalog.CELESTIAL_TRIAL_TEAM||[]);}const badges=Catalog.MASTERS.filter(m=>d.challenges[m.challengeId]?.badgeEarned).length;const recruits=Catalog.MASTERS.filter(m=>d.challenges[m.challengeId]?.rewardPokemonId).length;if(d.shadowTrainer.defeated)d.status=C.CAMPAIGN_STATUS.COMPLETED;else if(d.superTrainer.rewardPokemonId){d.shadowTrainer.revealed=true;d.status=C.CAMPAIGN_STATUS.SHADOW_AVAILABLE}else if(d.superTrainer.defeated)d.status=C.CAMPAIGN_STATUS.SUPER_REWARD_PENDING;else if(badges===18&&recruits===18)d.status=C.CAMPAIGN_STATUS.SUPER_AVAILABLE;else d.status=C.CAMPAIGN_STATUS.ACTIVE;return d}
 const Store={STORAGE_KEY:C.STORAGE_KEY,getDefaultState:base,sanitize,load(){try{return sanitize(JSON.parse(localStorage.getItem(C.STORAGE_KEY)||'null'))}catch{return base()}},save(data){const clean=sanitize(data);clean.updatedAt=new Date().toISOString();try{localStorage.setItem(C.STORAGE_KEY,JSON.stringify(clean));return clean}catch{return clean}},reset(){try{localStorage.removeItem(C.STORAGE_KEY)}catch{}return base()}};
 const MoveOptions=typeof module!=='undefined'&&module.exports
  ? require('./campaign-move-options.js') : window.PBACampaign.CampaignMoveOptions;
 const Wild=typeof module!=='undefined'&&module.exports
  ? require('./campaign-wild-encounters.js') : window.PBACampaign.CampaignWildEncounters;
 const legacySanitize=Store.sanitize;
 const ownedIds=d=>[...d.startingRosterIds,...(d.legacyTrialRewardIds||[]),
  ...Object.values(d.challenges).map(r=>r.rewardPokemonId).filter(Boolean),
  d.superTrainer.rewardPokemonId,
  ...Object.values(d.endgameTrials).map(r=>r.rewardPokemonId).filter(Boolean),
  ...(d.wild?.capturedIds||[])].filter(Boolean);
 Store.getDefaultState=()=>({...base(),movePreferences:{},wild:Wild.getDefaultState()});
 Store.sanitize=raw=>{const clean=legacySanitize(raw);clean.wild=Wild.sanitize(raw?.wild,clean);clean.movePreferences=
  clean.startingRosterIds.length===C.START_SIZE
    ? MoveOptions?.sanitizePreferences?.(raw?.movePreferences,ownedIds(clean))||{} : {};return clean};
 class PersistenceError extends Error {
   constructor(reason, cause) {
     super(reason === 'SAVE_CONFLICT'
       ? 'Outra aba alterou o progresso da campanha. Carregue o save mais recente antes de continuar.'
       : 'O navegador não conseguiu gravar o progresso da campanha. Libere espaço ou verifique as permissões do site e tente de novo.', { cause });
     this.reason = reason;
   }
 }

 function readStorage() {
   try {
     const storage = globalThis.localStorage;
     if (!storage && typeof document !== 'undefined') throw new Error('Armazenamento indisponível.');
     return { storage, raw: storage?.getItem(C.STORAGE_KEY) ?? null };
   } catch (error) {
     throw new PersistenceError('SAVE_UNAVAILABLE', error);
   }
 }

 Store.readSnapshot = () => {
   let raw = null;
   try {
     ({ raw } = readStorage());
     return { raw, data: Store.sanitize(JSON.parse(raw || 'null')) };
   } catch {
     return { raw, data: Store.getDefaultState() };
   }
 };
 Store.load = () => Store.readSnapshot().data;
 Store.writeSnapshot = (data, expected) => {
   const { storage, raw } = readStorage();
   if (expected !== undefined && raw !== expected) throw new PersistenceError('SAVE_CONFLICT');
   const clean = data === null ? Store.getDefaultState() : Store.sanitize(data);
   if (data !== null) clean.updatedAt = new Date().toISOString();
   const nextRaw = data === null ? null : JSON.stringify(clean);
   try {
     if (nextRaw === null) storage?.removeItem(C.STORAGE_KEY);
     else storage?.setItem(C.STORAGE_KEY, nextRaw);
   } catch (error) {
     throw new PersistenceError('SAVE_UNAVAILABLE', error);
   }
   return { data: clean, raw: storage ? nextRaw : null };
 };
 Store.save = data => Store.writeSnapshot(data).data;
 Store.reset = () => Store.writeSnapshot(null).data;
 if(typeof module!=='undefined'&&module.exports)module.exports=Store;else{window.PBACampaign=window.PBACampaign||{};window.PBACampaign.CampaignStore=Store}
})();
/* P7 equipment sanitization extends the existing save contract without a save-version migration. */
(function(){
 const Store=typeof module!=='undefined'&&module.exports?module.exports:window.PBACampaign?.CampaignStore;
 const Rules=typeof module!=='undefined'&&module.exports?require('../battle/battle-constants.js'):window.PBABattle;
 if(!Store||!Rules?.P7)return;const previous=Store.sanitize,defaults=Store.getDefaultState;
 Store.getDefaultState=()=>({...defaults(),battlePreferences:{}});
 Store.sanitize=raw=>{const clean=previous(raw);clean.battlePreferences={};const owned=new Set([...clean.startingRosterIds,...(clean.legacyTrialRewardIds||[]),...Object.values(clean.challenges).map(x=>x.rewardPokemonId),clean.superTrainer.rewardPokemonId,...Object.values(clean.endgameTrials).map(x=>x.rewardPokemonId),...(clean.wild?.capturedIds||[])].filter(Boolean));
 if(raw?.battlePreferences&&typeof raw.battlePreferences==='object'&&!Array.isArray(raw.battlePreferences))for(const [id,value]of Object.entries(raw.battlePreferences)){if(!owned.has(Number(id)))continue;const pref=Rules.P7.validatePreference(+id,value);if(pref)clean.battlePreferences[id]=pref;}return clean;};
})();

/* P8: only a canonical, sketchable move belonging to owned Smeargle is persisted. */
(function(){
const Store=typeof module!=='undefined'&&module.exports?module.exports:window.PBACampaign.CampaignStore;
const Rules=typeof module!=='undefined'&&module.exports?require('../battle/battle-constants.js'):window.PBABattle;
const Options=typeof module!=='undefined'&&module.exports?require('./campaign-move-options.js'):window.PBACampaign.CampaignMoveOptions;
const previous=Store.sanitize,defaults=Store.getDefaultState;
Store.getDefaultState=()=>({...defaults(),sketchMoves:{}});
Store.sanitize=raw=>{const clean=previous(raw);clean.sketchMoves={};const owned=[...clean.startingRosterIds,...(clean.legacyTrialRewardIds||[]),...Object.values(clean.challenges).map(n=>n.rewardPokemonId),clean.superTrainer.rewardPokemonId,...Object.values(clean.endgameTrials).map(n=>n.rewardPokemonId),...(clean.wild?.capturedIds||[])].filter(Boolean);
if(owned.includes(235)&&Number.isInteger(raw?.sketchMoves?.[235])&&Rules.P8.canSketch(Rules,raw.sketchMoves[235]))clean.sketchMoves[235]=raw.sketchMoves[235];
clean.movePreferences=Options?.sanitizePreferences?.(raw?.movePreferences,owned,clean.sketchMoves)||clean.movePreferences;return clean;};
})();

(function(){const node=typeof module!=='undefined'&&module.exports;const facilities=node?require('./campaign-facilities'):window.PBACampaign.CampaignFacilities;facilities.installStore(node?module.exports:window.PBACampaign.CampaignStore);})();
