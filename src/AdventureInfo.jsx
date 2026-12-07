import { useEffect, useRef } from 'react'
import { rarities } from './game'
import { roster } from './srdRoster'

const outcomes = { victory: '승리', captured: '포획', defeat: '패배', fled: '상대 도주', retreated: '후퇴' }

export function BattleHistory({ history, dex }) {
  return <details className="source-credit">
    <summary>최근 전투 기록 · {history.length}/20회</summary>
    {!history.length && <p>완료한 전투가 여기에 기록됩니다.</p>}
    {[...history].reverse().map((entry, index) => <details key={`${entry.at}-${index}`}>
      <summary>{new Date(entry.at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} · {dex[entry.species]?.name || entry.species} · {outcomes[entry.result]} · {entry.turns}턴</summary>
      <ol>{entry.log.map((line, lineIndex) => <li key={lineIndex}>{line}</li>)}</ol>
    </details>)}
    <p>최근 20회, 전투별 마지막 기록 200줄을 보관합니다.</p>
  </details>
}

export function BattleLog({ battle, history, dex }) {
  const feed = useRef(null)
  const log = battle?.log
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight
  }, [log])

  return (
    <aside className="panel battle-sidebar" aria-label="전투 기록">
      <h2>전투 기록</h2>
      {log ? (
        <div className="battle-feed" role="log" tabIndex={0} ref={feed} aria-label="현재 전투 기록">
          {log.map((line, index) => <p key={index}>{line}</p>)}
        </div>
      ) : <p className="battle-feed-empty">전투를 시작하면 여기에 기록됩니다.</p>}
      <BattleHistory history={history} dex={dex} />
    </aside>
  )
}

export function RegionEncounters({ dex, region, badges }) {
  const residents = Object.entries(roster).filter(([, entry]) => entry.habitats.includes(region.id))
  return <details className="source-credit">
    <summary>{region.name} 등장 몬스터 정보</summary>
    <p>지역 개방: 배지 {region.badges}개 · 일반/희귀/영웅/전설급 가중치 88/9/2/1 (등장 가능한 등급끼리 추첨).</p>
    <p>날씨는 참고 정보이며 등장 확률에 영향을 주지 않습니다. 보스는 체육관 메뉴에서 도전합니다.</p>
    <ul>{residents.map(([id, entry]) => {
      const monster = dex[id]
      if (!monster) return <li key={id}>{entry.translation} · API 데이터 확인 필요</li>
      return <li key={id}>{monster.name} · {rarities[monster.rarity]} · {monster.rarity === 'boss' ? '보스 도전 전용' :
        badges >= Math.max(region.badges, monster.unlockBadges) ? '등장 가능' : `배지 ${Math.max(region.badges, monster.unlockBadges)}개 필요`}</li>
    })}</ul>
  </details>
}
