import test from 'node:test'
import assert from 'node:assert/strict'
import { handleGameGridKeys, menuShortcut } from '../src/gameKeys.js'

function fixture(key, index = 0, repeat = false, code = '') {
  const result = { focus: null, prevented: false }
  const buttons = Array.from({ length: 6 }, (_, i) => ({
    disabled: i === 2,
    focus() { result.focus = i },
  }))
  handleGameGridKeys({ key, code, repeat, target: { closest: () => buttons[index] },
    currentTarget: { querySelectorAll: () => buttons }, preventDefault() { result.prevented = true } })
  return result
}

test('the two-column keyboard grid skips locked options and never wraps outside the menu', () => {
  assert.deepEqual(fixture('ArrowDown'), { focus: 4, prevented: true })
  assert.deepEqual(fixture('ArrowUp'), { focus: null, prevented: true })
  assert.deepEqual(fixture('ArrowRight'), { focus: 1, prevented: true })
  assert.deepEqual(fixture('S'), fixture('ArrowDown'))
  assert.deepEqual(fixture('a', 1), fixture('ArrowLeft', 1))
  assert.deepEqual(fixture('ㅈ', 4, false, 'KeyW'), fixture('ArrowUp', 4))
})

test('held Enter and Space cannot repeatedly activate an action', () => {
  assert.deepEqual(fixture('Enter'), { focus: null, prevented: false })
  assert.deepEqual(fixture('Enter', 0, true), { focus: null, prevented: true })
  assert.deepEqual(fixture(' ', 0, true), { focus: null, prevented: true })
})

test('number shortcuts work in game menus but not while typing or using browser modifiers', () => {
  const target = { closest: () => null }
  assert.equal(menuShortcut({ key: '1', target }), 0)
  assert.equal(menuShortcut({ key: '6', target }), 5)
  assert.equal(menuShortcut({ key: '7', target }), -1)
  assert.equal(menuShortcut({ key: '2', target, ctrlKey: true }), -1)
  assert.equal(menuShortcut({ key: '2', target, repeat: true }), -1)
  assert.equal(menuShortcut({ key: '2', target: { closest: () => ({}) } }), -1)
})
