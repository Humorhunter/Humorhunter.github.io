// ============================================================================
// 电梯菜单楼层配置（用于长椅沉降后的行动转移拓展）
// action:
//   "surface"  -> 升回地面平原
//   "navigate" -> 跳转到 url（后续拓展用）
//   "locked"   -> 暂未开放的占位楼层
// ============================================================================
window.ELEVATOR_FLOORS = [
  {
    code: "00",
    ch: "回到平原",
    en: "RETURN TO PLAIN",
    action: "surface"
  },
  {
    code: "B1",
    ch: "未知层 · 待拓展",
    en: "SECTOR B1 · PENDING",
    action: "locked"
  },
  {
    code: "B2",
    ch: "深层 · 待拓展",
    en: "SECTOR B2 · PENDING",
    action: "locked"
  }
];
