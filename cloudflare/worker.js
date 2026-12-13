// ============================================================================
// Cloudflare Worker + KV 访问统计后端
// 绑定 KV 命名空间变量名：COUNTER_KV
// 环境变量（可选）：ALLOWED_ORIGIN（默认 "*"，建议线上设为 "https://humorhunter.github.io"）
// ============================================================================

function corsHeaders(env, request) {
  const allowed = (env && env.ALLOWED_ORIGIN) || "*";
  const origin = request.headers.get("Origin");
  const allowOrigin =
    allowed === "*" ? "*" : origin === allowed ? origin : allowed;

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "no-store"
  };
}

function jsonResponse(data, status, env, request) {
  return new Response(JSON.stringify(data), {
    status: status,
    headers: Object.assign(
      { "Content-Type": "application/json; charset=utf-8" },
      corsHeaders(env, request)
    )
  });
}

async function readCounts(kv) {
  const [vRaw, eRaw] = await Promise.all([
    kv.get("count:visit"),
    kv.get("count:elevator")
  ]);
  return {
    visits: parseInt(vRaw || "0", 10) || 0,
    elevators: parseInt(eRaw || "0", 10) || 0
  };
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(env, request)
      });
    }

    const kv = env && env.COUNTER_KV;
    if (!kv) {
      return jsonResponse({ error: "COUNTER_KV binding is missing" }, 500, env, request);
    }

    const url = new URL(request.url);

    if (request.method === "GET" && (url.pathname === "/stats" || url.pathname === "/")) {
      const counts = await readCounts(kv);
      return jsonResponse(counts, 200, env, request);
    }

    if (request.method === "POST" && url.pathname === "/hit") {
      let type = url.searchParams.get("type");
      if (!type) {
        try {
          const body = await request.json();
          type = body && body.type;
        } catch (err) {
          type = null;
        }
      }

      if (type !== "visit" && type !== "elevator") {
        return jsonResponse({ error: "Invalid type; expected 'visit' or 'elevator'" }, 400, env, request);
      }

      const key = type === "visit" ? "count:visit" : "count:elevator";
      const current = parseInt((await kv.get(key)) || "0", 10) || 0;
      await kv.put(key, String(current + 1));

      const counts = await readCounts(kv);
      return jsonResponse(counts, 200, env, request);
    }

    return jsonResponse({ error: "Not found" }, 404, env, request);
  }
};
