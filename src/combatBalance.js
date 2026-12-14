const increasedDamage = new Set(['heroic', 'legendary', 'boss'])

export function applyCombatBalance(dex) {
  if (!dex) return dex
  return Object.fromEntries(Object.entries(dex).map(([id, species]) => {
    const extraDamage = increasedDamage.has(species.rarity) ? 2 : 0
    const moves = species.moves.map((move) => ({
      ...move,
      max: move.max + extraDamage,
      maxPp: move.maxPp + 1,
    }))
    return [id, { ...species, moves }]
  }))
}
