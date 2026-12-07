import { defaultRegion } from './weather.js'
import { isObject, validateGame } from './validation.js'

export const storageKey = 'dice-wild-srd-v2'
export const newGame = () => ({
  schemaVersion: 3, party: [], history: [],
  starter: null, team: [], active: null, coins: 40,
  bag: { heal: 2, pp: 1, power: 1, capsule: 3, growth: 0 },
  badges: [], boost: 0, battle: null, region: defaultRegion,
  seen: [], registered: [], bossClears: [],
})

export function loadGame(storage) {
  let raw = null
  try {
    storage ??= localStorage
    raw = storage.getItem(storageKey)
    if (raw === null) return { game: newGame(), raw, blocked: false }
    const saved = JSON.parse(raw)
    if (!isObject(saved) || !Array.isArray(saved.team)) throw new Error('저장 형식이 올바르지 않습니다.')
    const game = { ...newGame(), ...saved }
    if (isObject(game.bag) && !Object.hasOwn(game.bag, 'growth')) {
      game.bag = { ...game.bag, growth: 0 }
    }
    if (saved.schemaVersion === undefined) {
      // 보유 몬스터는 모두 유지하고 현재 동료를 포함한 최대 6마리만 편성합니다.
      game.party = [...new Set([saved.active, ...saved.team.map((member) => member?.uid)].filter(Boolean))].slice(0, 6)
    }
    const reason = validateGame(game)
    if (reason) throw new Error(reason)
    return { game, raw, blocked: false }
  } catch (error) {
    return { game: newGame(), raw, blocked: true, corrupt: raw !== null, reason: error.message }
  }
}

// 원문을 그대로 보관합니다. 기존 키와 이전 버전 키는 삭제하지 않습니다.
export function backupCorrupt(key, raw, storage, label = 'corrupt') {
  try {
    storage ??= localStorage
    if (typeof raw !== 'string') throw new Error('백업할 원문을 읽을 수 없습니다.')
    const prefix = `${key}-${label}-`
    for (let index = 0; index < storage.length; index++) {
      const existing = storage.key(index)
      if (existing?.startsWith(prefix) && storage.getItem(existing) === raw) return { key: existing }
    }
    const backupKey = `${prefix}${Date.now()}-${crypto.randomUUID()}`
    storage.setItem(backupKey, raw)
    if (storage.getItem(backupKey) !== raw) throw new Error('백업 확인에 실패했습니다.')
    return { key: backupKey }
  } catch (error) {
    return { error: `원본 백업 실패: ${error.message}` }
  }
}

export function saveGame(game, expectedRaw, storage) {
  try {
    storage ??= localStorage
    const reason = validateGame(game)
    if (reason) return { error: `자동 저장 중지: ${reason}` }
    const current = storage.getItem(storageKey)
    if (current !== expectedRaw) return { error: '다른 탭이나 외부에서 저장 내용이 변경되었습니다. 저장을 다시 읽어 주세요.', conflict: true }
    if (current !== null) {
      let previous
      try { previous = JSON.parse(current) } catch { /* 확인 후 새 모험으로 전환하는 경우는 별도 원문 백업을 거칩니다. */ }
      const backupLabel = previous && (previous.schemaVersion === undefined ? 'before-team-v3' :
        previous.schemaVersion === 3 && isObject(previous.bag) && !Object.hasOwn(previous.bag, 'growth') ? 'before-growth-item' : '')
      if (backupLabel) {
        const backup = backupCorrupt(storageKey, current, storage, backupLabel)
        if (backup.error) return { error: `저장 형식 전환을 중지했습니다. ${backup.error}` }
      }
    }
    const raw = JSON.stringify(game)
    storage.setItem(storageKey, raw)
    return { raw }
  } catch (error) {
    return { error: `진행 상황 저장 실패: ${error.message}` }
  }
}
