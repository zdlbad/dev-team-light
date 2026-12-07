// 基金账户：一类服务一个，记这一类服务还能用多少钱
export class FundAccount {
  constructor(readonly serviceType: string, public balance: number) {}

  // 守：余额够
  deduct(amount: number) {
    if (amount > this.balance) throw new Error('余额不足')
    this.balance -= amount
  }

  topUp(amount: number) { this.balance += amount }
}
