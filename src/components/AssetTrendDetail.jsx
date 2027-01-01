import { fmt } from '../lib/calc.js'

export default function AssetTrendDetail({ month, categories, linked, candidates, busy, onLink }) {
  const categoryNames = new Map(categories.map(({ id, name }) => [id, name]))
  const transferTotal = linked.reduce((sum, transfer) => sum + transfer.amount, 0)

  function renderTransfer({ from, to, date, amount }, isLinked) {
    const fromName = categoryNames.get(from.categoryId) || '이전 자산 항목'
    const toName = categoryNames.get(to.categoryId) || '이전 자산 항목'
    return (
      <li key={`${from.id}/${to.id}`} className="asset-transfer-row">
        <div>
          <strong>{fromName} → {toName}</strong>
          <small><time dateTime={date}>{Number(date.slice(5, 7))}/{Number(date.slice(8))}</time> · {fmt(amount)}원</small>
        </div>
        <button type="button" disabled={busy} onClick={() => onLink(from.id, to.id, !isLinked)}>
          {isLinked ? '연결 해제' : '이체로 묶기'}
        </button>
      </li>
    )
  }

  return (
    <div className="asset-trend-detail">
      <b>{month.month.slice(0, 4)}년 {Number(month.month.slice(5))}월</b>
      <dl>
        <div className="asset-trend-detail-net">
          <dt>자산 순증감</dt>
          <dd>{month.amount > 0 ? '+' : ''}{fmt(month.amount)}원</dd>
        </div>
        <div><dt>입금 합계</dt><dd>{fmt(month.depositAmount)}원</dd></div>
        <div><dt>출금·감액</dt><dd>{fmt(-month.withdrawalAmount)}원</dd></div>
        {month.valuationChange !== 0 && (
          <div>
            <dt>평가금액 조정</dt>
            <dd>{month.valuationChange > 0 ? '+' : ''}{fmt(month.valuationChange)}원</dd>
          </div>
        )}
        {linked.length > 0 && <div><dt>자산 간 이체</dt><dd>{fmt(transferTotal)}원</dd></div>}
      </dl>
      {linked.length > 0 && <ul className="asset-transfer-list" aria-label="연결한 이체">{linked.map((transfer) => renderTransfer(transfer, true))}</ul>}
      {candidates.length > 0 && (
        <div className="asset-transfer-candidates">
          <b>이체 후보</b>
          <ul className="asset-transfer-list">{candidates.map((transfer) => renderTransfer(transfer, false))}</ul>
        </div>
      )}
    </div>
  )
}
