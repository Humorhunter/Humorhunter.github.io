(function () {
  "use strict";

  const cfg = window.ANALYTICS_CONFIG || {};
  const gcEndpoint = String(cfg.goatcounterEndpoint || "").trim();
  const gcScriptUrl = String(cfg.goatcounterScriptUrl || "https://gc.zgo.at/count.js").trim();
  const rawWorkerUrl = String(cfg.workerUrl || "").trim().replace(/\/+$/, "");
  const workerUrl =
    rawWorkerUrl && !/^https?:\/\//i.test(rawWorkerUrl)
      ? "https://" + rawWorkerUrl
      : rawWorkerUrl;
  const dedupe = cfg.dedupePerSession !== false;

  const VISIT_KEY = "hh_kv_visit_v1";
  const ELEVATOR_KV_KEY = "hh_kv_elevator_v1";
  const ELEVATOR_GC_KEY = "hh_gc_elevator_v1";

  let latestStats = null; // { visits: number, elevators: number }
  const listeners = [];
  const pendingGcEvents = [];
  let gcLoaded = false;

  function safeSessionGet(key) {
    try {
      return window.sessionStorage.getItem(key);
    } catch (err) {
      return null;
    }
  }

  function safeSessionSet(key, val) {
    try {
      window.sessionStorage.setItem(key, val);
    } catch (err) {
      // Ignore storage errors in restricted environments
    }
  }

  function notifyStats() {
    listeners.forEach(function (fn) {
      try {
        fn(latestStats);
      } catch (err) {
        // Keep analytics non-blocking
      }
    });
  }

  function updateStats(data) {
    if (!data || typeof data.visits !== "number" || typeof data.elevators !== "number") {
      return;
    }
    latestStats = {
      visits: data.visits,
      elevators: data.elevators
    };
    notifyStats();
  }

  // ---------------------------------------------------------------------------
  // Option 1: GoatCounter
  // ---------------------------------------------------------------------------
  function initGoatCounter() {
    if (!gcEndpoint || window.location.protocol === "file:") return;

    const script = document.createElement("script");
    script.async = true;
    script.src = gcScriptUrl;
    script.setAttribute("data-goatcounter", gcEndpoint);
    script.onload = function () {
      gcLoaded = true;
      while (pendingGcEvents.length > 0) {
        const evt = pendingGcEvents.shift();
        sendGoatCounterEvent(evt);
      }
    };
    document.head.appendChild(script);
  }

  function sendGoatCounterEvent(payload) {
    if (!gcEndpoint || window.location.protocol === "file:") return;
    if (gcLoaded && window.goatcounter && typeof window.goatcounter.count === "function") {
      window.goatcounter.count(payload);
    } else {
      pendingGcEvents.push(payload);
    }
  }

  // ---------------------------------------------------------------------------
  // Option 3: Cloudflare Workers + KV
  // ---------------------------------------------------------------------------
  function requestWorker(path, method, bodyObj) {
    if (!workerUrl) return;
    const opts = {
      method: method || "GET",
      mode: "cors",
      credentials: "omit",
      keepalive: method === "POST"
    };
    if (bodyObj) {
      opts.headers = { "Content-Type": "application/json" };
      opts.body = JSON.stringify(bodyObj);
    }
    fetch(workerUrl + path, opts)
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .then(function (data) {
        if (data) updateStats(data);
      })
      .catch(function () {});
  }

  function initWorkerVisit() {
    if (!workerUrl) return;
    const alreadyVisited = dedupe && safeSessionGet(VISIT_KEY) === "1";
    if (alreadyVisited) {
      requestWorker("/stats", "GET");
    } else {
      safeSessionSet(VISIT_KEY, "1");
      requestWorker("/hit", "POST", { type: "visit" });
    }
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------
  function trackElevator() {
    if (gcEndpoint) {
      const gcDone = dedupe && safeSessionGet(ELEVATOR_GC_KEY) === "1";
      if (!gcDone) {
        safeSessionSet(ELEVATOR_GC_KEY, "1");
        sendGoatCounterEvent({
          path: "/event/elevator",
          title: "Entered Elevator",
          event: true
        });
      }
    }

    if (workerUrl) {
      const kvDone = dedupe && safeSessionGet(ELEVATOR_KV_KEY) === "1";
      if (kvDone) {
        requestWorker("/stats", "GET");
      } else {
        safeSessionSet(ELEVATOR_KV_KEY, "1");
        requestWorker("/hit", "POST", { type: "elevator" });
      }
    }
  }

  function subscribeStats(fn) {
    if (typeof fn !== "function") return;
    listeners.push(fn);
    if (latestStats) {
      fn(latestStats);
    }
  }

  initGoatCounter();
  initWorkerVisit();

  window.WorldAnalytics = {
    trackElevator: trackElevator,
    getStats: function () { return latestStats; },
    subscribeStats: subscribeStats
  };
})();
