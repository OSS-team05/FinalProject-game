const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2, a: -1, d: 1, w: -2, s: 2 }
const physicalSteps = { KeyA: -1, KeyD: 1, KeyW: -2, KeyS: 2 }

export function menuShortcut(event) {
  if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return -1
  if (event.target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), dialog')) return -1
  return /^[1-6]$/.test(event.key) ? Number(event.key) - 1 : -1
}

export function handleGameGridKeys(event) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return
  if (event.repeat && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault()
    return
  }
  const step = steps[event.key] ?? steps[event.key.toLowerCase()] ?? physicalSteps[event.code]
  if (!step) return
  const buttons = [...event.currentTarget.querySelectorAll('button')]
  const index = buttons.indexOf(event.target.closest('button'))
  if (index < 0) return
  event.preventDefault()
  for (let next = index + step; next >= 0 && next < buttons.length; next += step) {
    if (!buttons[next].disabled) {
      buttons[next].focus()
      break
    }
  }
}
