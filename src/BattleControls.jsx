import { useEffect, useRef, useState } from 'react'
import { availableMoves, basicMove, canApplyItem } from './battle'
import { canUseMove, catchChance, items, remainingPp } from './game'
import { handleGameGridKeys } from './gameKeys'
import { Type } from './MonsterUI'
import { moveDisplayName } from './moveNames'
import { monsterName, partyMembers } from './party'

export default function BattleControls({ game, dex, active, species, foeSpecies, isWild, canCapture,
  needsSwitch, onAttack, onSwitch, onItem, onCapture, onRetreat }) {
  const [menu, setMenu] = useState('main')
  const panel = useRef(null)
  const current = needsSwitch ? 'party' : menu
  const noPp = !availableMoves(active, species).length
  const { battle } = game

  useEffect(() => {
    // 첫 명령이나 하위 메뉴에 바로 방향키·Enter를 사용할 수 있게 합니다.
    panel.current.querySelector('button:not(:disabled)')?.focus({ preventScroll: true })
  }, [current])

  useEffect(() => {
    const focused = document.activeElement
    if (current === 'moves' && (!panel.current.contains(focused) || focused.disabled)) {
      panel.current.querySelector('button:not(:disabled)')?.focus({ preventScroll: true })
    }
  }, [battle.log, current])

  function handleKeys(event) {
    if (event.key === 'Escape' && !needsSwitch && current !== 'main') {
      event.preventDefault()
      setMenu('main')
      return
    }
    handleGameGridKeys(event)
  }

  function finishCommand(action) {
    action()
    setMenu('main')
  }

  const labels = { main: '어떤 행동을 할까요?', moves: '사용할 기술', party: '교체할 동료', bag: '가방', leave: '전투를 그만둘까요?' }
  return (
    <section className="combat-dock" aria-label="전투 조작">
      <div className="combat-command-panel" ref={panel}>
        <strong>{labels[current]}</strong>
        {needsSwitch && <p className="key-guide" role="status">전투 불능입니다. 강제 교체는 턴을 소비하지 않습니다.</p>}
        <div className="combat-command-grid" onKeyDown={handleKeys}>
          {current === 'main' && <>
            <button type="button" className="game-command command-primary" onClick={() => setMenu('moves')}>
              기술{noPp && <small>기본 공격 사용 가능</small>}
            </button>
            <button type="button" className="game-command" onClick={() => setMenu('party')}>교체</button>
            <button type="button" className="game-command" onClick={() => setMenu('bag')}>가방</button>
            <button type="button" className="game-command" onClick={() => setMenu('leave')}>{isWild ? '후퇴' : '도전 포기'}</button>
          </>}
          {current === 'moves' && <>
            {noPp && <button type="button" className="game-command command-primary" onClick={() => onAttack(basicMove)}>
              기본 공격 <small>⚄ 1–4 · PP 소모 없음</small>
            </button>}
            {species.moves.map((move) => (
              <button type="button" className="game-command" key={move.id} disabled={!canUseMove(active, move)} onClick={() => onAttack(move)}>
                <strong>{moveDisplayName(move)}</strong> <Type type={move.type} />
                <small>⚄ {move.min}–{move.max} · {active.level < move.unlockLevel ? `Lv. ${move.unlockLevel} 해금` : `PP ${remainingPp(active, move)}/${move.maxPp}`}</small>
              </button>
            ))}
          </>}
          {current === 'party' && partyMembers(game).map((member) => (
            <button type="button" className="game-command" key={member.uid} disabled={member.uid === active.uid || !member.hp}
              onClick={() => finishCommand(() => onSwitch(member.uid))}>
              {monsterName(member, dex)}<small>Lv. {member.level} · HP {member.hp}{member.uid === active.uid ? ' · 출전 중' : !member.hp ? ' · 전투 불능' : ''}</small>
            </button>
          ))}
          {current === 'bag' && <>
            {['heal', 'pp', 'power'].map((key) => <button type="button" className="game-command" key={key}
              disabled={!canApplyItem(game, dex, key)} onClick={() => finishCommand(() => onItem(key))}>
              {items[key].name} ({game.bag[key]})
            </button>)}
            {isWild && <>
              <button type="button" className="game-command" disabled={!canCapture} onClick={() => finishCommand(() => onCapture(false))}>
                포획 시도{canCapture && <small>{Math.round(catchChance(battle.foe, foeSpecies, false) * 100)}%</small>}
              </button>
              <button type="button" className="game-command" disabled={!canCapture || !game.bag.capsule} onClick={() => finishCommand(() => onCapture(true))}>
                캡슐 사용 ({game.bag.capsule}){canCapture && <small>{Math.round(catchChance(battle.foe, foeSpecies, true) * 100)}%</small>}
              </button>
            </>}
          </>}
          {current === 'leave' && <button type="button" className="game-command" onClick={onRetreat}>{isWild ? '후퇴 확인' : '도전 포기 확인'}</button>}
          {current !== 'main' && !needsSwitch && <button type="button" className="game-command" onClick={() => setMenu('main')}>뒤로</button>}
        </div>
        <p className="key-guide">방향키 / WASD · Enter 선택{current !== 'main' && !needsSwitch && ' · Esc 뒤로'}</p>
        {current === 'party' && !needsSwitch && <p className="key-guide">교체는 한 턴을 소비합니다.</p>}
        {current === 'bag' && <p className="key-guide">아이템을 사용하면 상대가 반격합니다.</p>}
        {current === 'bag' && isWild && !canCapture && <p className="key-guide">포획하려면 야생 상대의 HP를 45% 이하로 낮추세요.</p>}
      </div>
    </section>
  )
}
