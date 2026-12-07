// 仓储接口 参与者档案
export interface ParticipantFileRepository {
  findByMyAgedCareId(id: string): Promise<ParticipantFile | undefined>
  save(file: ParticipantFile): Promise<void>
}
