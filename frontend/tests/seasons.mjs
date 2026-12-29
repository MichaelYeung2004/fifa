import {api,engine,assert,read,create,restore,cleanup} from './harness.mjs';
import {writeFile} from 'node:fs/promises';

const results=[];
function verify(save) {
  const year=Number(save.meta.current_season);
  const fixtures=save.fixtures.filter(f=>f.season===year);
  assert.equal(new Set(fixtures.map(f=>f.match_id)).size,fixtures.length,'unique fixture IDs');
  const dates=new Set();
  for(const f of fixtures){
    assert.equal(f.played,1,`unfinished ${f.competition} ${f.round_label}`);
    for(const cid of [f.home_club_id,f.away_club_id]){
      const key=cid+':'+f.match_date;
      assert(!dates.has(key),`double booking ${key}`);dates.add(key);
    }
    if(f.leg===2){
      const winner=engine.getTwoLegWinnerId(save,f);
      assert([f.home_club_id,f.away_club_id].includes(winner));
      assert(f.agg_home!==f.agg_away || f.penalties?.home!==f.penalties?.away,'tie must be resolved');
      if(f.agg_home!==f.agg_away) assert.equal(f.penalties,null);
    }
  }
  for(const comp of ['UCL','UEL',...(year>=2021?['UECL']:[])]){
    const fs=fixtures.filter(f=>f.competition===comp);
    const final=fs.filter(f=>f.round_num===Math.max(...fs.map(f=>f.round_num)));
    assert.equal(final.length,1,comp+' exactly one final');
    assert(final[0].trophy_recorded,comp+' champion recorded');
    const phase=fs.filter(f=>f.group_name==='LEAGUE');
    if(year>=2024){
      assert.equal(new Set(phase.flatMap(f=>[f.home_club_id,f.away_club_id])).size,36,comp+' 36 teams');
      assert.equal(phase.length,comp==='UECL'?108:144);
      for(const round of [11,12,13]) assert(fs.filter(f=>f.round_num===round).every(f=>f.leg),comp+' two legs');
    }
  }
  const leagues=[];
  for(const lg of ['GB1','ES1','IT1','L1','FR1','GB2','ES2','IT2','L2','FR2']){
    const table=engine.computeStandings(save,lg,year), n=table.length;
    assert(table.every(r=>r.p===2*(n-1)),lg+' complete double round robin');
    assert.equal(table.reduce((a,r)=>a+r.gf,0),table.reduce((a,r)=>a+r.ga,0),lg+' goals conserved');
    const games=fixtures.filter(f=>f.competition===lg), goals=games.reduce((n,f)=>n+f.home_goals+f.away_goals,0)/games.length;
    const draws=games.filter(f=>f.home_goals===f.away_goals).length/games.length;
    assert(goals>1.7&&goals<4.2,lg+' plausible goals per match '+goals);
    assert(draws>.10&&draws<.40,lg+' plausible draw share '+draws);
    assert(table[0].pts<=table[0].p*3);
    leagues.push({league:lg,clubs:n,goals:+goals.toFixed(2),draws:+draws.toFixed(3),winner:table[0].name,points:table[0].pts});
  }
  assert.equal(new Set(save.players.map(p=>p.player_id)).size,save.players.length);
  for(const p of save.players){
    assert(Number.isFinite(p.ovr)&&p.ovr>0&&p.ovr<=99,'valid rating '+p.player_id);
    assert(Number.isFinite(p.wage)&&p.wage>=0,'valid wage');
    assert(p.season_goals>=0&&p.season_apps>=0,'valid player statistics');
  }
  for(const c of Object.values(save.clubs)) assert(Number.isFinite(c.balance)&&Number.isFinite(c.transfer_budget),'finite finances');
  return {year,fixtures:fixtures.length,leagues};
}

try {
  const scenarios=process.env.FULL_SEASONS==='1' ? [[2023,131,3],[2025,990,3]] : [[2025,131,1]];
  for(const [start,cid,count] of scenarios){
    let id=await create(start,cid);
    for(let season=0;season<count;season++){
      let played=0,finished=false;
      for(let step=0;step<130;step++){
        const r=await api.aiAdvanceAndPlayNext(id);
        if(r.report)played++;
        if(played&&played%15===0&&r.report) console.log('progress',JSON.stringify({start,cid,season:season+1,played,date:r.report.match_date}));
        if(r.status==='season_finished'||r.report?.season_finished){finished=true;break;}
        assert.notEqual(r.status,'unemployed');
      }
      assert(finished,'season must finish without deadlock');
      const before=await read(id);
      const result=verify(before);result.managedMatches=played;result.club=before.clubs[cid].name;results.push(result);
      console.log('SEASON PASS',JSON.stringify(result));
      if(process.env.REPORT_PATH)await writeFile(process.env.REPORT_PATH,JSON.stringify(results,null,2));
      // A real export/import round trip between seasons tests persisted migrations too.
      id=await restore(before);
      await api.seasonRollover(id);
      const after=await read(id);
      assert.equal(Number(after.meta.current_season),start+season+1);
      assert.equal(after.meta.season_finished,'0');
      const moves=after.pyramid_history.filter(h=>h.season===start+season);
      assert.equal(moves.length,5,'five countries promotion/relegation');
      for(const h of moves)for(const m of h.moves){
        assert(m.promoted.every(c=>after.clubs[c.club_id].league_code===m.upper));
        assert(m.relegated.every(c=>after.clubs[c.club_id].league_code===m.lower));
      }
    }
  }
  console.log('ALL SEASONS PASSED',JSON.stringify({seasons:results.length,fixtures:results.reduce((n,s)=>n+s.fixtures,0),managedMatches:results.reduce((n,s)=>n+s.managedMatches,0)}));
}finally{await cleanup();}
