// 值对象 批到的分级和路径：决定通知书上批的分级、走哪条路径
export class LevelAndPathway {
  constructor(readonly level: number, readonly pathway: '常规' | '康复' | '临终') {}
  equals(other: LevelAndPathway) { return this.level === other.level && this.pathway === other.pathway }
}
