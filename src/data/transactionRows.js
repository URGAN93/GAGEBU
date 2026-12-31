import { sb } from './supabaseClient.js'

// 첫 조회와 자동 갱신 모두 서버의 한 페이지 제한과 무관하게 전체 거래를 읽는다.
export async function loadTransactionRows() {
  const rows = []
  let total
  do {
    const { data, count, error } = await sb.from('transactions')
      .select('*', { count: 'exact' }).order('date').order('id')
      .range(rows.length, rows.length + 999)
    if (error) return { error }
    total ??= count ?? data.length
    if (count != null && count !== total || !data.length && rows.length < total) {
      return { error: new Error('조회 중 거래 수가 변경됐어요') }
    }
    rows.push(...data)
  } while (rows.length < total)
  if (new Set(rows.map(row => row.id)).size !== rows.length) {
    return { error: new Error('조회 중 거래 순서가 변경됐어요') }
  }
  return { data: rows, error: null }
}
