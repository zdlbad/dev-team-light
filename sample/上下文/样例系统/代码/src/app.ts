// 入口：把仓储、命令、查询接起来，挂到路由上
const files = new InMemoryParticipantFileRepository()
const funds = new InMemoryFundRepository()
const events = new EventBus()
route('POST', '/participants', (body) => register(body, { files, events }))
route('POST', '/participants/:id/agreement', (body, p) => recordAgreement({ id: p.id, ...body }, { files, events }))
route('POST', '/participants/:id/allocation', (body, p) => recordAllocation({ id: p.id, ...body }, { files, events }))
route('GET', '/participants/:id', (_, p) => viewFile(p.id, { files }))
