
import {createRequire} from 'node:module';
import {writeFile, readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
process.env.FOOTBALL_PROJECT = root;
const temp = await mkdtemp(resolve(tmpdir(), 'football-regression-'));
const outfile = resolve(temp, 'engine.mjs');
const require = createRequire(root + '/frontend/package.json');
await require('esbuild').build({
  entryPoints:[root + '/frontend/src/engine/worldEngine.ts'], outfile,
  platform:'node', format:'esm', bundle:true,
  plugins:[{name:'test-exports',setup(b){b.onLoad({filter:/worldEngine\.ts$/},async ({path})=>({contents:await readFile(path,'utf8') + '\nexport {getTwoLegWinnerId,advanceAllCups,recordFinalTrophy,computeStandings,generateUclLeaguePhase,finishSeasonFixtures,LiveMatchSession,buildTeamMatchState,quickSimulateMatch};',loader:'ts'}));}} ,{name:'test-storage',setup(b){
    b.onResolve({filter:/^\.\/(idbStore|authStore)$/},({path})=>({path,namespace:'review'}));
    b.onLoad({filter:/./,namespace:'review'},({path})=>({contents:path.endsWith('authStore') ? 'export const supabase={};' : `
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
const db = new Map(), cache = new Map();
export const idbPutSave = async value => db.set(value.save_id,structuredClone(value));
export const idbGetSave = async id => structuredClone(db.get(id));
export const idbListSaves = async () => [...db.values()].map(value=>structuredClone(value));
export const idbDeleteSave = async id => db.delete(id);
export async function fetchGzipJson(name) {
  if(!cache.has(name)) cache.set(name,readFile(process.env.FOOTBALL_PROJECT + '/frontend/public/data/' + name).then(bytes=>JSON.parse(gunzipSync(bytes))));
  return cache.get(name);
}
`}));
  }}]
});

const engine = await import(pathToFileURL(outfile).href);
export const api = engine.localApi;
export { engine, assert, root };
export const read = async id => JSON.parse(await api.exportSaveJson(id));
export const email = 'regression@example.test';
export const create = async (year,club,mode='beginner') => (await api.createSave(year,club,'Regression',email,mode)).save_id;
export const restore = async save => (await api.importSaveJson(JSON.stringify(save),email)).save_id;
export const cleanup = () => rm(temp,{recursive:true,force:true});
// Repeatable simulation; this seed is never installed in production.
let seed = Number(process.env.TEST_SEED || 20261229) >>> 0;
Math.random = () => { seed = (Math.imul(1664525,seed) + 1013904223) >>> 0; return seed / 4294967296; };
