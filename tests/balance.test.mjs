import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { applyMoveBalance, balanceVersion } from '../src/balanceRules.js'
import { applyCombatBalance } from '../src/combatBalance.js'
import { attack, pickWeatherWild, pickWild } from '../src/game.js'
import { weatherEncounterType } from '../src/weather.js'
import { moveDisplayName } from '../src/moveNames.js'
import { withSpeciesMoves } from '../src/speciesMoves.js'
import { fetchCatalog, readCatalogCache } from '../src/srd.js'
import { validCatalogMonster } from '../src/validation.js'

// 실제 API의 이전 스냅샷을 사용한 오프라인 규칙/마이그레이션 테스트입니다.
const { dex: before } = JSON.parse(fs.readFileSync(new URL('../reports/balance-data.json', import.meta.url)))
const proposal = JSON.parse(fs.readFileSync(new URL('../reports/balance-proposal.json', import.meta.url)))
const dex = Object.fromEntries(Object.entries(before).map(([id, monster]) => [id, { ...monster, moves: applyMoveBalance(id, monster.moves) }]))
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
const originalFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
  else delete globalThis.localStorage
})
function memoryStorage() {
  const data = new Map()
  return { get length(){ return data.size }, key:i=>[...data.keys()][i], getItem:k=>data.get(k)??null, setItem:(k,v)=>data.set(k,v) }
}
test('exactly the 27 approved moves change; source dice, names, HP, PP, levels and other moves stay intact', () => {
  let changed = 0
  for (const monster of Object.values(dex)) {
    assert.equal(validCatalogMonster(monster.id, monster), true)
    assert.deepEqual({ ...monster, moves: [] }, { ...before[monster.id], moves: [] })
    monster.moves.forEach((move, index) => {
      const old = before[monster.id].moves[index]
      const approved = proposal.changes.find(c => c.id === monster.id && c.before.id === move.id)
      assert.deepEqual(move, approved ? approved.after : old)
      if (move.min !== old.min) changed++
    })
    assert.deepEqual(applyMoveBalance(monster.id, monster.moves), monster.moves)
  }
  assert.equal(changed, 27)
})
test('all 68 species can damage every opposing species using at least one move; electric-ground immunity stays', () => {
  for (const attacker of Object.values(dex)) for (const defender of Object.values(dex)) {
    assert.ok(attacker.moves.some(move => attack({ ...move, min:move.max }, defender.types).damage > 0), `${attacker.id} -> ${defender.id}`)
  }
  assert.equal(attack({ type:'lightning', min:4, max:4 }, ['ground']).damage, 0)
  for (const [type, target] of [['normal','stone'],['poison','undead'],['ground','wind']]) {
    assert.equal(attack({ type, min:4, max:4 }, [target]).damage, 2)
  }
})
test('each catalog move has a Korean gameplay name and retains its original SRD name', () => {
  for (const monster of Object.values(dex)) {
    monster.moves.forEach((move, index) => {
      assert.match(moveDisplayName(move), /[가-힣]/, `${monster.id} / ${move.name}`)
      assert.equal(move.name, before[monster.id].moves[index].name)
    })
  }
  const slam = dex['flesh-golem'].moves[0]
  assert.equal(slam.damage[0].dice, '2d8+4')
  assert.equal(moveDisplayName({ name: 'Future SRD action', type: 'normal' }), 'Future SRD action')
})
test('combat catalog keeps source data and adds coverage within the rarity and four-move limits', () => {
  const source = structuredClone(dex)
  const expanded = withSpeciesMoves(dex)
  assert.deepEqual(dex, source)
  const minimums = { common: 1, rare: 2, heroic: 3, legendary: 4, boss: 4 }
  for (const monster of Object.values(expanded)) {
    assert.ok(monster.moves.length >= minimums[monster.rarity] && monster.moves.length <= 4, monster.id)
    assert.equal(new Set(monster.moves.map((move) => move.id)).size, monster.moves.length, monster.id)
    assert.equal(new Set(monster.moves.map(moveDisplayName)).size, monster.moves.length, monster.id)
    assert.ok(monster.moves.some((move) => move.unlockLevel === 1), monster.id)
    assert.ok(monster.types.every((type) => monster.moves.some((move) => move.type === type)), monster.id)
    for (const move of monster.moves) assert.match(moveDisplayName(move), /[가-힣]/, monster.id)
    for (const opponent of Object.values(expanded)) {
      assert.ok(monster.moves.some((move) => attack({ ...move, min: move.max }, opponent.types).damage > 0),
        `${monster.id} -> ${opponent.id}`)
    }
  }
  assert.deepEqual(expanded['flesh-golem'].moves.map((move) => move.type), ['normal', 'lightning', 'stone'])
  assert.equal(expanded['dragon-turtle'].moves.filter((move) => move.type === 'normal').length, 2)
})
test('combat bonuses apply to every learned move without changing the source data', () => {
  const expanded = withSpeciesMoves(dex)
  const original = structuredClone(expanded)
  const tuned = applyCombatBalance(expanded)
  for (const [id, monster] of Object.entries(original)) {
    const increase = ['heroic', 'legendary', 'boss'].includes(monster.rarity) ? 2 : 0
    assert.deepEqual(tuned[id].moves, monster.moves.map(move => ({
      ...move, max: move.max + increase, maxPp: move.maxPp + 1,
    })))
  }
  assert.deepEqual(expanded, original)
  assert.equal(applyCombatBalance(null), null)
})
test('weather has a 30 percent bonus pool without bypassing monster badges or boss encounters', () => {
  const original = Math.random
  try {
    Math.random = () => 0.3
    assert.equal(pickWeatherWild(dex, 2, 'lightning'), null)
    Math.random = () => 0.299
    assert.equal(pickWeatherWild(dex, 0, 'lightning'), null)
    assert.equal(pickWeatherWild(dex, 3, 'light'), null)
    assert.equal(pickWeatherWild(dex, 2, weatherEncounterType({ label: '뇌우' })).types.includes('lightning'), true)
    assert.equal(pickWeatherWild(dex, 2, weatherEncounterType({ label: '눈' })).types.includes('ice'), true)
    assert.equal(pickWeatherWild(dex, 2, weatherEncounterType({ label: '비' })).types.includes('water'), true)
    assert.equal(pickWeatherWild(dex, 2, weatherEncounterType({ label: '맑음' })), null)
    assert.equal(pickWeatherWild(dex, 2, weatherEncounterType({ label: '맑음', code: 0, isDay: true })).types.includes('fire'), true)
    assert.equal(pickWeatherWild(dex, 2, weatherEncounterType({ label: '구름', windSpeed: 30 })).types.includes('wind'), true)
    assert.equal(weatherEncounterType({ label: '맑음', code: 0, isDay: false, windSpeed: 29.9 }), null)
    assert.equal(weatherEncounterType({ label: '맑음', code: 0, isDay: true, windSpeed: 30 }), 'wind')
    assert.equal(weatherEncounterType({ label: '비', windSpeed: 50 }), 'water')
    assert.equal(pickWeatherWild(dex, 2, weatherEncounterType(null)), null)
    assert.equal(pickWild(dex, 'forest', 2).habitats.includes('forest'), true)
  } finally {
    Math.random = original
  }
})
test('old complete cache uses new ranges immediately, then backs up original before replacement', async () => {
  globalThis.localStorage = memoryStorage()
  const key = 'dice-wild-srd-catalog-v1', raw = JSON.stringify({savedAt:Date.now(),dex:before})
  localStorage.setItem(key,raw)
  const cache=readCatalogCache()
  assert.deepEqual(cache.dex,dex); assert.equal(cache.savedAt,0)
  assert.equal(localStorage.getItem(key),raw)
  // One valid mocked detail plus deliberate HTTP failures exercises mixed cache/live results.
  globalThis.fetch=async url => new Response(JSON.stringify(String(url).endsWith('/monsters') ?
    {results:Object.keys(before).map(index=>({index}))} : String(url).endsWith('/goblin') ?
      {index:'goblin',name:'Goblin',type:'humanoid',hit_points:7,challenge_rating:.25,actions:[{name:'Scimitar',damage:[{damage_dice:'1d6+2',damage_type:{index:'slashing',name:'Slashing'}}]}]} : {}),
  {status:String(url).endsWith('/monsters')||String(url).endsWith('/goblin')?200:503})
  const catalog=await fetchCatalog(cache,new AbortController().signal)
  assert.equal(catalog.received,1); assert.equal(catalog.live,false)
  assert.equal(JSON.parse(localStorage.getItem(key)).balanceVersion,balanceVersion)
  assert.ok(Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).some(k=>k.includes('before-balance-v1')&&localStorage.getItem(k)===raw))
  assert.deepEqual(catalog.dex.owlbear,dex.owlbear)
})
