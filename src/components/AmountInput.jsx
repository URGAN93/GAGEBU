import { useState } from 'react'

export default function AmountInput({ value, onAmountChange, onFocus, onBlur, ...props }) {
  const [focused, setFocused] = useState(false)
  return (
    <div className="money-input">
      <input {...props} type="text" inputMode="numeric" enterKeyHint="done" placeholder="0"
        value={focused || value === '' ? value : Number(value).toLocaleString('ko-KR')}
        onFocus={(event) => { setFocused(true); onFocus?.(event) }}
        onBlur={(event) => { setFocused(false); onBlur?.(event) }}
        onChange={(event) => onAmountChange(event.target.value.replace(/\D/g, '').slice(0, 12))} />
      <span aria-hidden="true">원</span>
    </div>
  )
}
