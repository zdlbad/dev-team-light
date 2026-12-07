// 查询 查看一位老人的档案
export async function viewFile(id: string, deps: { files: ParticipantFileRepository }) {
  const file = await deps.files.findByMyAgedCareId(id)
  if (!file) return null
  return { myAgedCareId: file.myAgedCareId, name: file.name, state: file.state, level: file.level, agreementSignedOn: file.agreementSignedOn }
}
