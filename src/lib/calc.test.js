import { describe, it, expect } from 'vitest'
import {
  elapsedMonths,
  addMonths,
  installmentBaseAmount,
  expandMonthTx,
  activeFixedExpenses,
  fixedInstallmentIndex,
  budgetAmountForMonth,
  monthlyAmountForMonth,
  irregularContributions,
  isDeferredCardPayMethod,
  monthlyClosingSummary,
  monthlyIncomeSummary,
} from './calc.js'

describe('elapsedMonths', () => {
  it('starts at 1 for the origin month', () => {
    expect(elapsedMonths('2026-08', '2026-08')).toBe(1)
  })
  it('counts up month by month', () => {
    expect(elapsedMonths('2026-08', '2026-10')).toBe(3)
  })
  it('is 0 (not negative) before the origin month', () => {
    expect(elapsedMonths('2026-08', '2026-07')).toBe(0)
  })
  it('handles a year rollover', () => {
    expect(elapsedMonths('2026-11', '2027-02')).toBe(4)
  })
})

describe('addMonths', () => {
  it('rolls over into the next year', () => {
    expect(addMonths('2026-11', 3)).toBe('2027-02')
  })
  it('rolls back into the previous year', () => {
    expect(addMonths('2026-02', -3)).toBe('2025-11')
  })
})

describe('monthlyIncomeSummary', () => {
  const monthTx = [
    { type: 'income', amount: 3000000 },
    { type: 'income', amount: 1000000 },
    { type: 'living', amount: 200000 },
  ]
  const irregularEnvelopes = [
    { id: 'allowance', name: '개인 용돈', scope: 'personal' },
    { id: 'events', name: '경조사', scope: 'household' },
  ]

  it('기존에 추가수입에서 개인용돈으로 넘긴 금액을 가계 수입에서 제외한다', () => {
    const result = monthlyIncomeSummary({
      monthTx,
      irregularEnvelopes,
      envelopeBonusCredits: [
        { envelopeId: 'allowance', month: '2026-09', amount: 100000 },
        { envelopeId: 'allowance', month: '2026-09', amount: 50000 },
      ],
    }, '2026-09')
    expect(result).toEqual({ grossIncome: 4000000, allowanceAllocation: 150000, householdIncome: 3850000 })
  })

  it('다른 달이나 다른 누적 카테고리의 적립은 가계 수입을 줄이지 않는다', () => {
    const result = monthlyIncomeSummary({
      monthTx,
      irregularEnvelopes,
      envelopeBonusCredits: [
        { envelopeId: 'allowance', month: '2026-08', amount: 100000 },
        { envelopeId: 'events', month: '2026-09', amount: 200000 },
      ],
    }, '2026-09')
    expect(result).toEqual({ grossIncome: 4000000, allowanceAllocation: 0, householdIncome: 4000000 })
  })

  it('공유 수입에 기록된 배우자 용돈 배정도 같은 가계 수입에 반영하고 개인 적립과 중복 계산하지 않는다', () => {
    const result = monthlyIncomeSummary({
      monthTx: [
        { id: 'wife-income', type: 'income', amount: 500000, installmentOverrides: { incomeAllowance: { amount: 100000 } } },
      ],
      irregularEnvelopes,
      envelopeBonusCredits: [
        {
          envelopeId: 'allowance',
          month: '2026-09',
          amount: 100000,
          note: JSON.stringify({ source: 'income', transactionId: 'wife-income', mode: 'percent', value: 20 }),
        },
      ],
    }, '2026-09')
    expect(result).toEqual({ grossIncome: 500000, allowanceAllocation: 100000, householdIncome: 400000 })
  })
})

describe('installmentBaseAmount', () => {
  it('absorbs the rounding remainder into the last installment', () => {
    const t = { amount: 100000, installmentCount: 3 }
    // 100000/3 = 33333.33... → round 33333, last installment takes the remainder
    expect(installmentBaseAmount(t, 1)).toBe(33333)
    expect(installmentBaseAmount(t, 2)).toBe(33333)
    expect(installmentBaseAmount(t, 3)).toBe(100000 - 33333 * 2)
    const sum = installmentBaseAmount(t, 1) + installmentBaseAmount(t, 2) + installmentBaseAmount(t, 3)
    expect(sum).toBe(t.amount)
  })
})

describe('expandMonthTx — 오늘 고친 버그(할부 만료 후에도 남아있던 것)의 회귀 테스트', () => {
  const tx = {
    id: 't1',
    type: 'irregular',
    amount: 197000,
    date: '2026-08-13',
    installmentCount: 3,
  }

  it('appears in the origin month with the first installment amount', () => {
    const result = expandMonthTx([tx], '2026-08')
    expect(result).toHaveLength(1)
    expect(result[0].installmentIndex).toBe(1)
    expect(result[0].date).toBe('2026-08-13')
  })

  it('appears in the last installment month (idx === installmentCount)', () => {
    const result = expandMonthTx([tx], '2026-10')
    expect(result).toHaveLength(1)
    expect(result[0].installmentIndex).toBe(3)
  })

  it('does NOT appear in the month after the installment ends (idx > installmentCount)', () => {
    const result = expandMonthTx([tx], '2026-11')
    expect(result).toHaveLength(0)
  })

  it('does NOT appear before the origin month (idx < 1)', () => {
    const result = expandMonthTx([tx], '2026-07')
    expect(result).toHaveLength(0)
  })

  it('re-projects the virtual date onto the target month, clamped to that month’s last day', () => {
    // 1월 31일 시작 3개월 할부 → 2월엔 30일이 없으니(2026은 평년) 28일로 클램프
    const jan31 = { id: 't2', type: 'living', amount: 90000, date: '2026-01-31', installmentCount: 3 }
    const result = expandMonthTx([jan31], '2026-02')
    expect(result[0].date).toBe('2026-02-28')
  })

  it('leaves a non-installment transaction only in its own month', () => {
    const single = { id: 't3', type: 'living', amount: 5000, date: '2026-08-05', installmentCount: null }
    expect(expandMonthTx([single], '2026-08')).toHaveLength(1)
    expect(expandMonthTx([single], '2026-09')).toHaveLength(0)
  })
})

describe('activeFixedExpenses / fixedInstallmentIndex', () => {
  it('excludes a fixed expense once its endMonth is reached', () => {
    const f = { id: 'f1', name: '구독', amount: 10000, endMonth: '2026-12' }
    expect(activeFixedExpenses([f], '2026-11')).toHaveLength(1)
    expect(activeFixedExpenses([f], '2026-12')).toHaveLength(0)
  })

  it('excludes a fixed expense from months before its startMonth', () => {
    const f = { id: 'f3', name: '통신비', amount: 89990, startMonth: '2026-09' }
    expect(activeFixedExpenses([f], '2026-08')).toHaveLength(0)
    expect(activeFixedExpenses([f], '2026-09')).toHaveLength(1)
  })

  it('has no startMonth restriction for legacy rows (backward compatible)', () => {
    const f = { id: 'f4', name: '구독', amount: 10000 }
    expect(activeFixedExpenses([f], '2020-01')).toHaveLength(1)
  })

  it('respects installment boundaries the same way expandMonthTx does', () => {
    const f = { id: 'f2', name: '가전 할부', amount: 20000, installmentCount: 6, installmentStartMonth: '2026-06' }
    expect(fixedInstallmentIndex(f, '2026-06')).toBe(1)
    expect(fixedInstallmentIndex(f, '2026-11')).toBe(6)
    expect(activeFixedExpenses([f], '2026-11')).toHaveLength(1)
    expect(activeFixedExpenses([f], '2026-12')).toHaveLength(0)
  })
})

describe('budgetAmountForMonth', () => {
  const cat = { id: 'food', limit: 600000 }
  it('uses the base amount before any effective-month change', () => {
    expect(budgetAmountForMonth([], cat, '2026-08')).toBe(600000)
  })
  it('applies the latest change effective at or before the target month, and does not affect earlier months', () => {
    const changes = [
      { categoryId: 'food', effectiveMonth: '2026-09', amount: 700000 },
      { categoryId: 'food', effectiveMonth: '2026-11', amount: 650000 },
    ]
    expect(budgetAmountForMonth(changes, cat, '2026-08')).toBe(600000)
    expect(budgetAmountForMonth(changes, cat, '2026-09')).toBe(700000)
    expect(budgetAmountForMonth(changes, cat, '2026-10')).toBe(700000)
    expect(budgetAmountForMonth(changes, cat, '2026-11')).toBe(650000)
  })
})

describe('monthlyAmountForMonth', () => {
  const env = { id: 'allowance', monthlyAmount: 500000 }
  it('uses the base rate before any effective-month change', () => {
    expect(monthlyAmountForMonth([], env, '2026-08')).toBe(500000)
  })
  it('applies the latest change effective at or before the target month, and does not affect earlier months', () => {
    const changes = [
      { envelopeId: 'allowance', effectiveMonth: '2026-09', amount: 600000 },
      { envelopeId: 'allowance', effectiveMonth: '2026-11', amount: 550000 },
    ]
    expect(monthlyAmountForMonth(changes, env, '2026-08')).toBe(500000)
    expect(monthlyAmountForMonth(changes, env, '2026-09')).toBe(600000)
    expect(monthlyAmountForMonth(changes, env, '2026-10')).toBe(600000)
    expect(monthlyAmountForMonth(changes, env, '2026-11')).toBe(550000)
  })
})

describe('irregularContributions', () => {
  it('buckets an installment transaction into each covered month within the range', () => {
    const tx = [{ id: 't1', type: 'irregular', categoryId: 'allowance', amount: 90000, date: '2026-08-13', installmentCount: 3, subcat: '선물' }]
    const records = irregularContributions(tx, 'allowance', '2026-01', '2026-12')
    expect(records.map((r) => r.month)).toEqual(['2026-08', '2026-09', '2026-10'])
  })
  it('ignores transactions outside the requested range', () => {
    const tx = [{ id: 't1', type: 'irregular', categoryId: 'allowance', amount: 5000, date: '2026-01-05', subcat: '기타' }]
    expect(irregularContributions(tx, 'allowance', '2026-08', '2026-12')).toHaveLength(0)
  })
})

describe('monthlyClosingSummary', () => {
  it('현금과 체크카드는 다음 달 카드 청구액에서 제외한다', () => {
    expect(isDeferredCardPayMethod('현대카드')).toBe(true)
    expect(isDeferredCardPayMethod('현금')).toBe(false)
    expect(isDeferredCardPayMethod('신한 체크카드')).toBe(false)
  })

  it('정산금과 owner 용돈 카드 사용분만 owner 결제 보관금으로 계산한다', () => {
    const result = monthlyClosingSummary({
      monthTx: [
        { type: 'living', amount: 300000, payMethod: '현대카드', userId: 'owner', categoryId: 'food' },
        { type: 'irregular', amount: 80000, payMethod: '신한카드', userId: 'owner', categoryId: 'allowance' },
        { type: 'living', amount: 200000, payMethod: '국민카드', userId: 'member', categoryId: 'medical' },
        { type: 'living', amount: 50000, payMethod: '현금', userId: 'owner', categoryId: 'food' },
        { type: 'settlement', amount: 150000, userId: 'member', categoryId: 'medical' },
      ],
      irregularEnvelopes: [{ id: 'allowance', name: '개인 용돈', scope: 'personal' }],
      householdMembers: [{ userId: 'owner', role: 'owner' }, { userId: 'member', role: 'member' }],
      myUserId: 'owner',
      myPayMethods: [{ name: '현대카드' }, { name: '신한카드' }, { name: '현금' }],
      currentFixed: [{ id: 'phone', amount: 70000, payMethod: '현대카드' }],
      nextFixed: [{ id: 'rent', amount: 400000, payMethod: '현금' }],
      nextEnvelopeFixed: [
        { name: '나 · 개인 용돈', amount: 300000 },
        { name: '배우자 · 개인 용돈', amount: 250000 },
        // 더 이상 마감 준비금에 포함하지 않는다.
        { name: '공동 · 경조사', amount: 200000 },
      ],
    }, '2026-09')

    expect(result).toMatchObject({
      cardChargeTotal: 450000,
      cardTopUp: 220000,
      settlementReserve: 150000,
      ownerAllowanceReserve: 80000,
      reservedTotal: 230000,
      spouseUsage: 200000,
      nextImmediateFixed: 400000,
      nextOwnerAllowance: 300000,
      nextSpouseAllowance: 250000,
      nextAllowance: 550000,
      cardPrepTotal: 420000,
      nextLivingPrepTotal: 950000,
      salaryReserveTotal: 1370000,
      closingPreparedTotal: 1600000,
      isOwnerView: true,
    })
  })

  it('정기 저축은 소비 지출이 아니라 다음 월급 준비금에만 포함한다', () => {
    const result = monthlyClosingSummary({
      monthTx: [],
      householdMembers: [{ userId: 'owner', role: 'owner' }],
      myUserId: 'owner',
      myPayMethods: [{ name: '현금' }, { name: '계좌이체' }],
      nextFixed: [
        { id: 'rent', amount: 400000, payMethod: '현금', itemType: 'expense' },
        { id: 'saving', amount: 500000, payMethod: '계좌이체', itemType: 'savings' },
      ],
    }, '2026-11')

    expect(result).toMatchObject({
      nextImmediateFixed: 400000,
      nextSavings: 500000,
      nextLivingPrepTotal: 900000,
      salaryReserveTotal: 900000,
    })
  })

  it('member 화면에서는 owner의 비공개 용돈 사용분을 추정하지 않는다', () => {
    const result = monthlyClosingSummary({
      monthTx: [
        { type: 'living', amount: 200000, payMethod: '국민카드', userId: 'member', categoryId: 'medical' },
        { type: 'irregular', amount: 50000, payMethod: '국민카드', userId: 'member', categoryId: 'member-allowance' },
      ],
      irregularEnvelopes: [{ id: 'member-allowance', name: '개인 용돈', scope: 'personal' }],
      householdMembers: [{ userId: 'owner', role: 'owner' }, { userId: 'member', role: 'member' }],
      myUserId: 'member',
      myPayMethods: [{ name: '국민카드' }],
    }, '2026-09')

    expect(result.ownerAllowanceReserve).toBe(0)
    expect(result.isOwnerView).toBe(false)
  })

  it('용돈 정산은 용돈 잔액으로 돌아가므로 결제 보관금에서 제외한다', () => {
    const result = monthlyClosingSummary({
      monthTx: [
        { type: 'irregular', amount: 100000, payMethod: '현대카드', userId: 'owner', categoryId: 'allowance' },
        { type: 'settlement', amount: 50000, userId: 'owner', categoryId: 'allowance' },
      ],
      irregularEnvelopes: [{ id: 'allowance', name: '개인 용돈', scope: 'personal' }],
      householdMembers: [{ userId: 'owner', role: 'owner' }],
      myUserId: 'owner',
    }, '2026-09')
    expect(result.ownerAllowanceReserve).toBe(100000)
    expect(result.settlementReserve).toBe(0)
    expect(result.reservedTotal).toBe(100000)
  })

})
