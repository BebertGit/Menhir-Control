/**
 * Output to TouchDesigner over a WebSocket.
 *
 * Browsers can't send UDP OSC, so the dashboard talks to a Web Server DAT
 * (built by touchdesigner/build_monolith_comp.py). Each message is JSON text
 * shaped like OSC: {"address": "/monolith/2/param3", "args": [0.52]}
 *
 * Reconnects on its own with a growing delay (0.5 s up to 5 s), so you can
 * start TouchDesigner before or after the page. Fires "osc:status" on the
 * document when the connection opens or closes.
 */
(function () {
    const listeners = [];
    let url = null;
    let socket = null;
    let retry = 0;
    let timer = null;
    let online = false;

    function connect(target) {
        url = target;
        open();
    }

    function open() {
        clearTimeout(timer);
        if (!url) return setStatus(false);
        try {
            socket = new WebSocket(url);
        } catch (e) {
            return schedule();           // bad URL: keep trying in case it gets fixed
        }
        socket.onopen = () => { retry = 0; setStatus(true); };
        socket.onclose = () => { setStatus(false); schedule(); };
        socket.onerror = () => { /* onclose follows and handles the retry */ };
    }

    function schedule() {
        clearTimeout(timer);
        timer = setTimeout(open, Math.min(5000, 500 * 2 ** retry++));
    }

    function send(address, value) {
        if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ address, args: [value] }));
        }
        listeners.forEach((fn) => fn(address, value, online));
    }

    function setStatus(on) {
        if (on === online) return;
        online = on;
        document.dispatchEvent(new CustomEvent("osc:status", { detail: { online, url } }));
    }

    window.OSC = {
        connect,
        send,
        onSend: (fn) => listeners.push(fn),
        isOnline: () => online,
        url: () => url,
    };
})();
