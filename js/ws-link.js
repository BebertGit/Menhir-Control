/**
 * Direct link: WebSocket straight to TouchDesigner's Web Server DAT, no broker.
 * Used for testing on one computer. Same interface as mqtt-link.js.
 *
 * Each message is JSON text shaped like OSC, which the Web Server DAT in
 * menhir_OSC.tox understands: {"address": "/monolith/2/param3", "args": [0.52]}
 */
(function () {
    window.createWSLink = function (o) {
        const handlers = { status: [], ready: [], value: [] };
        const emit = (ev, ...args) => handlers[ev].forEach((fn) => fn(...args));
        const address = (m, p) => `/monolith/${m}/param${p}`;

        let ws = null, online = false, stopped = true, retry = 0, timer = null;

        function connect() { stopped = false; open(); }

        function open() {
            clearTimeout(timer);
            try {
                ws = new WebSocket(o.url);
            } catch (e) {
                emit("status", { online: false, text: "invalid address: " + o.url });
                return schedule();
            }
            ws.onopen = () => {
                retry = 0;
                online = true;
                emit("status", { online: true, text: "connected to " + o.url });
                emit("ready");
            };
            ws.onclose = () => {
                online = false;
                emit("status", { online: false, text: "waiting for TouchDesigner at " + o.url });
                if (!stopped) schedule();
            };
        }

        function schedule() {
            clearTimeout(timer);
            timer = setTimeout(open, Math.min(5000, 500 * 2 ** retry++));
        }

        function send(m, p, value) {
            const addr = address(m, p);
            if (online) ws.send(JSON.stringify({ address: addr, args: [value] }));
            return addr;
        }

        return {
            connect, send,
            close: () => { stopped = true; ws && ws.close(); },
            label: address,
            isOnline: () => online,
            on: (ev, fn) => handlers[ev].push(fn),
            describe: () => `WebSocket ${o.url}`,
        };
    };
})();
