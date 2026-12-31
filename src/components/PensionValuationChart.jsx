import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../lib/calc.js'
import { pensionValuationRange } from '../lib/assets.js'

const HEIGHT = 158
const TOP = 11
const BOTTOM = 131
const LEFT = 65
const RIGHT = 13
const shortDate = (date) => date.slice(2).replaceAll('-', '.')
const PERIODS = [[3, '3개월'], [6, '6개월'], [12, '1년'], [0, '전체']]

function horizontalPositions({ points, from, to }, width) {
  const dates = points.map((point) => Date.parse(point.date))
  const start = Date.parse(from)
  const duration = Date.parse(to) - start
  return dates.map((date, idx) => {
    const progress = duration ? (date - start) / duration
      : dates.length === 1 ? 0.5 : idx / (dates.length - 1)
    return LEFT + progress * Math.max(0, width - LEFT - RIGHT)
  })
}

function drawChart(canvas, range, selectedIndex, color) {
  const width = canvas.clientWidth
  if (!width) return
  const scale = window.devicePixelRatio || 1
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(HEIGHT * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.scale(scale, scale)

  const { points, from, to } = range
  const amounts = points.map((point) => point.amount)
  const highest = Math.max(...amounts)
  const lowest = Math.min(...amounts)
  const amountUnit = highest >= 10000 ? 10000 : 1
  const padding = Math.max(amountUnit, Math.ceil((highest - lowest) * 0.14))
  const lower = Math.max(0, Math.floor((lowest - padding) / amountUnit) * amountUnit)
  const upper = Math.ceil((highest + padding) / amountUnit) * amountUnit
  const toY = (amount) => BOTTOM - (amount - lower) / (upper - lower) * (BOTTOM - TOP)
  const xs = horizontalPositions(range, width)
  const positions = points.map((point, idx) => ({ x: xs[idx], y: toY(point.amount) }))
  const ink = '#52666d'

  ctx.font = '11px Pretendard, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'right'
  ctx.fillStyle = ink
  ctx.strokeStyle = '#dfe5e1'
  ctx.lineWidth = 1
  for (const tick of [upper, (upper + lower) / 2, lower]) {
    const y = toY(tick)
    ctx.beginPath()
    ctx.moveTo(LEFT, y)
    ctx.lineTo(width - RIGHT, y)
    ctx.stroke()
    ctx.fillText(`${(tick / amountUnit).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}${amountUnit === 1 ? '원' : '만'}`, LEFT - 7, y, LEFT - 9)
  }

  if (positions.length > 1) {
    ctx.strokeStyle = color
    ctx.lineWidth = 2.3
    ctx.lineJoin = 'round'
    ctx.beginPath()
    positions.forEach(({ x, y }, idx) => { if (idx) ctx.lineTo(x, y); else ctx.moveTo(x, y) })
    ctx.stroke()
  }
  positions.forEach(({ x, y }, idx) => {
    const selected = idx === selectedIndex
    ctx.fillStyle = selected ? color : '#fff'
    ctx.strokeStyle = color
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.arc(x, y, selected ? 4.5 : 2.7, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  })

  ctx.fillStyle = ink
  ctx.textAlign = from === to ? 'center' : 'left'
  ctx.fillText(shortDate(from), ctx.textAlign === 'center' ? (LEFT + width - RIGHT) / 2 : LEFT, 146)
  if (from !== to) {
    ctx.textAlign = 'right'
    ctx.fillText(shortDate(to), width - RIGHT, 146)
  }
}

export default function PensionValuationChart({ points: allPoints, color }) {
  const canvas = useRef(null)
  const activePointer = useRef(null)
  const [months, setMonths] = useState(3)
  const [selectedId, setSelectedId] = useState(null)
  const range = useMemo(() => pensionValuationRange(allPoints, months), [allPoints, months])
  const { points } = range
  const match = points.findIndex((point) => point.id === selectedId)
  const index = match < 0 ? points.length - 1 : match
  const selected = points[index]
  const finalColor = color || '#3E7A55'

  useEffect(() => {
    if (!canvas.current || !range.points.length) return
    const element = canvas.current
    const redraw = () => drawChart(element, range, index, finalColor)
    const observer = new ResizeObserver(redraw)
    observer.observe(element)
    redraw()
    return () => observer.disconnect()
  }, [range, index, finalColor])

  function selectPoint(event) {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - left
    const xs = horizontalPositions(range, width)
    const nearest = xs.reduce((best, current, idx) => Math.abs(x - current) <= Math.abs(x - xs[best]) ? idx : best, 0)
    setSelectedId(points[nearest].id)
  }

  function startSelection(event) {
    if (!event.isPrimary || event.button !== 0) return
    activePointer.current = event.pointerId
    event.currentTarget.setPointerCapture(event.pointerId)
    selectPoint(event)
  }

  return (
    <section className="pension-valuation" aria-label="평가금액 추이">
      <div className="pension-valuation-head">
        <h3>평가금액 추이</h3>
        {allPoints.length > 1 && <div className="asset-trend-periods" role="group" aria-label="연금 그래프 조회 기간">
          {PERIODS.map(([period, label]) => (
            <button type="button" key={period} className={months === period ? 'active' : ''}
              aria-pressed={months === period} onClick={() => { setMonths(period); setSelectedId(null) }}>{label}</button>
          ))}
        </div>}
      </div>
      {selected ? (
        <>
          <div className="pension-valuation-summary">
            <div aria-live="polite">
              <time dateTime={selected.date}>{selected.date}</time>
              <strong>{fmt(selected.amount)}원</strong>
            </div>
            {points.length > 1 && <div className="pension-valuation-nav">
              <button type="button" aria-label="이전 평가 기록" disabled={index === 0} onClick={() => setSelectedId(points[index - 1].id)}>‹</button>
              <button type="button" aria-label="다음 평가 기록" disabled={index === points.length - 1} onClick={() => setSelectedId(points[index + 1].id)}>›</button>
            </div>}
          </div>
          <canvas ref={canvas} className="pension-valuation-chart" height={HEIGHT} aria-hidden="true"
            onPointerDown={startSelection}
            onPointerMove={(event) => { if (activePointer.current === event.pointerId) selectPoint(event) }}
            onLostPointerCapture={() => { activePointer.current = null }} />
          <p>{points.length > 1 ? '그래프를 좌우로 쓸어 날짜와 평가금액을 확인해요.'
            : allPoints.length > 1 ? '이 기간에는 평가 기록이 한 건 있어요.' : '다음 평가금액을 기록하면 점이 선으로 이어져요.'}</p>
        </>
      ) : <p>시작 잔액을 등록하면 그래프를 볼 수 있어요.</p>}
    </section>
  )
}
