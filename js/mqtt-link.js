/**
 * MQTT link: a small MQTT 3.1.1 client over WebSocket, no library needed.
 *
 * Covers what the dashboard uses: CONNECT (username/password, clean session,
 * keep-alive), PUBLISH (QoS 0/1, retain), SUBSCRIBE, incoming PUBLISH
 * (QoS 0/1), PINGREQ, DISCONNECT, and reconnecting on its own.
 *
 * Same interface as ws-link.js:
 *   link.connect() / link.close()
 *   link.send(m, p, value) -> topic         publish one fader value
 *   link.label(m, p)       -> topic         shown under each fader
 *   link.on("status", ({online, text}) => …)
 *   link.on("ready", () => …)               subscribed: retained values follow
 *   link.on("value", (m, p, value) => …)    a value from the broker (another
 *                                           dashboard, retained, or our own echo)
 */
(function () {
    const enc = new TextEncoder();
    const dec = new TextDecoder();

    const CONNACK_ERRORS = {
        1: "broker refused: unsupported MQTT version",
        2: "broker refused: client id rejected",
        3: "broker unavailable",
        4: "broker refused: wrong username or password",
        5: "broker refused: not authorised",
    };

    function str(s) {
        const b = enc.encode(s);
        return [b.length >> 8, b.length & 255, ...b];
    }

    function packet(header, body) {
        const len = [];
        let n = body.length;
        do {
            let digit = n % 128;
            n = Math.floor(n / 128);
            if (n > 0) digit |= 128;
            len.push(digit);
        } while (n > 0);
        return new Uint8Array([header, ...len, ...body]);
    }

    function randomId() {
        const a = new Uint8Array(4);
        crypto.getRandomValues(a);
        return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
    }

    window.createMQTTLink = function (o) {
        const handlers = { status: [], ready: [], value: [] };
        const emit = (ev, ...args) => handlers[ev].forEach((fn) => fn(...args));

        const keepalive = Math.max(5, o.keepalive || 30);
        const clientId = o.clientId || `menhir-${randomId()}`;   // ≤ 23 chars for strict brokers
        const qos = o.qos === 1 ? 1 : 0;

        let ws = null, buf = new Uint8Array(0);
        let online = false, stopped = true, lastError = "";
        let retry = 0, retryTimer = null, pingTimer = null, connackTimer = null;
        let lastHeard = 0, nextId = 1;

        function setStatus(on, text) {
            online = on;
            emit("status", { online: on, text });
        }

        function connect() {
            stopped = false;
            open();
        }

        function open() {
            clearTimeout(retryTimer);
            if (!o.url) return setStatus(false, "no broker address set");
            try {
                ws = new WebSocket(o.url, ["mqtt"]);
            } catch (e) {
                setStatus(false, "invalid broker address: " + o.url);
                return schedule();
            }
            ws.binaryType = "arraybuffer";
            buf = new Uint8Array(0);
            lastError = "";
            ws.onopen = sendConnect;
            ws.onmessage = (e) => feed(new Uint8Array(e.data));
            ws.onerror = () => { lastError = lastError || "cannot reach " + o.url; };
            ws.onclose = () => {
                clearInterval(pingTimer);
                clearTimeout(connackTimer);
                ws = null;
                setStatus(false, lastError || "disconnected");
                if (!stopped) schedule();
            };
        }

        function schedule() {
            clearTimeout(retryTimer);
            retryTimer = setTimeout(open, Math.min(10000, 500 * 2 ** retry++));
        }

        function raw(bytes) {
            if (ws && ws.readyState === WebSocket.OPEN) ws.send(bytes);
        }

        function sendConnect() {
            const user = o.username || "";
            const pass = user ? (o.password || "") : "";   // MQTT 3.1.1: no password without a username
            const flags = 0x02 | (user ? 0x80 : 0) | (pass ? 0x40 : 0);
            raw(packet(0x10, [
                ...str("MQTT"), 4, flags, keepalive >> 8, keepalive & 255,
                ...str(clientId),
                ...(user ? str(user) : []),
                ...(pass ? str(pass) : []),
            ]));
            connackTimer = setTimeout(() => {
                lastError = "no answer from broker (is this its WebSocket port?)";
                ws && ws.close();
            }, 5000);
        }

        // Packets can arrive split across, or packed into, WebSocket messages
        function feed(chunk) {
            const joined = new Uint8Array(buf.length + chunk.length);
            joined.set(buf);
            joined.set(chunk, buf.length);
            buf = joined;
            lastHeard = Date.now();

            while (buf.length >= 2) {
                let len = 0, mult = 1, i = 1, byte;
                do {
                    if (i >= buf.length) return;           // length not complete yet
                    byte = buf[i++];
                    len += (byte & 127) * mult;
                    mult *= 128;
                    if (i > 5) { lastError = "malformed packet from broker"; ws.close(); return; }
                } while (byte & 128);
                if (buf.length < i + len) return;          // body not complete yet
                handle(buf[0], buf.subarray(i, i + len));
                buf = buf.slice(i + len);
            }
        }

        function handle(header, body) {
            switch (header >> 4) {
                case 2: {   // CONNACK
                    clearTimeout(connackTimer);
                    const rc = body[1];
                    if (rc !== 0) {
                        lastError = CONNACK_ERRORS[rc] || "broker refused (code " + rc + ")";
                        retry = Math.max(retry, 4);        // wrong settings: retry slowly
                        ws.close();
                        return;
                    }
                    retry = 0;
                    setStatus(true, "connected to " + o.url);
                    pingTimer = setInterval(ping, (keepalive * 1000) / 2);
                    subscribe(o.subscribeTo);
                    break;
                }
                case 3: {   // PUBLISH from the broker
                    const q = (header >> 1) & 3;
                    const tlen = (body[0] << 8) | body[1];
                    const topic = dec.decode(body.subarray(2, 2 + tlen));
                    let i = 2 + tlen;
                    if (q > 0) {
                        const id = (body[i] << 8) | body[i + 1];
                        i += 2;
                        if (q === 1) raw(new Uint8Array([0x40, 2, id >> 8, id & 255]));   // PUBACK
                    }
                    const hit = o.parseTopic(topic);
                    const value = parseFloat(dec.decode(body.subarray(i)));
                    if (hit && Number.isFinite(value)) emit("value", hit.m, hit.p, value);
                    break;
                }
                case 9:     // SUBACK
                    if (body[2] === 0x80) {
                        setStatus(true, "connected, but not allowed to subscribe to " + o.subscribeTo);
                    }
                    emit("ready");
                    break;
                // PUBACK (4) and PINGRESP (13) need nothing beyond lastHeard
            }
        }

        function subscribe(filter) {
            const id = nextId++ & 0xffff || 1;
            raw(packet(0x82, [id >> 8, id & 255, ...str(filter), qos]));
        }

        function ping() {
            if (Date.now() - lastHeard > keepalive * 1500) {
                lastError = "broker stopped answering";
                ws && ws.close();
                return;
            }
            raw(new Uint8Array([0xc0, 0]));                 // PINGREQ
        }

        function send(m, p, value) {
            const topic = o.topicFor(m, p);
            if (!online) return topic;
            const id = qos ? (nextId++ & 0xffff || 1) : 0;
            raw(packet(0x30 | (qos << 1) | (o.retain ? 1 : 0), [
                ...str(topic),
                ...(qos ? [id >> 8, id & 255] : []),
                ...enc.encode(value.toFixed(3)),
            ]));
            return topic;
        }

        function close() {
            stopped = true;
            clearTimeout(retryTimer);
            if (ws && ws.readyState === WebSocket.OPEN) raw(new Uint8Array([0xe0, 0]));   // DISCONNECT
            ws && ws.close();
        }

        return {
            connect, close, send,
            label: (m, p) => o.topicFor(m, p),
            isOnline: () => online,
            on: (ev, fn) => handlers[ev].push(fn),
            describe: () => `MQTT ${o.url || "(no broker)"} · ${o.subscribeTo}`,
        };
    };
})();
