import { expect, it } from 'vitest'
import { editMoneyInput, formatMoneyInput } from './moneyInput.js'

it('금액을 입력하는 중에 쉼표를 추가하고 숫자 뒤 커서를 유지한다', () => {
  const edit = editMoneyInput('100', '1000', 4, 'insertText')
  expect(edit).toEqual({ value: '1000', caret: 5 })
  expect(formatMoneyInput(edit.value)).toBe('1,000')
  expect(editMoneyInput('12345', '12,9345', 4, 'insertText')).toEqual({ value: '129345', caret: 3 })
})

it('쉼표 경계에서 삭제해도 옆의 숫자가 지워진다', () => {
  expect(editMoneyInput('1234', '1234', 1, 'deleteContentBackward')).toEqual({ value: '234', caret: 0 })
  expect(editMoneyInput('1234', '1234', 1, 'deleteContentForward')).toEqual({ value: '134', caret: 1 })
})
