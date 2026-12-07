// 仓储接口 基金
export interface FundRepository {
  findByMyAgedCareId(id: string): Promise<Fund | undefined>
  save(fund: Fund): Promise<void>
}
