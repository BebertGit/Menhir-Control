/**
 * Menhir Control: settings for the show.
 *
 * Edit this file for the venue. Everything here can also be changed on site
 * from the dashboard's settings panel (⚙ button), which saves to that browser
 * only, or in the page address: ?broker=ws://10.0.0.5:9001&prefix=menhir
 */
window.MENHIR_CONFIG = {
    // "mqtt": publish to an MQTT broker (the show setup)
    // "websocket": talk straight to TouchDesigner's Web Server DAT, no broker (testing)
    transport: "mqtt",

    mqtt: {
        // The broker's WebSocket listener. Browsers can't open plain MQTT
        // (tcp://…:1883) connections, so the broker needs one, for example:
        //   Mosquitto  ws://<broker-ip>:9001          (listener 9001 + protocol websockets)
        //   EMQX       ws://<broker-ip>:8083/mqtt
        //   HiveMQ     ws://<broker-ip>:8000/mqtt
        // Use wss:// if the dashboard itself is served over https.
        url: "ws://localhost:9001",
        username: "",
        password: "",                 // visible to anyone who opens the page: use a limited broker user
        topicPrefix: "menhir",        // topics: menhir/<1-5>/<led|screen|volume>
        retain: true,                 // the broker keeps the last value of each topic
        qos: 0,                       // 0 or 1
        keepalive: 30,                // seconds
    },

    websocket: {
        // TouchDesigner Web Server DAT (menhir_OSC.tox). Empty = same computer as the page.
        url: "",
    },

    // Page content
    menhirs: 5,
    name: "Menhir",
    params: [
        { key: "led", label: "LED" },
        { key: "screen", label: "Screen" },
        { key: "volume", label: "Volume" },
    ],
};
