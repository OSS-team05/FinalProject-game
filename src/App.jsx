import { useEffect, useRef, useState } from 'react'
import Classic from './Classic'
import BattleDie from './BattleDie'
import MonsterDex from './MonsterDex'
import MonsterManagement from './MonsterManagement'
import { BattleHistory, RegionEncounters } from './AdventureInfo'
import { LegendaryEncounter, MonsterImage, Rarity, Type } from './MonsterUI'
import WeatherPanel from './WeatherPanel'
import {
  bosses,
  captureThreshold,
  catchChance,
  canUseMove,
  encounterLevel,
  fullPp,
  gyms,
  items,
  makeMonster,
  marks,
  maxHp,
  pickWild,
  remainingPp,
  starters,
} from './game'
import { defaultRegion, fetchWeather, regions, weatherInterval } from './weather'
import { catalogIsFresh, fetchCatalog, monsterCount, readCatalogCache } from './srd'
import { backupCorrupt, loadGame, newGame, saveGame, storageKey } from './storage'
import { availableMoves, basicMove, canApplyItem, captureMonster, playerAttack, retreatBattle, switchMonster, useItem as applyBattleItem } from './battle'
import { monsterName, partyMembers } from './party'

const legacyKey = 'dice-wild-v1'
const tabs = [
  ['field', '♧', '탐험'],
  ['team', '♙', '팀 관리'],
  ['dex', '▤', '도감'],
  ['gyms', '⚑', '체육관'],
  ['shop', '◇', '상점'],
  ['classic', '⚄', '클래식'],
]
const legendOutcomes = {
  victory: '전설급 격파',
  captured: '전설급 포획 성공',
  defeat: '전설급 전투 패배',
  fled: '전설급 몬스터 도주',
  retreated: '전설급 조우에서 후퇴',
}

function hasLegacyGame() {
  try {
    return Boolean(JSON.parse(localStorage.getItem(legacyKey))?.starter)
  } catch {
    return false
  }
}

const record = (list, id) => (list.includes(id) ? list : [...list, id])

function Health({ monster, species }) {
  const max = maxHp(species, monster.level)
  return (
    <div className="health" aria-label={`HP ${monster.hp} / ${max}`}>
      <div>
        <span>HP</span>
        <span>
          {monster.hp} / {max}
        </span>
      </div>
      <progress max={max} value={monster.hp} />
    </div>
  )
}

function Monster({ monster, species, side }) {
  return (
    <div className={'combatant ' + side}>
      <div className="combat-name">
        <strong>{monster.nickname || species.name}</strong>
        <span>Lv. {monster.level}</span>
      </div>
      <div className="type-list">
        {species.rarity !== 'common' && <Rarity rarity={species.rarity} />}
        {species.types.map((type) => (
          <Type key={type} type={type} />
        ))}
      </div>
      <Health monster={monster} species={species} />
      <MonsterImage species={species} className="combat-art" alt={species.name} />
    </div>
  )
}

function App() {
  const [loadState, setLoadState] = useState(() => loadGame())
  const [game, setGame] = useState(() => loadState.game)
  const savedRaw = useRef(loadState.raw)
  const [backupResult, setBackupResult] = useState(null)
  const [saveAttempt, setSaveAttempt] = useState(0)
  const [catalog, setCatalog] = useState(() => {
    const cache = readCatalogCache()
    return { dex: Object.keys(cache?.dex ?? {}).length ? cache.dex : null,
      status: cache ? 'cache' : 'loading', cacheWarning: cache?.warning }
  })
  const [legacyGame] = useState(hasLegacyGame)
  const [retry, setRetry] = useState(0)
  const [tab, setTab] = useState('field')
  const [choice, setChoice] = useState(starters[0])
  const [notice, setNotice] = useState('')
  const [rollSequence, setRollSequence] = useState(0)
  const [saveError, setSaveError] = useState('')
  const [weather, setWeather] = useState(null)
  const [weatherAttempt, setWeatherAttempt] = useState(0)
  const region = regions[game.region] ?? regions[defaultRegion]
  const regionWeather = weather?.region === region.id ? weather : null
  const dex = catalog.dex
  const catalogSize = Object.keys(dex ?? {}).length

  useEffect(() => {
    const cache = readCatalogCache()
    if (cache?.corruptRaw != null) {
      const backup = backupCorrupt('dice-wild-srd-catalog-v1', cache.corruptRaw)
      setCatalog((previous) => ({ ...previous, cacheWarning: backup.error || `손상된 도감 원문 백업: ${backup.key}` }))
    }
    if (!retry && catalogIsFresh(cache)) return
    const controller = new AbortController()
    let current = true
    const timeout = setTimeout(() => controller.abort(), 25000)
    setCatalog((previous) => ({ ...previous, status: 'loading' }))
    fetchCatalog(cache, controller.signal)
      .then((result) => {
        if (current)
          setCatalog((previous) => ({
            dex: { ...previous.dex, ...result.dex },
            status: result.live ? 'live' : 'partial',
            received: result.received,
            failures: result.failures,
            cacheWarning: result.cacheWarning || previous.cacheWarning,
          }))
      })
      .catch((error) => {
        const message = error.message || 'D&D API 연결에 실패했습니다.'
        if (current) setCatalog((previous) => ({ ...previous, status: 'failed', message, failures: error.failures }))
      })
      .finally(() => clearTimeout(timeout))
    return () => {
      current = false
      clearTimeout(timeout)
      controller.abort()
    }
  }, [retry])

  useEffect(() => {
    const controller = new AbortController()
    let current = true
    let refresh
    const timeout = setTimeout(() => controller.abort(), 8000)

    fetchWeather(region, controller.signal)
      .then((data) => {
        if (current) setWeather({ region: region.id, data })
      })
      .catch((error) => {
        if (current) setWeather({ region: region.id, failed: true, message: error.message })
      })
      .finally(() => {
        clearTimeout(timeout)
        if (current) refresh = setTimeout(() => setWeatherAttempt((attempt) => attempt + 1), weatherInterval)
      })

    return () => {
      current = false
      clearTimeout(timeout)
      clearTimeout(refresh)
      controller.abort()
    }
  }, [region, weatherAttempt])

  useEffect(() => {
    if (loadState.blocked && loadState.corrupt) {
      setBackupResult(backupCorrupt(storageKey, loadState.raw))
    } else {
      setBackupResult(null)
    }
  }, [loadState.blocked, loadState.corrupt, loadState.raw])

  useEffect(() => {
    if (loadState.blocked) return
    const result = saveGame(game, savedRaw.current)
    setSaveError(result.error || '')
    if (!result.error) savedRaw.current = result.raw
    if (result.conflict) setLoadState({ ...loadGame(), blocked: true, reason: result.error })
  }, [game, loadState.blocked, saveAttempt])

  function reloadSave() {
    const loaded = loadGame()
    savedRaw.current = loaded.raw
    setLoadState(loaded)
    setGame(loaded.game)
    setSaveError('')
  }

  const active = game.team.find((monster) => monster.uid === game.active)
  const battle = game.battle
  const inBattle = Boolean(battle && !battle.ended)
  const species = active && dex?.[active.species]
  const foeSpecies = battle && dex?.[battle.foe.species]
  const startersReady = starters.filter((id) => dex?.[id])
  const unavailableSave = Boolean(game.team.some((member) => !dex?.[member.species]) || (battle && !foeSpecies))
  const chosenStarter = startersReady.includes(choice) ? choice : startersReady[0]
  const retryCatalog = () => setRetry((attempt) => attempt + 1)
  const isWild = battle?.gymIndex === null && !battle.bossId
  const isLegendary = foeSpecies?.rarity === 'legendary'
  const isArrival = inBattle && battle.phase === 'arrival'
  const needsSwitch = inBattle && battle.phase === 'switch'
  const canCapture = Boolean(
    inBattle &&
    isWild &&
    !isArrival &&
    !needsSwitch &&
    active?.hp > 0 &&
    foeSpecies &&
    foeSpecies.rarity !== 'boss' &&
    battle.foe.hp > 0 &&
    battle.foe.hp <= maxHp(foeSpecies, battle.foe.level) * captureThreshold,
  )

  function start() {
    const starter = chosenStarter
    if (!starter) return
    const monster = makeMonster(dex[starter])
    setGame({
      ...game,
      starter,
      team: [monster],
      party: [monster.uid],
      active: monster.uid,
      seen: record(game.seen, starter),
    })
    setNotice(`첫 동료와 함께 ${region.name}을 탐험해 보세요.`)
  }

  function beginBattle(target, level, { gymIndex = null, bossId = null } = {}) {
    if (inBattle || !active?.hp) return
    setGame({
      ...game,
      seen: record(game.seen, target.id),
      battle: {
        gymIndex,
        bossId,
        stage: 0,
        turn: 0,
        foe: makeMonster(target, level),
        phase: target.rarity === 'legendary' ? 'arrival' : null,
        log: [`${target.name} 등장!`],
      },
    })
    setNotice('')
    setTab('field')
  }

  function explore() {
    const target = pickWild(dex, region.id, game.badges.length, regionWeather?.data?.type)
    if (!target) {
      setNotice(
        '이 지역에서 사용할 수 있는 몬스터 데이터가 없습니다. 도감을 다시 불러오거나 다른 지역을 선택하세요.',
      )
      return
    }
    beginBattle(target, encounterLevel(target, game.badges.length))
  }

  function challengeGym(gymIndex) {
    if (gymIndex !== game.badges.length) return
    const gym = gyms[gymIndex]
    if (!gym.foes.every((id) => dex[id])) return
    beginBattle(dex[gym.foes[0]], gym.level, { gymIndex })
  }

  function challengeBoss(boss) {
    const target = dex[boss.id]
    if (
      !target ||
      game.badges.length < target.unlockBadges ||
      game.bossClears.includes(boss.id) ||
      (boss.final && game.bossClears.length < bosses.length - 1)
    )
      return
    beginBattle(target, boss.level, { bossId: boss.id })
  }

  function retreat() {
    setGame((previous) => retreatBattle(previous))
  }

  function takeTurn(move) {
    setRollSequence((previous) => previous + 1)
    setGame((previous) => playerAttack(previous, dex, move.id))
  }

  function capture(boosted) {
    setGame((previous) => captureMonster(previous, dex, boosted))
  }

  function applyItem(key) {
    setGame((previous) => applyBattleItem(previous, dex, key))
    setNotice(`${items[key].name} 사용${inBattle ? ' · 턴을 소비하고 상대가 반격합니다.' : ''}`)
  }

  function selectMonster(uid) {
    setGame((previous) => switchMonster(previous, dex, uid))
    setTab('field')
  }

  function buy(key) {
    if (game.coins < items[key].price) return
    setGame({ ...game, coins: game.coins - items[key].price, bag: { ...game.bag, [key]: game.bag[key] + 1 } })
    setNotice(`${items[key].name}을(를) 구매했습니다.`)
  }

  function rest() {
    if (inBattle) return
    setGame({
      ...game,
      team: game.team.map((monster) => {
        const data = dex[monster.species]
        return { ...monster, hp: maxHp(data, monster.level), pp: fullPp(data) }
      }),
      battle: null,
    })
    setNotice('모든 동료의 HP와 PP를 회복했습니다.')
  }

  function reset() {
    if (!window.confirm(loadState.blocked
      ? '원문을 별도 백업한 뒤 D&D판 새 모험을 시작할까요? 이전 버전 저장은 유지됩니다.'
      : 'D&D판 모험을 초기화하고 새 게임을 시작할까요?')) return
    const current = loadGame()
    if (current.blocked) {
      const backup = backupCorrupt(storageKey, current.raw)
      setBackupResult(backup)
      if (backup.error) { setSaveError(backup.error); return }
    }
    savedRaw.current = current.raw
    setLoadState({ blocked: false, raw: current.raw })
    setSaveError('')
    setGame(newGame())
    setTab('field')
    setChoice(starters[0])
    setNotice('')
  }

  let content
  if (loadState.blocked) content = (
    <section className="panel content-panel catalog-empty" role="alert">
      <h2>저장 데이터 보호 중</h2>
      <p>기존 저장을 덮어쓰지 않도록 자동 저장과 모험 진행을 중지했습니다.</p>
      <p>{loadState.reason}</p>
      {backupResult?.key && <p>원문 백업 완료: {backupResult.key}</p>}
      {backupResult?.error && <p>{backupResult.error} 기존 원문은 유지됩니다.</p>}
      <div className="action-row">
        <button onClick={reloadSave}>저장 다시 읽기</button>
        <button onClick={reset}>원문 보존 후 새 모험</button>
      </div>
    </section>
  )
  else if (tab === 'classic') content = <Classic />
  else if (dex && tab === 'dex')
    content = (
      <MonsterDex
        dex={dex}
        seen={game.seen}
        starter={game.starter}
        registered={game.registered}
        bossClears={game.bossClears}
      />
    )
  else if (!dex || unavailableSave || (!active && !startersReady.length))
    content = (
      <section className="panel content-panel catalog-empty">
        <h2>몬스터 도감 연결</h2>
        <div role="status">
          <p>
            {catalog.status === 'loading'
              ? 'D&D 5e API에서 몬스터를 불러오는 중…'
              : unavailableSave && dex
                ? '저장된 모험에 필요한 몬스터 데이터가 없습니다. 연결을 다시 확인하세요.'
                : (catalog.message ?? '시작 동료 데이터를 불러오지 못했습니다.')}
          </p>
          {legacyGame && <p>기존 버전의 저장 기록은 브라우저에 보존돼 있습니다.</p>}
        </div>
        {catalog.status !== 'loading' && (
          <button className="primary" onClick={retryCatalog}>
            다시 시도
          </button>
        )}
      </section>
    )
  else if (!active)
    content = (
      <section className="panel starter">
        <div className="section-title">
          <div>
            <h1>첫 동료를 선택하세요</h1>
            <p>동료 선택 → 모험 시작 → 야생 탐험</p>
            {legacyGame && <p>이전 모험의 저장은 보존했습니다.</p>}
          </div>
          <span className="muted">Lv. 01</span>
        </div>
        <div className="starter-grid" aria-label="첫 동료">
          {startersReady.map((key) => {
            const data = dex[key]
            return (
              <button
                key={key}
                className={`starter-card ${data.types[0]} ${chosenStarter === key ? 'selected' : ''}`}
                onClick={() => setChoice(key)}
                aria-pressed={chosenStarter === key}
              >
                <span className="card-top">
                  <span>CR {data.cr}</span>
                  <span className="selector">{chosenStarter === key ? '✓' : ''}</span>
                </span>
                <span className="sprite-stage">
                  <MonsterImage species={data} />
                </span>
                <strong>{data.name}</strong>
                <span className="card-foot">
                  <Type type={data.types[0]} />
                  <span>♥ {data.hp} HP</span>
                </span>
              </button>
            )
          })}
        </div>
        <div className="starter-actions">
          <button className="primary" onClick={start}>
            모험 시작 <span>→</span>
          </button>
        </div>
      </section>
    )
  else if (tab === 'team')
    content = <MonsterManagement game={game} dex={dex} setGame={setGame} onSelect={selectMonster} />
  else if (tab === 'gyms')
    content = (
      <section className="panel content-panel">
        <div className="section-title">
          <div>
            <h2>체육관</h2>
            <p>두 상대를 연속으로 이기면 배지를 얻습니다.</p>
          </div>
          <span className="muted">{game.badges.length} / 3</span>
        </div>
        <div className="stack">
          {gyms.map((gym, index) => (
            <article key={gym.name} className="row-card">
              <div className="item-icon">{marks[gym.type]}</div>
              <div>
                <h3>{gym.name}</h3>
                <Type type={gym.type} />
                <p>
                  Lv. {gym.level}–{gym.level + 1} · {gym.badge}
                </p>
              </div>
              <button
                disabled={
                  inBattle || index !== game.badges.length || !active.hp || !gym.foes.every((id) => dex[id])
                }
                onClick={() => challengeGym(index)}
              >
                {index < game.badges.length
                  ? '클리어'
                  : index > game.badges.length
                    ? '잠김'
                    : gym.foes.every((id) => dex[id])
                      ? '도전하기'
                      : '데이터 확인 필요'}
              </button>
            </article>
          ))}
        </div>
        <div className="section-title boss-title">
          <div>
            <h2>보스 도전</h2>
            <p>배지를 획득하면 새로운 보스에 도전할 수 있습니다.</p>
          </div>
          <span className="muted">
            {game.bossClears.length} / {bosses.length} 격파
          </span>
        </div>
        <div className="stack">
          {bosses.map((boss) => {
            const target = dex[boss.id]
            if (!target) return null
            const cleared = game.bossClears.includes(boss.id)
            const locked = game.badges.length < target.unlockBadges
            const finalLocked = boss.final && game.bossClears.length < bosses.length - 1
            return (
              <article key={boss.id} className="row-card boss-card">
                <MonsterImage species={target} className="boss-art" />
                <div>
                  <h3>{target.name}</h3>
                  <div className="type-list">
                    {target.types.map((type) => (
                      <Type key={type} type={type} />
                    ))}
                  </div>
                  <p>
                    Lv. {boss.level} · CR {target.cr}
                    {boss.final && ' · 최종 보스'}
                  </p>
                </div>
                <button
                  disabled={inBattle || cleared || locked || finalLocked || !active.hp}
                  onClick={() => challengeBoss(boss)}
                >
                  {cleared
                    ? '격파 완료'
                    : locked
                      ? `배지 ${target.unlockBadges}개 필요`
                      : finalLocked
                        ? '보스 5마리 격파 필요'
                        : '보스 도전하기'}
                </button>
              </article>
            )
          })}
        </div>
      </section>
    )
  else if (tab === 'shop')
    content = (
      <section className="panel content-panel">
        <div className="section-title">
          <div>
            <h2>모험 상점</h2>
            <p>코인으로 모험에 필요한 아이템을 구매하세요.</p>
          </div>
          <span className="coins">◈ {game.coins}</span>
        </div>
        <div className="stack">
          {Object.entries(items).map(([key, item]) => (
            <article key={key} className="row-card">
              <div className="item-icon">{item.icon}</div>
              <div>
                <h3>{item.name}</h3>
                <p>
                  {item.description} · {game.bag[key]}개 보유
                </p>
              </div>
              <button disabled={game.coins < item.price} onClick={() => buy(key)}>
                ◈ {item.price} 구매
              </button>
              {key !== 'capsule' && (
                <button
                  disabled={
                    !canApplyItem(game, dex, key)
                  }
                  onClick={() => applyItem(key)}
                >
                  사용
                </button>
              )}
            </article>
          ))}
        </div>
      </section>
    )
  else if (isArrival)
    content = (
      <section className="panel content-panel">
        <LegendaryEncounter
          species={foeSpecies}
          level={battle.foe.level}
          hp={battle.foe.hp}
          onFight={() => setGame({ ...game, battle: { ...battle, phase: null } })}
          onRetreat={retreat}
        />
      </section>
    )
  else
    content = (
      <section className="panel content-panel">
        <div className="section-title">
          <div>
            <h2>
              {!battle
                ? `${region.name} 탐험`
                : battle.bossId
                  ? '보스 전투'
                  : isLegendary
                    ? '전설급 전투'
                    : isWild
                      ? '야생 전투'
                      : gyms[battle.gymIndex].name}
            </h2>
            <p>
              {battle?.gymIndex != null
                ? `상대 ${battle.stage + 1} / ${gyms[battle.gymIndex].foes.length}`
                : battle?.bossId
                  ? '보스를 격파하면 도감에 기록됩니다.'
                  : '주사위를 굴려 동료와 함께 모험하세요.'}
            </p>
          </div>
        </div>
        <div className={`battlefield${!inBattle ? ' field-ready' : ''}${isLegendary ? ' legendary-field' : ''}`}>
          <Monster monster={active} species={species} side="ally" />
          {!inBattle && (
            <button className="primary explore-action" disabled={!active.hp} onClick={explore}>
              야생 탐험 →
            </button>
          )}
          {battle && (
            <>
              <BattleDie value={battle.lastRoll} rollSequence={rollSequence} />
              <Monster monster={battle.foe} species={foeSpecies} side="enemy" />
            </>
          )}
        </div>
        {isLegendary && battle.ended && legendOutcomes[battle.result] && (
          <div className="legend-result">
            <span aria-hidden="true">✦</span>
            <div>
              <h3>{legendOutcomes[battle.result]}</h3>
              <p>
                {foeSpecies.name}
                {battle.result === 'captured' && ' · 도감에 기록되었습니다.'}
              </p>
            </div>
          </div>
        )}
        {inBattle && (
          <div className="move-grid">
            {species.moves.map((move) => (
              <button key={move.id} disabled={needsSwitch || !active.hp || !canUseMove(active, move)} onClick={() => takeTurn(move)}>
                <strong>{move.name}</strong>
                <Type type={move.type} />
                <span>
                  ⚄ {move.min}–{move.max} ·{' '}
                  {active.level < move.unlockLevel
                    ? `Lv. ${move.unlockLevel} 해금`
                    : `PP ${remainingPp(active, move)}/${move.maxPp}`}
                </span>
              </button>
            ))}
          </div>
        )}
        {inBattle && (
          <div className="action-row battle-actions">
            {isWild && (
              <>
                <button disabled={!canCapture} onClick={() => capture(false)}>
                  포획 시도
                </button>
                <button disabled={!game.bag.capsule || !canCapture} onClick={() => capture(true)}>
                  캡슐 사용 ({game.bag.capsule})
                </button>
              </>
            )}
            <button onClick={retreat}>{isWild ? '후퇴' : '도전 포기'}</button>
          </div>
        )}
        {canCapture && (
          <p className="capture-odds">
            포획 확률 {Math.round(catchChance(battle.foe, foeSpecies, false) * 100)}% · 캡슐 사용 시{' '}
            {Math.round(catchChance(battle.foe, foeSpecies, true) * 100)}%
          </p>
        )}
        {inBattle && !availableMoves(active, species).length && (
          <div className="action-row">
            <button disabled={needsSwitch || !active.hp} onClick={() => takeTurn(basicMove)}>
              기본 공격 · 일반 · ⚄ 1–4 · PP 소모 없음
            </button>
          </div>
        )}
        {inBattle && <>
          <p className="muted" role="status">{needsSwitch
            ? '전투 불능입니다. 생존 동료를 선택하세요. 강제 교체는 턴을 소비하지 않습니다.'
            : '자발적인 교체와 아이템 사용은 한 턴을 소비하며 상대가 반격합니다.'}</p>
          <div className="action-row" aria-label="전투 중 몬스터 교체">
            {partyMembers(game).map((member) => <button key={member.uid}
              disabled={member.uid === game.active || !member.hp}
              onClick={() => selectMonster(member.uid)}>
              {monsterName(member, dex)} · HP {member.hp}{member.uid === game.active ? ' · 출전 중' : member.hp ? ' · 교체' : ' · 전투 불능'}
            </button>)}
          </div>
          <div className="action-row" aria-label="전투 중 아이템">
            {['heal', 'pp', 'power'].map((key) => <button key={key}
              disabled={!canApplyItem(game, dex, key)} onClick={() => applyItem(key)}>
              {items[key].name} ({game.bag[key]})
            </button>)}
          </div>
        </>}
        {!inBattle && (
          <div className="action-row">
            <button onClick={rest}>✦ 캠프에서 회복</button>
          </div>
        )}
        {battle && (
          <section className="battle-log" aria-label="전투 기록">
            <div role="status">
              {battle.log.slice(-6).map((line, index) => <div key={index}>{line}</div>)}
            </div>
            {battle.log.length > 6 && <details><summary>현재 전투 전체 기록</summary>
              {battle.log.map((line, index) => <div key={index}>{line}</div>)}
            </details>}
          </section>
        )}
        <RegionEncounters dex={dex} region={region} badges={game.badges.length} weatherType={regionWeather?.data?.type} />
        <BattleHistory history={game.history} dex={dex} />
      </section>
    )

  if (tab === 'home' && !loadState.blocked) {
    return (
      <main className="start-screen">
        <section className="start-menu" aria-labelledby="start-title">
          <header className="start-heading">
            <span className="start-brand" lang="en">⚄ DICE WILD</span>
            <h1 id="start-title">다이스 <em>와일드</em></h1>
            <p>주사위를 굴리고, 야생의 동료를 만나세요.</p>
          </header>
          <button className="start-action" onClick={() => setTab('field')}>탐험 시작 <span aria-hidden="true">→</span></button>
          <div className="start-secondary">
            <nav className="start-links" aria-label="게임 세부 메뉴">
              {tabs.slice(1).map(([id, icon, name]) => (
                <button key={id} disabled={!active && !['dex', 'classic'].includes(id)} onClick={() => setTab(id)}>
                  <span aria-hidden="true">{icon}</span>{name}
                </button>
              ))}
            </nav>
            {!active && <small>첫 동료를 선택하면 팀 관리, 체육관, 상점이 열려요.</small>}
          </div>
        </section>
      </main>
    )
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <button
            className="brand"
            aria-label="시작 화면으로"
            title="시작 화면으로"
            onClick={() => {
              setTab('home')
              setNotice('')
            }}
          >
            <span className="brand-icon">⚄</span>
            <span>
              DICE<span>WILD</span>
              <small>주사위 RPG</small>
            </span>
          </button>
          <nav aria-label="게임 메뉴">
            {tabs.map(([id, icon, name]) => (
              <button
                key={id}
                className={tab === id ? 'current' : ''}
                aria-current={tab === id ? 'page' : undefined}
                disabled={!active && !['field', 'dex', 'classic'].includes(id)}
                onClick={() => {
                  setTab(id)
                  setNotice('')
                }}
              >
                <span>{icon}</span>
                {name}
              </button>
            ))}
          </nav>
          <div className="top-status">
            <span className="coins">◈ {game.coins}</span>
            <button className="reset" onClick={reset} title="새 게임" aria-label="새 게임">
              ↻
            </button>
          </div>
        </div>
      </header>
      <main className="game-main">
        {saveError && <div className="notice" role="alert">
          <p>{saveError} 새로고침하면 저장되지 않은 진행을 잃을 수 있습니다.</p>
          {!loadState.blocked && <button className="weather-retry" onClick={() => setSaveAttempt((n) => n + 1)}>저장 다시 시도</button>}
        </div>}
        <div className="layout">
          {content}
          <aside className="game-details">
            {active && !loadState.blocked && (
              <details className="panel play-guide">
                <summary>게임 방법</summary>
                <ol>
                  <li>탐험 화면에서 <strong>야생 탐험</strong>을 누르세요. 지역은 날씨 패널에서 바꿀 수 있습니다.</li>
                  <li>기술을 선택하면 주사위를 굴리고 PP를 사용합니다. 전투 기록에서 피해와 타입 상성을 확인하세요.</li>
                  <li>야생 상대의 HP를 45% 이하로 줄이면 포획할 수 있습니다. 전투가 끝나면 캠프에서 HP와 PP를 회복하세요.</li>
                </ol>
              </details>
            )}
            <section className="panel catalog-status">
              <h2>
                몬스터 API{' '}
                <span>
                  {catalogSize} / {monsterCount}종
                </span>
              </h2>
              <p role="status">
                {catalog.status === 'live'
                  ? 'API 상세 응답으로 불러옴'
                  : catalog.status === 'loading'
                    ? 'API 연결 확인 중…'
                    : catalog.status === 'failed'
                      ? catalogSize
                        ? 'API 연결 실패 · 저장된 도감 사용 중'
                        : 'API 연결 실패'
                      : catalog.status === 'partial'
                        ? `API 상세 ${catalog.received}종 수신 · 이용 가능 ${catalogSize}종`
                        : '저장된 도감 사용 중'}
              </p>
              {(catalog.message || catalog.failures?.length > 0 || catalog.cacheWarning) && (
                <details className="source-credit">
                  <summary>연결 및 캐시 상세</summary>
                  {catalog.message && <p>{catalog.message}</p>}
                  {catalog.failures?.map((failure, index) => <p key={index}>{failure.message}</p>)}
                  {catalog.cacheWarning && <p>{catalog.cacheWarning}</p>}
                </details>
              )}
              {dex && catalog.status !== 'loading' && (
                <button className="weather-retry" onClick={retryCatalog}>
                  API 다시 확인
                </button>
              )}
            </section>
            <section className="panel summary">
              <div className="summary-title">
                <span className="item-icon">♙</span>
                <h2>내 탐험 기록</h2>
              </div>
              <div className="stat">
                <span>◇ &nbsp; 보유 코인</span>
                <strong className="coins">{game.coins}</strong>
              </div>
              <div className="stat">
                <span>♙ &nbsp; 동료 몬스터</span>
                <strong>
                  {game.team.length}
                  <small> 마리</small>
                </strong>
              </div>
              <div className="stat">
                <span>⚑ &nbsp; 체육관 배지</span>
                <strong>
                  {game.badges.length}
                  <small> / 3</small>
                </strong>
              </div>
              <div className="badges">
                {gyms.map((gym, i) => (
                  <span key={gym.name} className={i < game.badges.length ? 'earned' : ''} title={gym.badge}>
                    {marks[gym.type]}
                  </span>
                ))}
              </div>
            </section>
            <WeatherPanel
              region={region}
              weather={regionWeather}
              badges={game.badges.length}
              onRegion={(id) => setGame((previous) => ({ ...previous, region: id }))}
              onRetry={() => {
                setWeather(null)
                setWeatherAttempt((attempt) => attempt + 1)
              }}
            />
          </aside>
        </div>
        {notice && (
          <div className="notice" role="status">
            {notice}
          </div>
        )}
        <details className="source-credit">
          <summary>몬스터 출처 · D&D 5e SRD API · CC BY 4.0</summary>
          <p>
            API의 이름, 분류, 도전 등급, HP와 피해 주사위를 사용했습니다. 일부 이름을 번역하고 HP, 주사위 범위와
            타입을 게임용으로 조정했습니다. 몬스터 그림은 새로 제작했습니다.
          </p>
          <p>
            <a href="https://docs.dnd5eapi.co/">D&D 5e SRD API</a>
          </p>
          <p>
            This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the
            Coast LLC and available at{' '}
            <a href="https://dnd.wizards.com/resources/systems-reference-document">
              https://dnd.wizards.com/resources/systems-reference-document
            </a>
            . The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at{' '}
            <a href="https://creativecommons.org/licenses/by/4.0/legalcode">
              https://creativecommons.org/licenses/by/4.0/legalcode
            </a>
            .
          </p>
        </details>
        <footer>
          <span>⚄ &nbsp; DICE WILD</span>
          <span>
            <i /> {loadState.blocked ? '저장 데이터 보호 · 자동 저장 중지' : saveError ? '진행 상황을 저장할 수 없습니다' : '진행 상황 자동 저장'}
          </span>
        </footer>
      </main>
    </div>
  )
}

export default App
