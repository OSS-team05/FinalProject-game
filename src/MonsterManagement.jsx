import { useState } from 'react'
import { maxHp, neededXp, remainingPp } from './game'
import { MonsterImage, Rarity, Type } from './MonsterUI'
import { moveDisplayName } from './moveNames'
import { changeParty, monsterName, partyLimit, partyMembers, releaseMonster, renameMonster, validNickname } from './party'

function Member({ monster, game, dex, setGame, onSelect }) {
  const [nickname, setNickname] = useState(monster.nickname || '')
  const species = dex[monster.species]
  const name = monsterName(monster, dex)
  const index = game.party.indexOf(monster.uid)
  const inParty = index >= 0
  const locked = Boolean(game.battle && !game.battle.ended)
  const editParty = (action) => setGame((previous) => changeParty(previous, monster.uid, action))
  function release() {
    if (window.confirm(`${name} (${species.originalName}, Lv. ${monster.level})을 방생할까요? 되돌릴 수 없습니다. 도감 수집 기록은 유지됩니다.`)) {
      setGame((previous) => releaseMonster(previous, monster.uid))
    }
  }
  return <article className="team-card">
    <MonsterImage species={species} className="team-art" />
    <div>
      <h3>{inParty && `${index + 1}. `}{name} <small>Lv. {monster.level}</small></h3>
      <div className="type-list"><Rarity rarity={species.rarity} />{species.types.map((type) => <Type key={type} type={type} />)}</div>
      <p>HP {monster.hp} / {maxHp(species, monster.level)} · 경험치 {monster.xp} / {neededXp(monster.level)}</p>
      <details>
        <summary>{name} 상세 정보 · 이름 변경</summary>
        <p>{species.name} · {species.originalName} · CR {species.cr} · 원본 HP {species.rawHp}</p>
        <form className="dex-search-field" onSubmit={(event) => {
          event.preventDefault()
          setGame((previous) => renameMonster(previous, monster.uid, nickname))
        }}>
          <label htmlFor={`nickname-${monster.uid}`}>동료 이름 (20자 이내, 비우면 원래 이름)</label>
          <input id={`nickname-${monster.uid}`} value={nickname} maxLength={20} onChange={(event) => setNickname(event.target.value)} />
          <div className="action-row"><button disabled={!validNickname(nickname.trim())}>이름 저장</button></div>
        </form>
        <ul className="dex-moves">{species.moves.map((move) => <li key={move.id}>
          <strong>{moveDisplayName(move)}</strong> <Type type={move.type} />
          <p>⚄ {move.min}–{move.max} · PP {remainingPp(monster, move)}/{move.maxPp} · Lv. {move.unlockLevel}{monster.level < move.unlockLevel && ' 해금 예정'}</p>
          <p>원본: {move.damage.map((part) => `${part.dice} ${part.name}`).join(' + ')}</p>
        </li>)}</ul>
      </details>
    </div>
    <div className="team-actions">
      {inParty && <>
        <button disabled={!monster.hp || monster.uid === game.active || (locked && game.battle.phase === 'arrival')} onClick={() => onSelect(monster.uid)}>
          {monster.uid === game.active ? '출전 중' : monster.hp ? locked ? '교체 출전' : '출전 선택' : '전투 불능'}
        </button>
        <button aria-label={`${name} 순서 위로`} disabled={locked || index === 0} onClick={() => editParty('up')}>↑ 순서 위로</button>
        <button aria-label={`${name} 순서 아래로`} disabled={locked || index === game.party.length - 1} onClick={() => editParty('down')}>↓ 순서 아래로</button>
      </>}
      <button disabled={locked || (inParty ? game.party.length <= 1 : game.party.length >= partyLimit)} onClick={() => editParty(inParty ? 'remove' : 'add')}>
        {inParty ? '보관함으로' : '전투 팀에 추가'}
      </button>
      <button disabled={locked || (inParty && game.party.length <= 1)} onClick={release}>방생…</button>
    </div>
  </article>
}

export default function MonsterManagement({ game, dex, setGame, onSelect }) {
  const groups = [['전투 팀', partyMembers(game)], ['보관함', game.team.filter((member) => !game.party.includes(member.uid))]]
  return <section className="panel content-panel">
    <div className="section-title"><div><h2>팀 관리</h2><p>전투 팀 {game.party.length}/{partyLimit}마리 · 전체 보유 {game.team.length}마리</p></div></div>
    <p className="muted">전투 중에는 팀 편성과 방생을 할 수 없습니다. 자발적인 교체 출전은 턴을 소비하며 상대가 반격합니다. 전투 불능 후 강제 교체는 턴을 소비하지 않습니다.</p>
    {groups.map(([title, members]) => <section key={title}>
      <h3>{title} · {members.length}마리</h3>
      <div className="team-list">{members.map((monster) => <Member key={monster.uid} {...{ monster, game, dex, setGame, onSelect }} />)}</div>
      {!members.length && <p className="muted">보관 중인 몬스터가 없습니다. 전투 팀이 가득 차면 새로 포획한 몬스터가 여기에 보관됩니다.</p>}
    </section>)}
  </section>
}
