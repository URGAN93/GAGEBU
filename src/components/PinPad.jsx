import { useState } from 'react'

export default function PinPad({ pin, onSuccess, onClose, onWrong }) {
  const [digits, setDigits] = useState('')
  const supportsMaskedText = globalThis.CSS?.supports('-webkit-text-security', 'disc')

  const handleInput = (event) => {
    const next = event.target.value.replace(/\D/g, '').slice(0, pin.length)
    if (next.length < pin.length) return setDigits(next)
    setDigits('')
    if (next === pin) onSuccess()
    else onWrong?.()
  }

  return (
    <>
      <div className="sheet-backdrop show" onClick={onClose} />
      <div className="sheet pin-sheet show">
        <div className="sheet-handle" />
        <h3>PIN 입력</h3>
        <div className="field pin-input">
          <input type={supportsMaskedText ? 'text' : 'password'} inputMode="numeric" enterKeyHint="done"
            autoComplete="off" spellCheck={false} aria-label="PIN" placeholder={`${pin.length}자리 PIN`}
            value={digits} onChange={handleInput} onCopy={(event) => event.preventDefault()}
            onCut={(event) => event.preventDefault()} />
        </div>
      </div>
    </>
  )
}
