// 聚合根 她名下的基金：一位老人一份，下面是一类服务一个基金账户
export class Fund {
  readonly myAgedCareId: string
  accounts: FundAccount[] = []

  // 发：基金已开
  static open(myAgedCareId: string, serviceTypes: string[], amount: number): [Fund, FundOpened] { /* 做法：一类服务开一个账户，钱平分 */ }

  // 守：有这一类服务的账户；发：基金已扣
  deduct(serviceType: string, amount: number): FundDeducted {
    const account = this.accounts.find((a) => a.serviceType === serviceType)
    if (!account) throw new NoAccountForServiceType(serviceType)
    account.deduct(amount)
    return new FundDeducted(this.myAgedCareId, serviceType, amount, account.balance)
  }
}
