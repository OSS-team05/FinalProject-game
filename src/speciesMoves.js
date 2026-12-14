const moveLimit = 4
const tiers = {
  common: { minimum: 1, min: 2, max: 6, pp: 7 },
  rare: { minimum: 2, min: 3, max: 9, pp: 6 },
  heroic: { minimum: 3, min: 4, max: 11, pp: 5 },
  legendary: { minimum: 4, min: 5, max: 13, pp: 4 },
  boss: { minimum: 4, min: 6, max: 15, pp: 3 },
}

const names = {
  "normal": [
    "온몸 돌격",
    "연쇄 돌격",
    "돌진 박치기"
  ],
  "leaf": [
    "가시넝쿨 후리기",
    "뿌리 솟구치기"
  ],
  "fire": [
    "잿불 사격",
    "불기둥 분출"
  ],
  "water": [
    "물탄 발사",
    "파도 벽치기"
  ],
  "stone": [
    "바윗덩이 밀치기",
    "바위 파편탄"
  ],
  "ground": [
    "진동 내리찍기",
    "지각 가르기"
  ],
  "ice": [
    "서리 파편",
    "빙판 낙하"
  ],
  "lightning": [
    "충전 전격",
    "뇌광 낙하"
  ],
  "undead": [
    "혼령 발톱",
    "망혼 분쇄"
  ],
  "dark": [
    "검은 장막 돌진",
    "그늘 파동"
  ],
  "wind": [
    "바람날개",
    "강풍 급습"
  ],
  "poison": [
    "독바늘 돌격",
    "독액 낙하"
  ],
  "light": [
    "금빛 광선",
    "광휘 파동"
  ]
}

const signatureNames = {
  "griffon": {
    "wind": "강풍 급습"
  },
  "flesh-golem": {
    "stone": "암석 주먹"
  },
  "stone-golem": {
    "stone": "석추 강타"
  },
  "iron-golem": {
    "stone": "철암 박치기"
  },
  "mimic": {
    "dark": "암영 턱덫"
  },
  "hell-hound": {
    "dark": "밤그늘 이빨"
  },
  "wyvern": {
    "poison": "독침 낙하"
  },
  "sahuagin": {
    "water": "물결 창끝"
  },
  "merrow": {
    "water": "격류 작살"
  },
  "aboleth": {
    "water": "압축 물결"
  },
  "dragon-turtle": {
    "water": "거센 해류"
  },
  "kraken": {
    "water": "심해 물기둥"
  },
  "frost-giant": {
    "ice": "빙판 낙하"
  },
  "skeleton": {
    "undead": "혼백 화살"
  },
  "zombie": {
    "undead": "망자 강권"
  },
  "mummy": {
    "undead": "망자 붕대 후리기"
  },
  "lich": {
    "undead": "망혼 분쇄"
  },
  "tarrasque": {
    "ground": "지각 가르기"
  }
}

const strength = (move) => move.min + move.max

function expandMoves(species) {
  const moves = [...species.moves]
  const tier = tiers[species.rarity]
  const missing = species.types.filter((type) => !moves.some((move) => move.type === type))
  const removeCount = Math.max(0, moves.length + missing.length - moveLimit)
  if (removeCount) {
    // Keep a level-one attack and coverage for each native type already present.
    const starter = moves.find((move) => move.unlockLevel === 1)
    const required = new Set([starter, ...species.types.map((type) => moves.find((move) => move.type === type))])
    const removable = moves.filter((move) => !required.has(move)).sort((a, b) =>
      Number(a.type !== 'normal') - Number(b.type !== 'normal') ||
      strength(a) - strength(b) || b.unlockLevel - a.unlockLevel)
    for (const move of removable.slice(0, removeCount)) moves.splice(moves.indexOf(move), 1)
  }

  function append(type, unlockLevel) {
    const variant = moves.filter((move) => move.type === type && !move.damage).length
    const signature = variant === 0 ? signatureNames[species.id]?.[type] : null
    const name = signature ?? names[type].find((candidate) => !moves.some((move) => move.name === candidate))
    moves.push({
      id: `wild-${type}-${variant + 1}`, name, type, unlockLevel,
      min: tier.min + variant, max: tier.max, maxPp: Math.max(3, tier.pp - variant),
    })
  }

  missing.forEach((type, index) => append(type, index ? 5 : 3))
  while (moves.length < tier.minimum) {
    const count = (type) => moves.filter((move) => move.type === type).length
    const type = [...species.types].sort((a, b) => count(a) - count(b)).find((candidate) => count(candidate) < 2) ?? 'normal'
    const unlockLevel = [3, 5, 8].find((level) => !moves.some((move) => move.unlockLevel === level)) ?? 8
    append(type, unlockLevel)
  }
  return { ...species, moves: moves.sort((a, b) => a.unlockLevel - b.unlockLevel) }
}

export function withSpeciesMoves(dex) {
  return dex && Object.fromEntries(Object.entries(dex).map(([id, species]) => [id, expandMoves(species)]))
}