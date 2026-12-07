// 值对象 自付比例：老人自己付的那一部分占多少
export class CopayRate {
  constructor(readonly percent: number) { if (percent < 0 || percent > 100) throw new RangeError('自付比例在 0 到 100 之间') }
}
