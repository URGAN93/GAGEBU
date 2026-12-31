export function formatMoneyInput(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

export function editMoneyInput(value, input, caret, inputType) {
  let digits = input.replace(/\D/g, '')
  let before = input.slice(0, caret).replace(/\D/g, '').length
  const backward = inputType === 'deleteContentBackward'
  if (digits === value && input.length < formatMoneyInput(value).length
      && (backward || inputType === 'deleteContentForward')) {
    const index = backward ? before - 1 : before
    if (index >= 0 && index < digits.length) {
      digits = digits.slice(0, index) + digits.slice(index + 1)
      if (backward) before -= 1
    }
  }

  const trimmed = digits.replace(/^0+(?=\d)/, '')
  before = Math.max(0, before - (digits.length - trimmed.length))
  const next = trimmed.slice(0, 12)
  const formatted = formatMoneyInput(next)
  if (before >= next.length) return { value: next, caret: formatted.length }
  if (before === 0) return { value: next, caret: 0 }

  let position = 0
  for (; position < formatted.length && before; position++) {
    if (formatted[position] !== ',') before--
  }
  return { value: next, caret: position }
}
