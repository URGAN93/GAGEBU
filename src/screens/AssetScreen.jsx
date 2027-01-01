import { useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '../store/useAppStore.js'
import { fmt, nowMonthKey } from '../lib/calc.js'
import { assetChangesByMonth, assetEntryDate, assetLedger, isPensionAssetCategory, pensionValuationHistory } from '../lib/assets.js'
import PinPad from '../components/PinPad.jsx'
import AssetEntrySheet from '../components/AssetEntrySheet.jsx'
import PensionValuationChart from '../components/PensionValuationChart.jsx'
import { SettingsButton } from '../components/Header.jsx'

const ASSET_PIN = '0618'
const TREND_PERIODS = [
  { months: 3, label: '3개월' },
  { months: 6, label: '6개월' },
  { months: 12, label: '1년' },
]

export default function AssetScreen() {
  const assetCategories = useAppStore((s) => s.assetCategories)
  const assetEntries = useAppStore((s) => s.assetEntries)
  const deleteAssetEntry = useAppStore((s) => s.deleteAssetEntry)
  const showToast = useAppStore((s) => s.showToast)
  const activeCol = useAppStore((s) => s.activeCol)
  const [selectedCategoryId, setSelectedCategoryId] = useState(null)
  const [unlocked, setUnlocked] = useState(false)
  const [pinOpen, setPinOpen] = useState(false)
  const [entryCategoryId, setEntryCategoryId] = useState(null)
  const [trendMonths, setTrendMonths] = useState(3)
  const [selectedTrendMonth, setSelectedTrendMonth] = useState(null)
  const [dragOffset, setDragOffset] = useState(0)
  const detailDrag = useRef(null)
  const suppressHandleClick = useRef(false)

  function closeAssetDetail() {
    detailDrag.current = null
    setDragOffset(0)
    setSelectedCategoryId(null)
  }

  function startDetailDrag(event) {
    if (!event.isPrimary || event.button !== 0) return
    detailDrag.current = { pointerId: event.pointerId, startY: event.clientY }
    suppressHandleClick.current = false
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveDetailDrag(event) {
    const drag = detailDrag.current
    if (drag?.pointerId !== event.pointerId) return
    const delta = event.clientY - drag.startY
    if (Math.abs(delta) >= 8) suppressHandleClick.current = true
    setDragOffset(Math.max(0, delta))
  }

  function endDetailDrag(event) {
    const drag = detailDrag.current
    if (drag?.pointerId !== event.pointerId) return
    detailDrag.current = null
    const delta = event.clientY - drag.startY
    if (event.type === 'pointerup' && delta >= 64) closeAssetDetail()
    else setDragOffset(0)
  }

  // 이 탭은 항상 마운트된 채로 CSS로만 숨겨지므로, 다른 탭으로 나가는 순간 다시 잠가서
  // 다음에 자산 탭에 돌아왔을 때 매번 PIN을 다시 물어보게 한다.
  useEffect(() => {
    if (activeCol !== 'asset') {
      setUnlocked(false)
      setPinOpen(false)
    }
  }, [activeCol])

  const ledger = useMemo(() => assetLedger(assetEntries), [assetEntries])
  const totalsByCategory = useMemo(() => {
    const map = {}
    ledger.forEach((e) => {
      map[e.categoryId] = (map[e.categoryId] || 0) + e.changeAmount
    })
    return map
  }, [ledger])

  const totalAssets = useMemo(() => Object.values(totalsByCategory).reduce((s, v) => s + v, 0), [totalsByCategory])
  const selectedCategory = assetCategories.find((cat) => cat.id === selectedCategoryId) || null
  const selectedEntries = selectedCategory ? ledger.filter((entry) => entry.categoryId === selectedCategory.id).reverse() : []
  const selectedIsPension = selectedCategory && isPensionAssetCategory(selectedCategory.id)
  const openingEntry = selectedEntries.find((entry) => entry.isOpeningBalance)
  const needsOpeningBalance = selectedIsPension && !openingEntry

  const nowKey = nowMonthKey()
  const monthlyDelta = useMemo(() => assetChangesByMonth(ledger, nowKey, trendMonths),
    [ledger, nowKey, trendMonths])
  const selectedTrend = monthlyDelta.find(({ month }) => month === selectedTrendMonth)

  const periodAverage = monthlyDelta.reduce((s, m) => s + m.amount, 0) / trendMonths
  const thisMonthDelta = monthlyDelta[monthlyDelta.length - 1]?.amount || 0
  const maxAbs = Math.max(1, ...monthlyDelta.map((m) => Math.abs(m.amount)))

  return (
    <div className="col-asset">
      <SettingsButton />
      <div id="assetBlurContainer" className={!unlocked ? 'hidden-state' : ''} style={{ position: 'relative' }} onClick={!unlocked ? () => setPinOpen(true) : undefined}>
      <div id="assetBlurWrap" className={`asset-overview${!unlocked ? ' blur-hidden' : ''}`} inert={!unlocked}>
        <div className="asset-total-eyebrow">총 자산</div>
        <div className="asset-total-amt">{fmt(totalAssets)}원</div>

        <div className="asset-cat-list">
          {assetCategories.map((cat) => {
            const amt = totalsByCategory[cat.id] || 0
            const pct = totalAssets > 0 ? Math.round((amt / totalAssets) * 100) : 0
            return (
              <div
                key={cat.id}
                className="asset-cat-row"
                onClick={() => setSelectedCategoryId(cat.id)}
              >
                <div className="asset-cat-top">
                  <div className="asset-cat-name">
                    <span className="env-icon" style={{ background: cat.color }} />
                    {cat.name}
                  </div>
                  <div className="asset-cat-pct">{pct}%</div>
                </div>
                <div className="asset-cat-amt">{fmt(amt)}원</div>
                <div className="asset-cat-bar">
                  <div className="asset-cat-bar-fill" style={{ width: pct + '%', background: cat.color }} />
                </div>
              </div>
            )
          })}
        </div>

        <div className="asset-trend">
          <div className="asset-trend-head">
            <div className="asset-trend-title">자산 변화 추이</div>
            <div className="asset-trend-periods" aria-label="자산 변화 조회 기간">
              {TREND_PERIODS.map((period) => (
                <button
                  key={period.months}
                  type="button"
                  className={trendMonths === period.months ? 'active' : ''}
                  aria-pressed={trendMonths === period.months}
                  onClick={() => setTrendMonths(period.months)}
                >
                  {period.label}
                </button>
              ))}
            </div>
          </div>
          <div className="asset-trend-stats">
            <div className="asset-trend-stat">
              최근 {trendMonths === 12 ? '1년' : `${trendMonths}개월`} 월평균
              <b style={{ color: periodAverage >= 0 ? 'var(--ok)' : 'var(--over)' }}>
                {periodAverage >= 0 ? '+' : ''}
                {fmt(periodAverage)}원
              </b>
            </div>
            <div className="asset-trend-stat">
              이번 달 변동
              <b style={{ color: thisMonthDelta >= 0 ? 'var(--ok)' : 'var(--over)' }}>
                {thisMonthDelta >= 0 ? '+' : ''}
                {fmt(thisMonthDelta)}원
              </b>
            </div>
          </div>
          <div className={`asset-chart${trendMonths === 12 ? ' asset-chart-year' : ''}`}>
            {monthlyDelta.map((m) => {
              const pct = Math.max(2, (Math.abs(m.amount) / maxAbs) * 100)
              return (
                <button key={m.month} type="button" className="asset-chart-col"
                  aria-label={`${m.month.slice(0, 4)}년 ${Number(m.month.slice(5))}월`}
                  aria-pressed={selectedTrend?.month === m.month}
                  onClick={() => setSelectedTrendMonth(m.month)}>
                  <span className="asset-chart-half asset-chart-half-top" aria-hidden="true">
                    {m.amount > 0 && <span className="asset-chart-bar" style={{ height: pct + '%', background: 'var(--ok)' }} />}
                  </span>
                  <span className="asset-chart-half asset-chart-half-bottom" aria-hidden="true">
                    {m.amount < 0 && <span className="asset-chart-bar" style={{ height: pct + '%', background: 'var(--over)' }} />}
                  </span>
                  <span className="asset-chart-label">{Number(m.month.slice(5))}월</span>
                </button>
              )
            })}
          </div>
          <div aria-live="polite">
            {selectedTrend && (
              <div className="asset-trend-detail">
                <b>{selectedTrend.month.slice(0, 4)}년 {Number(selectedTrend.month.slice(5))}월</b>
                <dl>
                  <div className="asset-trend-detail-net">
                    <dt>자산 순증감</dt>
                    <dd>{selectedTrend.amount > 0 ? '+' : ''}{fmt(selectedTrend.amount)}원</dd>
                  </div>
                  <div><dt>입금 합계 <small>(이체 포함)</small></dt><dd>{fmt(selectedTrend.depositAmount)}원</dd></div>
                  <div><dt>출금·감액</dt><dd>{fmt(-selectedTrend.withdrawalAmount)}원</dd></div>
                  {selectedTrend.valuationChange !== 0 && (
                    <div>
                      <dt>평가금액 조정</dt>
                      <dd>{selectedTrend.valuationChange > 0 ? '+' : ''}{fmt(selectedTrend.valuationChange)}원</dd>
                    </div>
                  )}
                </dl>
              </div>
            )}
          </div>
          {assetEntries.some((entry) => entry.isOpeningBalance) && (
            <p className="asset-trend-note">시작 잔액은 제외하고 월별 변동만 보여요.</p>
          )}
        </div>
      </div>
      {!unlocked && (
        <div id="assetBlurHint" onClick={() => setPinOpen(true)}>
          탭하면 PIN 입력
        </div>
      )}
      </div>
      {pinOpen && (
        <PinPad
          pin={ASSET_PIN}
          onClose={() => setPinOpen(false)}
          onSuccess={() => {
            setUnlocked(true)
            setPinOpen(false)
          }}
          onWrong={() => showToast('PIN 번호가 틀렸어요')}
        />
      )}
      {selectedCategory && (
        <div className="asset-detail-layer">
          <button className="asset-detail-backdrop" aria-label="닫기" onClick={closeAssetDetail} />
          <section className="asset-detail-sheet" role="dialog" aria-modal="true" aria-label={`${selectedCategory.name} 내역`}
            style={{ translate: dragOffset ? `0 ${dragOffset}px` : undefined }}>
            <button type="button" className="asset-detail-handle" aria-label="자산 상세 닫기"
              onPointerDown={startDetailDrag} onPointerMove={moveDetailDrag} onPointerUp={endDetailDrag} onPointerCancel={endDetailDrag}
              onClick={(event) => { if (event.detail === 0 || !suppressHandleClick.current) closeAssetDetail() }} />
            <header className="asset-detail-header">
              <span className="env-icon" style={{ background: selectedCategory.color }} />
              <div>
                <h2>{selectedCategory.name}</h2>
                <div className="asset-detail-total">{fmt(totalsByCategory[selectedCategory.id] || 0)}원</div>
              </div>
            </header>
            <div className="asset-detail-list">
              {selectedIsPension && <PensionValuationChart key={selectedCategory.id}
                points={pensionValuationHistory(selectedEntries)} color={selectedCategory.color} />}
              <div className="asset-detail-section-title">전체 내역 <span>{selectedEntries.length}건</span></div>
              {selectedEntries.length ? selectedEntries.map((entry) => {
                const amount = entry.isOpeningBalance ? entry.amount : entry.changeAmount
                return <div key={entry.id} className="asset-detail-entry">
                  <div className="asset-detail-entry-copy">
                    <time>{entry.date || (entry.createdAt ? entry.createdAt.slice(0, 10) : entry.month)}</time>
                    <span>{entry.isOpeningBalance ? '시작 잔액' : entry.kind === 'deposit' ? '입금' : entry.kind === 'valuation' ? '평가금액 조정' : entry.note || '입금(조정)'}</span>
                    {entry.date && entry.date.slice(0, 7) !== entry.month && <small>{entry.month} 자산 추이에 반영</small>}
                    {entry.kind === 'valuation' && <small>평가금액 {fmt(entry.amount)}원</small>}
                    {entry.kind && entry.note && <small>{entry.note}</small>}
                  </div>
                  <strong className={amount < 0 ? 'negative' : ''}>{amount > 0 && !entry.isOpeningBalance ? '+' : ''}{fmt(amount)}원</strong>
                  <button type="button" className="asset-entry-del" aria-label="내역 삭제" onClick={() => deleteAssetEntry(entry.id)}>✕</button>
                </div>
              }) : <div className="asset-detail-empty">
                {selectedIsPension ? '금융사 앱에 보이는 현재 평가금액을 시작 잔액으로 등록해 주세요.' : '아직 기록이 없어요. 아래 버튼으로 첫 내역을 추가해 주세요.'}
              </div>}
            </div>
            <button type="button" className="asset-detail-add" onClick={() => setEntryCategoryId(selectedCategory.id)}>
              {needsOpeningBalance ? '＋ 시작 잔액 등록' : '＋ 내용 추가'}
            </button>
          </section>
        </div>
      )}
      <AssetEntrySheet categoryId={entryCategoryId} isPension={!!selectedIsPension} isOpeningBalance={!!needsOpeningBalance}
        openingDate={openingEntry ? assetEntryDate(openingEntry) : undefined}
        onClose={() => setEntryCategoryId(null)} />
    </div>
  )
}
