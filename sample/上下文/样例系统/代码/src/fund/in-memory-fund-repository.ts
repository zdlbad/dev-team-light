// 内存仓储 基金：原型阶段用
export class InMemoryFundRepository implements FundRepository {
  private rows = new Map<string, Fund>()
  async findByMyAgedCareId(id: string) { return this.rows.get(id) }
  async save(fund: Fund) { this.rows.set(fund.myAgedCareId, fund) }
}
