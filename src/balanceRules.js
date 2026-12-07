// User-approved 2026-11-30. Only the reviewed 27 move ranges are adjusted.
export const balanceVersion = 1
const rules = [
  {
    "species": "owlbear",
    "move": "claws",
    "min": 5,
    "max": 15,
    "type": "normal",
    "maxPp": 3,
    "unlockLevel": 3,
    "rawMin": 7,
    "rawMax": 21,
    "nextMin": 7
  },
  {
    "species": "treant",
    "move": "rock",
    "min": 4,
    "max": 19,
    "type": "leaf",
    "maxPp": 3,
    "unlockLevel": 3,
    "rawMin": 10,
    "rawMax": 46,
    "nextMin": 8
  },
  {
    "species": "adult-green-dragon",
    "move": "poison breath",
    "min": 4,
    "max": 22,
    "type": "poison",
    "maxPp": 3,
    "unlockLevel": 8,
    "rawMin": 16,
    "rawMax": 96,
    "nextMin": 7
  },
  {
    "species": "young-blue-dragon",
    "move": "lightning breath",
    "min": 2,
    "max": 19,
    "type": "lightning",
    "maxPp": 3,
    "unlockLevel": 5,
    "rawMin": 10,
    "rawMax": 100,
    "nextMin": 5
  },
  {
    "species": "iron-golem",
    "move": "sword",
    "min": 6,
    "max": 22,
    "type": "normal",
    "maxPp": 3,
    "unlockLevel": 3,
    "rawMin": 10,
    "rawMax": 37,
    "nextMin": 8
  },
  {
    "species": "adult-blue-dragon",
    "move": "lightning breath",
    "min": 2,
    "max": 22,
    "type": "lightning",
    "maxPp": 3,
    "unlockLevel": 8,
    "rawMin": 12,
    "rawMax": 120,
    "nextMin": 7
  },
  {
    "species": "hell-hound",
    "move": "fire breath",
    "min": 3,
    "max": 15,
    "type": "fire",
    "maxPp": 4,
    "unlockLevel": 3,
    "rawMin": 6,
    "rawMax": 36,
    "nextMin": 5
  },
  {
    "species": "red-dragon-wyrmling",
    "move": "fire breath",
    "min": 3,
    "max": 15,
    "type": "fire",
    "maxPp": 4,
    "unlockLevel": 3,
    "rawMin": 7,
    "rawMax": 42,
    "nextMin": 6
  },
  {
    "species": "salamander",
    "move": "tail",
    "min": 4,
    "max": 15,
    "type": "fire",
    "maxPp": 4,
    "unlockLevel": 3,
    "rawMin": 8,
    "rawMax": 28,
    "nextMin": 6
  },
  {
    "species": "young-red-dragon",
    "move": "fire breath",
    "min": 3,
    "max": 19,
    "type": "fire",
    "maxPp": 3,
    "unlockLevel": 5,
    "rawMin": 16,
    "rawMax": 96,
    "nextMin": 6
  },
  {
    "species": "adult-red-dragon",
    "move": "fire breath",
    "min": 4,
    "max": 22,
    "type": "fire",
    "maxPp": 3,
    "unlockLevel": 8,
    "rawMin": 18,
    "rawMax": 108,
    "nextMin": 8
  },
  {
    "species": "ancient-red-dragon",
    "move": "fire breath",
    "min": 4,
    "max": 26,
    "type": "fire",
    "maxPp": 3,
    "unlockLevel": 8,
    "rawMin": 26,
    "rawMax": 156,
    "nextMin": 9
  },
  {
    "species": "steam-mephit",
    "move": "steam breath",
    "min": 1,
    "max": 8,
    "type": "fire",
    "maxPp": 9,
    "unlockLevel": 3,
    "rawMin": 1,
    "rawMax": 8,
    "nextMin": 3
  },
  {
    "species": "dragon-turtle",
    "move": "bite",
    "min": 5,
    "max": 22,
    "type": "normal",
    "maxPp": 3,
    "unlockLevel": 3,
    "rawMin": 10,
    "rawMax": 43,
    "nextMin": 10
  },
  {
    "species": "dragon-turtle",
    "move": "tail",
    "min": 6,
    "max": 22,
    "type": "normal",
    "maxPp": 3,
    "unlockLevel": 5,
    "rawMin": 10,
    "rawMax": 43,
    "nextMin": 10
  },
  {
    "species": "kraken",
    "move": "bite",
    "min": 10,
    "max": 26,
    "type": "normal",
    "maxPp": 3,
    "unlockLevel": 5,
    "rawMin": 13,
    "rawMax": 34,
    "nextMin": 13
  },
  {
    "species": "white-dragon-wyrmling",
    "move": "cold breath",
    "min": 2,
    "max": 15,
    "type": "ice",
    "maxPp": 5,
    "unlockLevel": 3,
    "rawMin": 5,
    "rawMax": 40,
    "nextMin": 5
  },
  {
    "species": "young-white-dragon",
    "move": "cold breath",
    "min": 2,
    "max": 19,
    "type": "ice",
    "maxPp": 3,
    "unlockLevel": 5,
    "rawMin": 10,
    "rawMax": 80,
    "nextMin": 5
  },
  {
    "species": "adult-white-dragon",
    "move": "cold breath",
    "min": 3,
    "max": 22,
    "type": "ice",
    "maxPp": 3,
    "unlockLevel": 8,
    "rawMin": 12,
    "rawMax": 96,
    "nextMin": 7
  },
  {
    "species": "chimera",
    "move": "horns",
    "min": 5,
    "max": 16,
    "type": "normal",
    "maxPp": 3,
    "unlockLevel": 5,
    "rawMin": 5,
    "rawMax": 16,
    "nextMin": 8
  },
  {
    "species": "young-black-dragon",
    "move": "acid breath",
    "min": 2,
    "max": 19,
    "type": "poison",
    "maxPp": 3,
    "unlockLevel": 5,
    "rawMin": 11,
    "rawMax": 88,
    "nextMin": 5
  },
  {
    "species": "adult-black-dragon",
    "move": "acid breath",
    "min": 3,
    "max": 22,
    "type": "poison",
    "maxPp": 3,
    "unlockLevel": 8,
    "rawMin": 12,
    "rawMax": 96,
    "nextMin": 7
  },
  {
    "species": "ancient-black-dragon",
    "move": "acid breath",
    "min": 3,
    "max": 26,
    "type": "poison",
    "maxPp": 3,
    "unlockLevel": 8,
    "rawMin": 15,
    "rawMax": 120,
    "nextMin": 8
  },
  {
    "species": "ancient-gold-dragon",
    "move": "bite",
    "min": 10,
    "max": 26,
    "type": "normal",
    "maxPp": 3,
    "unlockLevel": 5,
    "rawMin": 12,
    "rawMax": 30,
    "nextMin": 13
  },
  {
    "species": "tarrasque",
    "move": "claw",
    "min": 9,
    "max": 26,
    "type": "normal",
    "maxPp": 3,
    "unlockLevel": 3,
    "rawMin": 14,
    "rawMax": 42,
    "nextMin": 12
  },
  {
    "species": "tarrasque",
    "move": "horns",
    "min": 7,
    "max": 26,
    "type": "normal",
    "maxPp": 3,
    "unlockLevel": 5,
    "rawMin": 14,
    "rawMax": 50,
    "nextMin": 12
  },
  {
    "species": "tarrasque",
    "move": "bite",
    "min": 6,
    "max": 26,
    "type": "normal",
    "maxPp": 3,
    "unlockLevel": 8,
    "rawMin": 14,
    "rawMax": 58,
    "nextMin": 12
  }
]

export function applyMoveBalance(id, moves) {
  return moves.map((move) => {
    const rule = rules.find((entry) => entry.species === id && entry.move === move.id &&
      ['min', 'max', 'type', 'maxPp', 'unlockLevel', 'rawMin', 'rawMax'].every((key) => entry[key] === move[key]))
    return rule ? { ...move, min: rule.nextMin } : move
  })
}
