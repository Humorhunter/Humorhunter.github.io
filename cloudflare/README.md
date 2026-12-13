# 访客统计配置说明（GoatCounter + Cloudflare Workers KV）

前端代码已经接好双路统计，只需要把你自己的两个端点填进 `data/analytics-config.js` 即可生效。

## 1. 配置 GoatCounter（方案一）
1. 在 https://www.goatcounter.com 注册免费站点（例如站点代号为 `humorhunter`）。
2. 打开 `data/analytics-config.js`，填写：
   ```js
   goatcounterEndpoint: "https://humorhunter.goatcounter.com/count"
   ```
3. 生效后可在 GoatCounter 后台看到：
   - 主页访问量（自动统计）；
   - 自定义事件 `/event/elevator`（玩家坐长椅沉入地下电梯时自动上报）。

## 2. 部署 Cloudflare Worker + KV（方案三）
### 方式 A：直接在 Cloudflare 网页控制台操作（无需命令行）
1. 登录 Cloudflare Dashboard → **Storage & Databases** → **KV** → 创建一个命名空间（例如 `humorhunter-counter`）。
2. 进入 **Workers & Pages** → **Create** → **Create Worker**，把 `cloudflare/worker.js` 的内容完整粘贴并部署。
3. 在该 Worker 的 **Settings → Bindings** 中添加一个 KV Binding：
   - Variable name 填：`COUNTER_KV`
   - KV namespace 选择刚创建的命名空间。
4. （可选）在 **Settings → Variables** 添加 `ALLOWED_ORIGIN = https://humorhunter.github.io`（本地测试时可临时设为 `*`）。
5. 复制 Worker 分配的域名（如 `https://humorhunter-counter.xxx.workers.dev`），填到 `data/analytics-config.js` 的 `workerUrl` 中。

### 方式 B：使用 Wrangler CLI
```bash
cd cloudflare
npx wrangler kv namespace create COUNTER_KV
# 将输出的 id 填入 cloudflare/wrangler.toml 并取消注释 [[kv_namespaces]]
npx wrangler deploy
```

填写完成后，地下电梯墙面面板上方会自动显示实时统计（`访客 N · 乘梯 M` / `VISITS N · LIFT M`）。
