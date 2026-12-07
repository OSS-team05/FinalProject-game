const pips = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]

export default function BattleDie({ value, rollSequence }) {
  const face = value ? pips[value] : pips[5]
  return (
    <div className="battle-die" role="img" aria-label={value ? `주사위 결과 ${value}` : '공격 기술을 선택해 주사위를 굴리세요'}>
      <div key={rollSequence} className={`battle-die-face${value && rollSequence ? ' is-rolling' : ''}`} aria-hidden="true">
        {face ? Array.from({ length: 9 }, (_, index) => (
          <span key={index} className={face.includes(index) ? 'battle-die-pip' : undefined} />
        )) : <strong className="battle-die-value">{value}</strong>}
      </div>
    </div>
  )
}
