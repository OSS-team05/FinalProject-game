import moveNames from './speciesMoveNames.json' with { type: 'json' }

const moveLimit = 4
const tiers = {
  common: { minimum: 1, min: 2, max: 6, pp: 7 },
  rare: { minimum: 2, min: 3, max: 9, pp: 6 },
  heroic: { minimum: 3, min: 4, max: 11, pp: 5 },
  legendary: { minimum: 4, min: 5, max: 13, pp: 4 },
  boss: { minimum: 4, min: 6, max: 15, pp: 3 },
}

const { names, signatureNames } = moveNames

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
