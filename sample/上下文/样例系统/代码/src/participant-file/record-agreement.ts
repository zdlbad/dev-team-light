// 命令 记签协议：取档案 → 参与者档案.记签协议 → 存 → 发 协议已签
export async function recordAgreement(cmd: { id: string; on: Date }, deps: Deps) {
  const file = await deps.files.findByMyAgedCareId(cmd.id)
  if (!file) throw new FileNotFound(cmd.id)
  const event = file.recordAgreement(cmd.on)
  await deps.files.save(file)
  await deps.events.publish(event)
}
