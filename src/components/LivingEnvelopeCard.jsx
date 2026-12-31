import { useState } from 'react'
import { useAppStore } from '../store/useAppStore.js'
import { fmt, budgetAmountForMonth } from '../lib/calc.js'
import { statusColor } from '../lib/theme.js'
import { settlementsForCategory } from '../lib/calc.js'
import AmountEditDialog from './AmountEditDialog.jsx'

export default function LivingEnvelopeCard({ cat, catTx, vKey }) {
  const livingBudgetChanges = useAppStore((s) => s.livingBudgetChanges)
  const transactions = useAppStore((s) => s.transactions)
  const upsertLivingBudgetRate = useAppStore((s) => s.upsertLivingBudgetRate)
  const [expanded, setExpanded] = useState(false)
  const [editingBudget, setEditingBudget] = useState(false)

  const spent = catTx.reduce((s, t) => s + t.amount, 0)
  // 정산: 원거래 금액(spent)은 절대 안 바꾸고, "실질 지출 = 실사용 - 정산액"만 예산 계산에 반영한다
  const settled = settlementsForCategory(transactions, cat.id, vKey)
  const effectiveSpent = spent - settled
  const budgetEnabled = cat.budgetEnabled !== false
  const budget = budgetAmountForMonth(livingBudgetChanges, cat, vKey)
  const pct = budget ? (effectiveSpent / budget) * 100 : 0
  const overBudget = budgetEnabled && effectiveSpent > budget
  const barPct = overBudget ? 100 : Math.min(100, Math.max(0, pct))
  const color = statusColor(overBudget ? 101 : pct)
  const remainCat = budget - effectiveSpent

  const subTotals = {}
  catTx.forEach((t) => {
    const key = t.subcat && t.subcat.trim() ? t.subcat.trim() : '기타'
    subTotals[key] = (subTotals[key] || 0) + t.amount
  })
  const subEntries = Object.entries(subTotals).sort((a, b) => b[1] - a[1])

  function handleEditBudget(e) {
    e.stopPropagation()
    setEditingBudget(true)
  }

  return (
    <div className={`envelope${expanded ? ' expanded' : ''}${overBudget ? ' is-over-budget' : ''}`} onClick={() => setExpanded((v) => !v)}>
      <div className="env-top">
        <div className="env-name">
          <span className="env-icon" style={{ background: cat.color }} />
          {cat.name}
          <span className="env-caret">▾</span>
        </div>
        <div className="env-pct" style={{ color, background: color + '1A' }}>
          {budgetEnabled ? overBudget ? '예산 초과' : `${Math.round(pct)}%` : '예산 없음'}
        </div>
      </div>
      <div className="env-numbers">
        <span className="env-spent">{fmt(effectiveSpent)}원</span>
        {budgetEnabled ? <span className="env-limit">
          / {fmt(budget)}원{' '}
          <button
            className="mr-budget-edit"
            title="이번 달부터 예산 수정"
            style={{ border: 'none', background: 'none', cursor: 'pointer', opacity: 0.55, fontSize: 12 }}
            onClick={handleEditBudget}
          >
            ✎
          </button>
        </span> : <span className="env-limit"> 이번 달 실부담</span>}
      </div>
      {(!budgetEnabled || settled > 0) && (
        <div style={{ fontSize: 11, opacity: 0.6, marginTop: 2 }}>
          실사용 {fmt(spent)}원 − 정산 {fmt(settled)}원 = 실질 {fmt(effectiveSpent)}원
        </div>
      )}
      {budgetEnabled && <><div className="env-bar">
        <div className="env-bar-fill" style={{ width: barPct + '%', background: color }} />
      </div>
      <div className="env-remain">
        {remainCat >= 0 ? (
          <>
            이번 달 <b>{fmt(remainCat)}원</b> 더 쓸 수 있어요
          </>
        ) : (
          <>
            <b style={{ color }}>{fmt(Math.abs(remainCat))}원</b> 초과했어요
          </>
        )}
      </div>
      </>}
      <div className="env-sub">
        {subEntries.length ? (
          subEntries.map(([name, amt]) => (
            <div className="env-sub-row" key={name}>
              <span>{name}</span>
              <span>{fmt(amt)}원</span>
            </div>
          ))
        ) : (
          <div className="env-sub-row">
            <span>세부 내역 없음</span>
            <span></span>
          </div>
        )}
      </div>
      {editingBudget && <AmountEditDialog title={`${vKey}부터 ${cat.name} 예산`} initialAmount={budget}
        onClose={() => setEditingBudget(false)} onSave={(value) => upsertLivingBudgetRate(cat.id, vKey, value)} />}
    </div>
  )
}
