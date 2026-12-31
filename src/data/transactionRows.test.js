import { expect, it, vi } from 'vitest'
const { from } = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('./supabaseClient.js', () => ({ sb: { from } }))
import { loadTransactionRows } from './transactionRows.js'

it('서버 제한보다 많은 같은 날짜 거래도 마지막까지 읽는다', async () => {
  const rows = Array.from({ length: 1001 }, (_, id) => ({ id, date: '2026-12-31' }))
  const query = {
    select: () => query, order: vi.fn(() => query),
    range: (start, end) => ({ data: rows.slice(start, Math.min(start + 300, end + 1)), count: rows.length }),
  }
  from.mockReturnValue(query)
  expect((await loadTransactionRows()).data).toEqual(rows)
  expect(query.order.mock.calls.slice(0, 2)).toEqual([['date'], ['id']])
})

it('다음 페이지가 실패하면 일부 내역으로 교체하지 않는다', async () => {
  const query = { select: () => query, order: () => query,
    range: start => start ? { error: 'offline' } : { data: [{ id: 1 }], count: 2 } }
  from.mockReturnValue(query)
  expect(await loadTransactionRows()).toEqual({ error: 'offline' })
})
