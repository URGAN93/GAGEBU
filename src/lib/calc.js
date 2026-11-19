// 순수 계산 헬퍼 모음 — DOM/Supabase에 의존하지 않는다.
// 원본(vanilla index.html)에서는 전역 state 객체를 직접 읽었지만, 여기서는 필요한 배열을
// 파라미터로 받는다 (React 스토어의 selector에서 그대로 넘겨주면 됨).
import { parseIncomeAllowanceNote } from './income.js'

export function todayKST() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function nowMonthKey() {
  return todayKST().slice(0, 7)
}

export const fmt = (n) => Math.round(n || 0).toLocaleString('ko-KR')

export function fmtMan(n) {
  return (n / 10000).toFixed(1) + '만'
}

export function monthKey(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
}

export function elapsedMonths(startKey, viewKey) {
  const [sy, sm] = startKey.split('-').map(Number)
  const [vy, vm] = viewKey.split('-').map(Number)
  const diff = (vy - sy) * 12 + (vm - sm) + 1
  return Math.max(0, diff)
}

export function addMonths(monthKeyStr, delta) {
  const [y, m] = monthKeyStr.split('-').map(Number)
  const total = m - 1 + delta
  const ny = y + Math.floor(total / 12)
  const nm = ((total % 12) + 12) % 12 + 1
  return `${ny}-${String(nm).padStart(2, '0')}`
}

// 할부 기본 월 금액: 마지막 회차는 반올림 오차를 몰아서 흡수해 합계가 원거래 금액과 정확히 일치하게 한다
export function installmentBaseAmount(t, idx) {
  const base = Math.round(t.amount / t.installmentCount)
  if (idx === t.installmentCount) return t.amount - base * (t.installmentCount - 1)
  return base
}

export function irregularContributions(transactions, envId, fromMonth, toMonth) {
  const records = []
  transactions.forEach((t) => {
    if (t.type !== 'irregular' || t.categoryId !== envId) return
    const subcat = t.subcat && t.subcat.trim() ? t.subcat.trim() : '기타'
    if (t.installmentCount && t.installmentCount > 1) {
      const originMonth = t.date.slice(0, 7)
      for (let idx = 1; idx <= t.installmentCount; idx++) {
        const mk = addMonths(originMonth, idx - 1)
        if (mk < fromMonth || mk > toMonth) continue
        const override = t.installmentOverrides && t.installmentOverrides[mk]
        const amount = override != null ? override : installmentBaseAmount(t, idx)
        records.push({ month: mk, amount, subcat })
      }
    } else {
      const mk = t.date.slice(0, 7)
      if (mk < fromMonth || mk > toMonth) return
      records.push({ month: mk, amount: t.amount, subcat })
    }
  })
  return records
}

export function fixedInstallmentIndex(f, viewKey) {
  if (!f.installmentCount) return null
  return elapsedMonths(f.installmentStartMonth, viewKey)
}

export function activeFixedExpenses(fixedExpenses, viewKey) {
  return fixedExpenses.filter((f) => {
    if (f.startMonth && viewKey < f.startMonth) return false
    if (f.endMonth && viewKey >= f.endMonth) return false
    if (!f.installmentCount) return true
    const idx = fixedInstallmentIndex(f, viewKey)
    return idx >= 1 && idx <= f.installmentCount
  })
}

export function isSavingsFixed(fixed) {
  return fixed?.itemType === 'savings'
}

export function isFixedActiveNow(f) {
  const vKey = nowMonthKey()
  if (f.startMonth && vKey < f.startMonth) return false
  if (f.endMonth && vKey >= f.endMonth) return false
  if (!f.installmentCount) return true
  const idx = fixedInstallmentIndex(f, vKey)
  return idx >= 1 && idx <= f.installmentCount
}

// 할부 거래를 해당 월에 보일 "가상 거래"로 펼친다. idx가 1~installmentCount 범위를 벗어나면 그 달엔 아예 안 보여야 한다
// (오늘 고친 "달력 하단 리스트가 안 지워지던" 버그와 같은 계열의 회귀를 막기 위한 경계 조건 — 아래 테스트로 고정해둔다).
export function expandMonthTx(transactions, viewKey) {
  const result = []
  transactions.forEach((t) => {
    if (t.installmentCount && t.installmentCount > 1) {
      const startKey = t.date.slice(0, 7)
      const idx = elapsedMonths(startKey, viewKey)
      if (idx < 1 || idx > t.installmentCount) return
      const override = t.installmentOverrides && t.installmentOverrides[viewKey]
      const amt = override != null ? override : installmentBaseAmount(t, idx)
      let virtualDate = t.date
      if (idx > 1) {
        const [vy, vm] = viewKey.split('-').map(Number)
        const lastDay = new Date(vy, vm, 0).getDate()
        const day = Math.min(parseInt(t.date.slice(8, 10), 10), lastDay)
        virtualDate = `${viewKey}-${String(day).padStart(2, '0')}`
      }
      result.push({ ...t, amount: amt, installmentIndex: idx, date: virtualDate })
    } else if (t.date.slice(0, 7) === viewKey) {
      result.push(t)
    }
  })
  return result
}

// "이 달부터" 변경 이력 목록에서 특정 달 시점에 유효한 가장 최근 값을 찾고, 없으면 기본값을 돌려준다.
// 생활 카테고리 예산(budgetAmountForMonth)과 누적 카테고리 충전액(monthlyAmountForMonth)이 공유하는 로직.
function latestRateChange(changes, matchKey, matchValue, yearMonth, fallback) {
  const applicable = changes
    .filter((c) => c[matchKey] === matchValue && c.effectiveMonth <= yearMonth)
    .sort((a, b) => a.effectiveMonth.localeCompare(b.effectiveMonth))
  return applicable.length ? applicable[applicable.length - 1].amount : fallback
}

// 생활 카테고리의 특정 달 예산: 그 달 시점에 유효한 가장 최근 "이 달부터" 변경분이 있으면 그 값, 없으면 cat.limit(기본값)
export function budgetAmountForMonth(livingBudgetChanges, cat, yearMonth) {
  if (cat.budgetEnabled === false) return 0
  return latestRateChange(livingBudgetChanges, 'categoryId', cat.id, yearMonth, cat.limit)
}

// 예산 없는 생활 지출과 그 정산은 예산 사용률에 섞지 않는다.
// 누적 카테고리는 정기 충전액만 고정에 반영하고 사용/정산은 개인 잔액에서 관리한다.
export function monthlyBudgetSummary({ transactions, livingCategories, irregularEnvelopes = [], livingBudgetChanges, fixedExpenses, fixedRateChanges, envelopeFixed = [] }, vKey) {
  const monthTx = expandMonthTx(transactions, vKey)
  const unbudgetedIds = new Set(livingCategories.filter((c) => c.budgetEnabled === false).map((c) => c.id))
  const sum = (predicate) => monthTx.filter(predicate).reduce((total, t) => total + t.amount, 0)
  const envelopeIds = new Set(irregularEnvelopes.map((e) => e.id))
  const isExpense = (t) => t.type === 'living'
  const unbudgetedRaw = sum((t) => t.type === 'living' && unbudgetedIds.has(t.categoryId))
  const unbudgetedSettled = sum((t) => t.type === 'settlement' && unbudgetedIds.has(t.categoryId))
  const rawSpent = sum(isExpense) - unbudgetedRaw
  const totalSettled = sum((t) => t.type === 'settlement' && !envelopeIds.has(t.categoryId)) - unbudgetedSettled
  const totalSpent = rawSpent - totalSettled
  const unbudgetedSpent = unbudgetedRaw - unbudgetedSettled
  const totalBudget = livingCategories.reduce((total, c) => total + budgetAmountForMonth(livingBudgetChanges, c, vKey), 0)
  const fixedTotal = activeFixedExpenses(fixedExpenses, vKey)
    .filter((f) => !isSavingsFixed(f))
    .reduce((total, f) => total + fixedAmountForMonth(fixedRateChanges, f, vKey), 0)
    + envelopeFixed.reduce((total, f) => total + f.amount, 0)
  return { totalSpent, totalBudget, totalSettled, rawSpent, fixedTotal, unbudgetedRaw, unbudgetedSettled, unbudgetedSpent,
    monthlyTotal: totalSpent + unbudgetedSpent + fixedTotal,
    expectedTotal: Math.max(totalBudget, totalSpent) + unbudgetedSpent + fixedTotal,
    totalPct: totalBudget ? Math.max(0, Math.min(100, totalSpent / totalBudget * 100)) : totalSpent > 0 ? 100 : 0 }
}

// 추가수입에서 개인용돈으로 바로 옮긴 금액은 실제 수입 기록에는 남겨두되,
// 가계가 함께 사용할 수 있는 수입에서는 제외한다. 기존 적립 기록도 month 기준으로 반영한다.
export function monthlyIncomeSummary({ monthTx = [], irregularEnvelopes = [], envelopeBonusCredits = [] }, vKey) {
  const incomeTx = monthTx.filter((t) => t.type === 'income')
  const grossIncome = incomeTx.reduce((sum, t) => sum + t.amount, 0)
  const sharedTransactionIds = new Set()
  const sharedAllocation = incomeTx.reduce((sum, t) => {
    const allocation = t.installmentOverrides?.incomeAllowance
    if (!allocation) return sum
    sharedTransactionIds.add(t.id)
    return sum + Math.max(0, Number(allocation.amount) || 0)
  }, 0)
  const allowanceIds = new Set(
    irregularEnvelopes
      .filter((e) => e.scope === 'personal' && e.name?.includes('용돈'))
      .map((e) => e.id),
  )
  const allowanceAllocation = envelopeBonusCredits
    .filter((b) => {
      const linkedTransactionId = parseIncomeAllowanceNote(b.note)?.transactionId
      return b.month === vKey && allowanceIds.has(b.envelopeId) && !sharedTransactionIds.has(linkedTransactionId)
    })
    .reduce((sum, b) => sum + b.amount, sharedAllocation)
  return {
    grossIncome,
    allowanceAllocation,
    householdIncome: grossIncome - allowanceAllocation,
  }
}

// 신용카드처럼 다음 달에 청구되는 결제수단만 결제계좌 준비 대상이다.
// 현재 pay_methods에는 종류 컬럼이 없으므로 이름으로 판별하되, 체크카드는 즉시 출금으로 제외한다.
export function isDeferredCardPayMethod(name) {
  return !!name && name.includes('카드') && !name.includes('체크')
}

// 이번 달을 마감하면서 준비해 둘 전체 금액을 계산한다. 이미 쌓아 둔 결제 보관금과
// 다음 월급에서 추가로 남길 돈을 분리하며, 생활 예산 한도는 실제 지출 전이므로 포함하지 않는다.
export function monthlyClosingSummary({
  monthTx,
  currentFixed = [],
  nextFixed = [],
  fixedRateChanges = [],
  nextEnvelopeFixed = [],
  irregularEnvelopes = [],
  householdMembers = [],
  myUserId,
  myPayMethods = [],
}, currentMonth) {
  const ownerId = householdMembers.find((m) => m.role === 'owner')?.userId || myUserId
  const isOwnerView = ownerId === myUserId
  const myPayMethodNames = new Set(myPayMethods.map((p) => p.name))
  const allowanceIds = new Set(
    irregularEnvelopes.filter((e) => e.scope === 'personal' && e.name?.includes('용돈')).map((e) => e.id),
  )
  const isOwnerTx = (t) => t.userId === ownerId || (!t.userId && isOwnerView)
  const ownerCardTx = monthTx.filter(
    (t) => (t.type === 'living' || t.type === 'irregular') && isDeferredCardPayMethod(t.payMethod),
  ).filter(isOwnerTx)
  const sumAmount = (items) => items.reduce((sum, item) => sum + item.amount, 0)
  const ownerAllowanceReserve = sumAmount(ownerCardTx.filter((t) => allowanceIds.has(t.categoryId)))
  const settlementReserve = sumAmount(monthTx.filter((t) => t.type === 'settlement' && !allowanceIds.has(t.categoryId)))
  const reservedTotal = settlementReserve + ownerAllowanceReserve

  const belongsToOwnerFixed = (f) => !f.payMethod || (isOwnerView ? myPayMethodNames.has(f.payMethod) : !myPayMethodNames.has(f.payMethod))
  const ownerCardFixed = currentFixed.filter((f) => !isSavingsFixed(f) && isDeferredCardPayMethod(f.payMethod) && belongsToOwnerFixed(f))
  const cardChargeTotal = sumAmount(ownerCardTx)
    + ownerCardFixed.reduce((sum, f) => sum + fixedAmountForMonth(fixedRateChanges, f, currentMonth), 0)
  const cardTopUp = Math.max(0, cardChargeTotal - reservedTotal)

  const spouseUsage = sumAmount(monthTx.filter((t) =>
    (t.type === 'living' || t.type === 'irregular') && t.payMethod && t.userId && t.userId !== ownerId))
    + currentFixed.filter((f) => !isSavingsFixed(f) && f.payMethod && !belongsToOwnerFixed(f))
      .reduce((sum, f) => sum + fixedAmountForMonth(fixedRateChanges, f, currentMonth), 0)

  const nextMonth = addMonths(currentMonth, 1)
  const nextImmediateFixed = nextFixed.filter((f) => !isSavingsFixed(f) && belongsToOwnerFixed(f) && !isDeferredCardPayMethod(f.payMethod))
    .reduce((sum, f) => sum + fixedAmountForMonth(fixedRateChanges, f, nextMonth), 0)
  const nextSavings = nextFixed.filter(isSavingsFixed)
    .reduce((sum, f) => sum + fixedAmountForMonth(fixedRateChanges, f, nextMonth), 0)
  const nextAllowanceRows = nextEnvelopeFixed.filter((f) => f.name?.includes('용돈'))
  const nextSpouseAllowance = nextAllowanceRows
    .filter((f) => f.name?.startsWith('배우자 ·'))
    .reduce((sum, f) => sum + f.amount, 0)
  const nextOwnerAllowance = nextAllowanceRows
    .filter((f) => !f.name?.startsWith('배우자 ·'))
    .reduce((sum, f) => sum + f.amount, 0)
  const nextAllowance = nextOwnerAllowance + nextSpouseAllowance
  const cardPrepTotal = cardTopUp + spouseUsage
  const nextLivingPrepTotal = nextImmediateFixed + nextAllowance + nextSavings
  const salaryReserveTotal = cardPrepTotal + nextLivingPrepTotal
  const closingPreparedTotal = reservedTotal + salaryReserveTotal

  return {
    cardChargeTotal,
    cardTopUp,
    settlementReserve,
    ownerAllowanceReserve,
    reservedTotal,
    spouseUsage,
    nextImmediateFixed,
    nextSavings,
    nextOwnerAllowance,
    nextSpouseAllowance,
    nextAllowance,
    cardPrepTotal,
    nextLivingPrepTotal,
    salaryReserveTotal,
    closingPreparedTotal,
    isOwnerView,
  }
}

// RPC는 두 계정의 월 충전 설정만 반환한다. 추가 적립은 이 경로에 들어오지 않는다.
export function envelopeFixedExpenses({ household, householdAllocations = [], irregularEnvelopes = [], envelopeRateChanges = [], myUserId }, vKey) {
  const allocations = household ? householdAllocations : irregularEnvelopes.map((e) => ({ ...e, rateChanges: envelopeRateChanges }))
  return allocations.filter((e) => !e.startMonth || e.startMonth <= vKey).map((e) => ({
    id: `envelope:${e.id}`, envelopeId: e.id,
    name: `${e.scope === 'household' ? '공동' : e.userId === myUserId || !household ? '나' : '배우자'} · ${e.name}`,
    amount: monthlyAmountForMonth(e.rateChanges || [], e, vKey),
    isEnvelopeAllocation: true,
  }))
}

// 누적 카테고리의 특정 달 충전액: 그 달 시점에 유효한 가장 최근 "이 달부터" 변경분이 있으면 그 값, 없으면 env.monthlyAmount(기본값)
export function monthlyAmountForMonth(envelopeRateChanges, env, yearMonth) {
  return latestRateChange(envelopeRateChanges, 'envelopeId', env.id, yearMonth, env.monthlyAmount)
}

// 고정지출의 특정 달 금액: 그 달 시점에 유효한 가장 최근 "이 달부터" 변경분이 있으면 그 값, 없으면 f.amount(기본값)
export function fixedAmountForMonth(fixedRateChanges, f, yearMonth) {
  return latestRateChange(fixedRateChanges, 'fixedExpenseId', f.id, yearMonth, f.amount)
}

// start_month부터 toMonth까지, 각 달마다 그 달 시점의 충전액을 적용해 누적 적립액을 합산하고,
// 그 기간에 들어온 1회성 보너스 적립(envelopeBonusCredits)도 더한다.
export function creditedForEnvelope(envelopeRateChanges, envelopeBonusCredits, env, fromMonth, toMonth) {
  let total = 0
  let m = fromMonth
  while (m <= toMonth) {
    total += monthlyAmountForMonth(envelopeRateChanges, env, m)
    m = addMonths(m, 1)
  }
  total += envelopeBonusCredits
    .filter((b) => b.envelopeId === env.id && b.month >= fromMonth && b.month <= toMonth)
    .reduce((s, b) => s + b.amount, 0)
  return total
}

// 정산(settlement): 특정 카테고리·달에 돌려받은 금액의 합. 원거래 금액은 절대 건드리지 않고,
// "실질 지출 = 실사용액 - 정산액" 계산에만 쓰인다.
export function settlementsForCategory(transactions, categoryId, yearMonth) {
  return transactions
    .filter((t) => t.type === 'settlement' && t.categoryId === categoryId && t.date.slice(0, 7) === yearMonth)
    .reduce((s, t) => s + t.amount, 0)
}

export function settlementsForCategoryRange(transactions, categoryId, fromMonth, toMonth) {
  return transactions
    .filter(
      (t) =>
        t.type === 'settlement' &&
        t.categoryId === categoryId &&
        t.date.slice(0, 7) >= fromMonth &&
        t.date.slice(0, 7) <= toMonth,
    )
    .reduce((s, t) => s + t.amount, 0)
}

// 분석 탭 내역 리스트 정렬 — date_desc가 기본값
export function sortTx(list, sort) {
  return [...list].sort((a, b) => {
    if (sort === 'date_asc') return (a.date + a.id).localeCompare(b.date + b.id)
    if (sort === 'amount_desc') return b.amount - a.amount
    if (sort === 'amount_asc') return a.amount - b.amount
    return (b.date + b.id).localeCompare(a.date + a.id)
  })
}
