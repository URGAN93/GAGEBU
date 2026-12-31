import { useEffect, useState } from 'react'
import { useAppStore } from '../store/useAppStore.js'
import { todayKST } from '../lib/calc.js'
import AmountInput from './AmountInput.jsx'

export default function AssetEntrySheet({ categoryId, isPension, isOpeningBalance, openingDate, onClose }) {
  const addAssetEntry = useAppStore((s) => s.addAssetEntry)
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [negative, setNegative] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [kind, setKind] = useState('deposit')
  const [date, setDate] = useState(todayKST)

  const open = !!categoryId
  const today = todayKST()

  useEffect(() => {
    if (!open) return
    setAmount('')
    setNegative(false)
    setNote('')
    setKind('deposit')
    setDate(todayKST())
  }, [categoryId, open])

  const amt = parseInt(amount, 10) * (negative ? -1 : 1)
  const valuation = isPension && !isOpeningBalance && kind === 'valuation'
  const validAmount = Number.isSafeInteger(amt)
    && (isOpeningBalance || valuation ? amt >= 0 : isPension ? amt > 0 : amt !== 0)
  const validDate = !isPension || (/^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today)

  async function handleSubmit() {
    if (!validAmount || !validDate || submitting) return
    setSubmitting(true)
    try {
      const result = await addAssetEntry({
        categoryId, amount: amt, month: (isPension ? date : today).slice(0, 7), note: note.trim(), isOpeningBalance,
        date: isPension ? date : undefined,
        kind: isPension && !isOpeningBalance ? kind : undefined,
      })
      if (result.ok) onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <div className={`sheet-backdrop${open ? ' show' : ''}`} onClick={onClose} />
      <div className={`sheet${open ? ' show' : ''}`}>
        <div className="sheet-handle" />
        <h3>{isOpeningBalance ? '시작 잔액 등록' : isPension ? '연금 내역 추가' : '입금(조정) 추가'}</h3>
        {open && (
          <>
            {isPension && !isOpeningBalance && (
              <div className="asset-entry-modes" role="group" aria-label="연금 기록 종류">
                {[['deposit', '입금 추가'], ['valuation', '평가금액 조정']].map(([value, label]) => (
                  <button type="button" key={value} aria-pressed={kind === value} disabled={submitting} onClick={() => {
                    if (kind !== value) setAmount('')
                    setKind(value)
                  }}>{label}</button>
                ))}
              </div>
            )}
            {isPension && (
              <div className="field">
                <label htmlFor="asset-entry-date">{isOpeningBalance ? '시작 잔액 기준일' : valuation ? '평가 기준일' : '입금일'}</label>
                <input id="asset-entry-date" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
            )}
            <div className="field">
              <label htmlFor="asset-entry-amount">
                {isOpeningBalance || valuation ? '평가금액' : isPension ? '납입액' : '금액'}
              </label>
              <div className="asset-amount-row">
                {!isPension && <button type="button" className="asset-amount-sign" aria-label="차감 금액"
                  aria-pressed={negative} onClick={() => setNegative((current) => !current)}>{negative ? '−' : '+'}</button>}
                <AmountInput id="asset-entry-amount" value={amount} onAmountChange={setAmount} />
              </div>
              {valuation && <p className="asset-trend-note">금융사 앱에 보이는 전체 평가금액을 넣으면 조정액을 계산해요.</p>}
              {isPension && !isOpeningBalance && date && openingDate && date < openingDate && (
                <p className="asset-trend-note">시작 잔액보다 앞선 기록은 내역에만 표시돼요.</p>
              )}
            </div>
            <div className="field">
              <label>
                메모 <span style={{ fontWeight: 400, opacity: 0.6 }}>(선택)</span>
              </label>
              <input type="text" placeholder="예) 만기 이자" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            {isOpeningBalance && <p className="asset-trend-note">이 날짜의 잔액을 총자산에 반영해요. 월별 변화 추이는 이때부터 계산해요.</p>}
            <button className="sheet-submit" disabled={!validAmount || !validDate || submitting} onClick={handleSubmit}>
              {isOpeningBalance ? '등록하기' : '추가하기'}
            </button>
          </>
        )}
      </div>
    </>
  )
}
