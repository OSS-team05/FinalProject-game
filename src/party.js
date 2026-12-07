export const partyLimit = 6
export const validNickname = (value) => typeof value === 'string' && value.length <= 20 &&
  [...value].every((letter) => letter.codePointAt(0) >= 32 && letter.codePointAt(0) !== 127)
export const monsterName = (monster, dex) => monster.nickname || dex[monster.species].name
export const partyMembers = (game) => game.party.map((uid) => game.team.find((monster) => monster.uid === uid))

export function changeParty(game, uid, action) {
  if (game.battle && !game.battle.ended) return game
  if (!game.team.some((monster) => monster.uid === uid)) return game
  const party = [...game.party]
  const index = party.indexOf(uid)
  if (action === 'add') {
    if (index !== -1 || party.length >= partyLimit) return game
    party.push(uid)
  } else if (action === 'remove') {
    if (index === -1 || party.length <= 1) return game
    party.splice(index, 1)
  } else if (action === 'up' || action === 'down') {
    const next = index + (action === 'up' ? -1 : 1)
    if (index < 0 || next < 0 || next >= party.length) return game
    ;[party[index], party[next]] = [party[next], party[index]]
  } else return game
  const active = party.includes(game.active) ? game.active :
    party.find((id) => game.team.find((monster) => monster.uid === id).hp > 0) || party[0]
  return { ...game, party, active }
}

export function renameMonster(game, uid, nickname) {
  const name = nickname.trim()
  if (!validNickname(name)) return game
  return { ...game, team: game.team.map((monster) => monster.uid === uid ? { ...monster, nickname: name } : monster) }
}

// 방생 UI는 확인을 받은 뒤 호출합니다. 도감 수집 기록은 유지합니다.
export function releaseMonster(game, uid) {
  if ((game.battle && !game.battle.ended) || !game.team.some((m) => m.uid === uid)) return game
  if (game.party.includes(uid) && game.party.length === 1) return game
  const next = game.party.includes(uid) ? changeParty(game, uid, 'remove') : game
  return { ...next, team: next.team.filter((monster) => monster.uid !== uid) }
}
