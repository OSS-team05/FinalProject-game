import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { backupCorrupt, loadGame, newGame, saveGame, storageKey } from '../src/storage.js'
import { validateGame, validCatalogMonster } from '../src/validation.js'
import { catalogIsFresh, fetchCatalog, normalizeMonster, readCatalogCache } from '../src/srd.js'
import { fetchWeather } from '../src/weather.js'
import { makeMonster, gyms } from '../src/game.js'
import { roster } from '../src/srdRoster.js'

// 이 파일의 API 응답은 오류 경로 검증을 위한 모의 데이터입니다.
const originalFetch = globalThis.fetch
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
  else delete globalThis.localStorage
})
function memoryStorage() {
  const data = new Map()
  return { get length() { return data.size }, key: (i) => [...data.keys()][i],
    getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)) }
}
function rawMonster(id = 'goblin') {
  return { index: id, name: id, type: 'humanoid', hit_points: 7, challenge_rating: 0.25,
    actions: [{ name: 'Scimitar', damage: [{ damage_dice: '1d6+2', damage_type: { index: 'slashing', name: 'Slashing' } }] }] }
}
const species = normalizeMonster('goblin', rawMonster())
function gameWithTeam() {
  const monster = makeMonster(species, 3, 'ally')
  return { ...newGame(), starter: 'goblin', team: [monster], party: [monster.uid], active: monster.uid, seen: ['goblin'] }
}
const cacheKey = 'dice-wild-srd-catalog-v1'
const response = (body, status = 200) => new Response(JSON.stringify(body), { status })

test('normal save roundtrip preserves progress and legacy save', () => {
  const storage = memoryStorage()
  const game = gameWithTeam()
  storage.setItem('dice-wild-v1', 'legacy-original')
  const saved = saveGame(game, null, storage)
  assert.equal(saved.error, undefined)
  assert.deepEqual(loadGame(storage).game, game)
  assert.equal(storage.getItem('dice-wild-v1'), 'legacy-original')
})
test('a pre-growth save adds an empty crystal slot and backs up the unchanged source', () => {
  const storage = memoryStorage()
  const old = gameWithTeam()
  delete old.bag.growth
  const raw = JSON.stringify(old)
  storage.setItem(storageKey, raw)
  const loaded = loadGame(storage)
  assert.equal(loaded.blocked, false)
  assert.deepEqual(loaded.game, { ...old, bag: { ...old.bag, growth: 0 } })
  assert.equal(saveGame(loaded.game, raw, storage).error, undefined)
  const backup = Array.from({ length: storage.length }, (_, index) => storage.key(index))
    .find((key) => key.startsWith(`${storageKey}-before-growth-item-`))
  assert.equal(storage.getItem(backup), raw)
})
test('normal gym, boss, captured and defeat records remain loadable', () => {
  for (const result of [undefined, 'victory', 'captured', 'defeat', 'fled', 'retreated']) {
    const game = gameWithTeam()
    game.battle = { gymIndex: null, bossId: null, stage: 0, phase: null,
      foe: makeMonster(species, 2, 'foe'), log: ['log'], ended: Boolean(result), result }
    assert.equal(validateGame(game), '')
  }
  const game = gameWithTeam()
  game.badges = gyms.map((gym) => gym.badge)
  game.battle = { gymIndex: 2, bossId: null, stage: 1, log: [],
    foe: { ...makeMonster(species, 9, 'foe'), species: 'young-red-dragon' }, ended: true, result: 'victory' }
  assert.equal(validateGame(game), '')
  game.battle = { ...game.battle, gymIndex: null, bossId: 'tarrasque', stage: 0,
    foe: { ...game.battle.foe, species: 'tarrasque' } }
  assert.equal(validateGame(game), '')
})
test('malformed JSON blocks loading without writing, backup retains exact original', () => {
  const storage = memoryStorage()
  const raw = '{broken\n'
  storage.setItem(storageKey, raw)
  const loaded = loadGame(storage)
  assert.equal(loaded.blocked, true)
  assert.equal(storage.length, 1)
  const backup = backupCorrupt(storageKey, loaded.raw, storage)
  assert.equal(storage.getItem(backup.key), raw)
  assert.equal(storage.getItem(storageKey), raw)
  assert.equal(backupCorrupt(storageKey, raw, storage).key, backup.key)
  assert.equal(storage.length, 2)
})
test('invalid nested saves and battle relationships are rejected', () => {
  const mutations = [
    g => g.team = [null], g => g.team[0].pp = { attack: -1 }, g => g.team[0].hp = -1,
    g => g.team[0].level = 0, g => g.active = 'missing', g => g.team.push({ ...g.team[0] }),
    g => g.bag.heal = '2', g => g.coins = null, g => g.badges = ['wrong'],
    g => g.registered = ['unknown'], g => g.battle = { foe: null },
    g => g.battle = { gymIndex: 99, stage: 0, bossId: null, foe: g.team[0], log: [] },
  ]
  for (const mutate of mutations) {
    const storage = memoryStorage(), game = gameWithTeam()
    mutate(game)
    const raw = JSON.stringify(game)
    storage.setItem(storageKey, raw)
    assert.equal(loadGame(storage).blocked, true)
    assert.equal(storage.getItem(storageKey), raw)
  }
})
test('quota and denied reads keep original and report failure', () => {
  const storage = memoryStorage()
  storage.setItem(storageKey, '{bad')
  storage.setItem = () => { throw new Error('QuotaExceededError') }
  assert.match(backupCorrupt(storageKey, '{bad', storage).error, /QuotaExceededError/)
  assert.equal(storage.getItem(storageKey), '{bad')
  assert.match(saveGame(newGame(), '{bad', storage).error, /QuotaExceededError/)
  assert.equal(loadGame({ getItem() { throw new Error('SecurityError') } }).blocked, true)
})
test('external changes stop autosave instead of overwriting', () => {
  const storage = memoryStorage()
  storage.setItem(storageKey, 'external-save')
  assert.equal(saveGame(newGame(), null, storage).conflict, true)
  assert.equal(storage.getItem(storageKey), 'external-save')
})
test('cache rejects malformed moves and types while keeping valid entries', () => {
  globalThis.localStorage = memoryStorage()
  assert.equal(validCatalogMonster('goblin', species), true)
  for (const change of [m => m.moves = [null], m => m.moves[0].maxPp = -1,
    m => m.types = ['missing'], m => m.habitats = ['missing'], m => m.moves[0].damage = [null]]) {
    const monster = structuredClone(species); change(monster)
    assert.equal(validCatalogMonster('goblin', monster), false)
  }
  localStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), dex: {
    goblin: species, orc: { ...species, id: 'orc', moves: [null] },
  } }))
  const cache = readCatalogCache()
  assert.deepEqual(Object.keys(cache.dex), ['goblin'])
  assert.ok(cache.warning)
  assert.equal(catalogIsFresh(cache), false)
})
test('D&D HTTP, network and invalid JSON diagnostics retain target and status', async () => {
  for (const mode of ['http', 'network', 'json', 'abort']) {
    globalThis.fetch = async () => {
      if (mode === 'network') throw new TypeError('fetch failed')
      if (mode === 'abort') throw new DOMException('aborted', 'AbortError')
      return mode === 'json' ? new Response('{bad') : response({}, 503)
    }
    await assert.rejects(fetchCatalog(null, new AbortController().signal), e =>
      e.target === '몬스터 목록' && e.status === (mode === 'http' ? 503 : mode === 'json' ? 200 : null))
  }
})
test('partial D&D failure keeps cache and exposes failed monster HTTP 503', async () => {
  globalThis.localStorage = memoryStorage()
  globalThis.fetch = async url => String(url).endsWith('/monsters')
    ? response({ results: Object.keys(roster).map(index => ({ index })) }) : response({}, 503)
  const catalog = await fetchCatalog({ dex: { goblin: species }, savedAt: 123 }, new AbortController().signal)
  assert.deepEqual(catalog.dex.goblin, species)
  assert.equal(catalog.live, false)
  assert.equal(catalog.received, 0)
  assert.equal(catalog.savedAt, 123)
  assert.ok(catalog.failures.some(f => f.id === 'orc' && f.status === 503 && f.message.includes('orc')))
})
test('successful mock catalog backs up corrupt cache and still validates all 68 species', async () => {
  globalThis.localStorage = memoryStorage()
  localStorage.setItem(cacheKey, '{corrupt')
  globalThis.fetch = async url => String(url).endsWith('/monsters')
    ? response({ results: Object.keys(roster).map(index => ({ index })) }) : response(rawMonster(String(url).split('/').pop()))
  const catalog = await fetchCatalog(null, new AbortController().signal)
  assert.equal(catalog.received, 68)
  assert.equal(catalog.live, true)
  assert.ok(catalog.cacheWarning.includes('백업'))
  assert.ok([...Array(localStorage.length)].some((_, i) => localStorage.getItem(localStorage.key(i)) === '{corrupt'))
  assert.equal(catalogIsFresh(readCatalogCache()), true)
})
test('failed corrupt-cache backup prevents replacement but live data stays usable', async () => {
  globalThis.localStorage = memoryStorage()
  localStorage.setItem(cacheKey, '{corrupt')
  localStorage.setItem = () => { throw new Error('QuotaExceededError') }
  globalThis.fetch = async url => String(url).endsWith('/monsters')
    ? response({ results: Object.keys(roster).map(index => ({ index })) }) : response(rawMonster(String(url).split('/').pop()))
  const catalog = await fetchCatalog(null, new AbortController().signal)
  assert.equal(catalog.received, 68)
  assert.equal(localStorage.getItem(cacheKey), '{corrupt')
  assert.match(catalog.cacheWarning, /QuotaExceededError/)
})
test('weather reports server reason, HTTP status and malformed current data', async () => {
  const region = { id: 'mock-errors', latitude: 0, longitude: 0 }
  globalThis.fetch = async () => response({ error: true, reason: 'rate limited' }, 429)
  await assert.rejects(fetchWeather(region), e => e.status === 429 && e.target === region.id && /rate limited/.test(e.message))
  globalThis.fetch = async () => response({ current: { weather_code: 'bad' } })
  await assert.rejects(fetchWeather(region), e => e.status === 200 && /형식/.test(e.message))
})
test('unreadable cache is never overwritten even when network succeeds', async () => {
  let writes = 0
  globalThis.localStorage = { getItem() { throw new Error('SecurityError') }, setItem() { writes++ } }
  globalThis.fetch = async url => String(url).endsWith('/monsters')
    ? response({ results: Object.keys(roster).map(index => ({ index })) }) : response(rawMonster(String(url).split('/').pop()))
  const catalog = await fetchCatalog(null, new AbortController().signal)
  assert.equal(catalog.received, 68)
  assert.equal(writes, 0)
  assert.match(catalog.cacheWarning, /SecurityError/)
})
test('weather success keeps 15 minute cache', async () => {
  let calls = 0
  globalThis.fetch = async (url) => {
    calls++
    assert.equal(new URL(url).searchParams.get('wind_speed_unit'), 'kmh')
    assert.match(new URL(url).searchParams.get('current'), /is_day,wind_speed_10m/)
    return response({ current: {
      weather_code: 61, temperature_2m: 10, time: '2026-11-30T12:00', wind_speed_10m: 31, is_day: 1,
    } })
  }
  const region = { id: 'mock-cache', latitude: 0, longitude: 0 }
  const weather = await fetchWeather(region)
  assert.equal(weather.type, 'water')
  assert.equal(weather.windSpeed, 31)
  assert.equal(weather.isDay, true)
  await fetchWeather(region)
  assert.equal(calls, 1)
})
