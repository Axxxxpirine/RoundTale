import AsyncStorage from '@react-native-async-storage/async-storage';

import { commanderPairingRules, safeCommanderImageUri } from '@/domain/commanders';
import type { CommanderRef, GameFormat } from '@/domain/types';

// v3 dropped the Universes Beyond images that v2 entries may still hold.
const STORAGE_KEY = '@magic-scorebook/scryfall-commanders-v3';
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 80;
const MIN_REQUEST_INTERVAL_MS = 150;
const REQUEST_TIMEOUT_MS = 10_000;

interface ScryfallCard {
  id?: string;
  oracle_id?: string;
  lang?: string;
  name?: string;
  printed_name?: string | null;
  oracle_text?: string;
  type_line?: string;
  image_uris?: { small?: string; normal?: string };
  promo_types?: string[];
  security_stamp?: string;
  card_faces?: Array<{
    name?: string;
    printed_name?: string | null;
    oracle_text?: string;
    type_line?: string;
    image_uris?: { small?: string; normal?: string };
  }>;
}

interface CacheEntry {
  cachedAt: number;
  commanders: CommanderRef[];
  /** Pairing metadata is local to search. Do not put it in shared game snapshots. */
  pairing?: Record<string, string[]>;
}

interface StoredCache {
  version: 3;
  entries: Record<string, CacheEntry>;
}

export interface CommanderSearchResult {
  commanders: CommanderRef[];
  source: 'network' | 'cache';
  stale: boolean;
}

const memoryCache = new Map<string, CacheEntry>();
let persistentCacheLoaded = false;
let persistentCachePromise: Promise<void> | null = null;
let lastRequestAt = 0;

/** English-only results lack French names, so they never answer a bilingual search (and the reverse). */
function cacheKey(query: string, format: GameFormat, includeFrench: boolean) {
  // Prior Brawl searches excluded eligible planeswalkers. Bypass those cached results.
  const scope = format === 'brawl' ? 'brawler' : format;
  return includeFrench ? `${scope}:${query}` : `${scope}:en:${query}`;
}

export function cachedPairingRules(id: string): string[] | undefined {
  for (const entry of memoryCache.values()) {
    const rules = entry.pairing?.[id];
    if (Array.isArray(rules) && rules.every((rule) => typeof rule === 'string')) return rules;
  }
  // A legacy selection may lack this information. Leave the choice to the table.
  return undefined;
}

function quotedName(query: string) {
  return `"${query.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function commanderQuery(query: string, format: GameFormat, language: 'fr' | 'en') {
  const filter = format === 'brawl' ? 'is:brawler legal:brawl' : 'is:commander';
  return `lang:${language} name:${quotedName(query)} ${filter} game:paper`;
}

function safeImageUri(card: ScryfallCard): string | null {
  const uri = card.image_uris?.small
    ?? card.image_uris?.normal
    ?? card.card_faces?.[0]?.image_uris?.small
    ?? card.card_faces?.[0]?.image_uris?.normal;
  return safeCommanderImageUri(uri);
}

/**
 * Universes Beyond cards (Marvel, The Lord of the Rings…) carry partner IP that the
 * Wizards Fan Content Policy cannot license: RoundTale keeps their name, not their art.
 */
export function isUniversesBeyond(card: Pick<ScryfallCard, 'promo_types' | 'security_stamp'>): boolean {
  return Boolean(card.promo_types?.includes('universesbeyond') || card.security_stamp === 'triangle');
}

function officialFrenchName(card: ScryfallCard): string | null {
  if (card.lang !== 'fr') return null;
  const printedName = card.printed_name?.trim();
  if (printedName) return printedName;
  const faces = card.card_faces ?? [];
  if (!faces.some((face) => face.printed_name?.trim())) return null;
  return faces
    .map((face) => face.printed_name?.trim() || face.name?.trim())
    .filter((name): name is string => Boolean(name))
    .join(' // ') || null;
}

function toCommander(card: ScryfallCard): CommanderRef | null {
  if (!card.id || !card.name) return null;
  const oracleName = card.name.trim();
  const frenchName = officialFrenchName(card);
  return {
    id: card.oracle_id ?? card.id,
    name: frenchName ?? oracleName,
    oracleName,
    ...(frenchName ? { frenchName } : {}),
    imageUri: isUniversesBeyond(card) ? null : safeImageUri(card),
  };
}

async function loadPersistentCache() {
  if (persistentCacheLoaded) return;
  if (persistentCachePromise) return persistentCachePromise;
  persistentCachePromise = (async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const stored = JSON.parse(raw) as Partial<StoredCache>;
      if (stored.version !== 3 || !stored.entries) return;
      for (const [key, entry] of Object.entries(stored.entries)) {
        if (typeof entry?.cachedAt === 'number' && Array.isArray(entry.commanders)) memoryCache.set(key, entry);
      }
    } catch {
      // A damaged or unavailable cache must never block card search.
    } finally {
      persistentCacheLoaded = true;
      persistentCachePromise = null;
    }
  })();
  return persistentCachePromise;
}

async function persistCache() {
  const entries = [...memoryCache.entries()]
    .sort(([, left], [, right]) => right.cachedAt - left.cachedAt)
    .slice(0, MAX_CACHE_ENTRIES);
  memoryCache.clear();
  for (const [key, entry] of entries) memoryCache.set(key, entry);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 3, entries: Object.fromEntries(entries) } satisfies StoredCache));
  } catch {
    // Search results remain usable in memory when local persistence is unavailable.
  }
}

function abortError() {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

async function abortableDelay(delayMs: number, signal?: AbortSignal) {
  if (delayMs <= 0) return;
  if (signal?.aborted) throw abortError();
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, delayMs);
    const abort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener('abort', abort, { once: true });
  });
}

async function remember(key: string, commanders: CommanderRef[], pairing: Record<string, string[]>) {
  memoryCache.set(key, { cachedAt: Date.now(), commanders, pairing });
  await persistCache();
}

async function fetchCommanderCards(
  query: string,
  format: Extract<GameFormat, 'commander' | 'brawl'>,
  language: 'fr' | 'en',
  signal?: AbortSignal,
): Promise<ScryfallCard[]> {
  await abortableDelay(Math.max(0, MIN_REQUEST_INTERVAL_MS - (Date.now() - lastRequestAt)), signal);
  if (signal?.aborted) throw abortError();
  lastRequestAt = Date.now();
  const params = new URLSearchParams({ q: commanderQuery(query, format, language), order: 'name', unique: 'cards' });
  // A stalled connection must not leave the search spinning forever: past the timeout the
  // request fails like any network error, and the cached results are used when there are some.
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, REQUEST_TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  signal?.addEventListener('abort', forwardAbort, { once: true });
  try {
    const response = await fetch(`https://api.scryfall.com/cards/search?${params.toString()}`, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json;q=0.9,*/*;q=0.8',
        'User-Agent': 'RoundTaleLocal/1.0',
      },
    });
    if (response.status === 404) return [];
    if (response.status === 429) throw new Error('rate-limit');
    if (!response.ok) throw new Error(`scryfall-${response.status}`);
    const payload = await response.json() as { data?: ScryfallCard[] };
    return payload.data ?? [];
  } catch (error) {
    if (timedOut) throw new Error('scryfall-timeout');
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forwardAbort);
  }
}

export async function searchCommanders(
  rawQuery: string,
  format: Extract<GameFormat, 'commander' | 'brawl'>,
  signal?: AbortSignal,
  /** French interface: French printings first. Every other language searches English names only. */
  includeFrench = true,
): Promise<CommanderSearchResult> {
  const query = rawQuery.trim().toLocaleLowerCase('en-US');
  if (query.length < 2) return { commanders: [], source: 'cache', stale: false };

  await loadPersistentCache();
  if (signal?.aborted) throw abortError();
  const key = cacheKey(query, format, includeFrench);
  const cached = memoryCache.get(key);
  if (cached && Date.now() - cached.cachedAt <= CACHE_TTL_MS) {
    return { commanders: cached.commanders, source: 'cache', stale: false };
  }

  try {
    // French printings carry the official printed name. English results then
    // supplement cards that have never received a French paper printing.
    const frenchCards = includeFrench ? await fetchCommanderCards(query, format, 'fr', signal) : [];
    const englishCards = await fetchCommanderCards(query, format, 'en', signal);
    if (signal?.aborted) throw abortError();
    const byOracleId = new Map<string, CommanderRef>();
    const pairing: Record<string, string[]> = {};
    for (const card of [...frenchCards, ...englishCards]) {
      const commander = toCommander(card);
      if (!commander) continue;
      if (!byOracleId.has(commander.id)) byOracleId.set(commander.id, commander);
      const front = card.card_faces?.[0] ?? card;
      if (typeof front.type_line === 'string' && typeof front.oracle_text === 'string') {
        pairing[commander.id] = commanderPairingRules(front.type_line, front.oracle_text);
      }
    }
    const exact = (card: CommanderRef) => Number([card.name, card.oracleName].some((name) => name?.toLocaleLowerCase('en-US') === query));
    const commanders = [...byOracleId.values()].sort((left, right) => exact(right) - exact(left)).slice(0, 12);
    const selectedRules = Object.fromEntries(commanders.flatMap(({ id }) => pairing[id] ? [[id, pairing[id]]] : []));
    await remember(key, commanders, selectedRules);
    if (signal?.aborted) throw abortError();
    return { commanders, source: 'network', stale: false };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    if (cached) return { commanders: cached.commanders, source: 'cache', stale: true };
    throw error;
  }
}

export function resetScryfallMemoryCacheForTests() {
  memoryCache.clear();
  persistentCacheLoaded = false;
  persistentCachePromise = null;
  lastRequestAt = 0;
}
