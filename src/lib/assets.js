import { addMonths } from './calc.js'

const pensionCategoryIds = ['asset_personal_pension', 'asset_retirement_pension']
const seoulDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })

export function isPensionAssetCategory(id) {
  return pensionCategoryIds.some((prefix) => id === prefix || id.startsWith(prefix + '_'))
}

export function assetEntryDate(entry) {
  if (entry.date) return entry.date
  return entry.createdAt?.startsWith(entry.month) ? entry.createdAt.slice(0, 10) : `${entry.month}-01`
}

function entryOrder(entry) {
  if (entry.isOpeningBalance) return 0
  return entry.kind === 'valuation' ? 2 : 1
}

function compareAssetEntries(a, b) {
  return assetEntryDate(a).localeCompare(assetEntryDate(b))
    || entryOrder(a) - entryOrder(b)
    || (a.createdAt || '').localeCompare(b.createdAt || '')
    || a.id.localeCompare(b.id)
}

export function pensionValuationHistory(entries) {
  const opening = entries.find((entry) => entry.isOpeningBalance)
  const openingDate = opening && assetEntryDate(opening)
  return entries.filter((entry) => entry.isOpeningBalance
    || (entry.kind === 'valuation' && (!openingDate || assetEntryDate(entry) >= openingDate)))
    .sort(compareAssetEntries)
    .map((entry) => ({
      id: entry.id, date: assetEntryDate(entry), amount: entry.amount, isOpeningBalance: !!entry.isOpeningBalance,
    }))
}

export function pensionValuationRange(points, months) {
  const from = points[0]?.date
  const to = points.at(-1)?.date
  if (!months || !to) return { from, to, points }

  const startMonth = addMonths(to.slice(0, 7), -months)
  const [year, month] = startMonth.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const day = Math.min(Number(to.slice(8)), lastDay)
  const cutoff = `${startMonth}-${String(day).padStart(2, '0')}`
  const visibleFrom = cutoff > from ? cutoff : from
  return { from: visibleFrom, to, points: points.filter((point) => point.date >= visibleFrom) }
}

// 평가 기록에는 당시 잔액을 보관한다. 나중에 과거 입금을 추가해도 평가 잔액은 유지되고 조정액만 바뀐다.
export function assetLedger(entries) {
  const balances = new Map()
  const openingDates = new Map(entries.filter((entry) => entry.isOpeningBalance)
    .map((entry) => [entry.categoryId, assetEntryDate(entry)]))
  return [...entries].sort(compareAssetEntries).map((entry) => {
    const balance = balances.get(entry.categoryId) || 0
    const changeAmount = entry.kind === 'valuation' || entry.isOpeningBalance ? entry.amount - balance : entry.amount
    balances.set(entry.categoryId, balance + changeAmount)
    const openingDate = openingDates.get(entry.categoryId)
    const includedInTrend = !entry.isOpeningBalance && (!openingDate || assetEntryDate(entry) >= openingDate)
    return { ...entry, changeAmount, includedInTrend }
  })
}

function transferDate(entry) {
  const date = entry.date || (entry.createdAt && seoulDate.format(new Date(entry.createdAt)))
  return date?.startsWith(`${entry.month}-`) ? date : null
}

export function assetTransferGroups(entries) {
  const depositsByDateAndAmount = new Map()
  const depositsById = new Map()
  const withdrawals = []
  const claimedDeposits = new Set(entries.map(({ transferToEntryId }) => transferToEntryId).filter(Boolean))
  for (const entry of entries) {
    if (entry.isOpeningBalance || entry.kind === 'valuation' || entry.includedInTrend === false) continue
    const date = transferDate(entry)
    if (!date) continue
    if (entry.amount < 0) withdrawals.push({ entry, date })
    if (entry.amount > 0) {
      const key = `${date}/${entry.amount}`
      const deposits = depositsByDateAndAmount.get(key) || []
      deposits.push(entry)
      depositsByDateAndAmount.set(key, deposits)
      depositsById.set(entry.id, { entry, date })
    }
  }
  const linked = []
  const linkedIds = new Set()
  for (const { entry: from, date } of withdrawals) {
    const deposit = depositsById.get(from.transferToEntryId)
    if (!deposit || deposit.date !== date || deposit.entry.categoryId === from.categoryId || deposit.entry.amount !== -from.amount) continue
    linked.push({ from, to: deposit.entry, date, amount: deposit.entry.amount })
    linkedIds.add(from.id)
    linkedIds.add(deposit.entry.id)
  }
  const candidates = []
  for (const { entry: from, date } of withdrawals) {
    if (from.transferToEntryId || linkedIds.has(from.id)) continue
    for (const to of depositsByDateAndAmount.get(`${date}/${-from.amount}`) || []) {
      if (claimedDeposits.has(to.id) || to.categoryId === from.categoryId) continue
      candidates.push({ from, to, date, amount: to.amount })
    }
  }
  return { linked, candidates, linkedIds }
}

export function assetChangesByMonth(entries, currentMonth, monthCount, linkedIds = assetTransferGroups(entries).linkedIds) {
  const changes = new Map()
  for (let offset = monthCount - 1; offset >= 0; offset--) {
    const month = addMonths(currentMonth, -offset)
    changes.set(month, { month, amount: 0, depositAmount: 0, withdrawalAmount: 0, valuationChange: 0 })
  }
  for (const entry of entries) {
    const monthly = changes.get(entry.month)
    if (!monthly || entry.isOpeningBalance || entry.includedInTrend === false || linkedIds.has(entry.id)) continue
    const amount = entry.changeAmount ?? entry.amount
    monthly.amount += amount
    // 기존 예적금과 CMA 입출금은 kind 없이 금액의 부호로 기록한다.
    if (entry.kind === 'valuation') monthly.valuationChange += amount
    else if (amount > 0) monthly.depositAmount += amount
    else monthly.withdrawalAmount -= amount
  }
  return [...changes.values()]
}
