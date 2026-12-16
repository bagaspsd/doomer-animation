// cast.json (version 2) validation + normalisation. Plain Node, no dependencies. Used by lib/common.mjs (loadStory),
// scripts/new-character.mjs and `run.mjs doctor`. Rules are documented in CHARACTERS.md.
//
//   validateCast(cast)        -> string[]   errors (the pipeline dies on any)
//   castWarnings(cast)        -> string[]   things worth fixing that do not stop a render (unknown catalog ids, legacy format)
//   normalizeCast(cast)       -> CastMember[]  every entry filled in (kind, role, height, seed), groups expanded, legacy mapped
//   isLegacy(cast)            -> boolean
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CATALOG_FILE = path.resolve(HERE, '..', '..', '..', 'template', 'characters', 'catalog.json');
export const LEGACY_OUTFITS = ['fabio', 'lookout', 'crew', 'boss'];
const ID_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const HISTORICAL_SLOTS = ['preset', 'who', 'hair', 'beard', 'mustache', 'hat', 'outfit', 'glasses', 'scar', 'medals', 'colors'];
const ENTRY_KEYS = ['id', 'name', 'kind', 'role', 'height', 'costume', 'historical', 'face', 'arms', 'seed', 'tags', 'outfit']; // outfit = legacy

export function loadCatalog() {
  try {
    return JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8'));
  } catch {
    return { costumes: {}, historical_presets: [], faces: [], faces_npc: [], arms: [], roles: ['host', 'lead', 'support', 'extra'] };
  }
}

export const isLegacy = (c) => c?.version !== 2 && (c?.characters ?? []).some((x) => x.outfit && !x.kind);

export function hashSeed(s) {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0) % 100000;
}

function costumeBase(c) {
  return typeof c === 'string' ? c : c && typeof c === 'object' ? c.base : undefined;
}

export function validateCast(c) {
  const e = [];
  if (!c || !Array.isArray(c.characters)) return ['"characters" (array) is required'];
  const legacy = isLegacy(c);
  const ids = new Set();
  const groupIds = Object.keys(c.groups ?? {});
  for (const [i, ch] of c.characters.entries()) {
    const at = `characters[${i}]${ch.id ? ` "${ch.id}"` : ''}`;
    if (!ch.id) { e.push(`${at} needs an "id"`); continue; }
    if (!ID_RE.test(ch.id)) e.push(`${at}: id must be letters/digits/_ and start with a letter (beats.md cast=a,b uses it)`);
    if (ids.has(ch.id)) e.push(`duplicate character id "${ch.id}"`);
    ids.add(ch.id);
    if (legacy && !ch.kind) {
      // version 1: the four Stumble designs
      if (!ch.outfit && !ch.costume) e.push(`${at} needs "outfit" (fabio|lookout|crew|boss) or a "costume" spec`);
      if (ch.outfit && !LEGACY_OUTFITS.includes(ch.outfit)) e.push(`${at}: outfit "${ch.outfit}" is not one of ${LEGACY_OUTFITS.join('|')} (use cast version 2: kind wojak|npc)`);
      continue;
    }
    for (const k of Object.keys(ch)) if (!ENTRY_KEYS.includes(k)) e.push(`${at}: unknown key "${k}" (allowed: ${ENTRY_KEYS.filter((x) => x !== 'outfit').join(', ')})`);
    if (ch.outfit) e.push(`${at}: "outfit" is the old Stumble format; in version 2 use "costume"`);
    if (ch.kind !== 'wojak' && ch.kind !== 'npc') e.push(`${at}: "kind" must be "wojak" (the host) or "npc" (everyone else)`);
    if (ch.role && !['host', 'lead', 'support', 'extra'].includes(ch.role)) e.push(`${at}: role must be host|lead|support|extra`);
    if (ch.role === 'host' && ch.kind !== 'wojak') e.push(`${at}: the host is ALWAYS White Wojak (kind "wojak"), never an npc`);
    if (ch.kind === 'wojak' && ch.historical) e.push(`${at}: White Wojak is NEVER historical: a real person is a Gray NPC (kind "npc") with "historical" layers; Wojak is the time-traveller in costume`);
    if (ch.kind === 'npc' && ch.role === 'host') e.push(`${at}: an npc cannot be the host`);
    if (ch.historical) {
      const h = ch.historical;
      if (typeof h !== 'object' || Array.isArray(h)) e.push(`${at}: "historical" must be an object { preset?, hair?, beard?, ... }`);
      else {
        for (const k of Object.keys(h)) if (!HISTORICAL_SLOTS.includes(k)) e.push(`${at}: historical.${k} is not a slot (${HISTORICAL_SLOTS.join(', ')})`);
        if (!h.preset && !HISTORICAL_SLOTS.slice(2, 9).some((k) => h[k])) e.push(`${at}: historical needs a "preset" or at least one slot (hair/beard/mustache/hat/outfit/glasses/scar)`);
        if (h.medals !== undefined && !Array.isArray(h.medals)) e.push(`${at}: historical.medals must be an array`);
        for (const [k, v] of Object.entries(h.colors ?? {})) if (!HEX.test(v)) e.push(`${at}: historical.colors.${k} must be #rrggbb`);
      }
    }
    if (ch.costume !== undefined && typeof ch.costume !== 'string' && (typeof ch.costume !== 'object' || ch.costume === null || Array.isArray(ch.costume))) e.push(`${at}: costume must be a catalog id or an object { base, ...overrides }`);
    if (ch.costume && typeof ch.costume === 'object') {
      if (ch.costume.skin !== undefined) e.push(`${at}: costume.skin is not allowed: the skin is fixed by kind (Wojak #fbf8f2, NPC grey)`);
      if (ch.kind === 'wojak') for (const k of ['beard', 'hair', 'hairColor', 'moustache', 'mustache']) if (ch.costume[k] !== undefined) e.push(`${at}: costume.${k}: Wojak has no hair, beard or moustache layers (they make a person historical)`);
    }
    if (ch.height !== undefined && !(ch.height >= 0.5 && ch.height <= 4)) e.push(`${at}: height is in metres (0.5..4)`);
    if (ch.seed !== undefined && !Number.isInteger(ch.seed)) e.push(`${at}: seed must be an integer`);
  }
  for (const [g, def] of Object.entries(c.groups ?? {})) {
    if (!ID_RE.test(g)) e.push(`groups.${g}: name must be letters/digits/_`);
    if (!(def.count >= 1 && def.count <= 40)) e.push(`groups.${g}: count 1..40`);
    if (def.kind && def.kind !== 'npc') e.push(`groups.${g}: crowds are Gray NPCs (kind "npc")`);
    for (let n = 1; n <= (def.count ?? 0); n++) if (ids.has(`${g}${n}`)) e.push(`groups.${g}: id "${g}${n}" collides with a character`);
  }
  void groupIds;
  if (!legacy && c.characters.length) {
    const hosts = c.characters.filter((x) => x.role === 'host');
    if (hosts.length > 1) e.push(`only one host per story (found ${hosts.map((x) => x.id).join(', ')}); other Wojaks are role "lead"/"support"`);
    if (!c.characters.some((x) => x.kind === 'wojak')) e.push('every story needs White Wojak (kind "wojak"): he is the host who travels to the event');
  }
  return e;
}

export function castWarnings(c) {
  const w = [];
  if (!c || !Array.isArray(c.characters)) return w;
  if (isLegacy(c)) w.push('cast.json is version 1 (Stumble outfits fabio/lookout/crew/boss): deprecated, switch to version 2 (kind wojak|npc); see CHARACTERS.md "Migrating"');
  const cat = loadCatalog();
  const costumes = new Set(Object.keys(cat.costumes ?? {}));
  const presets = new Set(cat.historical_presets ?? []);
  const faces = new Set([...(cat.faces ?? []), ...(cat.faces_npc ?? [])]);
  const arms = new Set(cat.arms ?? []);
  for (const ch of c.characters) {
    const b = costumeBase(ch.costume);
    if (b && costumes.size && !costumes.has(b)) w.push(`"${ch.id}": costume "${b}" is not in template/characters/catalog.json (fine if you added the garment JSON; add it to the catalog to silence this)`);
    if (ch.historical?.preset && presets.size && !presets.has(ch.historical.preset)) w.push(`"${ch.id}": historical preset "${ch.historical.preset}" is not in the catalog`);
    if (ch.face && faces.size && !faces.has(ch.face)) w.push(`"${ch.id}": face "${ch.face}" is not a known expression`);
    if (ch.arms && arms.size && !arms.has(ch.arms)) w.push(`"${ch.id}": arms preset "${ch.arms}" is not a known preset`);
    if (ch.kind === 'npc' && ch.role === 'lead' && !ch.historical && !ch.costume) w.push(`"${ch.id}": a lead npc with no costume and no historical layers is a bare grey figure`);
    if (ch.kind === 'wojak' && ch.role === 'host' && !ch.costume) w.push(`"${ch.id}": the host has no costume (bare Wojak is fine only for a sheet / the modern-day intro)`);
  }
  return w;
}

/** Fill defaults, expand groups, map legacy entries. Output goes into story.resolved.json (`cast`) and to the rig. */
export function normalizeCast(c) {
  const out = [];
  const legacy = isLegacy(c);
  const wojakSeen = { host: false };
  for (const ch of c.characters ?? []) {
    if (legacy && !ch.kind) {
      out.push({ ...ch, legacy: true, kind: 'wojak', role: ch.role ?? 'support', height: ch.height ?? 1.8, seed: hashSeed(ch.id) });
      continue;
    }
    const role = ch.role ?? (!wojakSeen.host && ch.kind === 'wojak' ? 'host' : ch.kind === 'npc' && !ch.historical ? 'extra' : 'support');
    if (role === 'host') wojakSeen.host = true;
    out.push({ face: 'neutral', arms: 'down', height: 1.8, ...ch, role, seed: ch.seed ?? hashSeed(ch.id) });
  }
  for (const [g, def] of Object.entries(c.groups ?? {})) {
    const costumes = def.costumes?.length ? def.costumes : ['gentleman', 'clerk', 'lady'];
    for (let n = 1; n <= def.count; n++) {
      const seed = (def.seed ?? hashSeed(g)) + n * 97;
      out.push({ id: `${g}${n}`, name: `${g} ${n}`, kind: 'npc', role: 'extra', height: def.height ?? 1.7 + ((seed % 9) - 4) * 0.02, costume: costumes[(seed + n) % costumes.length], face: 'neutral', arms: 'down', seed, group: g });
    }
  }
  return out;
}
