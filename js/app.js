/**
 * Menhir dashboard: one page per menhir, one fader per parameter.
 * (In code and OSC addresses a menhir is still called a "monolith".)
 * Change CONFIG to add monoliths or parameters; labels can be filled in later.
 */
(function () {
    const CONFIG = {
        monoliths: 5,
        params: 3,
        min: 0,
        max: 1,
        step: 0.001,
        default: 0,
        // Display names only. OSC addresses stay the same so the TouchDesigner COMP keeps working.
        name: "Menhir",
        paramLabels: ["LED", "Screen", "Volume"],   // shown in capitals by the style guide
        address: (m, p) => `/monolith/${m}/param${p}`,
        storageKey: "monoliths.values",
        swipeDistance: 60,        // px a horizontal swipe needs to change page
        // TouchDesigner's Web Server DAT. Same computer that serves the page
        // (localhost when opened as a file). Override with ?ws=ws://host:port
        wsUrl: new URLSearchParams(location.search).get("ws")
            || `ws://${location.hostname || "localhost"}:9980`,
    };

    const pad = (n) => String(n).padStart(2, "0");
    const label = (p) => CONFIG.paramLabels[p - 1] || `Param ${pad(p)}`;
    const pct = (v) => ((v - CONFIG.min) / (CONFIG.max - CONFIG.min)) * 100;
    const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { /* unsupported */ } };

    // ---------- State (kept between reloads) ----------
    let values = load();
    let current = 0;

    function load() {
        try {
            const v = JSON.parse(localStorage.getItem(CONFIG.storageKey));
            if (Array.isArray(v) && v.length === CONFIG.monoliths) return v;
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
                    <span class="eyebrow">${label(p)}</span>
                    <span class="tag">${CONFIG.address(m, p)}</span>
                </div>
                <output class="readout" id="out-${m}-${p}">${v.toFixed(2)}</output>
                <span class="eyebrow">${CONFIG.max}</span>
                <div class="fader-wrap" style="--fill:${pct(v)}%">
                    <div class="fader-track" aria-hidden="true"><div class="fader-fill"></div></div>
                    <input class="fader" type="range" aria-label="${CONFIG.name} ${m} ${label(p)}"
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
                    <span class="eyebrow">${CONFIG.name} ${pad(m)} / ${pad(CONFIG.monoliths)}</span>
                    <h1>${CONFIG.name} ${m}</h1>
                </div>
                <button type="button" class="btn btn-secondary btn-sm" data-reset="${m}">Reset</button>
            </div>
            <div class="channels">${channels}</div>
        </section>`);
    }

    // ---------- Faders ----------
    // Sends at most once per frame per fader, always ending on the final value.
    const pending = new Map();

    function setValue(input, v, send = true) {
        const m = +input.dataset.m, p = +input.dataset.p;
        const prev = values[m - 1][p - 1];
        v = +v;
        input.value = v;
        input.parentElement.style.setProperty("--fill", pct(v) + "%");
        document.getElementById(`out-${m}-${p}`).textContent = v.toFixed(2);
        values[m - 1][p - 1] = v;

        // A short tick when the fader reaches either end
        if (v !== prev && (v === CONFIG.min || v === CONFIG.max)) buzz(8);
        updateSignal(m);

        if (!send) return;
        const addr = CONFIG.address(m, p);
        if (!pending.has(addr)) {
            requestAnimationFrame(() => { OSC.send(addr, pending.get(addr)); pending.delete(addr); save(); });
        }
        pending.set(addr, v);
    }

    // Tabs show a dot when that monolith has any value above the minimum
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
        if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches("input, textarea")) return;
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

    show();

    // ---------- OSC log + status ----------
    const log = document.getElementById("osc-log");
    const logPanel = document.getElementById("log-panel");
    const logCount = document.getElementById("log-count");
    let sent = 0;

    // Open by default on large screens, collapsed on phones
    logPanel.open = window.matchMedia("(min-width: 701px)").matches;

    OSC.onSend((addr, v, online) => {
        sent++;
        logCount.textContent = `(${sent})`;
        const li = document.createElement("li");
        if (!online) li.className = "unsent";
        li.innerHTML = `<span class="addr">${addr}</span> ${v.toFixed(3)}${online ? "" : " · not sent"}`;
        log.prepend(li);
        while (log.children.length > 50) log.lastChild.remove();
    });

    document.getElementById("log-clear").addEventListener("click", (e) => {
        e.preventDefault();               // inside <summary>: don't toggle the panel
        log.innerHTML = "";
        sent = 0;
        logCount.textContent = "";
    });

    const status = document.getElementById("osc-status");
    status.title = `Waiting for TouchDesigner at ${CONFIG.wsUrl}`;

    document.addEventListener("osc:status", (e) => {
        status.classList.toggle("is-online", e.detail.online);
        status.textContent = e.detail.online ? "OSC · on" : "OSC · off";
        status.title = (e.detail.online ? "Connected to " : "Waiting for TouchDesigner at ") + e.detail.url;
        // On connect, send every current value so TouchDesigner matches the faders
        if (e.detail.online) {
            values.forEach((row, mi) => row.forEach((v, pi) => OSC.send(CONFIG.address(mi + 1, pi + 1), v)));
        }
    });
    OSC.connect(CONFIG.wsUrl);
})();
