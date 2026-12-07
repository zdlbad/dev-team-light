// 参与者档案发的事件
export class FileCreated { constructor(readonly myAgedCareId: string) {} }
export class AgreementSigned { constructor(readonly myAgedCareId: string, readonly on: Date) {} }
export class FundsAllocated { constructor(readonly myAgedCareId: string, readonly on: Date, readonly kind: '全额' | '过渡', readonly level: LevelAndPathway) {} }
export class ServiceStarted { constructor(readonly myAgedCareId: string, readonly on: Date) {} }
