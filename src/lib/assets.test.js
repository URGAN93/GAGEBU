import { expect, it } from 'vitest'
import { assetChangesByMonth, assetLedger, pensionValuationHistory, pensionValuationRange } from './assets.js'
import { assetEntryToRow, rowToAssetEntry } from '../data/converters.js'

it('시작 잔액 등록 월에도 이후 평가금액 변동만 추이에 더한다', () => {
  expect(assetChangesByMonth([
    { month: '2026-12', amount: 10000000, isOpeningBalance: true },
    { month: '2026-12', amount: 50000 },
    { month: '2027-01', amount: -120000 },
    { month: '2027-02', amount: 300000 },
  ], '2027-01', 3)).toMatchObject([
    { month: '2026-11', amount: 0, depositAmount: 0 },
    { month: '2026-12', amount: 50000, depositAmount: 50000 },
    { month: '2027-01', amount: -120000, depositAmount: 0, withdrawalAmount: 120000, valuationChange: 0 },
  ])
})

it('시작 잔액을 저장하고 기존 자산 기록은 일반 변동으로 읽는다', () => {
  const entry = { id: 'balance', categoryId: 'asset_personal_pension', amount: 10000000, month: '2026-12', isOpeningBalance: true }
  const row = assetEntryToRow(entry, { id: 'home' })
  expect(row).toMatchObject({ amount: 10000000, is_opening_balance: true, household_id: 'home' })
  expect(rowToAssetEntry(row)).toMatchObject({ amount: 10000000, isOpeningBalance: true })
  expect(rowToAssetEntry({ amount: 10000000 }).isOpeningBalance).toBe(false)
})

it('1월에 추가한 12월 입금을 먼저 반영하고 같은 달 평가금액은 그대로 유지한다', () => {
  const categoryId = 'asset_personal_pension'
  const entries = assetLedger([
    { id: 'closing', categoryId, date: '2026-12-31', month: '2026-12', amount: 10100000, kind: 'valuation', createdAt: '2027-01-01' },
    { id: 'deposit', categoryId, date: '2026-12-31', month: '2026-12', amount: 300000, kind: 'deposit', createdAt: '2027-01-02' },
    { id: 'open', categoryId, date: '2026-12-01', month: '2026-12', amount: 10000000, isOpeningBalance: true },
  ])
  expect(entries.map((entry) => [entry.id, entry.changeAmount])).toEqual([
    ['open', 10000000], ['deposit', 300000], ['closing', -200000],
  ])
  expect(entries.reduce((sum, entry) => sum + entry.changeAmount, 0)).toBe(10100000)
  expect(assetChangesByMonth(entries, '2027-01', 2)).toMatchObject([
    { month: '2026-12', amount: 100000, depositAmount: 300000, withdrawalAmount: 0, valuationChange: -200000 },
    { month: '2027-01', amount: 0, depositAmount: 0 },
  ])
})

it('시작 잔액 이전에 추가한 기록을 현재 잔액이나 추이에 중복 반영하지 않는다', () => {
  const categoryId = 'asset_personal_pension'
  const entries = assetLedger([
    { id: 'prior', categoryId, date: '2026-11-20', month: '2026-11', amount: 300000, kind: 'deposit' },
    { id: 'open', categoryId, date: '2026-12-01', month: '2026-12', amount: 10000000, isOpeningBalance: true },
  ])
  expect(entries.reduce((sum, entry) => sum + entry.changeAmount, 0)).toBe(10000000)
  expect(assetChangesByMonth(entries, '2026-12', 2)).toMatchObject([
    { month: '2026-11', amount: 0, depositAmount: 0 },
    { month: '2026-12', amount: 0, depositAmount: 0 },
  ])
})

it('연금 그래프는 시작 잔액과 실제 평가금액을 날짜순으로 표시하며 납입만 한 날은 제외한다', () => {
  const entries = [
    { id: 'late-deposit', date: '2027-01-05', amount: 300000, kind: 'deposit' },
    { id: 'close', date: '2026-12-31', amount: 10100000, kind: 'valuation', changeAmount: -200000 },
    { id: 'deposit', date: '2026-12-19', amount: 300000, kind: 'deposit' },
    { id: 'open', date: '2026-12-01', amount: 10000000, isOpeningBalance: true },
    { id: 'old-value', date: '2026-11-30', amount: 9700000, kind: 'valuation' },
  ]
  expect(pensionValuationHistory(entries)).toEqual([
    { id: 'open', date: '2026-12-01', amount: 10000000, isOpeningBalance: true },
    { id: 'close', date: '2026-12-31', amount: 10100000, isOpeningBalance: false },
  ])
})

it('최근 평가일부터 3개월을 계산하고 짧은 달은 말일에 맞춘다', () => {
  const points = [
    { date: '2027-01-30' },
    { date: '2027-02-28' },
    { date: '2027-03-05' },
    { date: '2027-05-31' },
  ]
  expect(pensionValuationRange(points, 3)).toEqual({
    from: '2027-02-28', to: '2027-05-31', points: points.slice(1),
  })
  expect(pensionValuationRange(points, 0)).toEqual({
    from: '2027-01-30', to: '2027-05-31', points,
  })
})

it('선택한 12월 입금일을 CMA 내역과 자산 변화에 반영한다', () => {
  const input = { id: 'cash-1', categoryId: 'asset_cma', amount: 400000, date: '2026-12-31', month: '2026-12' }
  const saved = rowToAssetEntry(assetEntryToRow(input, { id: 'home' }))
  expect(saved).toMatchObject({ date: '2026-12-31', month: '2026-12' })
  expect(assetChangesByMonth(assetLedger([saved]), '2027-01', 2)).toMatchObject([
    { month: '2026-12', amount: 400000, depositAmount: 400000 },
    { month: '2027-01', amount: 0, depositAmount: 0 },
  ])
})

it('1년 추이에서도 평가이익과 출금을 입금 합계에 포함하지 않는다', () => {
  const summary = assetChangesByMonth([
    { month: '2026-06', kind: 'deposit', amount: 100000 },
    { month: '2026-06', amount: 80000 },
    { month: '2026-06', amount: -40000 },
    { month: '2026-06', kind: 'valuation', amount: 950000, changeAmount: 25000 },
  ], '2027-01', 12)
  expect(summary).toHaveLength(12)
  expect(summary[0].month).toBe('2026-02')
  expect(summary.find(({ month }) => month === '2026-06')).toEqual({
    month: '2026-06', amount: 165000, depositAmount: 180000, withdrawalAmount: 40000, valuationChange: 25000,
  })
})
