import { bosses, gyms, items, rarities, starters, types } from './game.js'
import { roster } from './srdRoster.js'
import { regions } from './weather.js'
import { validNickname } from './party.js'

export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value) => typeof value === 'string' && value.trim().length > 0
const integer = (value, min = 0) => Number.isSafeInteger(value) && value >= min
const unique = (values) => new Set(values).size === values.length
const knownList = (value, allowed) => Array.isArray(value) && unique(value) && value.every((id) => Object.hasOwn(allowed, id))
const bossIds = Object.fromEntries(bosses.map((boss) => [boss.id, true]))

function validMonster(monster) {
  return isObject(monster) && text(monster.uid) && Object.hasOwn(roster, monster.species) &&
    integer(monster.level, 1) && Number.isSafeInteger(monster.level * 12) &&
    integer(monster.xp) && monster.xp < monster.level * 12 && integer(monster.hp) &&
    monster.hp <= 120 + (monster.level - 1) * 4 && isObject(monster.pp) &&
    Object.entries(monster.pp).every(([id, pp]) => text(id) && integer(pp)) &&
    (monster.nickname === undefined || validNickname(monster.nickname))
}

export function validateGame(game) {
  if (!isObject(game)) return '저장 내용이 객체가 아닙니다.'
  if (!Array.isArray(game.team) || !game.team.every(validMonster) || !unique(game.team.map((m) => m.uid)))
    return '보유 몬스터의 ID, 레벨, 경험치, HP 또는 PP가 올바르지 않습니다.'
  if (game.schemaVersion !== 3 || !Array.isArray(game.party) || game.party.length > 6 || !unique(game.party) ||
    !game.party.every((uid) => game.team.some((member) => member.uid === uid)) ||
    (game.team.length > 0 && (!game.party.length || !game.party.includes(game.active)))) return '전투 팀 편성 정보가 올바르지 않습니다.'
  if (!Array.isArray(game.history) || game.history.length > 20 || !game.history.every((entry) =>
    isObject(entry) && text(entry.at) && Number.isFinite(Date.parse(entry.at)) &&
    ['victory', 'captured', 'defeat', 'fled', 'retreated'].includes(entry.result) &&
    Object.hasOwn(roster, entry.species) && integer(entry.turns) && Array.isArray(entry.log) && entry.log.length <= 200 &&
    entry.log.every((line) => typeof line === 'string'))) return '전투 기록이 올바르지 않습니다.'
  if (!integer(game.coins) || !isObject(game.bag) || !Object.keys(items).every((id) => integer(game.bag[id])))
    return '코인 또는 아이템 수량이 올바르지 않습니다.'
  if (![0, 3].includes(game.boost) || !Object.hasOwn(regions, game.region)) return '강화 또는 지역 정보가 올바르지 않습니다.'
  if (!Array.isArray(game.badges) || game.badges.length > gyms.length ||
    !game.badges.every((badge, index) => badge === gyms[index].badge)) return '체육관 배지 기록이 올바르지 않습니다.'
  if (!knownList(game.seen, roster) || !knownList(game.registered, roster) || !knownList(game.bossClears, bossIds))
    return '도감 또는 보스 격파 기록이 올바르지 않습니다.'
  if (!game.team.length) {
    if (game.starter !== null || game.active !== null || game.battle !== null) return '시작 전 모험 정보가 일치하지 않습니다.'
  } else if (!starters.includes(game.starter) || !game.team.some((m) => m.uid === game.active)) {
    return '스타터 또는 현재 전투 동료를 확인할 수 없습니다.'
  }
  const battle = game.battle
  if (battle !== null) {
    if (!isObject(battle) || !validMonster(battle.foe) || !integer(battle.stage) ||
      !Array.isArray(battle.log) || !battle.log.every((line) => typeof line === 'string') ||
      ![undefined, false, true].includes(battle.ended) ||
      ![undefined, null, 'arrival', 'switch'].includes(battle.phase) ||
      !(battle.turn === undefined || integer(battle.turn)) ||
      ![undefined, null, 'victory', 'captured', 'defeat', 'fled', 'retreated'].includes(battle.result) ||
      !(battle.lastRoll == null || integer(battle.lastRoll, 1))) return '전투 기록 구조가 올바르지 않습니다.'
    if (battle.phase === 'switch' && (battle.ended || game.team.find((m) => m.uid === game.active)?.hp !== 0 ||
      !game.team.some((m) => game.party.includes(m.uid) && m.hp > 0))) return '강제 교체 상태가 올바르지 않습니다.'
    if (battle.gymIndex !== null) {
      if (!integer(battle.gymIndex) || !gyms[battle.gymIndex] || battle.bossId !== null ||
        gyms[battle.gymIndex].foes[battle.stage] !== battle.foe.species) return '체육관 전투 정보가 일치하지 않습니다.'
    } else if (battle.stage !== 0 || (battle.bossId !== null &&
      (!Object.hasOwn(bossIds, battle.bossId) || battle.foe.species !== battle.bossId))) {
      return '야생 또는 보스 전투 정보가 일치하지 않습니다.'
    }
  }
  return ''
}

export function validCatalogMonster(id, monster) {
  if (!Object.hasOwn(roster, id) || !isObject(monster) || monster.id !== id ||
    !text(monster.name) || !text(monster.originalName) || !text(monster.kind) ||
    !integer(monster.hp, 1) || !integer(monster.rawHp, 1) ||
    !Number.isFinite(monster.cr) || monster.cr < 0 || !Object.hasOwn(rarities, monster.rarity) ||
    !integer(monster.unlockBadges) || monster.unlockBadges > gyms.length ||
    !knownList(monster.types, types) || !monster.types.length ||
    !knownList(monster.habitats, regions) || !monster.habitats.length ||
    monster.art !== `art/srd/${id}.png` || !(monster.apiImage == null || typeof monster.apiImage === 'string') ||
    !Array.isArray(monster.moves) || !monster.moves.length || monster.moves.length > 4) return false
  if (!monster.moves.every((move) => isObject(move) && text(move.id) && text(move.name) &&
    Object.hasOwn(types, move.type) && integer(move.min, 1) && integer(move.max, move.min) &&
    integer(move.rawMin) && integer(move.rawMax, Math.max(1, move.rawMin)) && integer(move.maxPp, 1) &&
    [1, 3, 5, 8].includes(move.unlockLevel) && Array.isArray(move.damage) && move.damage.length > 0 &&
    move.damage.every((part) => isObject(part) && text(part.dice) && text(part.kind) && text(part.name) &&
      integer(part.min) && integer(part.max, Math.max(1, part.min))))) return false
  return unique(monster.moves.map((move) => move.id))
}
