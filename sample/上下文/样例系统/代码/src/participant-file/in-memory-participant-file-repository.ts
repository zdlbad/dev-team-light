// 内存仓储 参与者档案：原型阶段用
export class InMemoryParticipantFileRepository implements ParticipantFileRepository {
  private rows = new Map<string, ParticipantFile>()
  async findByMyAgedCareId(id: string) { return this.rows.get(id) }
  async save(file: ParticipantFile) { this.rows.set(file.myAgedCareId, file) }
}
