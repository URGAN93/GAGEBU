import { addMonths } from './calc.js'

const pensionCategoryIds = ['asset_personal_pension', 'asset_retirement_pension']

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

// 평가 기록에는 당시 잔액을 보관한다. 나중에 과거 입금을 추가해도 평가 잔액은 유지되고 조정액만 바뀐다.
export function assetLedger(entries) {
  const balances = new Map()
  const openingDates = new Map(entries.filter((entry) => entry.isOpeningBalance)
    .map((entry) => [entry.categoryId, assetEntryDate(entry)]))
  return [...entries].sort((a, b) =>
    assetEntryDate(a).localeCompare(assetEntryDate(b))
    || entryOrder(a) - entryOrder(b)
    || (a.createdAt || '').localeCompare(b.createdAt || '')
    || a.id.localeCompare(b.id)
  ).map((entry) => {
    const balance = balances.get(entry.categoryId) || 0
    const changeAmount = entry.kind === 'valuation' || entry.isOpeningBalance ? entry.amount - balance : entry.amount
    balances.set(entry.categoryId, balance + changeAmount)
    const openingDate = openingDates.get(entry.categoryId)
    const includedInTrend = !entry.isOpeningBalance && (!openingDate || assetEntryDate(entry) >= openingDate)
    return { ...entry, changeAmount, includedInTrend }
  })
}

export function assetChangesByMonth(entries, currentMonth, monthCount) {
  const changes = new Map()
  for (let offset = monthCount - 1; offset >= 0; offset--) {
    changes.set(addMonths(currentMonth, -offset), 0)
  }
  for (const entry of entries) {
    if (!entry.isOpeningBalance && entry.includedInTrend !== false && changes.has(entry.month)) {
      changes.set(entry.month, changes.get(entry.month) + (entry.changeAmount ?? entry.amount))
    }
  }
  return Array.from(changes, ([month, amount]) => ({ month, amount }))
}
