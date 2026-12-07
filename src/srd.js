import { roster } from './srdRoster.js'
import { apiError, requestJson } from './api.js'
import { isObject, validCatalogMonster } from './validation.js'
import { backupCorrupt } from './storage.js'
import { applyMoveBalance, balanceVersion } from './balanceRules.js'

export const monstersUrl = 'https://www.dnd5eapi.co/api/2014/monsters'
export const monsterCount = Object.keys(roster).length
const cacheKey = 'dice-wild-srd-catalog-v1'
const cacheLifetime = 24 * 60 * 60 * 1000
const batchSize = 6

const balance = {
  common: { hp: [18, 35, 45], cap: 12, badges: 0 },
  rare: { hp: [35, 51, 140], cap: 15, badges: 1 },
  heroic: { hp: [49, 68, 185], cap: 19, badges: 2 },
  legendary: { hp: [70, 89, 350], cap: 22, badges: 3 },
  boss: { hp: [88, 120, 680], cap: 26, badges: 3 },
}

const damageElements = {
  acid: 'poison',
  cold: 'ice',
  fire: 'fire',
  lightning: 'lightning',
  necrotic: 'dark',
  poison: 'poison',
  psychic: 'dark',
  radiant: 'light',
  thunder: 'wind',
}
const kindTypes = { undead: 'undead', plant: 'leaf', construct: 'stone', fiend: 'dark', celestial: 'light' }
const unlockLevels = [1, 3, 5, 8]

export function parseDice(expression) {
  const formula = String(expression ?? '')
    .replace(/\s/g, '')
    .toLowerCase()
  if (!/^-?(?:\d*d\d+|\d+)(?:[+-](?:\d*d\d+|\d+))*$/.test(formula)) return null
  let min = 0
  let max = 0
  for (const term of formula.match(/[+-]?(?:\d*d\d+|\d+)/g)) {
    const sign = term.startsWith('-') ? -1 : 1
    const value = term.replace(/^[+-]/, '')
    const [count, sides] = value.split('d')
    const low = Number(count || 1)
    if (sides && (low < 1 || Number(sides) < 1)) return null
    const high = sides ? low * Number(sides) : low
    min += sign === 1 ? low : -high
    max += sign === 1 ? high : -low
  }
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max)) return null
  return { min: Math.max(0, min), max: Math.max(0, max) }
}

export function rarityFor(cr) {
  if (cr <= 1) return 'common'
  if (cr <= 5) return 'rare'
  if (cr <= 10) return 'heroic'
  return cr < 20 ? 'legendary' : 'boss'
}

function readDamage(entry) {
  if (!entry) return null
  const choice = entry.from?.options?.find((option) => option.damage_dice)
  const part = entry.damage_dice ? entry : choice
  const range = parseDice(part?.damage_dice)
  if (!range?.max) return null
  return {
    ...range,
    dice: part.damage_dice,
    kind: part.damage_type?.index ?? 'unknown',
    name: part.damage_type?.name ?? '—',
  }
}

function getMoves(monster, cap) {
  const actions = [...(monster.actions ?? []), ...(monster.legendary_actions ?? [])].flatMap((action) => [
    action,
    ...(action.options?.from?.options ?? []),
  ])
  const candidates = new Map()
  for (const action of actions) {
    if (typeof action.name !== 'string' || !action.name.trim() || !Array.isArray(action.damage)) continue
    const damage = action.damage.map(readDamage).filter(Boolean)
    if (!damage.length) continue
    const id = action.name.trim().toLowerCase()
    if (candidates.has(id)) continue
    candidates.set(id, {
      id,
      name: action.name,
      damage,
      type: damage.map((part) => damageElements[part.kind]).find(Boolean) ?? 'normal',
      rawMin: damage.reduce((sum, part) => sum + part.min, 0),
      rawMax: damage.reduce((sum, part) => sum + part.max, 0),
    })
  }
  const ordered = [...candidates.values()].sort((a, b) => a.rawMax - b.rawMax || a.id.localeCompare(b.id))
  const selection = ordered.length > 4 ? [ordered[0], ...ordered.slice(-3)] : ordered
  const ranges = new Set()
  return selection.map((move, index) => {
    const scale = Math.min(1, cap / move.rawMax)
    const max = Math.max(1, Math.round(move.rawMax * scale))
    let min = Math.max(1, Math.round(move.rawMin * scale))
    while (min < max && ranges.has(`${min}-${max}`)) min++
    ranges.add(`${min}-${max}`)
    const maxPp = Math.max(3, 15 - Math.floor((min + max) / 2) - index * 2)
    return { ...move, min, max, maxPp, unlockLevel: unlockLevels[index] }
  })
}

export function normalizeMonster(id, raw) {
  const selection = roster[id]
  if (
    !selection ||
    raw?.index !== id ||
    typeof raw.name !== 'string' ||
    typeof raw.type !== 'string' ||
    !Number.isFinite(raw.hit_points) ||
    raw.hit_points < 1 ||
    !Number.isFinite(raw.challenge_rating) ||
    raw.challenge_rating < 0
  )
    return null

  const rarity = rarityFor(raw.challenge_rating)
  const {
    hp: [low, high, reference],
    cap,
    badges,
  } = balance[rarity]
  const rawMoves = getMoves(raw, cap)
  if (!rawMoves.length) return null

  const primary =
    selection.type ?? kindTypes[raw.type] ?? rawMoves.find((move) => move.type !== 'normal')?.type ?? 'normal'
  const secondary = kindTypes[raw.type]
  const types = secondary && secondary !== primary ? [primary, secondary] : [primary]
  const moves = rawMoves.map((move) =>
    move.type === 'normal' && ['elemental', 'plant'].includes(raw.type) ? { ...move, type: primary } : move,
  )

  return {
    id,
    name: selection.translation || raw.name,
    originalName: raw.name,
    kind: raw.type,
    rawHp: raw.hit_points,
    cr: raw.challenge_rating,
    hp: low + Math.round((high - low) * Math.sqrt(Math.min(1, raw.hit_points / reference))),
    rarity,
    unlockBadges: badges,
    types,
    habitats: selection.habitats,
    moves: applyMoveBalance(id, moves),
    apiImage: typeof raw.image === 'string' ? raw.image : null,
    art: `art/srd/${id}.png`,
  }
}

export function readCatalogCache() {
  let raw = null
  try {
    raw = localStorage.getItem(cacheKey)
    if (raw === null) return null
    const saved = JSON.parse(raw)
    if (!isObject(saved) || !Number.isFinite(saved.savedAt) || saved.savedAt < 0 || !isObject(saved.dex))
      throw new Error('도감 캐시의 저장 시각 또는 구조가 올바르지 않습니다.')
    const dex = Object.fromEntries(
      Object.entries(saved.dex).filter(([id, monster]) => validCatalogMonster(id, monster))
        .map(([id, monster]) => [id, { ...monster, moves: applyMoveBalance(id, monster.moves) }]),
    )
    const damaged = Object.keys(dex).length !== Object.keys(saved.dex).length
    const oldRules = saved.balanceVersion !== balanceVersion
    return { dex, savedAt: damaged || oldRules ? 0 : saved.savedAt,
      rawBeforeRules: oldRules ? raw : null,
      warning: damaged ? '손상된 도감 항목을 제외했습니다. 원문을 보존하고 API에서 다시 확인합니다.' : '',
      corruptRaw: damaged ? raw : null }
  } catch (error) {
    return { dex: {}, savedAt: 0, warning: `도감 캐시 읽기 실패: ${error.message}`, corruptRaw: raw }
  }
}

export function catalogIsFresh(cache) {
  const age = cache ? Date.now() - cache.savedAt : -1
  return !!cache && !cache.warning && Object.keys(cache.dex).length === monsterCount && age >= 0 && age < cacheLifetime
}

function getJson(url, signal, target) {
  return requestJson(url, { signal, service: 'D&D API', target })
}

export async function fetchCatalog(cache, signal) {
  const list = await getJson(monstersUrl, signal, '몬스터 목록')
  if (!Array.isArray(list?.results)) throw apiError('D&D API', '몬스터 목록', monstersUrl, 200, '목록 형식 오류')
  const ids = new Set(list.results.map((entry) => entry?.index))
  const dex = { ...cache?.dex }
  const refreshAll = Object.keys(dex).length === monsterCount
  const targets = Object.keys(roster).filter((id) => ids.has(id) && (refreshAll || !dex[id]))
  const failures = Object.keys(roster).filter((id) => !ids.has(id)).map((id) => ({
    id, status: 200, message: `D&D API · ${id} · HTTP 200 · 목록에 해당 ID가 없습니다.`, url: monstersUrl,
  }))
  let received = 0
  for (let offset = 0; offset < targets.length && !signal.aborted; offset += batchSize) {
    const details = await Promise.allSettled(
      targets.slice(offset, offset + batchSize).map(async (id) => {
        const url = `${monstersUrl}/${id}`
        const raw = await getJson(url, signal, id)
        let monster
        try { monster = normalizeMonster(id, raw) } catch { /* 아래에서 ID와 상태를 포함해 보고합니다. */ }
        if (monster) return monster
        throw apiError('D&D API', id, url, 200, '몬스터 데이터 형식 오류')
      }),
    )
    for (const result of details) {
      if (result.status !== 'fulfilled') {
        const error = result.reason
        failures.push({ id: error.target, status: error.status, message: error.message, url: error.url })
        continue
      }
      const monster = result.value
      dex[monster.id] = monster
      received++
    }
  }
  const count = Object.keys(dex).length
  if (signal.aborted) failures.push({ id: '남은 요청', status: null, message: 'D&D API · 남은 요청 · HTTP 응답 없음 · 요청 시간 초과 또는 취소' })
  if (!received && !count) {
    const error = new Error(failures[0]?.message ?? 'D&D API 상세 데이터를 불러오지 못했습니다.')
    error.failures = failures
    throw error
  }
  const live = received === monsterCount
  const complete = !failures.length && count === monsterCount && targets.length === received && (refreshAll ? live : true)
  const savedAt = complete ? Date.now() : (cache?.savedAt ?? 0)
  let cacheWarning = ''
  if (received) {
    try {
      const existing = readCatalogCache()
      if (existing?.warning && existing.corruptRaw === null) throw new Error(existing.warning)
      if (existing?.corruptRaw !== null && existing?.corruptRaw !== undefined) {
        const backup = backupCorrupt(cacheKey, existing.corruptRaw)
        if (backup.error) throw new Error(backup.error)
        cacheWarning = `손상된 도감 원문 백업: ${backup.key}`
      } else if (existing?.rawBeforeRules) {
        const backup = backupCorrupt(cacheKey, existing.rawBeforeRules, localStorage, 'before-balance-v1')
        if (backup.error) throw new Error(backup.error)
      }
      localStorage.setItem(cacheKey, JSON.stringify({ savedAt, balanceVersion, dex }))
    } catch (error) {
      cacheWarning = `도감 저장 실패 · 이번 실행에서는 수신 데이터를 사용합니다. ${error.message}`
    }
  }
  return { dex, savedAt, received, live, failures, cacheWarning }
}
