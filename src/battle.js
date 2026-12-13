import { attack, canUseMove, captureThreshold, catchChance, fullPp, gyms, items, makeMonster, maxHp, neededXp, remainingPp, reward, roll } from './game.js'
import { moveDisplayName } from './moveNames.js'
import { monsterName, partyLimit } from './party.js'

export const basicMove = { id: 'dice-wild-basic', name: '기본 공격', type: 'normal', min: 1, max: 4, unlockLevel: 1 }
export const availableMoves = (monster, species) => species.moves.filter((move) => canUseMove(monster, move))
const record = (list, id) => list.includes(id) ? list : [...list, id]
const updateMember = (team, monster) => team.map((member) => member.uid === monster.uid ? monster : member)
export const effectLabel = (multiplier) => multiplier === 0 ? '효과 없음' : multiplier > 1 ? '효과가 굉장함' : multiplier < 1 ? '효과가 약함' : '보통 효과'
export function describeAttack(name, move, result) {
  return `${name} · ${moveDisplayName(move)} · ⚄ ${result.value}${result.boost ? ' +' + result.boost : ''} × ${result.multiplier} → 피해 ${result.damage} · ${effectLabel(result.multiplier)}`
}

function consumePp(monster, move) {
  return move.id === basicMove.id ? monster : { ...monster, pp: { ...monster.pp, [move.id]: remainingPp(monster, move) - 1 } }
}

function finishTurn(original, next) {
  next.battle = { ...next.battle, turn: next.battle.turn || 0, log: next.battle.log.slice(-200) }
  if (!original.battle.ended && next.battle.ended) {
    next.history = [...next.history, { at: new Date().toISOString(), result: next.battle.result,
      species: next.battle.foe.species, gymIndex: next.battle.gymIndex, bossId: next.battle.bossId,
      turns: next.battle.turn, log: next.battle.log }].slice(-20)
  }
  return next
}

function counter(game, dex) {
  let foe = game.battle.foe
  let player = game.team.find((member) => member.uid === game.active)
  const choices = availableMoves(foe, dex[foe.species])
  const move = choices.length ? choices[roll(0, choices.length - 1)] : basicMove
  const result = attack(move, dex[player.species].types)
  foe = consumePp(foe, move)
  player = { ...player, hp: Math.max(0, player.hp - result.damage) }
  const team = updateMember(game.team, player)
  const log = [...game.battle.log, describeAttack(dex[foe.species].name, move, result)]
  let phase = null, ended = false, outcome = null
  if (!player.hp) {
    const alive = team.some((member) => game.party.includes(member.uid) && member.hp > 0)
    phase = alive ? 'switch' : null
    ended = !alive
    outcome = alive ? null : 'defeat'
    log.push(alive ? `${monsterName(player, dex)} 전투 불능! 다음 동료를 선택하세요. 강제 교체는 턴을 소비하지 않습니다.` : '전투 팀 전원이 전투 불능입니다. 패배했습니다.')
  }
  return { ...game, team, battle: { ...game.battle, foe, log, phase, ended, result: outcome } }
}

function win(game, dex, captured = false) {
  const battle = game.battle, foe = battle.foe
  const player = game.team.find((member) => member.uid === game.active)
  const species = dex[player.species]
  const gym = battle.gymIndex === null ? null : gyms[battle.gymIndex]
  const special = battle.bossId || dex[foe.species].rarity === 'legendary'
  const xp = 7 + foe.level * 4 + (special ? 12 : 0)
  const grown = reward(player, xp, species)
  const log = [...battle.log, `경험치 +${xp}${grown.level > player.level ? ` · 레벨 ${grown.level} 달성!` : ''}`]
  species.moves.filter((move) => move.unlockLevel > player.level && move.unlockLevel <= grown.level)
    .forEach((move) => log.push(`기술 해금 · ${moveDisplayName(move)}`))
  const team = updateMember(game.team, grown)
  if (gym && battle.stage + 1 < gym.foes.length) {
    const target = dex[gym.foes[battle.stage + 1]]
    return { ...game, team, seen: record(game.seen, target.id), battle: { ...battle,
      foe: makeMonster(target, gym.level + 1), stage: battle.stage + 1,
      log: [...log, `${target.name} 등장!`], phase: null } }
  }
  const coins = gym ? 65 : 12 + foe.level * 3 + (special ? 35 : 0)
  return { ...game, team, coins: game.coins + coins,
    badges: gym ? [...game.badges, gym.badge] : game.badges,
    bossClears: battle.bossId ? record(game.bossClears, battle.bossId) : game.bossClears,
    battle: { ...battle, ended: true, phase: null, result: captured ? 'captured' : 'victory',
      log: [...log, `${captured ? '포획 성공' : '승리'}! +${coins} 코인${gym ? ` · ${gym.badge}` : ''}`] } }
}

export function canApplyItem(game, dex, key) {
  const player = game.team.find((member) => member.uid === game.active)
  if (!player || !game.bag[key] || !['heal', 'pp', 'power', 'growth'].includes(key)) return false
  if (key === 'growth') return Boolean(player.hp && (!game.battle || game.battle.ended) && Number.isSafeInteger(neededXp(player.level + 1)))
  if (game.battle && !game.battle.ended && (game.battle.phase || !player.hp)) return false
  const species = dex[player.species]
  if (key === 'heal') return player.hp < maxHp(species, player.level)
  if (key === 'pp') return species.moves.some((move) => remainingPp(player, move) < move.maxPp)
  return game.boost === 0
}

export function useItem(game, dex, key) {
  if (!canApplyItem(game, dex, key)) return game
  let player = { ...game.team.find((member) => member.uid === game.active) }
  const species = dex[player.species]
  if (key === 'heal') player.hp = Math.min(maxHp(species, player.level), player.hp + 20)
  if (key === 'pp') player.pp = Object.fromEntries(species.moves.map((move) => [move.id, Math.min(move.maxPp, remainingPp(player, move) + 5)]))
  if (key === 'growth') player = reward(player, neededXp(player.level), species)
  let next = { ...game, team: updateMember(game.team, player),
    bag: { ...game.bag, [key]: game.bag[key] - 1 }, boost: key === 'power' ? 3 : game.boost }
  if (game.battle && !game.battle.ended) {
    next.battle = { ...game.battle, turn: (game.battle.turn || 0) + 1,
      log: [...game.battle.log, `${monsterName(player, dex)} · ${items[key].name} 사용 · 턴 소비`] }
    next = finishTurn(game, counter(next, dex))
  }
  return next
}

export function switchMonster(game, dex, uid) {
  const player = game.team.find((member) => member.uid === uid)
  if (!player?.hp || !game.party.includes(uid) || game.active === uid) return game
  if (!game.battle || game.battle.ended) return { ...game, active: uid }
  if (game.battle.phase === 'arrival') return game
  const forced = game.battle.phase === 'switch'
  const next = { ...game, active: uid, battle: { ...game.battle, phase: null,
    turn: (game.battle.turn || 0) + (forced ? 0 : 1),
    log: [...game.battle.log, `${monsterName(player, dex)} 출전 · ${forced ? '강제 교체 (턴 소모 없음)' : '자발적 교체 (턴 소비)'}`] } }
  return finishTurn(game, forced ? next : counter(next, dex))
}

export function playerAttack(game, dex, moveId) {
  const battle = game.battle
  const player = game.team.find((member) => member.uid === game.active)
  if (!battle || battle.ended || battle.phase || !player?.hp) return game
  const choices = availableMoves(player, dex[player.species])
  const move = choices.find((candidate) => candidate.id === moveId) ||
    (!choices.length && moveId === basicMove.id ? basicMove : null)
  if (!move) return game
  const result = attack(move, dex[battle.foe.species].types, game.boost)
  const next = { ...game, boost: 0, team: updateMember(game.team, consumePp(player, move)),
    battle: { ...battle, turn: (battle.turn || 0) + 1, lastRoll: result.value,
      foe: { ...battle.foe, hp: Math.max(0, battle.foe.hp - result.damage) },
      log: [...battle.log, `턴 ${(battle.turn || 0) + 1}`, describeAttack(monsterName(player, dex), move, result)] } }
  return finishTurn(game, next.battle.foe.hp === 0 ? win(next, dex) : counter(next, dex))
}

export function captureMonster(game, dex, boosted) {
  const battle = game.battle, player = game.team.find((member) => member.uid === game.active)
  if (!battle || battle.ended || battle.phase || !player?.hp || battle.gymIndex !== null || battle.bossId) return game
  const species = dex[battle.foe.species]
  if (species.rarity === 'boss' || battle.foe.hp <= 0 || battle.foe.hp > maxHp(species, battle.foe.level) * captureThreshold || (boosted && !game.bag.capsule)) return game
  const next = { ...game, bag: boosted ? { ...game.bag, capsule: game.bag.capsule - 1 } : game.bag,
    battle: { ...battle, turn: (battle.turn || 0) + 1, log: [...battle.log] } }
  if (Math.random() < catchChance(battle.foe, species, boosted)) {
    const captured = { ...battle.foe, pp: fullPp(species) }
    next.team = [...game.team, captured]
    next.party = game.party.length < partyLimit ? [...game.party, captured.uid] : game.party
    next.registered = record(game.registered, species.id)
    next.battle.log.push(`${species.name} 포획 성공! ${game.party.length < partyLimit ? '전투 팀' : '보관함'}에 추가했습니다.`)
    return finishTurn(game, win(next, dex, true))
  }
  if (Math.random() < 0.18) {
    next.battle = { ...next.battle, ended: true, result: 'fled', log: [...next.battle.log, '포획 실패! 야생 몬스터가 도망쳤습니다.'] }
    return finishTurn(game, next)
  }
  next.battle.log.push('포획 실패!')
  return finishTurn(game, counter(next, dex))
}

export function retreatBattle(game) {
  if (!game.battle || game.battle.ended) return game
  return finishTurn(game, { ...game, battle: { ...game.battle, ended: true, phase: null,
    result: 'retreated', log: [...game.battle.log, '도전을 종료하고 후퇴했습니다.'] } })
}
