/**
 * Theme toggle + scroll reveal.
 *
 * Load at the end of <body>. The saved theme is applied as soon as the script
 * runs. To avoid a flash of the classic theme on load, also put this one line
 * in <head>:
 *   <script>try{if(localStorage.getItem("theme")==="medieval")document.documentElement.classList.add("theme-medieval")}catch(e){}</script>
 *
 * Any element with [data-theme-toggle] becomes the switch. If the page has none,
 * a small ⚔ button is added in the bottom-right corner.
 * Change THEME_KEY per project if two sites share a domain.
 */
(function () {
    const THEME_KEY = "theme";
    const CLASS = "theme-medieval";
    const root = document.documentElement;

    function saved() {
        try { return localStorage.getItem(THEME_KEY) === "medieval"; } catch (e) { return false; }
    }

    function set(on) {
        root.classList.toggle(CLASS, on);
        try { localStorage.setItem(THEME_KEY, on ? "medieval" : "classic"); } catch (e) { /* private mode */ }
        document.querySelectorAll("[data-theme-toggle]").forEach(label);
        document.dispatchEvent(new CustomEvent("themechange", { detail: { theme: on ? "medieval" : "classic" } }));
    }

    function label(button) {
        const on = root.classList.contains(CLASS);
        const text = on ? "Switch to the classic theme" : "Switch to the medieval theme";
        button.setAttribute("aria-pressed", String(on));
        button.setAttribute("aria-label", text);
        button.title = text;
    }

    root.classList.toggle(CLASS, saved());

    function init() {
        let buttons = Array.from(document.querySelectorAll("[data-theme-toggle]"));
        if (buttons.length === 0) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "theme-toggle";
            b.setAttribute("data-theme-toggle", "");
            b.innerHTML = '<span aria-hidden="true">⚔</span>';
            document.body.appendChild(b);
            buttons = [b];
        }
        buttons.forEach((b) => {
            label(b);
            b.addEventListener("click", () => set(!root.classList.contains(CLASS)));
        });

        // Scroll reveal for .reveal elements
        const reveals = document.querySelectorAll(".reveal");
        if ("IntersectionObserver" in window) {
            const io = new IntersectionObserver((entries) => {
                entries.forEach((e) => {
                    if (e.isIntersecting) { e.target.classList.add("is-visible"); io.unobserve(e.target); }
                });
            }, { threshold: 0.1, rootMargin: "0px 0px -50px 0px" });
            reveals.forEach((el) => io.observe(el));
        } else {
            reveals.forEach((el) => el.classList.add("is-visible"));
        }
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();

    window.StyleGuideTheme = { set, isMedieval: () => root.classList.contains(CLASS) };
})();
