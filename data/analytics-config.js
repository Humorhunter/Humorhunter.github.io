// ============================================================================
// 访客统计配置（方案一：GoatCounter + 方案三：Cloudflare Workers KV）
// 将下面对应的 URL 填写为你的真实地址后即可自动启用；留空则静默跳过。
// 详细部署步骤见 cloudflare/README.md
// ============================================================================
window.ANALYTICS_CONFIG = {
  // 方案一：GoatCounter 数据接收地址，例如 "https://humorhunter.goatcounter.com/count"
  goatcounterEndpoint: "https://humorhunter.goatcounter.com/count",
  goatcounterScriptUrl: "https://gc.zgo.at/count.js",

  // 方案三：Cloudflare Worker 域名，例如 "https://humorhunter-counter.yourname.workers.dev"
  workerUrl: "https://humorhunter-counter.humorhunter-counter.workers.dev",

  // true：同一浏览器标签页会话内不重复计数；false：每次进入或乘梯都累加
  dedupePerSession: true
};
