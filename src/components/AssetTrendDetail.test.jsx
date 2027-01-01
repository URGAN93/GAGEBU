import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { assetChangesByMonth, assetLedger, assetTransferGroups } from '../lib/assets.js'
import AssetTrendDetail from './AssetTrendDetail.jsx'

const categories = [{ id: 'cma', name: 'CMA' }, { id: 'savings', name: '예적금' }]
const monthKey = '2026-11'
const entries = [
  { id: 'card', categoryId: 'cma', amount: -250000, createdAt: '2026-11-05T02:00:00Z' },
  { id: 'bonus', categoryId: 'cma', amount: 300000, createdAt: '2026-11-11T02:00:00Z' },
  { id: 'out', categoryId: 'cma', amount: -500000, createdAt: '2026-11-18T17:00:00Z' },
  { id: 'in', categoryId: 'savings', amount: 500000, createdAt: '2026-11-19T02:00:00Z' },
  { id: 'extra', categoryId: 'cma', amount: 500000, createdAt: '2026-11-28T02:00:00Z' },
].map((entry) => ({ ...entry, month: monthKey }))

function monthlyDetail(confirmed) {
  const ledger = assetLedger(entries.map((entry) => confirmed && entry.id === 'out'
    ? { ...entry, transferToEntryId: 'in' } : entry))
  const { linked, candidates, linkedIds } = assetTransferGroups(ledger)
  const [month] = assetChangesByMonth(ledger, monthKey, 1, linkedIds)
  return { month, linked, candidates, html: renderToStaticMarkup(
    <AssetTrendDetail month={month} linked={linked} candidates={candidates} categories={categories} />,
  ) }
}

it('같은 한국 날짜의 CMA 출금과 예적금 입금을 확인 후에만 양쪽 합계에서 뺀다', async () => {
  const preview = monthlyDetail(false)
  expect(preview.candidates).toHaveLength(1)
  expect(preview.candidates[0]).toMatchObject({ from: { id: 'out' }, to: { id: 'in' }, date: '2026-11-19' })
  expect(preview.month).toMatchObject({ amount: 550000, depositAmount: 1300000, withdrawalAmount: 750000 })
  expect(preview.html).toContain('이체로 묶기')

  const confirmed = monthlyDetail(true)
  expect(confirmed.candidates).toHaveLength(0)
  expect(confirmed.linked).toHaveLength(1)
  expect(confirmed.month).toMatchObject({ amount: 550000, depositAmount: 800000, withdrawalAmount: 250000 })
  expect(confirmed.html).toContain('<dt>자산 간 이체</dt><dd>500,000원</dd>')
  expect(confirmed.html).toContain('연결 해제')

  if (!process.env.GAGEBU_TRANSFER_PREVIEW_PATH) return
  const { readFile, writeFile } = await import('node:fs/promises')
  const css = await readFile(new URL('../index.css', import.meta.url), 'utf8')
  await writeFile(process.env.GAGEBU_TRANSFER_PREVIEW_PATH, `<!doctype html><html lang="ko"><meta charset="utf-8"><title>자산 간 이체 미리보기</title><style>
  ${css}
  body{min-height:0;padding:0;font-family:Pretendard,'Malgun Gothic',sans-serif;background:var(--paper)}
  main{width:min(860px,100%);padding:24px;margin:auto} h1{font-size:23px;margin:0 0 16px} .comparison{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
  section{background:#fbf8ef;border:1px solid var(--line);border-radius:14px;padding:14px} section h2{font-size:15px;margin:0 0 10px} .asset-trend-detail{margin:0}
  </style><body><main><h1>자산 변화 추이</h1><div class="comparison"><section><h2>이체 확인 전</h2>${preview.html}</section><section><h2>이체 확인 후</h2>${confirmed.html}</section></div></main></body></html>`)
})
