/** Assign club identities to a fixed, regular fixture graph. Swaps within pots
 * preserve matchday capacity, unique opponents, home/away balance and pot quotas. */
export function constrainEuroDraw(rounds: [number, number][][], pots: number[][], association: (id: number) => string): [number, number][][] {
  const ids = pots.flat();
  const index = new Map(ids.map((id, i) => [id, i]));
  const graph = rounds.map(r => r.map(([h, a]) => [index.get(h)!, index.get(a)!]));
  const codes = [...new Set(ids.map(association))];
  const original = ids.map(id => codes.indexOf(association(id)));
  const assignment = ids.map((_, i) => i);
  const potIndices = pots.map(p => p.map(id => index.get(id)!));
  const potOf = ids.map(id => pots.findIndex(p => p.includes(id)));
  const edgeGroups = graph.flatMap(round => {
    const groups = new Map<string, number[][]>();
    for (const edge of round) {
      const key = `${potOf[edge[0]]}:${potOf[edge[1]]}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(edge);
    }
    return [...groups.values()].filter(g => g.length > 1);
  });
  const cost = () => {
    let total = 0;
    const neighbors: number[][] = ids.map(() => []);
    for (const round of graph) for (const [h, a] of round) { neighbors[h].push(a); neighbors[a].push(h); }
    for (let i = 0; i < ids.length; i++) {
      const counts = new Int8Array(codes.length);
      for (const j of neighbors[i]) counts[original[assignment[j]]]++;
      total += (neighbors[i].length - new Set(neighbors[i]).size) * 12;
      if (neighbors[i].includes(i)) total += 24;
      total += counts[original[assignment[i]]] * 6;
      for (const n of counts) total += Math.max(0, n - 2);
    }
    return total;
  };
  let score = cost();
  // Bounded retries avoid locking the UI on impossible inputs; never silently
  // publish an invalid draw. A restart changes the search state, not the rules.
  for (let attempt = 0; score && attempt < 8; attempt++) {
    for (let step = 0; score && step < 30000; step++) {
      if (Math.random() < 0.85) {
        const group = edgeGroups[Math.floor(Math.random() * edgeGroups.length)];
        const a = group[Math.floor(Math.random() * group.length)], b = group[Math.floor(Math.random() * group.length)];
        if (a === b) continue;
        [a[1], b[1]] = [b[1], a[1]];
        const next = cost();
        const temperature = Math.max(0.05, 0.8 * (1 - (step % 6000) / 6000));
        if (next <= score || Math.random() < Math.exp((score - next) / temperature)) score = next;
        else [a[1], b[1]] = [b[1], a[1]];
        continue;
      }
      const pot = potIndices[Math.floor(Math.random() * potIndices.length)];
      const a = pot[Math.floor(Math.random() * pot.length)], b = pot[Math.floor(Math.random() * pot.length)];
      if (a === b) continue;
      [assignment[a], assignment[b]] = [assignment[b], assignment[a]];
      const next = cost();
      const temperature = Math.max(0.12, 1.8 * (1 - (step % 6000) / 6000));
      if (next <= score || Math.random() < Math.exp((score - next) / temperature)) score = next;
      else [assignment[a], assignment[b]] = [assignment[b], assignment[a]];
    }
  }
  if (score) throw new Error('欧战抽签约束无法满足，请重新尝试创建赛季');
  return graph.map(r => r.map(([h, a]) => [ids[assignment[h]], ids[assignment[a]]]));
}

/** Conference League: six pots of six, one opponent per pot, 3H/3A. */
export function conferenceGraph(pots: number[][]): [number, number][][] {
  const rounds: [number, number][][] = [];
  const ring = [0, 1, 2, 3, 4, 5];
  const homes = pots.map(p => p.map(() => 0));
  for (let r = 0; r < 5; r++) {
    const matches: [number, number][] = [];
    for (let k = 0; k < 3; k++) {
      const p = ring[k], q = ring[5 - k];
      for (let i = 0; i < 6; i++) {
        const forward = (q - p + 6) % 6;
        const home = (forward < 3 || (forward === 3 && p < q)) !== (i >= 3);
        matches.push(home ? [pots[p][i], pots[q][i]] : [pots[q][i], pots[p][i]]);
        homes[home ? p : q][i]++;
      }
    }
    rounds.push(matches);
    ring.splice(1, 0, ring.pop()!);
  }
  const own: [number, number][] = [];
  for (let p = 0; p < 6; p++) for (let i = 0; i < 3; i++) {
    own.push(homes[p][i] === 2 ? [pots[p][i], pots[p][i + 3]] : [pots[p][i + 3], pots[p][i]]);
  }
  rounds.push(own);
  return rounds;
}
