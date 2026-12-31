import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../store/useAppStore.js'
import { elapsedMonths, installmentBaseAmount, fmt, todayKST } from '../lib/calc.js'
import { appendDigit, backspaceAmount, toggleSign, formatAmountDisplay } from '../lib/amountInput.js'
import {
  calculateIncomeAllowance,
  findIncomeAllowanceCredit,
  incomeCategoryKind,
  incomeCategoryLabel,
  normalizeIncomeCategoryId,
} from '../lib/income.js'
import AmountKeypad from './AmountKeypad.jsx'

const TYPE_BUTTONS = [
  { type: 'living', label: '지출' },
  { type: 'income', label: '수입' },
  { type: 'settlement', label: '정산' },
]

export default function TxModal() {
  const txSheetOpen = useAppStore((s) => s.txSheetOpen)
  const editingTxId = useAppStore((s) => s.editingTxId)
  const editingInstMonth = useAppStore((s) => s.editingInstMonth)
  const transactionDraft = useAppStore((s) => s.transactionDraft)
  const closeTxSheet = useAppStore((s) => s.closeTxSheet)
  const transactions = useAppStore((s) => s.transactions)
  const livingCategories = useAppStore((s) => s.livingCategories)
  const irregularEnvelopes = useAppStore((s) => s.irregularEnvelopes)
  const incomeCategories = useAppStore((s) => s.incomeCategories)
  const envelopeBonusCredits = useAppStore((s) => s.envelopeBonusCredits)
  const myUserId = useAppStore((s) => s.myUserId)
  const payMethods = useAppStore((s) => s.payMethods)
  const selectedCalDate = useAppStore((s) => s.selectedCalDate)
  const submitTransaction = useAppStore((s) => s.submitTransaction)
  const updateInstallmentOverride = useAppStore((s) => s.updateInstallmentOverride)
  const deleteTransaction = useAppStore((s) => s.deleteTransaction)
  const syncIncomeAllowance = useAppStore((s) => s.syncIncomeAllowance)
  const findCatPool = useAppStore((s) => s.findCatPool)
  const resolveCardPayment = useAppStore((s) => s.resolveCardPayment)

  const [selectedType, setSelectedType] = useState('living')
  const [selectedCat, setSelectedCat] = useState(null)
  const [selectedTo, setSelectedTo] = useState(null)
  const [selectedPay, setSelectedPay] = useState(null)
  const [fAmount, setFAmount] = useState('')
  const [fMerchant, setFMerchant] = useState('')
  const [fDate, setFDate] = useState('')
  const [fSubcat, setFSubcat] = useState('')
  const [fInstallment, setFInstallment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [allowanceMode, setAllowanceMode] = useState('percent')
  const [allowanceValue, setAllowanceValue] = useState('10')
  const [allowanceCreditId, setAllowanceCreditId] = useState(null)
  const [amountKeypadOpen, setAmountKeypadOpen] = useState(false)
  const [textKeyboardTarget, setTextKeyboardTarget] = useState(null)
  const [keyboardInset, setKeyboardInset] = useState(0)
  const merchantInputRef = useRef(null)
  const subcatInputRef = useRef(null)

  const editing = editingTxId ? transactions.find((t) => t.id === editingTxId) : null

  // 시트가 닫히면 키패드도 같이 닫는다. 열릴 때 자동으로는 안 띄우고, 금액 칸을 탭해야 뜬다.
  useEffect(() => {
    if (!txSheetOpen) {
      setAmountKeypadOpen(false)
      setTextKeyboardTarget(null)
      setKeyboardInset(0)
    }
  }, [txSheetOpen])

  // 모바일 브라우저의 실제 키보드 높이를 따라 확인 바를 키보드 바로 위에 붙인다.
  useEffect(() => {
    if (!textKeyboardTarget) return undefined

    const viewport = window.visualViewport
    let frameId
    const updateKeyboardInset = () => {
      window.cancelAnimationFrame(frameId)
      frameId = window.requestAnimationFrame(() => {
        const visibleBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight
        setKeyboardInset(Math.max(0, Math.round(window.innerHeight - visibleBottom)))
      })
    }

    updateKeyboardInset()
    viewport?.addEventListener('resize', updateKeyboardInset)
    viewport?.addEventListener('scroll', updateKeyboardInset)
    window.addEventListener('resize', updateKeyboardInset)
    return () => {
      window.cancelAnimationFrame(frameId)
      viewport?.removeEventListener('resize', updateKeyboardInset)
      viewport?.removeEventListener('scroll', updateKeyboardInset)
      window.removeEventListener('resize', updateKeyboardInset)
    }
  }, [textKeyboardTarget])

  // 커스텀 금액 키패드가 열린 채로 다른 입력칸(가맹점/날짜 등)을 탭하면, 그 칸의 실제 키보드가 뜨면서
  // 화면 하단에 고정된 키패드와 겹쳐 탭이 먹통이 될 수 있다 — 다른 필드에 포커스가 가면 먼저 닫는다.
  function closeAmountKeypad() {
    setAmountKeypadOpen(false)
  }

  function finishTextInput() {
    const input = textKeyboardTarget === 'subcat' ? subcatInputRef.current : merchantInputRef.current
    input?.blur()
    setTextKeyboardTarget(null)
    setKeyboardInset(0)
  }

  function leaveTextInput(e) {
    if (e.relatedTarget?.closest?.('.text-keyboard-accessory')) return
    setTextKeyboardTarget(null)
    setKeyboardInset(0)
  }

  function closeTextKeyboard(e) {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) finishTextInput()
  }

  // 시트가 열릴 때(또는 편집 대상이 바뀔 때) 폼을 원본 openSheet()와 동일한 규칙으로 채운다.
  useEffect(() => {
    if (!txSheetOpen) return

    if (editing && editingInstMonth) {
      setSelectedType(editing.type)
      const override = editing.installmentOverrides && editing.installmentOverrides[editingInstMonth]
      const instIdx = elapsedMonths(editing.date.slice(0, 7), editingInstMonth)
      setFAmount(String(override != null ? override : installmentBaseAmount(editing, instIdx)))
      return
    }

    const type = editing ? (editing.type === 'irregular' ? 'living' : editing.type) : 'living'
    const linkedAllowance = editing?.type === 'income' ? findIncomeAllowanceCredit(editing, envelopeBonusCredits) : null
    setSelectedType(type)
    setFAmount(editing ? String(editing.amount) : transactionDraft ? String(transactionDraft.amount) : '')
    setFDate(editing ? editing.date : transactionDraft?.date || selectedCalDate || todayKST())
    setFInstallment(editing && editing.installmentCount > 1 ? String(editing.installmentCount) : transactionDraft?.installmentCount ? String(transactionDraft.installmentCount) : '')

    if (type === 'transfer') {
      setSelectedTo(editing ? editing.toId : null)
      setSelectedPay(null)
      setSelectedCat(null)
      setFMerchant(editing ? editing.merchant || '' : '')
      setFSubcat('')
    } else if (type === 'income' || type === 'settlement') {
      setFMerchant(editing ? editing.merchant || '' : '')
      setFSubcat(editing ? editing.subcat || '' : '')
      setSelectedCat(editing ? (editing.type === 'income' ? normalizeIncomeCategoryId(editing.categoryId) : editing.categoryId) : null)
      setSelectedPay(null)
      setSelectedTo(null)
    } else {
      setFMerchant(editing ? editing.merchant : '')
      setFSubcat(editing ? editing.subcat || '' : '')
      setSelectedCat(editing ? editing.categoryId : null)
      setSelectedPay(editing ? editing.payMethod || null : transactionDraft?.payMethod || null)
      setSelectedTo(null)
    }
    setAllowanceMode(linkedAllowance?.mode || 'percent')
    setAllowanceValue(String(linkedAllowance?.value ?? localStorage.getItem('bonusAllowancePercent') ?? '10'))
    setAllowanceCreditId(linkedAllowance?.credit.id || null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txSheetOpen, editingTxId, editingInstMonth, transactionDraft])

  // sheet 엘리먼트 자체는 항상 DOM에 남겨두고 'show' 클래스만 토글한다 (원본과 동일한 슬라이드업/다운 트랜지션을 위해).
  const isTransfer = selectedType === 'transfer'
  const isIncome = selectedType === 'income'
  const isSettlement = selectedType === 'settlement'
  const isOtherMemberIncome = isIncome && editing?.userId && editing.userId !== myUserId

  const commonIncomeCategories = Array.from(new Map(incomeCategories.map((cat) => {
    const id = normalizeIncomeCategoryId(cat)
    return [id, { ...cat, id, name: incomeCategoryLabel(cat) || cat.name }]
  })).values())
  const envelopeList =
    selectedType === 'income'
      ? commonIncomeCategories
      : selectedType === 'living' || selectedType === 'settlement'
        ? [...livingCategories, ...irregularEnvelopes]
        : irregularEnvelopes
  const isCombinedCat = selectedType === 'living' || selectedType === 'settlement'
  const isExtraIncome = isIncome && incomeCategoryKind(selectedCat) === 'extra'
  const subPresets = (envelopeList.find((c) => c.id === selectedCat) || {}).subcats || []
  const selectedFrom = irregularEnvelopes[0] ? irregularEnvelopes[0].id : null

  let sheetTitle
  let submitLabel
  if (editingInstMonth) {
    sheetTitle = `${editingInstMonth.slice(5, 7).replace(/^0/, '')}월 할부 회차 금액 수정`
    submitLabel = '수정하기'
  } else {
    sheetTitle = editingTxId
      ? isTransfer
        ? '이체 수정'
        : isIncome
          ? '수입 수정'
          : isSettlement
            ? '정산 수정'
            : '지출 수정'
      : isTransfer
        ? '이체'
        : isIncome
          ? '수입 추가'
          : isSettlement
            ? '정산 추가'
            : '지출 추가'
    submitLabel = editingTxId ? '수정하기' : isTransfer ? '이체하기' : isSettlement ? '정산 추가하기' : '추가하기'
  }

  const amt = parseInt(fAmount, 10)
  const allowanceNumericValue = parseFloat(allowanceValue) || 0
  const allowanceAmount = isExtraIncome ? calculateIncomeAllowance(amt, allowanceMode, allowanceNumericValue) : 0
  const allowanceInvalid = isExtraIncome && (
    allowanceNumericValue < 0
    || (allowanceMode === 'percent' && allowanceNumericValue > 100)
    || (allowanceMode === 'amount' && allowanceNumericValue > amt)
  )
  const submitDisabled = editingInstMonth
    ? !(amt > 0)
    : isTransfer
      ? !(amt > 0 && selectedTo && fDate && irregularEnvelopes.length > 0)
      : !(amt > 0 && selectedCat && fDate) || allowanceInvalid || isOtherMemberIncome

  function handleTypeClick(type) {
    setSelectedType(type)
    setSelectedCat(null)
    setSelectedTo(null)
    setSelectedPay(null)
  }

  async function handleSubmit() {
    if (submitDisabled || submitting) return
    setSubmitting(true)
    try {
      if (editingInstMonth) {
        const result = await updateInstallmentOverride(editingTxId, editingInstMonth, parseInt(fAmount, 10))
        if (result.ok) closeTxSheet()
        return
      }

      let payload
      if (isTransfer) {
        const fromEnv = irregularEnvelopes.find((e) => e.id === selectedFrom)
        const toCat = livingCategories.find((c) => c.id === selectedTo)
        payload = {
          amount: parseInt(fAmount, 10),
          type: 'transfer',
          fromId: selectedFrom,
          toId: selectedTo,
          merchant: fMerchant.trim() || `${fromEnv ? fromEnv.name : ''} → ${toCat ? toCat.name : ''}`,
          date: fDate,
        }
      } else if (isIncome) {
        payload = {
          amount: parseInt(fAmount, 10),
          merchant: fMerchant.trim(),
          type: 'income',
          categoryId: selectedCat,
          subcat: fSubcat.trim(),
          date: fDate,
          // 개인용돈 상세는 본인만 보되, 가계가 실제로 쓸 수 있는 수입은 부부가 같은 값으로
          // 계산해야 하므로 배정 결과만 공유 거래의 JSON 필드에 함께 둔다.
          installmentOverrides: isExtraIncome
            ? {
                incomeAllowance: {
                  mode: allowanceMode,
                  value: allowanceNumericValue,
                  amount: allowanceAmount,
                  ownerUserId: editing?.userId || myUserId,
                },
              }
            : null,
        }
      } else if (isSettlement) {
        payload = { amount: parseInt(fAmount, 10), merchant: fMerchant.trim(), type: 'settlement', categoryId: selectedCat, subcat: fSubcat.trim(), date: fDate }
      } else {
        payload = {
          amount: parseInt(fAmount, 10),
          merchant: fMerchant.trim(),
          type: findCatPool(selectedCat) || 'living',
          categoryId: selectedCat,
          subcat: fSubcat.trim(),
          payMethod: selectedPay,
          date: fDate,
          installmentCount: parseInt(fInstallment, 10) > 1 ? parseInt(fInstallment, 10) : null,
          installmentOverrides: editingTxId && parseInt(fInstallment, 10) > 1 ? editing?.installmentOverrides || null : null,
        }
      }

      const result = await submitTransaction(editingTxId, payload)
      if (!result.ok) return
      if (result.ok && transactionDraft?.pendingPaymentId) await resolveCardPayment(transactionDraft.pendingPaymentId, result.id)
      if (result.ok && (isIncome || editing?.type === 'income')) {
        if (isExtraIncome && allowanceMode === 'percent') localStorage.setItem('bonusAllowancePercent', allowanceValue || '0')
        const allowanceResult = await syncIncomeAllowance(
          { id: result.id, ...payload },
          allowanceMode,
          isExtraIncome ? allowanceNumericValue : 0,
          allowanceCreditId,
        )
        // 수입 거래 자체는 이미 저장된 상태다. 적립 저장만 실패했을 때 시트를 그대로 두면
        // 사용자가 다시 눌러 새 수입을 중복 생성할 수 있으므로 닫고 실패 토스트를 유지한다.
        if (!allowanceResult.ok) {
          closeTxSheet()
          return
        }
      }
      closeTxSheet()
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete() {
    if (!editingTxId) return
    await deleteTransaction(editingTxId)
    closeTxSheet()
  }

  return (
    <>
      <div className={`sheet-backdrop${txSheetOpen ? ' show' : ''}`} onClick={submitting ? undefined : closeTxSheet} />
      <div className={`sheet${txSheetOpen ? ' show' : ''}`}>
        <div className="sheet-handle" />
        <h3>{sheetTitle}</h3>
        {isOtherMemberIncome && (
          <div className="income-owner-notice">배우자가 등록한 수입이에요. 개인용돈 배정까지 연결되어 있어 등록한 사람만 수정할 수 있어요.</div>
        )}

        {!editingInstMonth && (
          <div className="type-toggle">
            {TYPE_BUTTONS.map((b) => (
              <button key={b.type} className={`type-btn${selectedType === b.type ? ' active' : ''}`} onClick={() => handleTypeClick(b.type)}>
                {b.label}
              </button>
            ))}
          </div>
        )}

        <div className="field">
          <label>금액</label>
          <button type="button" className="amount-display" onClick={() => setAmountKeypadOpen(true)}>
            {formatAmountDisplay(fAmount)}
          </button>
        </div>

        {!editingInstMonth && (
          <>
            {!isTransfer && (
              <div className="field">
                <label>가맹점 / 내용</label>
                <input
                  ref={merchantInputRef}
                  type="text"
                  placeholder="예) 스타벅스"
                  enterKeyHint="done"
                  style={{ textAlign: 'right' }}
                  value={fMerchant}
                  onFocus={() => {
                    closeAmountKeypad()
                    setTextKeyboardTarget('merchant')
                  }}
                  onBlur={leaveTextInput}
                  onKeyDown={closeTextKeyboard}
                  onChange={(e) => setFMerchant(e.target.value)}
                />
              </div>
            )}

            <div className="field">
              <label>날짜</label>
              <input type="date" value={fDate} onFocus={closeAmountKeypad} onChange={(e) => setFDate(e.target.value)} />
            </div>

            {!isTransfer && (
              <div className="field">
                <label>{isSettlement ? '어느 카테고리에서 정산됐나요' : '카테고리'}</label>
                <div className="cat-choices">
                  {envelopeList.map((cat) => {
                    const isIrregular = isCombinedCat && irregularEnvelopes.some((e) => e.id === cat.id)
                    return (
                      <div
                        key={cat.id}
                        className={`cat-chip${selectedCat === cat.id ? ' active' : ''}`}
                        style={isIrregular ? { borderStyle: 'dashed' } : undefined}
                        title={isIrregular ? '누적 카테고리' : undefined}
                        onClick={() => setSelectedCat(cat.id)}
                      >
                        {cat.name}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {isExtraIncome && !isOtherMemberIncome && (
              <div className="field income-allowance-field">
                <label>이 수입에서 개인용돈으로 적립</label>
                <div className="income-allowance-control">
                  <div className="income-allowance-mode" aria-label="개인용돈 적립 방식">
                    <button type="button" className={allowanceMode === 'amount' ? 'active' : ''} onClick={() => setAllowanceMode('amount')}>원</button>
                    <button type="button" className={allowanceMode === 'percent' ? 'active' : ''} onClick={() => setAllowanceMode('percent')}>%</button>
                  </div>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max={allowanceMode === 'percent' ? '100' : amt > 0 ? String(amt) : undefined}
                    value={allowanceValue}
                    onFocus={closeAmountKeypad}
                    onChange={(e) => setAllowanceValue(e.target.value)}
                  />
                </div>
                <div className="income-allowance-preview">
                  개인용돈 {fmt(allowanceAmount)}원 · 가계 수입 {fmt(Math.max(0, (amt || 0) - allowanceAmount))}원
                </div>
                {allowanceInvalid && <div className="income-allowance-error">수입 금액 안에서 0~{allowanceMode === 'percent' ? '100%' : `${fmt(amt)}원`}으로 입력해주세요.</div>}
              </div>
            )}

            {!isTransfer && (
              <div className="field">
                <label>소분류</label>
                <div className="cat-choices">
                  {subPresets.map((name) => (
                    <div key={name} className={`cat-chip${fSubcat.trim() === name ? ' active' : ''}`} onClick={() => setFSubcat(name)}>
                      {name}
                    </div>
                  ))}
                </div>
                {(isIncome || isSettlement) && (
                  <input
                    ref={subcatInputRef}
                    type="text"
                    placeholder="직접 입력도 가능"
                    enterKeyHint="done"
                    style={{ marginTop: 8 }}
                    value={fSubcat}
                    onFocus={() => {
                      closeAmountKeypad()
                      setTextKeyboardTarget('subcat')
                    }}
                    onBlur={leaveTextInput}
                    onKeyDown={closeTextKeyboard}
                    onChange={(e) => setFSubcat(e.target.value)}
                  />
                )}
              </div>
            )}

            {!(isTransfer || isIncome || isSettlement) && (
              <div className="field">
                <label>결제수단</label>
                <div className="cat-choices">
                  {payMethods.map((p) => (
                    <div key={p.id} className={`cat-chip${selectedPay === p.name ? ' active' : ''}`} onClick={() => setSelectedPay((cur) => (cur === p.name ? null : p.name))}>
                      {p.name}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!(isTransfer || isIncome || isSettlement) && (
              <div className="field">
                <label>
                  할부 <span style={{ fontWeight: 400, opacity: 0.6 }}>(선택, 개월 · 비우면 일시불)</span>
                </label>
                <input type="number" min="1" max="36" placeholder="일시불" value={fInstallment} onFocus={closeAmountKeypad} onChange={(e) => setFInstallment(e.target.value)} />
              </div>
            )}

            {isTransfer && (
              <div className="field">
                <label>어디로 (생활 카테고리)</label>
                <div className="cat-choices">
                  {livingCategories.map((cat) => (
                    <div key={cat.id} className={`cat-chip${selectedTo === cat.id ? ' active' : ''}`} onClick={() => setSelectedTo(cat.id)}>
                      {cat.name}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        <button className="sheet-submit" disabled={submitDisabled || submitting} onClick={handleSubmit}>
          {submitting ? '저장 중…' : submitLabel}
        </button>
        {!editingInstMonth && editingTxId && !isOtherMemberIncome && (
          <button className="sheet-delete" disabled={submitting} onClick={handleDelete}>
            이 {isIncome ? '수입' : isSettlement ? '정산' : isTransfer ? '이체' : '지출'} 삭제하기
          </button>
        )}
      </div>

      <AmountKeypad
        open={amountKeypadOpen}
        display={formatAmountDisplay(fAmount)}
        onClose={() => setAmountKeypadOpen(false)}
        onConfirm={() => setAmountKeypadOpen(false)}
        onDigit={(d) => setFAmount((cur) => appendDigit(cur, d))}
        onBackspace={() => setFAmount((cur) => backspaceAmount(cur))}
        onToggleSign={() => setFAmount((cur) => toggleSign(cur))}
      />

      {textKeyboardTarget && (
        <div className="text-keyboard-accessory" style={{ '--keyboard-inset': `${keyboardInset}px` }}>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault()
              finishTextInput()
            }}
            onClick={finishTextInput}
          >
            확인
          </button>
        </div>
      )}

    </>
  )
}
