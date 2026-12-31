import { beforeEach, expect, it, vi } from 'vitest'

const { from, upsert, updateIncome, matchIncome } = vi.hoisted(() => ({
  from: vi.fn(),
  upsert: vi.fn(),
  updateIncome: vi.fn(),
  matchIncome: vi.fn(),
}))
vi.mock('../data/supabaseClient.js', () => ({ sb: { from }, PALETTE: [] }))
import { useAppStore } from './useAppStore.js'

beforeEach(() => {
  vi.resetAllMocks()
  from.mockImplementation((table) => table === 'income_categories'
    ? { update: updateIncome }
    : { upsert: (rows) => upsert(table, rows) })
  upsert.mockResolvedValue({ error: null })
  updateIncome.mockReturnValue({ eq: matchIncome })
  matchIncome.mockResolvedValue({ error: null })
  useAppStore.setState({
    authStatus: 'loading',
    household: { id: 'home' },
    livingCategories: [],
    irregularEnvelopes: [],
    fixedExpenses: [{ id: 'pension', name: '개인연금', amount: 0, itemType: 'expense' }],
    payMethods: [],
    incomeCategories: [{ id: 'salary', name: '월급', subcats: [] }],
    showToast: vi.fn(),
  })
})

it('저축 설정을 저장할 때 변경하지 않은 수입 카테고리를 건드리지 않는다', async () => {
  const drafts = { living: {}, irregular: {}, fixed: { pension: { itemType: 'savings' } }, pay: {}, income: {} }
  expect(await useAppStore.getState().saveSettings(drafts)).toEqual({ ok: true })
  expect(upsert).toHaveBeenCalledWith('fixed_expenses', [
    expect.objectContaining({ id: 'pension', item_type: 'savings' }),
  ])
  expect(from).not.toHaveBeenCalledWith('income_categories')
})

it('수입 카테고리를 편집하면 기존 행의 이름과 소분류만 수정한다', async () => {
  const drafts = { living: {}, irregular: {}, fixed: {}, pay: {}, income: { salary: { name: '급여' } } }
  expect(await useAppStore.getState().saveSettings(drafts)).toEqual({ ok: true })
  expect(updateIncome).toHaveBeenCalledWith({ name: '급여', subcats: [] })
  expect(matchIncome).toHaveBeenCalledWith('id', 'salary')
})
