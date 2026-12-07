// 基金发的事件
export class FundOpened { constructor(readonly myAgedCareId: string) {} }
export class FundDeducted { constructor(readonly myAgedCareId: string, readonly serviceType: string, readonly amount: number, readonly left: number) {} }
export class FundToppedUp { constructor(readonly myAgedCareId: string, readonly serviceType: string, readonly amount: number) {} }
