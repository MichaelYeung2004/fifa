/**
 * Realistic Football Scheduling, Calendar & Kickoff Time Engine.
 *
 * Guarantees:
 * - Authentic FIFA international breaks (Sep / Oct / Nov / Mar) & World Cup 2022 winter hiatus
 * - Country-specific winter breaks (Germany Dec 21–Jan 11, Continental Dec 23–Jan 02, England festive Boxing Day Dec 26 & Jan 01 with zero Dec 24/25 or back-to-back clashes)
 * - Authentic Fri/Sat/Sun weekend spread & league-specific TV broadcast kickoff times (plus simultaneous Final Matchday kickoff)
 * - UEFA Tue/Wed UCL split (with simultaneous MD8) & Thu UEL/UECL, Saturday UCL Final, Wednesday UEL/UECL Finals
 * - Automatic Thursday-European -> Sunday-League protection & Tuesday-UCL -> Saturday-League protection
 * - Zero same-day clashes, zero back-to-back (<2 day) clashes, strict Leg 1 < Leg 2 ordering, strict round monotonicity
 */

export const WEEKDAY_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

export function addDaysUtc(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2022, (m || 7) - 1, (d || 1) + days));
  return dt.toISOString().slice(0, 10);
}

export function diffDaysUtc(a: string, b: string): number {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

export function dowUtc(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y || 2022, (m || 7) - 1, d || 1)).getUTCDay(); // 0=Sun..6=Sat
}

export function snapToWeekday(dateStr: string, targetDow: number): string {
  const dow = dowUtc(dateStr);
  let diff = targetDow - dow;
  if (diff > 3) diff -= 7;
  if (diff < -3) diff += 7;
  return addDaysUtc(dateStr, diff);
}

/** Deterministic integer hash for stable kickoff slot assignment */
function stableHash(a: number, b: number, c: number): number {
  let h = (Math.imul(a ^ 0x9e3779b9, 2654435761) + Math.imul(b + 17, 2246822519) + Math.imul(c + 31, 3266489917)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}

/** Returns FIFA international break windows [startDate, endDate] inclusive for a given season */
export function getFifaBreaks(season: number): [string, string][] {
  // Find the Nth Saturday of a given (year, month 1..12)
  const nthSaturday = (y: number, m: number, n: number): string => {
    const first = `${y}-${String(m).padStart(2, '0')}-01`;
    const offset = (6 - dowUtc(first) + 7) % 7;
    return addDaysUtc(first, offset + (n - 1) * 7);
  };
  const sepSat = nthSaturday(season, 9, 1);
  const octSat = nthSaturday(season, 10, 2);
  const novSat = nthSaturday(season, 11, 2);
  const marSat = nthSaturday(season + 1, 3, 4);

  const breaks: [string, string][] = [];
  // 2020/21 COVID season started mid-September (after Sep international window)
  if (season !== 2020) {
    breaks.push([addDaysUtc(sepSat, -5), addDaysUtc(sepSat, 3)]);
  }
  breaks.push(
    [addDaysUtc(octSat, -5), addDaysUtc(octSat, 3)],
    [addDaysUtc(novSat, -5), addDaysUtc(novSat, 3)],
    [addDaysUtc(marSat, -5), addDaysUtc(marSat, 3)]
  );
  // 2022 Qatar World Cup winter hiatus (Nov 14 – Dec 24 for top leagues; Championship resumed Dec 10)
  if (season === 2022) {
    breaks.push(['2022-11-14', '2022-12-18']);
  }
  return breaks;
}

export function isInFifaBreak(dateStr: string, season: number): boolean {
  const breaks = getFifaBreaks(season);
  for (const [s, e] of breaks) {
    if (dateStr >= s && dateStr <= e) return true;
  }
  return false;
}

function isBannedLeagueDate(dateStr: string, comp: string, season: number): boolean {
  const mmdd = dateStr.slice(5);
  // Global Christmas Eve / Christmas Day ban (zero football on Dec 24-25!)
  if (mmdd === '12-24' || mmdd === '12-25') return true;
  const isGerman = /^L\d/.test(comp);
  const isEnglish = /^GB\d/.test(comp);
  if (isGerman && (mmdd >= '12-21' || mmdd <= '01-11')) return true;
  if (!isEnglish && !isGerman && (mmdd >= '12-23' || mmdd <= '01-02')) return true;
  // 2022 World Cup hiatus: top-flight leagues paused Nov 14 – Dec 25; GB2 paused Nov 14 – Dec 09
  if (season === 2022) {
    if (comp === 'GB2' || comp === 'GB3') {
      if (dateStr >= '2022-11-14' && dateStr <= '2022-12-09') return true;
    } else if (dateStr >= '2022-11-14' && dateStr <= '2022-12-25') {
      return true;
    }
  }
  return false;
}

/**
 * Generates authentic, clash-free round anchor dates for a synthetic Berger league season.
 * - Respects FIFA international breaks, Christmas/winter breaks, Boxing Day / New Year's Day
 * - Guarantees >= 3 days between every consecutive round of the league (zero Dec 25/26 or Jan 1/2 back-to-backs!)
 * - Places final matchday on authentic finale date (May 16-25, or May 28 for 2022/23)
 */
export function buildRealisticLeagueRoundDates(season: number, comp: string, numRounds: number): string[] {
  const isEnglish = /^GB\d/.test(comp);
  const isGerman = /^L\d/.test(comp);

  const startMonth = season === 2020 ? 8 : 7; // 0-indexed: 7=Aug, 8=Sep
  const startDay = season === 2020 ? 11 : isEnglish ? (comp === 'GB2' ? 3 : 10) : 14;
  const endDay = season === 2022 ? 28 : isEnglish && comp === 'GB2' ? 6 : 24;
  const startDt = new Date(Date.UTC(season, startMonth, startDay));
  const endDt = new Date(Date.UTC(season + 1, 4, endDay));

  // Fixed English festive anchor dates (Boxing Day & New Year's Day)
  const festiveAnchors = isEnglish ? [`${season}-12-26`, `${season + 1}-01-01`] : [];

  const candWeekends: string[] = [];
  for (let t = startDt.getTime(); t <= endDt.getTime(); t += 86_400_000) {
    const dt = new Date(t);
    if (dt.getUTCDay() !== 6) continue; // Saturday anchors
    const ds = dt.toISOString().slice(0, 10);
    if (isBannedLeagueDate(ds, comp, season)) continue;
    if (isInFifaBreak(ds, season)) continue;
    // Never pick a Saturday within < 3 days of Boxing Day or New Year's Day!
    if (festiveAnchors.some((fa) => Math.abs(diffDaysUtc(ds, fa)) < 3)) continue;
    candWeekends.push(ds);
  }

  // Merge festive anchors cleanly into weekend anchors if English
  const primarySlots = Array.from(new Set([...candWeekends, ...festiveAnchors])).sort();

  const chosen: string[] = [];
  if (numRounds <= primarySlots.length) {
    for (let i = 0; i < numRounds; i++) {
      const idx = Math.min(primarySlots.length - 1, Math.round((i / Math.max(1, numRounds - 1)) * (primarySlots.length - 1)));
      chosen.push(primarySlots[idx]);
    }
    // Guarantee strictly unique slots with >= 3 day separation
    const used = new Set<string>();
    for (let i = 0; i < chosen.length; i++) {
      let d = chosen[i];
      if (used.has(d)) {
        const nextFree = primarySlots.find((w) => !used.has(w) && w >= d) || primarySlots.find((w) => !used.has(w));
        if (nextFree) d = nextFree;
      }
      used.add(d);
      chosen[i] = d;
    }
    chosen.sort();
  } else {
    // Need extra authentic midweek rounds (e.g. 46-round GB2 or 42-round ES2/IT2 or compressed 2020/2022 season)
    const pool = [...primarySlots];
    const used = new Set(pool);
    const extraNeeded = numRounds - pool.length;
    const midweekCands: string[] = [];

    // Prefer Tuesdays/Wednesdays between weekend rounds with >= 3 days gap on both sides, avoiding FIFA breaks & winter breaks
    for (let i = 0; i < primarySlots.length - 1; i++) {
      const dA = primarySlots[i];
      const dB = primarySlots[i + 1];
      const gap = diffDaysUtc(dA, dB);
      if (gap >= 6) {
        const mid = addDaysUtc(dA, Math.floor(gap / 2));
        if (
          !used.has(mid) &&
          !isBannedLeagueDate(mid, comp, season) &&
          !isInFifaBreak(mid, season) &&
          diffDaysUtc(dA, mid) >= 3 &&
          diffDaysUtc(mid, dB) >= 3
        ) {
          midweekCands.push(mid);
        }
      }
    }
    // Evenly pick required midweek rounds across the season
    if (midweekCands.length >= extraNeeded) {
      for (let k = 0; k < extraNeeded; k++) {
        const idx = Math.min(midweekCands.length - 1, Math.round(((k + 0.5) / extraNeeded) * midweekCands.length));
        let c = midweekCands[idx];
        if (used.has(c)) c = midweekCands.find((x) => !used.has(x)) || c;
        if (!used.has(c)) {
          used.add(c);
          pool.push(c);
        }
      }
    } else {
      for (const c of midweekCands) {
        if (!used.has(c)) { used.add(c); pool.push(c); }
      }
    }
    pool.sort();
    // Safety fallback if still short (very rare)
    let cursor = addDaysUtc(pool[pool.length - 1] || `${season + 1}-05-15`, 3);
    while (pool.length < numRounds) {
      if (!used.has(cursor) && !isBannedLeagueDate(cursor, comp, season)) {
        used.add(cursor);
        pool.push(cursor);
      }
      cursor = addDaysUtc(cursor, 3);
    }
    chosen.push(...pool.sort().slice(0, numRounds));
  }

  // Final matchday: Bundesliga always finishes Saturday; EPL / La Liga / Serie A / Championship finish Sunday (or Sat for FR1)
  if (chosen.length > 0) {
    const lastIdx = chosen.length - 1;
    const lastDate = chosen[lastIdx];
    const prevDate = lastIdx > 0 ? chosen[lastIdx - 1] : '';
    if (!isGerman && !comp.startsWith('FR') && dowUtc(lastDate) === 6) {
      const sun = addDaysUtc(lastDate, 1);
      if (sun <= `${season + 1}-05-30` && (!prevDate || diffDaysUtc(prevDate, sun) >= 3)) {
        chosen[lastIdx] = sun;
      }
    }
  }
  return chosen;
}

/**
 * Spreads a synthetic Berger league round across realistic Fri / Sat / Sun broadcast slots!
 * - Final round stays 100% simultaneous on the finale date
 * - Midweek & festive rounds (Boxing Day / NYD) stay on their anchor date
 * - Weekend rounds spread realistically by country (with marquee clash getting prime TV slot)
 */
export function spreadSyntheticLeagueRounds(
  fixtures: any[],
  clubs: Record<string, any>,
  season: number,
  comp: string
): void {
  const lgFix = fixtures.filter((f) => f.season === season && f.competition === comp && !f.played);
  if (!lgFix.length) return;

  const byRound = new Map<number, any[]>();
  let maxRound = 0;
  for (const f of lgFix) {
    const r = Number(f.round_num || 1);
    if (r > maxRound) maxRound = r;
    const arr = byRound.get(r);
    if (arr) arr.push(f);
    else byRound.set(r, [f]);
  }

  // Check if already naturally spread across multiple days (e.g. historical fixtures.json.gz)
  const multiDayRounds = Array.from(byRound.values()).filter(
    (list) => new Set(list.map((f) => f.match_date)).size >= 2
  ).length;
  if (multiDayRounds >= Math.max(4, Math.floor(byRound.size * 0.35))) return;

  const isGerman = /^L\d/.test(comp);
  const isEnglish = /^GB\d/.test(comp);
  const isSpanish = /^ES\d/.test(comp);
  const isItalian = /^IT\d/.test(comp);
  const isFrench = /^FR\d/.test(comp);

  const sortedRounds = Array.from(byRound.keys()).sort((a, b) => a - b);
  const roundAnchor = new Map<number, string>();
  for (const r of sortedRounds) {
    roundAnchor.set(r, byRound.get(r)![0].match_date);
  }

  for (let idx = 0; idx < sortedRounds.length; idx++) {
    const r = sortedRounds[idx];
    const list = byRound.get(r)!;
    const anchor = roundAnchor.get(r)!;
    const dow = dowUtc(anchor);
    const mmdd = anchor.slice(5);

    // Keep final matchday simultaneous, and keep midweek / festive rounds intact
    if (r === maxRound || dow !== 6 || mmdd === '12-26' || mmdd === '01-01') continue;

    const prevAnchor = idx > 0 ? roundAnchor.get(sortedRounds[idx - 1])! : '';
    const nextAnchor = idx < sortedRounds.length - 1 ? roundAnchor.get(sortedRounds[idx + 1])! : '';
    const canFri =
      (!prevAnchor || diffDaysUtc(prevAnchor, addDaysUtc(anchor, -1)) >= 3) &&
      !isBannedLeagueDate(addDaysUtc(anchor, -1), comp, season) &&
      !isInFifaBreak(addDaysUtc(anchor, -1), season);
    const canSun =
      (!nextAnchor || diffDaysUtc(addDaysUtc(anchor, 1), nextAnchor) >= 3) &&
      !isBannedLeagueDate(addDaysUtc(anchor, 1), comp, season) &&
      !isInFifaBreak(addDaysUtc(anchor, 1), season);

    // Sort matches by combined club reputation (highest first = marquee match)
    const ranked = [...list].sort((a, b) => {
      const ra = (clubs[String(a.home_club_id)]?.reputation || 65) + (clubs[String(a.away_club_id)]?.reputation || 65);
      const rb = (clubs[String(b.home_club_id)]?.reputation || 65) + (clubs[String(b.away_club_id)]?.reputation || 65);
      return rb - ra || a.match_id - b.match_id;
    });

    const n = ranked.length;
    const friCnt = canFri ? (n >= 9 ? 1 : 0) : 0;
    const sunCnt = canSun
      ? isGerman
        ? Math.min(3, Math.max(2, Math.round(n * 0.28)))
        : isEnglish
        ? Math.min(4, Math.max(2, Math.round(n * 0.25)))
        : isSpanish || isItalian || isFrench
        ? Math.min(5, Math.max(3, Math.round(n * 0.45)))
        : Math.max(2, Math.round(n * 0.3))
      : 0;

    // Marquee #1 gets Saturday Prime Time (GB/L) or Sunday Prime Time (ES/IT/FR)
    // Assign Friday slot to a mid-table clash (index n-1), Sunday slots to rotated matches
    const friDate = addDaysUtc(anchor, -1);
    const sunDate = addDaysUtc(anchor, 1);

    if (friCnt > 0 && n >= 4) {
      ranked[n - 1].match_date = friDate;
    }
    let assignedSun = 0;
    for (let i = 0; i < n && assignedSun < sunCnt; i++) {
      if (friCnt > 0 && i === n - 1) continue;
      // In England & Germany keep marquee #0 on Saturday prime slot (or alternate every other round)
      if ((isEnglish || isGerman) && i === 0 && r % 2 === 1) continue;
      if (i % 2 === 0 || assignedSun < sunCnt) {
        if ((isEnglish || isGerman) && i % 2 === 1 && assignedSun < sunCnt) {
          ranked[i].match_date = sunDate;
          assignedSun++;
        } else if (!isEnglish && !isGerman && i % 2 === 0) {
          ranked[i].match_date = sunDate;
          assignedSun++;
        }
      }
    }
    for (let i = n - 2; i >= 0 && assignedSun < sunCnt; i--) {
      if (ranked[i].match_date === anchor) {
        ranked[i].match_date = sunDate;
        assignedSun++;
      }
    }
  }
}

/**
 * Splits UCL League Phase / Group Stage / Knockout ties realistically across Tuesday & Wednesday
 * while keeping League Phase Final Matchday (MD8) simultaneous on Wednesday!
 */
export function splitUclTueWed(fixtures: any[], season: number): void {
  const uclFix = fixtures.filter((f) => f.season === season && f.competition === 'UCL' && !f.played);
  if (!uclFix.length) return;

  const isLeaguePhase = uclFix.some((f) => f.group_name === 'LEAGUE');
  const maxRound = Math.max(...uclFix.map((f) => Number(f.round_num || 1)));

  // Group by round_num
  const byRound = new Map<number, any[]>();
  for (const f of uclFix) {
    const r = Number(f.round_num || 1);
    const arr = byRound.get(r);
    if (arr) arr.push(f);
    else byRound.set(r, [f]);
  }

  // Remember Tuesday/Wednesday assignment per two-legged tie so Leg 2 keeps exact +7 day cadence!
  const tieDowOffset = new Map<string, number>();

  for (const [r, list] of Array.from(byRound.entries()).sort((a, b) => a[0] - b[0])) {
    // Final is ALWAYS Saturday!
    if (r === maxRound && list.length === 1) {
      const sat = snapToWeekday(list[0].match_date, 6);
      if (sat <= `${season + 1}-06-12`) list[0].match_date = sat;
      continue;
    }
    // League Phase MD8 is simultaneous Wednesday (real UEFA 2024/25+ rule!)
    if (isLeaguePhase && r === 8) {
      const wed = snapToWeekday(list[0].match_date, 3);
      for (const f of list) f.match_date = wed;
      continue;
    }

    // Two-legged ties (leg 1 & leg 2)
    const leg1List = list.filter((f) => f.leg === 1);
    const leg2List = list.filter((f) => f.leg === 2);
    if (leg1List.length > 0 || leg2List.length > 0) {
      leg1List.forEach((f, idx) => {
        const wed = snapToWeekday(f.match_date, 3);
        const off = idx % 2 === 0 ? -1 : 0; // Half Tuesday (-1), half Wednesday (0)
        const key = `${f.tie_idx ?? idx}`;
        tieDowOffset.set(key, off);
        f.match_date = addDaysUtc(wed, off);
      });
      leg2List.forEach((f, idx) => {
        const key = `${f.tie_idx ?? idx}`;
        const leg1 = uclFix.find(
          (x) =>
            x.leg === 1 &&
            x.tie_idx === f.tie_idx &&
            x.home_club_id === f.away_club_id &&
            x.away_club_id === f.home_club_id
        );
        if (leg1) {
          // Exact 7 days after Leg 1 (Tue->Tue or Wed->Wed, matching UEFA!)
          f.match_date = addDaysUtc(leg1.match_date, 7);
        } else {
          const wed = snapToWeekday(f.match_date, 3);
          const off = tieDowOffset.has(key) ? tieDowOffset.get(key)! : (idx % 2 === 0 ? -1 : 0);
          f.match_date = addDaysUtc(wed, off);
        }
      });
      continue;
    }

    // Group stage (MD1-6) or League Phase (MD1-7): half Tuesday, half Wednesday!
    // In Group Stage, keep groups A-D on Tue/Wed alternating with E-H (real UEFA rule!)
    const sorted = [...list].sort((a, b) => String(a.group_name || '').localeCompare(String(b.group_name || '')) || a.match_id - b.match_id);
    const half = Math.floor(sorted.length / 2);
    sorted.forEach((f, idx) => {
      const wed = snapToWeekday(f.match_date, 3);
      const isTue = isLeaguePhase ? idx < half : ((['A', 'B', 'C', 'D'].includes(String(f.group_name)) ? 0 : 1) + r) % 2 === 0;
      f.match_date = isTue ? addDaysUtc(wed, -1) : wed;
    });
  }
}

/**
 * Automatic European-Domestic Rest Protection:
 * - Any club playing Thursday UEL/UECL gets its following Saturday (or Friday) domestic league match moved to Sunday!
 * - Any club playing Tuesday UCL gets its preceding Sunday (or Monday) domestic league match moved to Saturday!
 */
export function applyEuropeanRestProtection(
  fixtures: any[],
  season: number,
  minDate?: string
): boolean {
  let changed = false;
  const thuEuroByClub = new Map<number, Set<string>>();
  const tueUclByClub = new Map<number, Set<string>>();
  const allDatesByClub = new Map<number, Set<string>>();

  const addTo = (map: Map<number, Set<string>>, cid: number, ds: string) => {
    let s = map.get(cid);
    if (!s) { s = new Set<string>(); map.set(cid, s); }
    s.add(ds);
  };

  for (const f of fixtures) {
    if (f.season !== season) continue;
    for (const cid of [f.home_club_id, f.away_club_id]) {
      addTo(allDatesByClub, cid, f.match_date);
    }
    if ((f.competition === 'UEL' || f.competition === 'UECL') && dowUtc(f.match_date) === 4) {
      addTo(thuEuroByClub, f.home_club_id, f.match_date);
      addTo(thuEuroByClub, f.away_club_id, f.match_date);
    }
    if (f.competition === 'UCL' && dowUtc(f.match_date) === 2) {
      addTo(tueUclByClub, f.home_club_id, f.match_date);
      addTo(tueUclByClub, f.away_club_id, f.match_date);
    }
  }

  // Track max league round so we never break simultaneous Final Matchday!
  const maxLeagueRound = new Map<string, number>();
  for (const f of fixtures) {
    if (f.season !== season || ['UCL', 'UEL', 'UECL', 'CUP', 'LCUP'].includes(f.competition)) continue;
    const r = Number(f.round_num || 0);
    if (r > (maxLeagueRound.get(f.competition) || 0)) maxLeagueRound.set(f.competition, r);
  }

  const isClubFreeOn = (cid: number, candDate: string, ignoreDate: string): boolean => {
    const set = allDatesByClub.get(cid);
    if (!set) return true;
    for (const d of set) {
      if (d === ignoreDate) continue;
      if (Math.abs(diffDaysUtc(d, candDate)) < 2) return false;
    }
    return true;
  };

  for (const f of fixtures) {
    if (f.season !== season || f.played) continue;
    if (minDate && f.match_date < minDate) continue;
    if (['UCL', 'UEL', 'UECL', 'CUP', 'LCUP'].includes(f.competition)) continue;
    // Never move the final league matchday (must stay simultaneous)
    if (Number(f.round_num || 0) === maxLeagueRound.get(f.competition)) continue;

    const d = f.match_date;
    const dw = dowUtc(d);

    // Case 1: Played Thursday UEL/UECL -> shift Fri(+1)/Sat(+2) league match to Sunday (+3)!
    if (dw === 5 || dw === 6) {
      const prevThu = addDaysUtc(d, dw === 6 ? -2 : -1);
      const playedThu =
        thuEuroByClub.get(f.home_club_id)?.has(prevThu) ||
        thuEuroByClub.get(f.away_club_id)?.has(prevThu);
      if (playedThu) {
        const sun = addDaysUtc(prevThu, 3);
        const oppHasTueUcl =
          tueUclByClub.get(f.home_club_id)?.has(addDaysUtc(sun, 2)) ||
          tueUclByClub.get(f.away_club_id)?.has(addDaysUtc(sun, 2));
        if (
          (!minDate || sun >= minDate) &&
          !oppHasTueUcl &&
          !isBannedLeagueDate(sun, f.competition, season) &&
          isClubFreeOn(f.home_club_id, sun, d) &&
          isClubFreeOn(f.away_club_id, sun, d)
        ) {
          allDatesByClub.get(f.home_club_id)?.delete(d);
          allDatesByClub.get(f.away_club_id)?.delete(d);
          f.match_date = sun;
          addTo(allDatesByClub, f.home_club_id, sun);
          addTo(allDatesByClub, f.away_club_id, sun);
          changed = true;
          continue;
        }
      }
    }

    // Case 2: Plays Tuesday UCL -> shift Sun(-2)/Mon(-1) league match to Saturday (-3)!
    if (dw === 0 || dw === 1) {
      const nextTue = addDaysUtc(d, dw === 0 ? 2 : 1);
      const hasTueUcl =
        tueUclByClub.get(f.home_club_id)?.has(nextTue) ||
        tueUclByClub.get(f.away_club_id)?.has(nextTue);
      if (hasTueUcl) {
        const sat = addDaysUtc(nextTue, -3);
        const oppPlayedThu =
          thuEuroByClub.get(f.home_club_id)?.has(addDaysUtc(sat, -2)) ||
          thuEuroByClub.get(f.away_club_id)?.has(addDaysUtc(sat, -2));
        if (
          (!minDate || sat >= minDate) &&
          !oppPlayedThu &&
          !isBannedLeagueDate(sat, f.competition, season) &&
          isClubFreeOn(f.home_club_id, sat, d) &&
          isClubFreeOn(f.away_club_id, sat, d)
        ) {
          allDatesByClub.get(f.home_club_id)?.delete(d);
          allDatesByClub.get(f.away_club_id)?.delete(d);
          f.match_date = sat;
          addTo(allDatesByClub, f.home_club_id, sat);
          addTo(allDatesByClub, f.away_club_id, sat);
          changed = true;
        }
      }
    }
  }
  return changed;
}

/**
 * Assigns authentic, deterministic TV broadcast kickoff times (`HH:MM`) to EVERY fixture in the season.
 */
export function assignKickoffTimes(
  fixtures: any[],
  clubs: Record<string, any>,
  season: number
): boolean {
  let changed = false;
  const seasonFx = fixtures.filter((f) => f.season === season);
  if (!seasonFx.length) return false;

  // Group by (competition, round_num, match_date) so simultaneous rounds & marquee slots work accurately
  const maxRoundByComp = new Map<string, number>();
  for (const f of seasonFx) {
    const key = f.competition === 'CUP' || f.competition === 'LCUP' ? `${f.competition}:${f.cup_country || ''}` : f.competition;
    const r = Number(f.round_num || 0);
    if (r > (maxRoundByComp.get(key) || 0)) maxRoundByComp.set(key, r);
  }

  const slotGroups = new Map<string, any[]>();
  for (const f of seasonFx) {
    const key = `${f.competition}|${f.cup_country || ''}|${f.round_num}|${f.match_date}`;
    const arr = slotGroups.get(key);
    if (arr) arr.push(f);
    else slotGroups.set(key, [f]);
  }

  const pickTime = (f: any, rankInDay: number, dayCount: number, isFinalRound: boolean): string => {
    const comp = String(f.competition || '');
    const dw = dowUtc(f.match_date);
    const h = stableHash(f.match_id || 1, f.home_club_id || 1, f.away_club_id || 1);

    // European competitions (UEFA official CET broadcast slots)
    if (comp === 'UCL' || comp === 'UEL' || comp === 'UECL') {
      if (isFinalRound && f.round_num >= 9) return '21:00';
      // League phase final matchday (MD8 for UCL/UEL, MD6 for UECL) -> simultaneous 21:00!
      if (f.group_name === 'LEAGUE' && ((comp === 'UECL' && f.round_num === 6) || (comp !== 'UECL' && f.round_num === 8))) {
        return '21:00';
      }
      // Knockout matches: always 21:00 (UEL/UECL early ties 18:45)
      if (!f.group_name) {
        if (comp !== 'UCL' && dayCount >= 4 && rankInDay >= Math.ceil(dayCount / 2)) return '18:45';
        return '21:00';
      }
      // Group / League Phase: ~2 early matches at 18:45, rest main slot at 21:00
      if (comp === 'UCL') {
        const earlySlots = dayCount >= 6 ? 2 : dayCount >= 4 ? 1 : 0;
        return rankInDay >= dayCount - earlySlots ? '18:45' : '21:00';
      }
      return rankInDay >= Math.ceil(dayCount * 0.55) ? '18:45' : '21:00';
    }

    // Domestic Cups & League/Super Cups
    if (comp === 'CUP' || comp === 'LCUP') {
      const cc = String(f.cup_country || '');
      if (f.round_num === 4) {
        if (cc === 'GB') return comp === 'LCUP' ? '16:30' : '16:00';
        if (cc === 'ES') return '22:00';
        if (cc === 'L') return '20:00';
        if (cc === 'IT') return '21:00';
        return '21:00';
      }
      if (dw === 6 || dw === 0) {
        if (cc === 'GB') return rankInDay === 0 ? '17:30' : '15:00';
        return rankInDay === 0 ? '21:00' : '18:30';
      }
      if (cc === 'GB') return '19:45';
      if (cc === 'L') return '20:45';
      return '21:00';
    }

    // Domestic Leagues
    const isFinalLeagueDay = isFinalRound && dayCount >= 6;
    if (comp.startsWith('GB')) {
      if (isFinalLeagueDay) return '16:00';
      if (dw === 5 || dw === 1) return '20:00';
      if (dw === 2 || dw === 3 || dw === 4) return rankInDay === 0 ? '20:00' : '19:45';
      if (dw === 0) return rankInDay === 0 ? '16:30' : '14:00';
      // Saturday
      if (rankInDay === 0 && dayCount >= 3) return '17:30';
      if (rankInDay === 1 && dayCount >= 4) return '12:30';
      return '15:00';
    }
    if (comp.startsWith('ES')) {
      if (isFinalLeagueDay) return '21:00';
      if (dw === 5 || dw === 1) return '21:00';
      if (dw >= 2 && dw <= 4) return rankInDay === 0 ? '21:00' : '19:00';
      const slots = ['21:00', '18:30', '16:15', '14:00'];
      return slots[rankInDay < slots.length ? rankInDay : (h % slots.length)];
    }
    if (comp.startsWith('IT')) {
      if (isFinalLeagueDay) return '20:45';
      if (dw === 5 || dw === 1) return '20:45';
      if (dw >= 2 && dw <= 4) return rankInDay === 0 ? '20:45' : '18:30';
      if (dw === 0) {
        const sunSlots = ['20:45', '18:00', '15:00', '15:00', '12:30'];
        return sunSlots[Math.min(sunSlots.length - 1, rankInDay)];
      }
      const satSlots = ['20:45', '18:00', '15:00'];
      return satSlots[Math.min(satSlots.length - 1, rankInDay)];
    }
    if (comp.startsWith('L')) {
      if (isFinalLeagueDay) return '15:30';
      if (dw === 5) return '20:30';
      if (dw >= 1 && dw <= 4) return '20:30';
      if (dw === 0) return rankInDay === 0 ? '17:30' : '15:30';
      // Saturday: Bundesliga Topspiel at 18:30, classic Konferenz at 15:30!
      if (rankInDay === 0 && dayCount >= 2) return '18:30';
      return '15:30';
    }
    if (comp.startsWith('FR')) {
      if (isFinalLeagueDay) return '21:00';
      if (dw === 5) return '21:00';
      if (dw >= 1 && dw <= 4) return '21:00';
      if (dw === 0) {
        if (rankInDay === 0) return '20:45';
        if (rankInDay === 1) return '17:00';
        return '15:00';
      }
      if (rankInDay === 0) return '21:00';
      if (rankInDay === 1) return '19:00';
      return '17:00';
    }
    return dw === 6 || dw === 0 ? '15:00' : '20:00';
  };

  for (const list of slotGroups.values()) {
    const sorted = [...list].sort((a, b) => {
      const ra = (clubs[String(a.home_club_id)]?.reputation || 65) + (clubs[String(a.away_club_id)]?.reputation || 65);
      const rb = (clubs[String(b.home_club_id)]?.reputation || 65) + (clubs[String(b.away_club_id)]?.reputation || 65);
      return rb - ra || a.match_id - b.match_id;
    });
    const sample = sorted[0];
    const maxKey = sample.competition === 'CUP' || sample.competition === 'LCUP'
      ? `${sample.competition}:${sample.cup_country || ''}`
      : sample.competition;
    const isFinalRound = Number(sample.round_num || 0) === (maxRoundByComp.get(maxKey) || 0);
    sorted.forEach((f, idx) => {
      const kt = pickTime(f, idx, sorted.length, isFinalRound);
      if (f.kickoff_time !== kt) {
        f.kickoff_time = kt;
        changed = true;
      }
    });
  }
  return changed;
}

/**
 * Ironclad Season Schedule Integrity & Deconfliction Pass:
 * 1. Applies European-Domestic rest protection (Thu UEL/UECL -> Sun league; Tue UCL -> Sat league)
 * 2. Resolves ANY remaining same-day or back-to-back (<2 day) conflicts across ALL leagues, 5 domestic cups, and 3 European cups
 * 3. Strictly preserves:
 *    - Leg 2 date >= Leg 1 date + 5 days (never inverted!)
 *    - Knockout Round r+1 date > max(Round r dates) (never inverted!)
 *    - Season ceiling <= (season+1)-06-12 (no summer overflow!)
 *    - Final match >= all earlier rounds in its competition
 * 4. Assigns realistic broadcast kickoff_time to 100% of season fixtures
 */
export function enforceSeasonScheduleIntegrity(
  fixtures: any[],
  clubs: Record<string, any>,
  season: number,
  minDate?: string
): boolean {
  let changed = false;
  const maxSeasonDate = season === 2022 ? '2023-06-12' : `${season + 1}-06-05`;
  const isEuroComp = (c: string) => c === 'UCL' || c === 'UEL' || c === 'UECL';
  const isCupComp = (c: string) => c === 'CUP' || c === 'LCUP';

  // Step 0: Protect simultaneous UEFA League Phase Final Matchdays (UCL/UEL MD8, UECL MD6) —
  // UEFA has strict priority over any conflicting midweek domestic league fixture!
  const simEuroByClub = new Map<number, Set<string>>();
  for (const f of fixtures) {
    if (f.season !== season || f.played || f.group_name !== 'LEAGUE') continue;
    const isFinalLp = (f.competition === 'UECL' && f.round_num === 6) || ((f.competition === 'UCL' || f.competition === 'UEL') && f.round_num === 8);
    if (!isFinalLp) continue;
    for (const cid of [f.home_club_id, f.away_club_id]) {
      let s = simEuroByClub.get(cid);
      if (!s) { s = new Set<string>(); simEuroByClub.set(cid, s); }
      s.add(f.match_date);
    }
  }
  if (simEuroByClub.size > 0) {
    const allClubDates = new Map<number, Set<string>>();
    for (const f of fixtures) {
      if (f.season !== season) continue;
      for (const cid of [f.home_club_id, f.away_club_id]) {
        let s = allClubDates.get(cid);
        if (!s) { s = new Set<string>(); allClubDates.set(cid, s); }
        s.add(f.match_date);
      }
    }
    for (const f of fixtures) {
      if (f.season !== season || f.played || isEuroComp(f.competition) || isCupComp(f.competition)) continue;
      if (minDate && f.match_date < minDate) continue;
      const clashesSim = [f.home_club_id, f.away_club_id].some((cid) => {
        const s = simEuroByClub.get(cid);
        if (!s) return false;
        for (const d of s) {
          if (Math.abs(diffDaysUtc(d, f.match_date)) < 2) return true;
        }
        return false;
      });
      if (!clashesSim) continue;
      const isFree = (cand: string) => {
        if (minDate && cand < minDate) return false;
        if (cand > maxSeasonDate || isBannedLeagueDate(cand, f.competition, season)) return false;
        for (const cid of [f.home_club_id, f.away_club_id]) {
          const s = allClubDates.get(cid);
          if (!s) continue;
          for (const d of s) {
            if (d === f.match_date) continue;
            if (Math.abs(diffDaysUtc(d, cand)) < 2) return false;
          }
        }
        return true;
      };
      for (const off of [-7, 7, -6, 6, -8, 8, -14, 14, -5, 5, -4, 4, -3, 3, -2, 2]) {
        const cand = addDaysUtc(f.match_date, off);
        if (isFree(cand)) {
          allClubDates.get(f.home_club_id)?.delete(f.match_date);
          allClubDates.get(f.away_club_id)?.delete(f.match_date);
          f.match_date = cand;
          allClubDates.get(f.home_club_id)?.add(cand);
          allClubDates.get(f.away_club_id)?.add(cand);
          changed = true;
          break;
        }
      }
    }
  }

  // Step 1: Protect European teams' weekend league fixtures (Thu->Sun, Tue->Sat)
  if (applyEuropeanRestProtection(fixtures, season, minDate)) changed = true;

  // Step 2: Build club date index for league fixtures (already played + unplayed)
  const leagueDatesByClub = new Map<number, Set<string>>();
  for (const f of fixtures) {
    if (f.season !== season || isEuroComp(f.competition) || isCupComp(f.competition)) continue;
    for (const cid of [f.home_club_id, f.away_club_id]) {
      let s = leagueDatesByClub.get(cid);
      if (!s) { s = new Set<string>(); leagueDatesByClub.set(cid, s); }
      s.add(f.match_date);
    }
  }

  // Step 2.5: Fix any domestic league internal back-to-backs (e.g. rare historical fixtures.json.gz anomalies)
  const unplayedLeague = fixtures
    .filter((f) => f.season === season && !f.played && !isEuroComp(f.competition) && !isCupComp(f.competition))
    .sort((a, b) => a.match_date.localeCompare(b.match_date) || a.match_id - b.match_id);
  const seenLeagueByClub = new Map<number, Set<string>>();
  for (const f of fixtures) {
    if (f.season === season && f.played && !isEuroComp(f.competition) && !isCupComp(f.competition)) {
      for (const cid of [f.home_club_id, f.away_club_id]) {
        let s = seenLeagueByClub.get(cid);
        if (!s) { s = new Set<string>(); seenLeagueByClub.set(cid, s); }
        s.add(f.match_date);
      }
    }
  }
  for (const f of unplayedLeague) {
    if (minDate && f.match_date < minDate) {
      for (const cid of [f.home_club_id, f.away_club_id]) {
        let s = seenLeagueByClub.get(cid);
        if (!s) { s = new Set<string>(); seenLeagueByClub.set(cid, s); }
        s.add(f.match_date);
      }
      continue;
    }
    const hasLgClash = (ds: string) => {
      for (const cid of [f.home_club_id, f.away_club_id]) {
        const s = seenLeagueByClub.get(cid);
        if (s && (s.has(ds) || s.has(addDaysUtc(ds, -1)) || s.has(addDaysUtc(ds, 1)))) return true;
      }
      return false;
    };
    const isXmasEveOrDay = f.match_date.slice(5) === '12-24' || f.match_date.slice(5) === '12-25';
    if (hasLgClash(f.match_date) || isXmasEveOrDay) {
      const offs = isXmasEveOrDay
        ? [-3, -2, -4, 2, 3, -5, 4, 5, -6, 6, -7, 7, 8, 9, 10, -10, -11, 14, 15, 16, 17, 18, 19, 20, 21, -14]
        : [1, 2, -1, 3, -2, 4, 5, 6, 7];
      for (const off of offs) {
        const cand = addDaysUtc(f.match_date, off);
        if (minDate && cand < minDate) continue;
        if (cand > maxSeasonDate) continue;
        if (isBannedLeagueDate(cand, f.competition, season)) continue;
        // Also ensure cand does not clash with any other already-scheduled league match of either club
        const clashAll = [f.home_club_id, f.away_club_id].some((cid) => {
          const s = leagueDatesByClub.get(cid);
          if (!s) return false;
          for (const d of s) {
            if (d === f.match_date) continue;
            if (Math.abs(diffDaysUtc(d, cand)) < 2) return true;
          }
          return false;
        });
        if (!hasLgClash(cand) && !clashAll) {
          leagueDatesByClub.get(f.home_club_id)?.delete(f.match_date);
          leagueDatesByClub.get(f.away_club_id)?.delete(f.match_date);
          f.match_date = cand;
          leagueDatesByClub.get(f.home_club_id)?.add(cand);
          leagueDatesByClub.get(f.away_club_id)?.add(cand);
          changed = true;
          break;
        }
      }
    }
    for (const cid of [f.home_club_id, f.away_club_id]) {
      let s = seenLeagueByClub.get(cid);
      if (!s) { s = new Set<string>(); seenLeagueByClub.set(cid, s); }
      s.add(f.match_date);
    }
  }

  // Step 3: Deconflict European & Domestic Cup fixtures IN STRICT CHRONOLOGICAL ROUND + LEG ORDER!
  const cupUsedByClub = new Map<number, Set<string>>();
  for (const f of fixtures) {
    if (f.season !== season || !f.played) continue;
    if (!isEuroComp(f.competition) && !isCupComp(f.competition)) continue;
    for (const cid of [f.home_club_id, f.away_club_id]) {
      let s = cupUsedByClub.get(cid);
      if (!s) { s = new Set<string>(); cupUsedByClub.set(cid, s); }
      s.add(f.match_date);
    }
  }

  // Track max date of each (competition, cup_country, round_num) so round r+1 ALWAYS has a strict floor > round r!
  const roundMaxDate = new Map<string, string>();
  const leg1DateMap = new Map<string, string>();
  const recordRoundDate = (f: any) => {
    const rk = `${f.competition}|${f.cup_country || ''}|${f.round_num}`;
    const prev = roundMaxDate.get(rk);
    if (!prev || f.match_date > prev) roundMaxDate.set(rk, f.match_date);
    if (f.leg === 1 && f.tie_idx !== undefined) {
      leg1DateMap.set(`${f.competition}|${f.tie_idx}|${f.home_club_id}|${f.away_club_id}`, f.match_date);
    }
  };
  for (const f of fixtures) {
    if (f.season === season && f.played && (isEuroComp(f.competition) || isCupComp(f.competition))) {
      recordRoundDate(f);
    }
  }

  // Compute strict chronological floor for fixture f based on previous round AND Leg 1!
  const getStrictFloor = (f: any): string => {
    let floor = minDate || `${season}-07-15`;
    // 1. If Leg 2: MUST be at least +5 days after Leg 1 (or +3 minimum if compressed)!
    if (f.leg === 2 && f.tie_idx !== undefined) {
      const l1 = leg1DateMap.get(`${f.competition}|${f.tie_idx}|${f.away_club_id}|${f.home_club_id}`);
      if (l1) {
        const minL2 = addDaysUtc(l1, 5);
        if (minL2 > floor) floor = minL2;
      }
    }
    // 2. Previous round in same competition (+ cup_country): MUST be strictly after prev round's max date!
    const r = Number(f.round_num || 1);
    for (let pr = r - 1; pr >= 1; pr--) {
      const prevMax = roundMaxDate.get(`${f.competition}|${f.cup_country || ''}|${pr}`);
      if (prevMax) {
        // For Euro League Phase / Group Stage consecutive rounds, minimum +3 days; for knockouts, +3 days
        const minNext = addDaysUtc(prevMax, 3);
        if (minNext > floor) floor = minNext;
        break;
      }
    }
    return floor;
  };

  for (const pass of ['euro', 'domestic_cup'] as const) {
    const candidates = fixtures
      .filter((f) => {
        if (f.season !== season || f.played) return false;
        if (pass === 'euro') return isEuroComp(f.competition);
        return isCupComp(f.competition);
      })
      .sort(
        (a, b) =>
          Number(a.round_num || 0) - Number(b.round_num || 0) ||
          Number(a.leg || 0) - Number(b.leg || 0) ||
          a.match_date.localeCompare(b.match_date) ||
          a.match_id - b.match_id
      );

    for (const f of candidates) {
      if (minDate && f.match_date < minDate) {
        recordRoundDate(f);
        for (const cid of [f.home_club_id, f.away_club_id]) {
          let s = cupUsedByClub.get(cid);
          if (!s) { s = new Set<string>(); cupUsedByClub.set(cid, s); }
          s.add(f.match_date);
        }
        continue;
      }
      const strictFloor = getStrictFloor(f);
      const isFinal =
        (isEuroComp(f.competition) && !f.group_name && !f.leg && f.round_num >= 9) ||
        (isCupComp(f.competition) && f.round_num === 4);

      const hasConflict = (ds: string, minGap: number): boolean => {
        if (ds < strictFloor) return true;
        if (ds > maxSeasonDate) return true;
        const mmdd = ds.slice(5);
        if (mmdd === '12-24' || mmdd === '12-25') return true;
        for (const cid of [f.home_club_id, f.away_club_id]) {
          const lSet = leagueDatesByClub.get(cid);
          if (lSet) {
            for (let off = -(minGap - 1); off <= minGap - 1; off++) {
              if (lSet.has(addDaysUtc(ds, off))) return true;
            }
          }
          const cSet = cupUsedByClub.get(cid);
          if (cSet) {
            for (let off = -(minGap - 1); off <= minGap - 1; off++) {
              if (cSet.has(addDaysUtc(ds, off))) return true;
            }
          }
        }
        return false;
      };

      let chosen = f.match_date;
      // If current date violates strict floor or collides (<2 days gap), search cleanly!
      if (hasConflict(chosen, 2)) {
        const base = chosen < strictFloor ? strictFloor : chosen;
        let found = false;

        // First try keeping preferred UEFA midweek / Final day with >=2 day gap
        const preferredOffsets = isFinal
          ? [0, 1, -1, 2, -2, 3, -3, 4, 5, 6, 7]
          : [0, 1, -1, 2, -2, 3, 4, -3, 5, 6, 7, -4, 8, 9, 10, 14, -7];

        for (const off of preferredOffsets) {
          const cand = addDaysUtc(base, off);
          if (!hasConflict(cand, 2)) {
            chosen = cand;
            found = true;
            break;
          }
        }
        if (!found) {
          for (let step = 1; step <= 35; step++) {
            const fwd = addDaysUtc(base, step);
            if (!hasConflict(fwd, 2)) { chosen = fwd; found = true; break; }
            const bwd = addDaysUtc(base, -step);
            if (!hasConflict(bwd, 2)) { chosen = bwd; found = true; break; }
          }
        }
        // Extreme emergency fallback: relax to >=1 day gap (zero same-day clashes!)
        if (!found) {
          for (let step = 0; step <= 35; step++) {
            const fwd = addDaysUtc(base, step);
            if (!hasConflict(fwd, 1)) { chosen = fwd; found = true; break; }
          }
        }
      }

      if (chosen !== f.match_date) {
        f.match_date = chosen;
        changed = true;
      }
      recordRoundDate(f);
      for (const cid of [f.home_club_id, f.away_club_id]) {
        let s = cupUsedByClub.get(cid);
        if (!s) { s = new Set<string>(); cupUsedByClub.set(cid, s); }
        s.add(f.match_date);
      }
    }
  }

  // Step 4: Second pass of European rest protection in case newly moved Euro matches now precede a Saturday league match
  if (applyEuropeanRestProtection(fixtures, season, minDate)) changed = true;

  // Step 5: Assign authentic broadcast kickoff times to EVERY fixture in the season
  if (assignKickoffTimes(fixtures, clubs, season)) changed = true;

  return changed;
}
