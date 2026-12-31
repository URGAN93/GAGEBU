import { useLayoutEffect, useState } from 'react'
import { editMoneyInput, formatMoneyInput } from '../lib/moneyInput.js'

export default function AmountInput({ value, onAmountChange, ...props }) {
  const [selection, setSelection] = useState(null)
  useLayoutEffect(() => {
    if (selection?.element === document.activeElement) {
      selection.element.setSelectionRange(selection.caret, selection.caret)
    }
  }, [selection])

  function handleEdit(event) {
    const element = event.currentTarget
    const edited = editMoneyInput(value, element.value, element.selectionStart ?? element.value.length, event.nativeEvent.inputType)
    onAmountChange(edited.value)
    setSelection({ element, caret: edited.caret })
  }

  return (
    <div className="money-input">
      <input {...props} type="text" inputMode="numeric" enterKeyHint="done" placeholder="0"
        value={formatMoneyInput(value)} onChange={handleEdit} />
      <span aria-hidden="true">원</span>
    </div>
  )
}
