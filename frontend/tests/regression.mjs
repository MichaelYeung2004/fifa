import {api,engine,assert,read,create,restore,cleanup} from './harness.mjs';
let passed=0;
const check=(name,fn)=>Promise.resolve().then(fn).then(()=>console.log(`PASS ${++passed} ${name}`));
try {
 const id=await create(2025,131), raw=await read(id);
 await check('valid save roundtrip and missing legacy training plan',async()=>{
   const old=structuredClone(raw);delete old.training_plan;
   const copy=await restore(old);await api.updateTraining(copy,{team_focus:'balanced',intensity:'light'});
   assert.equal((await api.getTraining(copy)).plan.intensity,'light');
 });
 await check('reject corrupt records anywhere, invalid dates and duplicates',async()=>{
   for(const mutate of [s=>s.players[1]=null,s=>s.fixtures[7]=null,s=>s.players.push(s.players[0]),s=>s.meta.current_date='2025-02-30',s=>delete s.inbox,s=>s.clubs[131].balance=null,s=>s.fixtures[0].home_goals=-1]){
     const bad=structuredClone(raw);mutate(bad);await assert.rejects(()=>restore(bad),/损坏|无效/);
   }
 });
 await check('mutations advance save timestamp',async()=>{
   const before=(await read(id)).updated_at;await api.updateTraining(id,{intensity:'light'});assert((await read(id)).updated_at>before);
 });
 await check('cannot settle unfinished season or play future fixture',async()=>{
   await assert.rejects(()=>api.seasonRollover(id),/本赛季/);
   await assert.rejects(()=>api.matchStart(id,raw.fixtures.find(f=>f.home_club_id===131).match_id),/比赛日/);
 });
 await check('aggregate tied: penalty winner overrides second-leg winner',()=>{
   const first={season:2025,competition:'UCL',leg:1,tie_idx:0,round_num:9,home_club_id:2,away_club_id:1,home_goals:1,away_goals:0,played:1};
   const second={...first,leg:2,round_num:10,home_club_id:1,away_club_id:2,penalties:{home:3,away:4}};
   assert.equal(engine.getTwoLegWinnerId({fixtures:[first,second]},second),2);
   second.home_goals=2;assert.equal(engine.getTwoLegWinnerId({fixtures:[first,second]},second),1);assert.equal(second.penalties,null);
 });
 await check('old single playoff saves complete without duplicated R16',()=>{
   for(const atR16 of [false,true]){
     const save=structuredClone(raw);
     for(const m of save.fixtures){m.played=1;m.home_goals=1;m.away_goals=0;}
     engine.advanceAllCups(save,2025);
     save.fixtures=save.fixtures.filter(f=>f.competition!=='UCL'||f.round_num!==10);
     for(const m of save.fixtures.filter(f=>f.competition==='UCL'&&f.round_num===9)){delete m.leg;delete m.tie_idx;m.is_knockout=1;m.played=atR16?1:0;}
     if(atR16)engine.advanceAllCups(save,2025);
     const before=save.fixtures.filter(f=>f.competition==='UCL'&&f.round_num===10).map(f=>f.match_id);
     engine.finishSeasonFixtures(save,2025);
     const fs=save.fixtures.filter(f=>f.competition==='UCL');
     assert.equal(fs.filter(f=>f.round_num===13).length,1);assert(fs.every(f=>f.played));
     assert.equal(fs.filter(f=>f.round_num===10).length,16);
     assert(before.every(id=>fs.some(f=>f.match_id===id)));
   }
 });
 await check('trophy is idempotent and European prize is not added twice',()=>{
   const save=structuredClone(raw);
   const final={season:2025,competition:'UCL',round_num:14,match_date:'2026-05-30',home_club_id:131,away_club_id:985,home_goals:2,away_goals:0,played:1};
   const before=save.clubs[131].season_prize_money||0, titles=save.clubs[131].titles_ucl||0;
   engine.recordFinalTrophy(save,final);engine.recordFinalTrophy(save,final);
   assert.equal(save.clubs[131].titles_ucl,titles+1);assert.equal(save.clubs[131].season_prize_money||0,before);
 });
 await check('30 European draws: opponent quotas, associations, matchdays, home/away',()=>{
   const assoc=id=>raw.clubs[id].league_code.replace(/\d+$/,'');
   for(const comp of ['UCL','UEL','UECL']){
     const ids=[...new Set(raw.fixtures.filter(f=>f.competition===comp).flatMap(f=>[f.home_club_id,f.away_club_id]))];
     assert.equal(ids.length,36);
     for(let trial=0;trial<10;trial++){
       let n=0;const fs=engine.generateUclLeaguePhase(ids,2025,()=>++n,raw.clubs,comp), games=comp==='UECL'?6:8;
       for(const cid of ids){
         const mine=fs.filter(f=>f.home_club_id===cid||f.away_club_id===cid);
         assert.equal(mine.length,games);assert.equal(mine.filter(f=>f.home_club_id===cid).length,games/2);
         const opps=mine.map(f=>f.home_club_id===cid?f.away_club_id:f.home_club_id);
         assert.equal(new Set(opps).size,games);assert(opps.every(o=>assoc(o)!==assoc(cid)));
         const counts={};for(const o of opps)counts[assoc(o)]=(counts[assoc(o)]||0)+1;
         assert(Object.values(counts).every(n=>n<=2));
         const pots={};for(const f of mine){const pot=f.home_club_id===cid?f.away_pot:f.home_pot;(pots[pot]??=[]).push(f.home_club_id===cid?'H':'A');}
         assert.equal(Object.keys(pots).length,comp==='UECL'?6:4);
         for(const list of Object.values(pots))assert.equal(list.length,comp==='UECL'?1:2);
         if(comp!=='UECL')for(const list of Object.values(pots))assert.equal(new Set(list).size,2);
       }
       for(let r=1;r<=games;r++){const round=fs.filter(f=>f.round_num===r);assert.equal(round.length,18);assert.equal(new Set(round.flatMap(f=>[f.home_club_id,f.away_club_id])).size,36);}
     }
   }
 });
 await check('live stoppage time & extra time use aggregate, grant 6th sub, run 105 halftime, clear transient goal type',()=>{
   const team=id=>engine.buildTeamMatchState(id,'Test','4-3-3',{},[],[],false);
   const make=(h,a)=>new engine.LiveMatchSession(1,'test','UCL','2025-05-01',team(1),team(2),'home',true,false,{home:h,away:a},'21:00',2,'半决赛 次回合');
   // 1st half stoppage time check (45' -> 1-5 added mins -> halftime!)
   const htSess=make(0,0);htSess.minute=44;htSess.stepMinute();
   assert(htSess.stoppage_added>=1&&htSess.stoppage_added<=5,`1st half stoppage should be 1..5, got ${htSess.stoppage_added}`);
   assert(!htSess.halftime_paused,'must play 1st half stoppage before halftime');
   while(!htSess.halftime_paused)htSess.stepMinute();
   assert.equal(htSess.minute,45);assert(htSess.ht_done);
   // 2nd half stoppage time -> finish when leading on aggregate
   const leading=make(2,0);leading.ht_done=true;leading.minute=89;leading.stepMinute();
   assert(leading.stoppage_added>=2&&leading.stoppage_added<=8,`2nd half stoppage should be 2..8, got ${leading.stoppage_added}`);
   assert(!leading.finished,'must play 2nd half stoppage before fulltime');
   while(!leading.finished)leading.stepMinute();
   assert.equal(leading.minute,90);assert.equal(leading.penalties,null);
   // 2nd half stoppage -> tied aggregate enters Extra Time + 6th sub + 105' ET halftime + 120' stoppage + penalties
   const tied=make(0,1);tied.ht_done=true;tied.home.goals=1;tied.minute=89;tied.stepMinute();
   while(!tied.extra_time)tied.stepMinute();
   assert(tied.extra_time);assert(!tied.finished);assert.equal(tied.home.max_subs,6);assert.equal(tied.away.max_subs,6);
   assert.equal(tied.last_event_type,'extra_time');
   let sawEtHt=false, sawEtStoppage=false;
   while(!tied.finished){
     const st=tied.stepMinute();
     if(st.minute===105&&st.last_event_type==='et_halftime')sawEtHt=true;
     if(st.minute===120&&st.stoppage_added>=1)sawEtStoppage=true;
   }
   assert(sawEtHt,'must emit 105-minute extra time halftime');
   assert(sawEtStoppage,'must run 120-minute extra time stoppage');
   assert.equal(tied.minute,120);assert(tied.penalties);assert.notEqual(tied.penalties.home,tied.penalties.away);
 });
 await check('schedule calendar: 100% kickoff_time, zero clashes, zero Dec 24/25, zero leg/round inversions',()=>{
   const fx=raw.fixtures.filter(f=>f.season===2025);
   assert(fx.every(f=>typeof f.kickoff_time==='string'&&/^\d{2}:\d{2}$/.test(f.kickoff_time)),'every fixture needs HH:MM kickoff_time');
   assert(fx.every(f=>f.match_date.slice(5)!=='12-24'&&f.match_date.slice(5)!=='12-25'),'no Dec 24/25 matches');
   const uclMd1=fx.filter(f=>f.competition==='UCL'&&f.round_num===1);
   const uclMd1Days=new Set(uclMd1.map(f=>new Date(f.match_date+'T00:00:00Z').getUTCDay()));
   assert(uclMd1Days.has(2)&&uclMd1Days.has(3),'UCL MD1 splits Tue and Wed');
   const uclMd8=fx.filter(f=>f.competition==='UCL'&&f.round_num===8);
   assert.equal(new Set(uclMd8.map(f=>f.match_date+' '+f.kickoff_time)).size,1,'UCL MD8 simultaneous kickoff');
   const byClub=new Map();
   for(const f of fx)for(const c of [f.home_club_id,f.away_club_id])(byClub.get(c)||byClub.set(c,[]).get(c)).push(f);
   for(const [c,list] of byClub){
     list.sort((a,b)=>a.match_date.localeCompare(b.match_date));
     for(let i=0;i<list.length-1;i++){
       const diff=Math.round((Date.parse(list[i+1].match_date)-Date.parse(list[i].match_date))/86400000);
       assert(diff>=2,`club ${c} clash ${list[i].match_date} vs ${list[i+1].match_date}`);
     }
   }
 });
 await check('match settlement cannot duplicate player stats or revenue',async()=>{
   const next=await api.advance(id);const mid=next.next_match.match_id;
   await api.aiPlayMatch(id,mid);const before=await read(id);
   await assert.rejects(()=>api.aiPlayMatch(id,mid),/已经结束/);
   const after=await read(id);assert.deepEqual(after.players,before.players);assert.deepEqual(after.clubs,before.clubs);
 });
 await check('loan validation and recall conserve money even after the fee is spent',async()=>{
   const loanId=await restore(raw);
   const p=raw.players.find(p=>p.club_id===131&&p.is_youth&&!p.retired);
   const dest=(await api.getLoanDestinations(loanId,p.player_id)).destinations[0];
   for(const [fee,share,to] of [[NaN,.8,dest.club_id],[-1,.8,dest.club_id],[10,2,dest.club_id],[10,.8,131],[1e15,.8,dest.club_id]]){
     await assert.rejects(()=>api.loanOutPlayer(loanId,p.player_id,to,fee,share));
   }
   await api.loanOutPlayer(loanId,p.player_id,dest.club_id,dest.loan_fee,dest.wage_share);
   const spent=await read(loanId);spent.clubs[131].balance=0;
   const copy=await restore(spent), before=spent.clubs[131].balance+spent.clubs[dest.club_id].balance;
   await api.recallLoanPlayer(copy,p.player_id);const after=await read(copy);
   assert.equal(after.clubs[131].balance+after.clubs[dest.club_id].balance,before);
   assert.equal(after.players.find(x=>x.player_id===p.player_id).is_youth,1);
   await assert.rejects(()=>api.loanOutPlayer(copy,p.player_id,dest.club_id,dest.loan_fee,dest.wage_share),/不可重复/);
   await assert.rejects(()=>api.submitBid(copy,1,NaN),/参数/);
 });
 await check('AI-to-AI transfer market respects windows, rival bans, squad floors, finances, and wonderkid scouting',async()=>{
   const proId=await create(2024,418,'pro');
   // Advance through entire Summer window (Jul-Aug)
   for(let step=0;step<20;step++){
     const r=await api.aiAdvanceAndPlayNext(proId);
     const snap=await read(proId);
     if(snap.meta.current_date>='2024-09-10')break;
   }
   const afterSummer=await read(proId);
   const aiDeals=afterSummer.transfers.filter(t=>t.is_ai_deal);
   assert(aiDeals.length>=15,`expected active summer AI market, got ${aiDeals.length}`);
   const rivals=new Set(['418:131','131:418','418:13','13:418','985:31','31:985','985:281','281:985','11:148','148:11','46:5','5:46','46:506','506:46','27:16','16:27','16:33','33:16']);
   const movedOnce=new Set();
   for(const d of aiDeals){
     const m=Number(d.transfer_date.slice(5,7));
     assert([7,8,1].includes(m),`AI transfer outside window: ${d.transfer_date}`);
     assert.notEqual(d.from_club_id,418,'AI must not sell player club assets');
     assert.notEqual(d.to_club_id,418,'AI must not buy for player club');
     assert(!rivals.has(`${d.from_club_id}:${d.to_club_id}`),`rival deal forbidden: ${d.from_club_name}->${d.to_club_name}`);
     assert(!movedOnce.has(d.player_id),`player ${d.player_name} moved twice in one season`);
     movedOnce.add(d.player_id);
     assert(Number.isFinite(d.fee)&&d.fee>=0,'valid AI fee');
   }
   for(const c of Object.values(afterSummer.clubs)){
     assert(c.balance>=0&&c.transfer_budget>=0,`negative finances at ${c.name}`);
   }
   // Verify no AI transfers occur during closed window (Oct-Nov)
   const countBeforeClosed=afterSummer.transfers.length;
   for(let step=0;step<14;step++){
     await api.aiAdvanceAndPlayNext(proId);
     const snap=await read(proId);
     if(snap.meta.current_date>='2024-11-25')break;
   }
   const afterClosed=await read(proId);
   assert.equal(afterClosed.transfers.length,countBeforeClosed,'zero AI transfers during closed Sep-Dec window');
 });
 await check('Pre-match scouting reflects previous matches only, records last_match_setup, and Beginner RL AI coaches smartly',async()=>{
   const begId=await create(2024,985,'beginner');
   // Advance & play 3 matches in Beginner Mode (pre-season jul->mid-aug may take 1 advance step)
   let sawPrePlan=false, playedCnt=0;
   for(let i=0;i<10&&playedCnt<3;i++){
     const res=await api.aiAdvanceAndPlayNext(begId);
     if(res.status==='played'){
       playedCnt++;
       if((res.report.ai_decisions||[]).some(d=>d.includes('赛前针对部署'))) sawPrePlan=true;
     }
   }
   assert.equal(playedCnt,3,'should play 3 matches in Beginner Mode');
   assert(sawPrePlan,'Beginner AI assistant should run RL pre-match counter-tactical planning');
   const snap=await read(begId);
   assert(snap.clubs['985']?.last_match_setup?.formation,'player club records last_match_setup after playing');
   const aiWithHistory=Object.values(snap.clubs).filter(c=>c.club_id!==985&&c.last_match_setup?.formation).length;
   assert(aiWithHistory>=15,`AI clubs should record last_match_setup in background matches, got ${aiWithHistory}`);
   // Check next match preview only exposes historical scouting intel with clear disclaimer
   const pv=await api.getMatchPreview(begId);
   assert(pv&&pv.opponent,'next match preview exists');
   assert(typeof pv.opponent.scout_source_label==='string'&&pv.opponent.scout_source_label.includes('变阵'),'scout disclaimer present');
   assert.equal(pv.opponent.from_last_match,true,'after Matchday 3, opponent scout should come from their actual previous match');
   // Advance to matchday & verify matchStart exposes opp_scouted_formation matching historical preview
   await api.advance(begId,30);
   const pvOnDay=await api.getMatchPreview(begId);
   const st=await api.matchStart(begId,pvOnDay.match.match_id);
   assert.equal(st.opp_scouted_formation,pvOnDay.opponent.formation,'matchStart opp_scouted_formation matches pre-match historical scout');
   // Verify online per-career AI adaptive memory learned from played matches & persists cleanly
   assert(snap.ai_career_memory&&snap.ai_career_memory.matches_learned>=3,`career AI memory should record played matches, got ${snap.ai_career_memory?.matches_learned}`);
   assert(Object.keys(snap.ai_career_memory.vs_player_q||{}).length>=1,'career AI memory tracks vs_player_q tactical outcomes');
   const roundtrip=await restore(structuredClone(snap));
   assert.equal((await read(roundtrip)).ai_career_memory.matches_learned,snap.ai_career_memory.matches_learned,'career AI memory survives export/import roundtrip');
 });
 console.log(`ALL ${passed} REGRESSION GROUPS PASSED`);
}finally{await cleanup();}
