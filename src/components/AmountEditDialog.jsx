import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import AmountInput from './AmountInput.jsx'

export default function AmountEditDialog({ title, initialAmount, onSave, onClose }) {
  const id = useId()
  const dialog = useRef(null)
  const [value, setValue] = useState(String(initialAmount))
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (value === '' || saving) return
    setSaving(true)
    try {
      const result = await onSave(Number(value))
      if (result?.ok) onClose()
    } finally {
      setSaving(false)
    }
  }

  return createPortal(
    <dialog ref={dialog} className="amount-edit-dialog" aria-labelledby={id} onClick={(event) => event.stopPropagation()}
      onCancel={(event) => { event.preventDefault(); if (!saving) onClose() }}>
      <form onSubmit={submit}>
        <h3 id={id}>{title}</h3>
        <div className="field">
          <label htmlFor={id + '-value'}>금액</label>
          <AmountInput id={id + '-value'} value={value} onAmountChange={setValue} />
        </div>
        <div className="amount-edit-actions">
          <button type="button" className="sheet-submit" disabled={saving} onClick={onClose}>취소</button>
          <button type="submit" className="sheet-submit" disabled={value === '' || saving}>{saving ? '저장 중…' : '저장'}</button>
        </div>
      </form>
    </dialog>,
    document.body,
  )
}
