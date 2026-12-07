describe('建档', () => {
  it('守：这个编号已经有档案 → 抛 DuplicateParticipant，不存第二份', async () => {
    const files = new InMemoryParticipantFileRepository()
    await register({ notice, plan }, { files, events })
    await expect(register({ notice, plan }, { files, events })).rejects.toBeInstanceOf(DuplicateParticipant)
  })
  it('建好以后存进仓储，发 档案已建', async () => { … })
})
