/**
 * Menhir dashboard: one page per menhir, one fader per parameter.
 * Show settings (broker, topics, names) live in js/config.js.
 */
(function () {
    // ---------- Settings: config.js < saved in this browser (⚙ panel) < page address ----------
    const FILE = window.MENHIR_CONFIG;
    const SAVED_KEY = "menhir.settings";
    const saved = (() => { try { return JSON.parse(localStorage.getItem(SAVED_KEY)) || {}; } catch (e) { return {}; } })();
    const query = new URLSearchParams(location.search);

    const settings = {
        transport: FILE.transport,
        mqtt: { ...FILE.mqtt },
        websocket: { ...FILE.websocket },
    };
    if (saved.transport) settings.transport = saved.transport;
    Object.assign(settings.mqtt, saved.mqtt || {});
    Object.assign(settings.websocket, saved.websocket || {});
    if (query.get("transport")) settings.transport = query.get("transport");
    if (query.get("broker")) { settings.transport = "mqtt"; settings.mqtt.url = query.get("broker"); }
    if (query.get("user")) settings.mqtt.username = query.get("user");
    if (query.get("prefix")) settings.mqtt.topicPrefix = query.get("prefix");
    if (query.get("ws")) { settings.transport = "websocket"; settings.websocket.url = query.get("ws"); }
    settings.websocket.url = settings.websocket.url || `ws://${location.hostname || "localhost"}:9980`;
    settings.mqtt.topicPrefix = (settings.mqtt.topicPrefix || "").replace(/^\/+|\/+$/g, "");

    const CONFIG = {
        monoliths: FILE.menhirs,
        params: FILE.params.length,
        min: 0,
        max: 1,
        step: 0.001,
        default: 0,
        name: FILE.name,
        storageKey: "monoliths.values",
        swipeDistance: 60,        // px a horizontal swipe needs to change page
    };

    const pad = (n) => String(n).padStart(2, "0");
    const label = (p) => FILE.params[p - 1].label;
    const pct = (v) => ((v - CONFIG.min) / (CONFIG.max - CONFIG.min)) * 100;
    const clamp = (v) => Math.min(CONFIG.max, Math.max(CONFIG.min, v));
    const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { /* unsupported */ } };
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

    // ---------- Link: MQTT broker or direct WebSocket ----------
    const isMQTT = settings.transport !== "websocket";
    const keys = FILE.params.map((p) => p.key);
    const prefix = settings.mqtt.topicPrefix;
    const topicRe = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/(\\d+)/([^/]+)$`);

    const link = isMQTT
        ? createMQTTLink({
            ...settings.mqtt,
            topicFor: (m, p) => `${prefix}/${m}/${keys[p - 1]}`,
            subscribeTo: `${prefix}/+/+`,
            parseTopic: (topic) => {
                const hit = topicRe.exec(topic);
                if (!hit) return null;
                const m = +hit[1], p = keys.indexOf(hit[2]) + 1;
                return m >= 1 && m <= CONFIG.monoliths && p >= 1 ? { m, p } : null;
            },
        })
        : createWSLink({ url: settings.websocket.url });

    // ---------- State (kept between reloads) ----------
    let values = load();
    let current = 0;

    function load() {
        try {
            const v = JSON.parse(localStorage.getItem(CONFIG.storageKey));
            if (Array.isArray(v) && v.length === CONFIG.monoliths && v.every((r) => r.length === CONFIG.params)) return v;
        } catch (e) { /* ignore */ }
        return Array.from({ length: CONFIG.monoliths }, () => Array(CONFIG.params).fill(CONFIG.default));
    }

    function save() {
        try { localStorage.setItem(CONFIG.storageKey, JSON.stringify(values)); } catch (e) { /* private mode */ }
    }

    // ---------- Build nav + pages ----------
    const nav = document.getElementById("nav");
    const pages = document.getElementById("pages");

    for (let m = 1; m <= CONFIG.monoliths; m++) {
        nav.insertAdjacentHTML("beforeend",
            `<a href="#m${m}" class="nav-link" data-page="${m}">M${pad(m)}<span class="sig" aria-hidden="true"></span></a>`);

        const channels = Array.from({ length: CONFIG.params }, (_, i) => {
            const p = i + 1;
            const v = values[m - 1][i] ?? CONFIG.default;
            return `
            <div class="panel channel">
                <div class="channel-top">
                    <span class="eyebrow">${esc(label(p))}</span>
                    <span class="tag">${esc(link.label(m, p))}</span>
                </div>
                <output class="readout" id="out-${m}-${p}">${v.toFixed(2)}</output>
                <span class="eyebrow">${CONFIG.max}</span>
                <div class="fader-wrap" style="--fill:${pct(v)}%">
                    <div class="fader-track" aria-hidden="true"><div class="fader-fill"></div></div>
                    <input class="fader" type="range" aria-label="${esc(CONFIG.name)} ${m} ${esc(label(p))}"
                           min="${CONFIG.min}" max="${CONFIG.max}" step="${CONFIG.step}" value="${v}"
                           data-m="${m}" data-p="${p}">
                </div>
                <span class="eyebrow">${CONFIG.min}</span>
            </div>`;
        }).join("");

        pages.insertAdjacentHTML("beforeend", `
        <section class="page" id="page-${m}" data-page="${m}" hidden>
            <div class="page-head">
                <div>
                    <span class="eyebrow">${esc(CONFIG.name)} ${pad(m)} / ${pad(CONFIG.monoliths)}</span>
                    <h1>${esc(CONFIG.name)} ${m}</h1>
                </div>
                <button type="button" class="btn btn-secondary btn-sm" data-reset="${m}">Reset</button>
            </div>
            <div class="channels">${channels}</div>
        </section>`);
    }

    const fader = (m, p) => pages.querySelector(`.fader[data-m="${m}"][data-p="${p}"]`);

    // ---------- Faders ----------
    // Sends at most ~60 times a second per fader, always ending on the final value.
    const pending = new Map();
    const lastLocal = new Map();      // "m-p" -> time of our last change, to ignore our own echo

    function setValue(input, v, send = true) {
        const m = +input.dataset.m, p = +input.dataset.p;
        const prev = values[m - 1][p - 1];
        v = clamp(+v);
        input.value = v;
        input.parentElement.style.setProperty("--fill", pct(v) + "%");
        document.getElementById(`out-${m}-${p}`).textContent = v.toFixed(2);
        values[m - 1][p - 1] = v;

        // A short tick when the fader reaches either end
        if (send && v !== prev && (v === CONFIG.min || v === CONFIG.max)) buzz(8);
        updateSignal(m);

        if (!send) return;
        const key = `${m}-${p}`;
        lastLocal.set(key, performance.now());
        if (!pending.has(key)) {
            setTimeout(() => { transmit(m, p, pending.get(key)); pending.delete(key); save(); }, 16);
        }
        pending.set(key, v);
    }

    // Tabs show a dot when that menhir has any value above the minimum
    function updateSignal(m) {
        const on = values[m - 1].some((v) => v > CONFIG.min);
        nav.querySelector(`[data-page="${m}"]`).classList.toggle("has-signal", on);
    }

    pages.addEventListener("input", (e) => {
        if (e.target.classList.contains("fader")) setValue(e.target, e.target.value);
    });

    // Active state while a finger or mouse holds a fader
    let active = null;
    pages.addEventListener("pointerdown", (e) => {
        if (!e.target.classList.contains("fader")) return;
        active = e.target.closest(".channel");
        active.classList.add("is-active");
    });
    const release = () => { if (active) { active.classList.remove("is-active"); active = null; } };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    pages.addEventListener("focusin", (e) => { if (e.target.classList.contains("fader")) e.target.closest(".channel").classList.add("is-active"); });
    pages.addEventListener("focusout", (e) => { if (e.target.classList.contains("fader")) e.target.closest(".channel").classList.remove("is-active"); });

    // Double-click / double-tap a fader to return it to the default
    pages.addEventListener("dblclick", (e) => {
        if (e.target.classList.contains("fader")) setValue(e.target, CONFIG.default);
    });

    pages.addEventListener("click", (e) => {
        const m = e.target.closest("[data-reset]")?.dataset.reset;
        if (!m) return;
        pages.querySelectorAll(`.fader[data-m="${m}"]`).forEach((f) => setValue(f, CONFIG.default));
        buzz(15);
    });

    for (let m = 1; m <= CONFIG.monoliths; m++) updateSignal(m);

    // ---------- Values from the broker (other dashboards, retained values) ----------
    let heard = new Set();

    link.on("value", (m, p, v) => {
        const key = `${m}-${p}`;
        heard.add(key);
        const input = fader(m, p);
        if (!input || !Number.isFinite(v)) return;
        // Ignore it while this fader is in someone's hand here, or right after we moved it
        if (active && active === input.closest(".channel")) return;
        if (performance.now() - (lastLocal.get(key) || -1e9) < 1000) return;
        if (Math.abs(clamp(v) - values[m - 1][p - 1]) < 1e-6) return;
        setValue(input, v, false);
        save();
    });

    // On (re)connect, make both sides agree:
    //  MQTT: values kept by the broker win; any it doesn't have yet are published from here.
    //  WebSocket: TouchDesigner gets every current value.
    link.on("ready", () => {
        const sendAll = (onlyMissing) => {
            for (let m = 1; m <= CONFIG.monoliths; m++)
                for (let p = 1; p <= CONFIG.params; p++)
                    if (!onlyMissing || !heard.has(`${m}-${p}`)) transmit(m, p, values[m - 1][p - 1]);
        };
        if (!isMQTT) return sendAll(false);
        heard = new Set();
        setTimeout(() => link.isOnline() && sendAll(settings.mqtt.retain), 800);
    });

    // ---------- Routing: #m1 … #m5, keys 1–5 and ←/→, swipe ----------
    function go(m) {
        m = ((m - 1 + CONFIG.monoliths) % CONFIG.monoliths) + 1;   // wrap around
        location.hash = `m${m}`;
    }

    function show() {
        let m = parseInt(location.hash.replace("#m", ""), 10);
        if (!(m >= 1 && m <= CONFIG.monoliths)) m = 1;
        const dir = current && m !== current ? (m > current ? "enter-next" : "enter-prev") : "";
        current = m;

        pages.querySelectorAll(".page").forEach((s) => {
            const on = +s.dataset.page === m;
            s.hidden = !on;
            s.classList.remove("enter-next", "enter-prev");
            if (on && dir) { void s.offsetWidth; s.classList.add(dir); }   // restart the animation
        });
        nav.querySelectorAll(".nav-link").forEach((a) => {
            if (+a.dataset.page === m) a.setAttribute("aria-current", "page");
            else a.removeAttribute("aria-current");
        });
        document.title = `${CONFIG.name} ${m} | Control`;
        document.documentElement.dataset.page = m;   // page colour for the whole interface
        window.scrollTo({ top: 0, behavior: "instant" });
    }

    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    window.addEventListener("hashchange", show);

    document.addEventListener("keydown", (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches("input, textarea, select") || dialog.open) return;
        const n = parseInt(e.key, 10);
        if (n >= 1 && n <= CONFIG.monoliths) go(n);
        else if (e.key === "ArrowRight") go(current + 1);
        else if (e.key === "ArrowLeft") go(current - 1);
    });

    // Swipe left/right anywhere except on a fader
    let swipe = null;
    pages.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" || e.target.classList.contains("fader") || e.target.closest("button")) return;
        swipe = { x: e.clientX, y: e.clientY };
    });
    pages.addEventListener("pointerup", (e) => {
        if (!swipe) return;
        const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
        swipe = null;
        if (Math.abs(dx) > CONFIG.swipeDistance && Math.abs(dx) > Math.abs(dy) * 1.5) go(current + (dx < 0 ? 1 : -1));
    });
    pages.addEventListener("pointercancel", () => { swipe = null; });
    pages.style.touchAction = "pan-y";   // let the page receive horizontal swipes

    // ---------- Message log + status ----------
    const log = document.getElementById("osc-log");
    const logPanel = document.getElementById("log-panel");
    const logCount = document.getElementById("log-count");
    let sent = 0;

    // Open by default on large screens, collapsed on phones
    logPanel.open = window.matchMedia("(min-width: 701px)").matches;

    function transmit(m, p, v) {
        const online = link.isOnline();
        const where = link.send(m, p, v);
        sent++;
        logCount.textContent = `(${sent})`;
        const li = document.createElement("li");
        if (!online) li.className = "unsent";
        li.innerHTML = `<span class="addr">${esc(where)}</span> ${v.toFixed(3)}${online ? "" : " · not sent"}`;
        log.prepend(li);
        while (log.children.length > 50) log.lastChild.remove();
    }

    document.getElementById("log-clear").addEventListener("click", (e) => {
        e.preventDefault();               // inside <summary>: don't toggle the panel
        log.innerHTML = "";
        sent = 0;
        logCount.textContent = "";
    });

    const status = document.getElementById("osc-status");
    const kind = isMQTT ? "MQTT" : "WS";
    status.textContent = `${kind} · off`;
    status.title = "Connecting: " + link.describe();

    link.on("status", ({ online, text }) => {
        status.classList.toggle("is-online", online);
        status.textContent = `${kind} · ${online ? "on" : "off"}`;
        status.title = text;
        statusLine.textContent = text;
    });

    // ---------- ⚙ Connection settings (saved in this browser only) ----------
    const dialog = document.getElementById("settings");
    const form = dialog.querySelector("form");
    const statusLine = document.getElementById("settings-status");
    const field = (name) => form.elements[name];

    function fillForm() {
        field("transport").value = isMQTT ? "mqtt" : "websocket";
        field("broker").value = settings.mqtt.url || "";
        field("username").value = settings.mqtt.username || "";
        field("password").value = settings.mqtt.password || "";
        field("prefix").value = settings.mqtt.topicPrefix || "";
        field("wsurl").value = settings.websocket.url || "";
        syncTransport();
    }
    function syncTransport() {
        dialog.dataset.transport = field("transport").value;
    }

    document.getElementById("settings-open").addEventListener("click", () => { fillForm(); dialog.showModal(); });
    field("transport").addEventListener("change", syncTransport);
    document.getElementById("settings-cancel").addEventListener("click", () => dialog.close());

    form.addEventListener("submit", (e) => {
        e.preventDefault();
        const next = {
            transport: field("transport").value,
            mqtt: {
                url: field("broker").value.trim(),
                username: field("username").value.trim(),
                password: field("password").value,
                topicPrefix: field("prefix").value.trim(),
            },
            websocket: { url: field("wsurl").value.trim() },
        };
        try { localStorage.setItem(SAVED_KEY, JSON.stringify(next)); } catch (e2) { /* private mode */ }
        restart();
    });

    document.getElementById("settings-reset").addEventListener("click", () => {
        try { localStorage.removeItem(SAVED_KEY); } catch (e) { /* ignore */ }
        restart();
    });

    // Reload without ?broker=… so the saved settings apply
    function restart() {
        if (location.search) location.replace(location.pathname + location.hash);
        else location.reload();
    }

    if (Object.keys(saved).length) document.getElementById("settings-open").classList.add("has-override");

    show();
    link.connect();
})();
