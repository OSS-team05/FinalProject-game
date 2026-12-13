import { useEffect, useMemo, useRef, useState } from 'react'
import { withSpeciesMoves } from './speciesMoves'
import { applyCombatBalance } from './combatBalance'
import Classic from './Classic'
import BattleDie from './BattleDie'
import BattleControls from './BattleControls'
import RegionPicker from './RegionPicker'
import { gymScene, preloadRegionArt, regionArtStyle } from './regionArt'
import MonsterDex from './MonsterDex'
import MonsterManagement from './MonsterManagement'
import { BattleLog, RegionEncounters } from './AdventureInfo'
import { LegendaryEncounter, MonsterImage, Rarity, Type } from './MonsterUI'
import { menuShortcut } from './gameKeys'
import {
  bosses,
  captureThreshold,
  encounterLevel,
  fullPp,
  gyms,
  items,
  makeMonster,
  marks,
  maxHp,
  pickWild,
  pickWeatherWild,
  starters,
} from './game'
import { defaultRegion, fetchWeather, getCachedWeather, regions, weatherEncounterType, weatherInterval } from './weather'
import { catalogIsFresh, fetchCatalog, readCatalogCache } from './srd'
import { backupCorrupt, loadGame, newGame, saveGame, storageKey } from './storage'
import { canApplyItem, captureMonster, playerAttack, retreatBattle, switchMonster, useItem as applyBattleItem } from './battle'
import './battle-layout.css'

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
  const [captureAttempt, setCaptureAttempt] = useState(null)
  const [regionPicker, setRegionPicker] = useState(false)
  const [travelPhase, setTravelPhase] = useState('')
  const travel = useRef(null)
  const region = regions[game.region] ?? regions[defaultRegion]
  const dex = useMemo(() => applyCombatBalance(withSpeciesMoves(catalog.dex)), [catalog.dex])
  const starterId = game.starter

  useEffect(() => {
    if (!starterId || tab !== 'field' || loadState.blocked) return
    const controller = new AbortController()
    const refresh = () => fetchWeather(region, AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]))
      .catch(() => { /* Unavailable weather leaves the regional encounters active. */ })
    refresh()
    const interval = setInterval(refresh, weatherInterval)
    return () => {
      clearInterval(interval)
      controller.abort()
    }
  }, [starterId, tab, region, loadState.blocked])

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
  const started = Boolean(active)
  const battle = game.battle
  const inBattle = Boolean(battle && !battle.ended)
  const species = active && dex?.[active.species]
  const foeSpecies = battle && dex?.[battle.foe.species]
  const startersReady = starters.filter((id) => dex?.[id])
  const unavailableSave = Boolean(game.team.some((member) => !dex?.[member.species]) || (battle && !foeSpecies))
  const chosenStarter = startersReady.includes(choice) ? choice : startersReady[0]
  const showBattleLog = tab === 'field' && started && dex && !loadState.blocked && !unavailableSave
  const retryCatalog = () => setRetry((attempt) => attempt + 1)
  const isWild = battle?.gymIndex === null && !battle.bossId
  const isLegendary = foeSpecies?.rarity === 'legendary'
  const isArrival = inBattle && battle.phase === 'arrival'
  const needsSwitch = inBattle && battle.phase === 'switch'
  const gym = battle?.gymIndex != null ? gyms[battle.gymIndex] : null
  const backdrop = gym ? gymScene[gym.type] : region.id
  const captured = battle?.result === 'captured'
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

  const regionLocked = inBattle || loadState.blocked || Boolean(travelPhase)

  useEffect(() => {
    function switchTab(event) {
      if (regionPicker || travelPhase || loadState.blocked) return
      const next = tabs[menuShortcut(event)]?.[0]
      if (!next || (!started && !['field', 'dex', 'classic'].includes(next))) return
      event.preventDefault()
      setTab(next)
      setNotice('')
    }
    window.addEventListener('keydown', switchTab)
    return () => window.removeEventListener('keydown', switchTab)
  }, [started, loadState.blocked, regionPicker, travelPhase])

  function openRegionPicker() {
    if (!regionLocked && !travel.current) setRegionPicker(true)
  }

  async function changeRegion(id) {
    const destination = regions[id]
    if (!destination || destination.badges > game.badges.length || regionLocked || travel.current || id === region.id) return
    travel.current = id
    setTravelPhase('loading')
    try {
      await preloadRegionArt(id)
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (!reduceMotion) {
        setTravelPhase('dark')
        await new Promise((resolve) => setTimeout(resolve, 180))
      }
      setGame((previous) => previous.battle && !previous.battle.ended ? previous :
        { ...previous, region: id, battle: null })
      setTab('field')
      setNotice(`${destination.name}에 도착했습니다.`)
      if (!reduceMotion) {
        setTravelPhase('reveal')
        await new Promise((resolve) => setTimeout(resolve, 180))
      }
    } finally {
      travel.current = null
      setTravelPhase('')
    }
  }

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

  function beginBattle(target, level, { gymIndex = null, bossId = null, weatherLabel = null } = {}) {
    if (inBattle || travel.current || !active?.hp) return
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
        log: [weatherLabel ? `날씨 조우 (${weatherLabel}) · ${target.name} 등장!` : `${target.name} 등장!`],
      },
    })
    setNotice('')
    setTab('field')
  }

  function explore() {
    const weather = getCachedWeather(region)
    if (!weather) fetchWeather(region, AbortSignal.timeout(8000)).catch(() => {})
    const weatherType = weatherEncounterType(weather)
    const visitor = pickWeatherWild(dex, game.badges.length, weatherType)
    const target = visitor ?? pickWild(dex, region.id, game.badges.length)
    if (!target) {
      setNotice(
        '이 지역에서 사용할 수 있는 몬스터 데이터가 없습니다. 도감을 다시 불러오거나 다른 지역을 선택하세요.',
      )
      return
    }
    const weatherLabel = visitor ? (weatherType === 'wind' ? '강풍' : weather.label) : null
    beginBattle(target, encounterLevel(target, game.badges.length), { weatherLabel })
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
    if (!canCapture || (boosted && !game.bag.capsule)) return
    setCaptureAttempt(battle.foe.uid)
    setGame((previous) => captureMonster(previous, dex, boosted))
  }

  function applyItem(key) {
    if (!canApplyItem(game, dex, key)) return
    setGame((previous) => applyBattleItem(previous, dex, key))
    setNotice(key === 'growth' ? `${active.nickname || species.name} · 레벨 ${active.level + 1} 달성!` :
      `${items[key].name} 사용${inBattle ? ' · 턴을 소비하고 상대가 반격합니다.' : ''}`)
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
        owned={game.team}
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
            <article key={gym.name} className="row-card gym-scene" data-region={gymScene[gym.type]} style={regionArtStyle(gymScene[gym.type])}>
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
                {key === 'growth' && <p>{active.nickname || species.name} · Lv. {active.level} → {active.level + 1}</p>}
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
      <section className="panel content-panel region-arrival" data-region={backdrop} style={regionArtStyle(backdrop)}>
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
      <section className="panel content-panel field-panel">
        <div className="section-title field-heading">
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
          <button type="button" id="weather-region" className="game-command" aria-haspopup="dialog" disabled={regionLocked} onClick={openRegionPicker}>
            {region.name}{inBattle ? ' · 전투 중' : ' ▾'}
          </button>
        </div>
        <div className={`battlefield region-stage${!inBattle ? ' field-ready' : ''}${isLegendary ? ' legendary-field' : ''}`}
          data-region={backdrop} style={regionArtStyle(backdrop)}>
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
          {captured && <div className="capture-badge" role="status">
            <span aria-hidden="true">✦</span> 포획 성공
            {captureAttempt === battle.foe.uid && <span className="capture-sparkles" aria-hidden="true">
              <span>✦</span><span>★</span><span>✧</span>
            </span>}
          </div>}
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
        {inBattle && <BattleControls game={game} dex={dex} active={active} species={species} foeSpecies={foeSpecies}
          isWild={isWild} canCapture={canCapture} needsSwitch={needsSwitch}
          onAttack={takeTurn} onSwitch={selectMonster} onItem={applyItem} onCapture={capture} onRetreat={retreat} />}
        {!inBattle && (
          <div className="action-row">
            <button onClick={rest}>✦ 캠프에서 회복</button>
          </div>
        )}
        <RegionEncounters dex={dex} region={region} badges={game.badges.length} />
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
    <div className="app adventure-shell" data-mode={tab}>
      <header className="topbar" inert={travelPhase ? '' : undefined}>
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
            {tabs.map(([id, icon, name], index) => (
              <button
                key={id}
                className={tab === id ? 'current' : ''}
                aria-current={tab === id ? 'page' : undefined}
                aria-keyshortcuts={String(index + 1)}
                disabled={!active && !['field', 'dex', 'classic'].includes(id)}
                onClick={() => {
                  setTab(id)
                  setNotice('')
                }}
              >
                <span>{icon}</span>
                {name}
                <kbd>{index + 1}</kbd>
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
      <main className="game-main" inert={travelPhase ? '' : undefined}>
        {saveError && <div className="notice" role="alert">
          <p>{saveError} 새로고침하면 저장되지 않은 진행을 잃을 수 있습니다.</p>
          {!loadState.blocked && <button className="weather-retry" onClick={() => setSaveAttempt((n) => n + 1)}>저장 다시 시도</button>}
        </div>}
        <div className={`layout${showBattleLog ? ' layout-with-log' : ''}`}>
          {content}
          {showBattleLog && <BattleLog battle={battle} history={game.history} dex={dex} />}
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
      {regionPicker && <RegionPicker current={region.id} badges={game.badges.length}
        onChoose={changeRegion} onClose={() => setRegionPicker(false)} />}
      {travelPhase && <div className={`region-transition ${travelPhase}`} role="status" aria-live="polite">
        {travelPhase === 'loading' ? '지역 배경을 불러오는 중…' : '지역 이동 중…'}
      </div>}
    </div>
  )
}

export default App
