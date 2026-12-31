import { expect, it } from 'vitest'
import { assetChangesByMonth, assetLedger } from './assets.js'
import { assetEntryToRow, rowToAssetEntry } from '../data/converters.js'

it('시작 잔액 등록 월에도 이후 평가금액 변동만 추이에 더한다', () => {
  expect(assetChangesByMonth([
    { month: '2026-12', amount: 10000000, isOpeningBalance: true },
    { month: '2026-12', amount: 50000 },
    { month: '2027-01', amount: -120000 },
    { month: '2027-02', amount: 300000 },
  ], '2027-01', 3)).toEqual([
    { month: '2026-11', amount: 0 },
    { month: '2026-12', amount: 50000 },
    { month: '2027-01', amount: -120000 },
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
  expect(assetChangesByMonth(entries, '2027-01', 2)).toEqual([
    { month: '2026-12', amount: 100000 },
    { month: '2027-01', amount: 0 },
  ])
})

it('시작 잔액 이전에 추가한 기록을 현재 잔액이나 추이에 중복 반영하지 않는다', () => {
  const categoryId = 'asset_personal_pension'
  const entries = assetLedger([
    { id: 'prior', categoryId, date: '2026-11-20', month: '2026-11', amount: 300000, kind: 'deposit' },
    { id: 'open', categoryId, date: '2026-12-01', month: '2026-12', amount: 10000000, isOpeningBalance: true },
  ])
  expect(entries.reduce((sum, entry) => sum + entry.changeAmount, 0)).toBe(10000000)
  expect(assetChangesByMonth(entries, '2026-12', 2).map((entry) => entry.amount)).toEqual([0, 0])
})
