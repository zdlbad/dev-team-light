// 命令 记分到资金：取档案 → 参与者档案.记分到资金 → 存 → 发 资金已分到
export async function recordAllocation(cmd: { id: string; on: Date; kind: '全额' | '过渡' }, deps: Deps) {
  const file = await deps.files.findByMyAgedCareId(cmd.id)
  if (!file) throw new FileNotFound(cmd.id)
  const event = file.recordAllocation(cmd.on, cmd.kind)
  await deps.files.save(file)
  await deps.events.publish(event)
}
