import { useMemo, useState } from 'react'
import { useAppStore } from '../store/useAppStore.js'
import {
  activeFixedExpenses,
  addMonths,
  expandMonthTx,
  fixedAmountForMonth,
  fmt,
  monthKey,
  monthlyClosingSummary,
  monthlyIncomeSummary,
  isSavingsFixed,
  isDeferredCardPayMethod,
} from '../lib/calc.js'
import { useEnvelopeFixedExpenses } from '../hooks/useEnvelopeFixedExpenses.js'
import AnalysisScreen from './AnalysisScreen.jsx'

function CalculationToggle({ id, label, amount, open, onToggle, className = '' }) {
  return (
    <button type="button" className={`closing-calc-toggle ${className}`} aria-expanded={open}
      aria-controls={id} onClick={onToggle}>
      <span className="closing-calc-label">{label}<i className="closing-calc-chevron" aria-hidden="true" /></span>
      <b>{fmt(amount)}원</b>
    </button>
  )
}

function CalculationDetails({ id, label, rows, total, open, children }) {
  return (
    <section id={id} className="closing-calculation" aria-label={`${label} 계산 내역`} hidden={!open}>
      <h3>{label} 계산 내역</h3>
      <dl>
        {rows.map(([name, amount]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{amount < 0 ? '−' : '+'}{fmt(Math.abs(amount))}원</dd>
          </div>
        ))}
        <div className="closing-calculation-total">
          <dt>{label}</dt>
          <dd>{fmt(total)}원</dd>
        </div>
      </dl>
      {children}
    </section>
  )
}

export default function ClosingScreen() {
  const [openCalculations, setOpenCalculations] = useState({})
  const toggleCalculation = (id) => setOpenCalculations((current) => ({ ...current, [id]: !current[id] }))
  const viewDate = useAppStore((s) => s.viewDate)
  const transactions = useAppStore((s) => s.transactions)
  const fixedExpenses = useAppStore((s) => s.fixedExpenses)
  const fixedRateChanges = useAppStore((s) => s.fixedRateChanges)
  const irregularEnvelopes = useAppStore((s) => s.irregularEnvelopes)
  const livingCategories = useAppStore((s) => s.livingCategories)
  const householdMembers = useAppStore((s) => s.householdMembers)
  const myUserId = useAppStore((s) => s.myUserId)
  const payMethods = useAppStore((s) => s.payMethods)
  const envelopeBonusCredits = useAppStore((s) => s.envelopeBonusCredits)
  const allocationsError = useAppStore((s) => s.allocationsError)

  const vKey = monthKey(viewDate)
  const nextVKey = addMonths(vKey, 1)
  const monthTx = useMemo(() => expandMonthTx(transactions, vKey), [transactions, vKey])
  const currentFixed = useMemo(() => activeFixedExpenses(fixedExpenses, vKey), [fixedExpenses, vKey])
  const nextFixed = useMemo(() => activeFixedExpenses(fixedExpenses, nextVKey), [fixedExpenses, nextVKey])
  const currentEnvelopeFixed = useEnvelopeFixedExpenses(vKey)
  const nextEnvelopeFixed = useEnvelopeFixedExpenses(nextVKey)
  const nextSavingsRows = nextFixed
    .filter(isSavingsFixed)
    .map((f) => ({ ...f, displayAmount: fixedAmountForMonth(fixedRateChanges, f, nextVKey) }))
  const nextMonthLabel = `${Number(nextVKey.slice(5, 7))}월`
  const otherLabel = (() => {
    try {
      return localStorage.getItem('payOwnerOtherLabel') || '김다솔'
    } catch {
      return '김다솔'
    }
  })()

  const summary = monthlyClosingSummary({
    monthTx,
    currentFixed,
    nextFixed,
    fixedRateChanges,
    nextEnvelopeFixed,
    irregularEnvelopes,
    householdMembers,
    myUserId,
    myPayMethods: payMethods,
  }, vKey)
  const envelopeIds = new Set(irregularEnvelopes.map((e) => e.id))
  const income = monthlyIncomeSummary({ monthTx, irregularEnvelopes, envelopeBonusCredits }, vKey).householdIncome
  const settlement = monthTx
    .filter((t) => t.type === 'settlement' && !envelopeIds.has(t.categoryId))
    .reduce((sum, t) => sum + t.amount, 0)
  const livingExpense = monthTx
    .filter((t) => t.type === 'living')
    .reduce((sum, t) => sum + t.amount, 0)
  const fixedExpense = currentFixed.filter((f) => !isSavingsFixed(f))
    .reduce((sum, f) => sum + fixedAmountForMonth(fixedRateChanges, f, vKey), 0)
  const envelopeExpense = currentEnvelopeFixed.reduce((sum, f) => sum + f.amount, 0)
  const grossExpense = livingExpense + fixedExpense + envelopeExpense
  const effectiveExpense = grossExpense - settlement
  const monthBalance = income - effectiveExpense
  const ownerId = householdMembers.find((m) => m.role === 'owner')?.userId || myUserId
  const isOwnerTx = (tx) => tx.userId === ownerId || (!tx.userId && summary.isOwnerView)
  const ownerCardTx = monthTx.filter((tx) =>
    (tx.type === 'living' || tx.type === 'irregular') && isDeferredCardPayMethod(tx.payMethod) && isOwnerTx(tx))
  const spouseTx = monthTx.filter((tx) =>
    (tx.type === 'living' || tx.type === 'irregular') && tx.payMethod && tx.userId && tx.userId !== ownerId)
  const reserveByCategory = new Map()
  const addReserve = (name, amount) => {
    if (amount > 0) reserveByCategory.set(name, (reserveByCategory.get(name) || 0) + amount)
  }
  ;[...ownerCardTx, ...spouseTx].forEach((tx) => {
    const name = tx.type === 'living'
      ? livingCategories.find((cat) => cat.id === tx.categoryId)?.name || '기타 생활비'
      : '비정기 지출'
    addReserve(name, tx.amount)
  })
  const transactionReserve = [...ownerCardTx, ...spouseTx].reduce((sum, tx) => sum + tx.amount, 0)
  const fixedReserve = Math.max(0, summary.cardChargeTotal + summary.spouseUsage - transactionReserve) + summary.nextImmediateFixed
  addReserve('고정지출', fixedReserve)
  addReserve(`${otherLabel} 용돈`, summary.nextSpouseAllowance)
  addReserve('심성민 용돈', summary.nextOwnerAllowance)
  nextSavingsRows.forEach((saving) => addReserve(saving.name, saving.displayAmount))
  const savingsNames = new Set(nextSavingsRows.map((saving) => saving.name))
  const reserveBreakdown = [...reserveByCategory]
    .map(([name, amount]) => ({ name, amount, isSavings: savingsNames.has(name) }))
    .sort((a, b) => {
      if (a.isSavings !== b.isSavings) return a.isSavings ? 1 : -1
      return b.amount - a.amount
    })
  const totalReserve = summary.salaryReserveTotal + summary.reservedTotal
  const reserveRows = [
    ['이번 달 내 신용카드 결제분', summary.cardChargeTotal],
    ['이번 달 배우자가 결제한 가계 지출', summary.spouseUsage],
    [`${nextMonthLabel} 바로 나갈 고정비`, summary.nextImmediateFixed],
    [`${nextMonthLabel} 용돈 충전`, summary.nextAllowance],
    [`${nextMonthLabel} 저축`, summary.nextSavings],
  ]
  const excessDeduction = summary.reservedTotal - summary.cardChargeTotal
  // 카드 추가 확보액의 0원 하한으로 인해 남는 차감액도 총 준비금 계산에 포함된다.
  if (excessDeduction > 0) reserveRows.push(['내 카드 결제분을 넘는 차감액', excessDeduction])

  return (
    <div className="col-closing">
      {allocationsError ? (
        <p role="alert">공동 충전액을 확인하지 못해 마감 금액을 계산할 수 없어요.</p>
      ) : summary.isOwnerView ? (
        <>
          <section className="closing-month-card" aria-label={`${Number(vKey.slice(5, 7))}월 마감 결과`}>
            <div className="closing-card-head">
              <div>
                <div className="payment-ready-eyebrow">{Number(vKey.slice(5, 7))}월 마감 결과</div>
                <div className={`closing-balance${monthBalance < 0 ? ' negative' : ''}`}>
                  {monthBalance >= 0 ? '+' : ''}{fmt(monthBalance)}원
                </div>
                <div className="payment-ready-caption">수입에서 실질 지출을 뺀 금액</div>
              </div>
              <div className="payment-ready-badge">이번 달</div>
            </div>
            <div className="closing-month-grid">
              <div><span>가계 수입</span><b>{fmt(income)}원</b></div>
              <CalculationToggle id="closing-gross-details" label="총지출" amount={grossExpense}
                open={!!openCalculations.gross} onToggle={() => toggleCalculation('gross')} />
              <div><span>정산받은 금액</span><b className="positive">+{fmt(settlement)}원</b></div>
              <div><span>실질 지출</span><b>{fmt(effectiveExpense)}원</b></div>
            </div>
            <CalculationDetails id="closing-gross-details" label="총지출" total={grossExpense} open={openCalculations.gross}
              rows={[[ '생활비 지출', livingExpense ], [ '고정지출', fixedExpense ], [ '누적 항목 충전', envelopeExpense ]]}>
              <p>총지출에서 정산받은 {fmt(settlement)}원을 빼면 실질 지출은 <strong>{fmt(effectiveExpense)}원</strong>이에요.</p>
            </CalculationDetails>
          </section>

          <section className="payment-ready closing-overview" aria-label={`${nextMonthLabel} 준비금`}>
            <div className="payment-ready-head">
              <div>
                <div className="payment-ready-eyebrow">{nextMonthLabel} 준비금</div>
                <div className="payment-ready-caption">이번 마감에서 확보할 금액</div>
              </div>
              <div className="payment-ready-badge">{nextMonthLabel} 준비</div>
            </div>

            <div className="closing-reserve-equation" aria-label={`${nextMonthLabel} 준비금 계산`}>
              <CalculationToggle id="closing-reserve-details" label="총 준비금" amount={totalReserve}
                open={!!openCalculations.reserve} onToggle={() => toggleCalculation('reserve')} />
              <i>−</i>
              <CalculationToggle id="closing-deduction-details" label="준비금 차감액" amount={summary.reservedTotal}
                className="deduction" open={!!openCalculations.deduction} onToggle={() => toggleCalculation('deduction')} />
              <i>=</i>
              <div className="result">
                <span>추가 확보</span>
                <b>{fmt(summary.salaryReserveTotal)}원</b>
              </div>
            </div>
            <CalculationDetails id="closing-reserve-details" label="총 준비금" total={totalReserve}
              open={openCalculations.reserve} rows={reserveRows}>
              <p>총 준비금에서 준비금 차감액 {fmt(summary.reservedTotal)}원을 빼면 추가 확보할 금액은 <strong>{fmt(summary.salaryReserveTotal)}원</strong>이에요.</p>
            </CalculationDetails>
            <CalculationDetails id="closing-deduction-details" label="준비금 차감액" total={summary.reservedTotal}
              open={openCalculations.deduction}
              rows={[[ '정산받은 금액 (용돈 정산 제외)', summary.settlementReserve ], [ '내 용돈 신용카드 사용분', summary.ownerAllowanceReserve ]]}>
              <p>입력 내역으로 계산한 금액이에요. 결제계좌 잔액은 따로 확인해 주세요.</p>
            </CalculationDetails>

            <div className="closing-prep-list">
              {reserveBreakdown.map((item) => (
                <div className={`payment-ready-row${item.isSavings ? ' savings-prep' : ''}`} key={item.name}>
                  <span>{item.name}</span>
                  <b>{fmt(item.amount)}원</b>
                </div>
              ))}
            </div>
            <div className="payment-ready-note">카드·가계 정산과 {nextMonthLabel} 현금 준비를 사용처별로 합산했어요.</div>
          </section>
          <p className="monthly-summary-note closing-help">아래에서 이번 달 수입·지출·정산과 결제수단별 금액을 맞춰볼 수 있어요.</p>
        </>
      ) : (
        <section className="payment-ready closing-overview" aria-label="월 마감 안내">
          <div className="payment-ready-eyebrow">{Number(vKey.slice(5, 7))}월 월 마감</div>
          <div className="closing-member-title">내가 결제한 가계 사용분</div>
          <div className="payment-ready-amount">{fmt(summary.spouseUsage)}원</div>
          <div className="payment-ready-note">대표 계정에서는 이 금액을 배우자 정산으로 확인해요. 아래 결제수단에서 내 카드사별 내역을 볼 수 있어요.</div>
        </section>
      )}
      <AnalysisScreen ledgerOnly />
    </div>
  )
}
