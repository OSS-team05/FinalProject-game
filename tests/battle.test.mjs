import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { newGame, loadGame, saveGame, storageKey } from '../src/storage.js'
import { makeMonster, fullPp } from '../src/game.js'
import { validateGame } from '../src/validation.js'
import { basicMove, captureMonster, playerAttack, retreatBattle, switchMonster, useItem } from '../src/battle.js'
import { changeParty, releaseMonster, renameMonster } from '../src/party.js'
import { applyMoveBalance } from '../src/balanceRules.js'

// 기존 실제 API 스냅샷 + 결정적 난수로 규칙을 검증합니다. 실시간 API 테스트가 아닙니다.
const snapshot = JSON.parse(fs.readFileSync(new URL('../reports/balance-data.json', import.meta.url), 'utf8')).dex
const dex = Object.fromEntries(Object.entries(snapshot).map(([id, monster]) => [id, { ...monster, moves: applyMoveBalance(id, monster.moves) }]))
const originalRandom = Math.random
afterEach(() => { Math.random = originalRandom })
function setup(count = 2) {
  const team = Array.from({ length: count }, (_, i) => makeMonster(dex.goblin, 3, `ally-${i}`))
  return { ...newGame(), starter: 'goblin', team, party: team.slice(0, 6).map(m => m.uid), active: team[0].uid,
    battle: { gymIndex: null, bossId: null, stage: 0, turn: 0, phase: null,
      foe: makeMonster(dex.orc, 3, 'foe'), log: ['시작'] } }
}
test('fainting waits for forced switch; switch consumes no extra enemy PP or turn', () => {
  Math.random = () => 0
  const game = setup(); game.team[0].hp = 1
  const next = playerAttack(game, dex, dex.goblin.moves[0].id)
  assert.equal(next.battle.phase, 'switch'); assert.equal(next.battle.ended, false)
  assert.equal(next.team[0].hp, 0); assert.equal(validateGame(next), '')
  const switched = switchMonster(next, dex, 'ally-1')
  assert.equal(switched.active, 'ally-1'); assert.equal(switched.battle.phase, null)
  assert.deepEqual(switched.battle.foe.pp, next.battle.foe.pp)
  assert.equal(switched.battle.turn, next.battle.turn)
})
test('voluntary switch targets newcomer and spends exactly one enemy move', () => {
  Math.random = () => 0
  const game = setup(), before = game.team[1].hp
  const next = switchMonster(game, dex, 'ally-1')
  assert.equal(next.team[0].hp, game.team[0].hp)
  assert.ok(next.team[1].hp < before); assert.equal(next.battle.turn, 1)
  assert.equal(next.battle.foe.pp[dex.orc.moves[0].id], game.battle.foe.pp[dex.orc.moves[0].id] - 1)
})
test('defeat depends on combat party, not living stored monsters', () => {
  Math.random = () => 0
  const game = setup(7); game.team.slice(0,6).forEach(m => m.hp = 0); game.team[0].hp = 1
  const next = playerAttack(game, dex, dex.goblin.moves[0].id)
  assert.equal(next.battle.result, 'defeat'); assert.equal(next.battle.ended, true)
  assert.ok(next.team[6].hp > 0); assert.equal(next.history.length, 1)
  assert.equal(validateGame(next), '')
})
test('healing, PP and power items consume a turn and counterattack in combat', () => {
  Math.random = () => 0
  for (const key of ['heal','pp','power']) {
    const game = setup(); game.team[0].hp = 15; game.team[0].pp = { scimitar: 0, shortbow: 0 }
    const next = useItem(game, dex, key)
    assert.equal(next.bag[key], game.bag[key] - 1); assert.equal(next.battle.turn, 1)
    assert.equal(next.battle.foe.pp[dex.orc.moves[0].id], game.battle.foe.pp[dex.orc.moves[0].id] - 1)
    assert.equal(validateGame(next), '')
  }
})
test('items while forced-switching do not revive, consume inventory or skip switching', () => {
  const game = setup(); game.team[0].hp = 0; game.battle.phase = 'switch'
  assert.equal(useItem(game, dex, 'heal'), game)
  assert.equal(playerAttack(game, dex, basicMove.id), game)
  assert.equal(captureMonster(game, dex, true), game)
})

test('growth crystal raises only the active companion by exactly one level and keeps XP', () => {
  const game = setup()
  game.bag.growth = 1
  const player = game.team[0]
  player.xp = 7
  assert.equal(useItem(game, dex, 'growth'), game)
  game.battle = null
  const next = useItem(game, dex, 'growth')
  assert.equal(next.bag.growth, 0)
  assert.equal(next.team[0].level, player.level + 1)
  assert.equal(next.team[0].xp, player.xp)
  assert.equal(next.team[0].hp, player.hp + 4)
  assert.equal(next.team[1], game.team[1])
  assert.equal(validateGame(next), '')
  assert.equal(useItem(next, dex, 'growth'), next)
})
test('basic attack only unlocks after available PP is depleted, on both sides', () => {
  Math.random = () => 0
  const game = setup()
  assert.equal(playerAttack(game, dex, basicMove.id), game)
  game.team[0].pp = Object.fromEntries(Object.keys(game.team[0].pp).map(id => [id,0]))
  game.battle.foe.pp = Object.fromEntries(Object.keys(game.battle.foe.pp).map(id => [id,0]))
  const next = playerAttack(game, dex, basicMove.id)
  assert.equal(next.battle.foe.hp, game.battle.foe.hp - 1)
  assert.equal(next.team[0].hp, game.team[0].hp - 1)
  assert.deepEqual(next.team[0].pp, game.team[0].pp)
  assert.equal(next.battle.log.filter(line => line.includes('기본 공격')).length, 2)
})
test('victory gives reward once, keeps prior log and does not counterattack', () => {
  Math.random = () => 0
  const game = setup(); game.battle.foe.hp = 1
  const next = playerAttack(game, dex, dex.goblin.moves[0].id)
  assert.equal(next.battle.result, 'victory'); assert.equal(next.team[0].hp >= game.team[0].hp, true)
  assert.ok(next.battle.log.includes('시작')); assert.ok(next.battle.log.some(line => line.includes('보통 효과')))
  assert.equal(next.history.length, 1); assert.equal(validateGame(next), '')
  assert.equal(playerAttack(next, dex, dex.goblin.moves[0].id), next)
})
test('capture puts seventh monster in storage, retains original PP/HP rules and save validity', () => {
  Math.random = () => 0
  const game = setup(6); game.battle.foe.hp = 1
  const next = captureMonster(game, dex, true)
  assert.equal(next.team.length, 7); assert.equal(next.party.length, 6)
  assert.equal(next.team[6].hp, 1); assert.deepEqual(next.team[6].pp, fullPp(dex.orc))
  assert.equal(next.battle.result, 'captured'); assert.equal(validateGame(next), '')
})
test('party cannot exceed six, include storage during combat or lose last member', () => {
  let game = setup(7)
  assert.equal(changeParty(game, 'ally-6', 'add'), game)
  assert.equal(switchMonster(game, dex, 'ally-6'), game)
  game = { ...game, battle: null }
  assert.equal(changeParty(game, 'ally-6', 'add'), game)
  game = changeParty(game, 'ally-0', 'remove')
  game = changeParty(game, 'ally-6', 'add')
  assert.equal(game.party.length, 6); assert.equal(game.active, 'ally-1')
  assert.equal(validateGame(game), '')
  let solo = setup(1); solo.battle = null
  assert.equal(releaseMonster(solo, 'ally-0'), solo)
})
test('legacy save migrates without losing any monsters and is backed up before first write', () => {
  const old = setup(8); old.active = 'ally-7'; delete old.schemaVersion; delete old.party; delete old.history
  const raw = JSON.stringify(old), data = new Map([[storageKey,raw], ['dice-wild-v1','legacy']])
  const storage = { get length(){return data.size}, key:i=>[...data.keys()][i], getItem:k=>data.get(k)??null, setItem:(k,v)=>data.set(k,v) }
  const loaded = loadGame(storage)
  assert.equal(loaded.blocked, false); assert.equal(loaded.game.team.length, 8)
  assert.equal(loaded.game.party.length,6); assert.ok(loaded.game.party.includes('ally-7'))
  assert.equal(storage.getItem(storageKey),raw)
  assert.equal(saveGame(loaded.game,raw,storage).error,undefined)
  assert.ok([...data].some(([key,value]) => key.includes('before-team-v3') && value===raw))
  assert.equal(storage.getItem('dice-wild-v1'),'legacy')
})
test('failed migration backup prevents overwriting old save', () => {
  const old = setup(); delete old.schemaVersion; delete old.party; delete old.history
  const raw=JSON.stringify(old)
  const storage={length:1,key:()=>storageKey,getItem:()=>raw,setItem:()=>{throw new Error('quota')}}
  const loaded=loadGame(storage)
  assert.match(saveGame(loaded.game,raw,storage).error,/quota/)
  assert.equal(storage.getItem(storageKey),raw)
})
test('nickname and party order preserve species, progression and collection records', () => {
  let game=setup(2); game.battle=null; game.registered=['goblin']
  game=renameMonster(game,'ally-1','작은 동료')
  game=changeParty(game,'ally-1','up')
  assert.equal(game.party[0],'ally-1'); assert.equal(game.team[1].species,'goblin')
  game=releaseMonster(game,'ally-0')
  assert.deepEqual(game.registered,['goblin']); assert.equal(validateGame(game),'')
})
test('retreat of an old battle with no turn count remains valid and records once', () => {
  const game=setup(); delete game.battle.turn
  const next=retreatBattle(game)
  assert.equal(validateGame(next),''); assert.equal(next.history[0].turns,0)
  assert.equal(retreatBattle(next),next)
})

test('switch counter uses incoming monster types and arrival blocks all turn actions', () => {
  Math.random=()=>0
  const game=setup(); game.team[1]=makeMonster(dex['stone-golem'],3,'ally-1')
  const next=switchMonster(game,dex,'ally-1')
  assert.equal(next.team[1].hp,game.team[1].hp-Math.round(dex.orc.moves[0].min*.5))
  game.battle.phase='arrival'
  assert.equal(switchMonster(game,dex,'ally-1'),game)
  assert.equal(useItem(game,dex,'power'),game)
  assert.equal(playerAttack(game,dex,dex.goblin.moves[0].id),game)
})

test('gym advances to second opponent, awards badge only once and keeps cumulative history', () => {
  Math.random=()=>0
  let game=setup(); game.battle.gymIndex=0; game.battle.foe=makeMonster(dex.kobold,2,'gym-1'); game.battle.foe.hp=1
  game=playerAttack(game,dex,dex.goblin.moves[0].id)
  assert.equal(game.battle.stage,1); assert.equal(game.battle.foe.species,'mimic')
  assert.equal(game.badges.length,0); assert.equal(game.history.length,0)
  assert.equal(validateGame(game),'')
  game.battle.foe.hp=1
  const final=playerAttack(game,dex,dex.goblin.moves[0].id)
  assert.equal(final.badges.length,1); assert.equal(final.coins,game.coins+65)
  assert.equal(final.history.length,1); assert.equal(final.history[0].turns,2)
  assert.equal(validateGame(final),''); assert.equal(playerAttack(final,dex,dex.goblin.moves[0].id),final)
})

test('boss victory is recorded and cannot be captured', () => {
  Math.random=()=>0
  const game=setup(); game.battle.bossId='lich'; game.battle.foe=makeMonster(dex.lich,13,'boss'); game.battle.foe.hp=1
  assert.equal(captureMonster(game,dex,true),game)
  const next=playerAttack(game,dex,dex.goblin.moves[0].id)
  assert.deepEqual(next.bossClears,['lich']); assert.equal(next.battle.result,'victory')
  assert.equal(validateGame(next),'')
})

test('forced switch save reload and malformed party/history validation', () => {
  const game=setup(); game.team[0].hp=0; game.battle.phase='switch'
  const storage={getItem:()=>JSON.stringify(game)}
  assert.deepEqual(loadGame(storage).game,game)
  for (const mutate of [g=>g.party=['missing'],g=>g.party.push(g.party[0]),g=>g.schemaVersion=99,
    g=>g.history=[{at:'bad'}],g=>g.team[0].nickname='bad\nname']) {
    const bad=structuredClone(game);mutate(bad)
    assert.equal(loadGame({getItem:()=>JSON.stringify(bad)}).blocked,true)
  }
})

test('ineffective items consume neither inventory nor a combat turn; battle history is bounded', () => {
  const game=setup()
  assert.equal(useItem(game,dex,'heal'),game); assert.equal(useItem(game,dex,'pp'),game)
  game.boost=3; assert.equal(useItem(game,dex,'power'),game)
  game.battle.log=Array(250).fill('log')
  game.history=Array.from({length:20},()=>({at:new Date().toISOString(),result:'retreated',species:'orc',turns:1,log:['log']}))
  const next=retreatBattle(game)
  assert.equal(next.history.length,20);assert.equal(next.battle.log.length,200)
  assert.equal(validateGame(next),'')
})
