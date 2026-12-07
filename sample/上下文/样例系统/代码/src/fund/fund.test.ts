describe('基金.扣', () => {
  it('守：余额不够 → 抛，余额不变', () => { const fund = opened(100); expect(() => fund.deduct('家务', 120)).toThrow(); expect(fund.accounts[0].balance).toBe(100) })
  it('扣完余额跟着减少', () => { const fund = opened(100); fund.deduct('家务', 30); expect(fund.accounts[0].balance).toBe(70) })
})
