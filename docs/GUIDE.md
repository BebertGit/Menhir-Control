# Menhir Control: full guide

Short version: [README](../README.md).

A web dashboard that controls five menhirs in TouchDesigner. Each menhir has its own page with three faders: **LED**, **SCREEN** and **VOLUME**. It works on a computer, a tablet or a phone, and several dashboards can be open at once.

```
 Dashboards (browser)              MQTT broker                TouchDesigner
 ┌──────────────────────┐  MQTT    ┌──────────────┐  MQTT     ┌────────────────────────────┐
 │ Menhir 1 … 5         │  over    │              │  tcp      │ menhir_OSC (Base COMP)     │
 │ LED / SCREEN / VOLUME├─────────►│  retains the ├──────────►│  MQTT Client DAT → table   │
 │ faders, 0 … 1        │◄─────────┤  last values │  1883     │  → CHOPs → 5 outputs       │
 └──────────────────────┘ WebSocket└──────────────┘           └────────────────────────────┘
```

The dashboard publishes each fader to its own topic on your MQTT broker; TouchDesigner subscribes to them. Browsers can only reach a broker through its **WebSocket** listener, while TouchDesigner uses the normal MQTT port. Every dashboard also subscribes, so two phones stay in step, and a dashboard opened later picks up the current values from the broker.

---

## Contents

| Path | What it is |
| --- | --- |
| `index.html` | The dashboard page |
| `js/config.js` | **Show settings: broker address, login, topic prefix, names** |
| `js/app.js` | Pages, faders, navigation, sync, ⚙ settings panel |
| `js/mqtt-link.js` | MQTT 3.1.1 over WebSocket (built in, no library or internet needed) |
| `js/ws-link.js` | Direct link to TouchDesigner without a broker, for testing |
| `css/dashboard.css` | Dashboard components and the **five menhir colours** |
| `css/core.css`, `css/theme-*.css`, `js/theme-toggle.js`, `assets/` | Shared style guide (two themes, switched with the ⚔ button) |
| `menhir_OSC.tox` | The receiving COMP, ready to drop into TouchDesigner |
| `touchdesigner/build_monolith_comp.py` | Script that builds the same COMP from scratch |
| `serve.py`, `start-dashboard.bat` | Serves the dashboard |

---

## Setup checklist (for the tech)

### 1. Broker: open a WebSocket listener

TouchDesigner connects with plain MQTT (usually port 1883). **Browsers can't**: the broker needs a WebSocket listener too. Most brokers have one; it may only need switching on.

| Broker | Dashboard address |
| --- | --- |
| Mosquitto | `ws://<broker-ip>:9001` with the config below |
| EMQX | `ws://<broker-ip>:8083/mqtt` (on by default) |
| HiveMQ | `ws://<broker-ip>:8000/mqtt` (enable the WebSocket listener) |
| RabbitMQ | `ws://<broker-ip>:15675/ws` (`rabbitmq_web_mqtt` plugin) |

Mosquitto (`mosquitto.conf`):

```conf
listener 1883
listener 9001
protocol websockets

allow_anonymous false
password_file /etc/mosquitto/passwd
acl_file /etc/mosquitto/acl
```

If the dashboard is served over **https**, the browser requires `wss://` (a TLS WebSocket listener with a certificate). Over plain `http`, `ws://` is fine.

### 2. Broker: a user for the dashboard

The dashboard's password sits in `js/config.js` or in the browser, so **anyone who can open the page can read it**. Give the dashboard its own user, limited to its topics. Mosquitto `acl` example:

```conf
user menhir-dashboard
topic readwrite menhir/#

user touchdesigner
topic read menhir/#
```

### 3. Dashboard: fill in `js/config.js`

```js
transport: "mqtt",
mqtt: {
    url: "ws://192.168.1.10:9001",   // the broker's WebSocket address from step 1
    username: "menhir-dashboard",
    password: "…",
    topicPrefix: "menhir",           // topics: menhir/<1-5>/<led|screen|volume>
    retain: true,
    qos: 0,
    keepalive: 30,
},
```

Then serve the folder: `start-dashboard.bat` / `python serve.py` on any computer on the show network, or copy the files to any web server (they're static). Open the page: the tag at the top right shows **MQTT · on**.

### 4. TouchDesigner: the COMP

1. Drag `menhir_OSC.tox` into the network, or build it with the script (see [Building the COMP](#building-the-comp)).
2. Select `menhir_OSC`, open its parameters, page **Broker**:

   | Parameter | Example |
   | --- | --- |
   | Broker address | `tcp://192.168.1.10:1883` (or `ssl://…:8883`) |
   | Username / Password | the TouchDesigner user from step 2 |
   | Topic prefix | `menhir`, the same as `topicPrefix` in `config.js` |
   | MQTT on | on |
   | Direct WebSocket | on/off: the no-broker test link on port 9980 |

   Changing them reconnects straight away. `menhir_OSC/mqtt_status` shows the last event, for example `21:14:34  connected, subscribed to menhir/+/+`.
3. Move a fader: the matching row changes in `menhir_OSC/osc_values`, and the outputs follow.

### 5. Test from the show network

Open the dashboard on a phone and on a computer at the same time: moving a fader on one moves it on the other. That proves the broker path both ways.

---

## Topics and messages

| Topic | Payload |
| --- | --- |
| `menhir/<1-5>/led` | value as text, 0–1, 3 decimals: `0.523` |
| `menhir/<1-5>/screen` | same |
| `menhir/<1-5>/volume` | same |

- Published with **retain** (setting `retain`), so the broker always holds the latest value of all 15 topics. QoS 0 by default (`qos: 1` is supported).
- At most ~60 messages a second per fader while it moves, always ending on the final value.
- **On connect**, the dashboard subscribes to `menhir/+/+` and takes the values the broker holds. Any topic the broker has no value for yet is published from the dashboard, so the broker starts complete.
- Values from other dashboards move the faders here. A fader you are holding isn't moved under your finger.
- If the connection drops, the dashboard reconnects on its own (0.5 s, growing to 10 s) and syncs again.
- Anything else on the network can publish to the same topics (a lighting desk, a script); TouchDesigner and every dashboard will follow. TouchDesigner also accepts `{"value": 0.5}` as a payload.

---

## Changing settings without editing files

`js/config.js` holds the defaults for everyone. On a single device you can override them:

- **⚙ button** (top right): broker address, username, password, topic prefix, or the direct TouchDesigner link. **Save & connect** stores them in that browser only; **Use config.js** removes them. The ⚙ button is underlined while saved settings are in use. The panel's first line shows the connection state or the reason it failed (wrong password, unreachable, refused subscription).
- **Page address:** `?broker=ws://10.0.0.5:9001`, `?user=…`, `?prefix=…`. Handy for bookmarks. The password can't be put in the address.

---

## Using the dashboard

- **Pages:** tabs M01–M05 (bottom bar on phones), keys `1`–`5`, `←` `→`, or swipe sideways on a phone or tablet.
- **Faders:** 0 to 1. While you hold one, its box lights up in the page colour. Double-click (or double-tap) a fader to set it back to 0. **Reset** sets the whole page to 0.
- **Tab dots:** a dot on a tab means that menhir has at least one value above 0.
- **Values are kept in the browser** too, so a dashboard that reconnects to an empty broker (after a broker restart) restores them.
- **Outgoing messages** (bottom of the page): the last 50 topics and values sent. Greyed lines marked "not sent" were made while disconnected.
- **⚔ button:** switches between the classic (light) and medieval (dark) themes.

---

## TouchDesigner

### What the COMP contains

```
mqttclient1 (MQTT Client DAT)            ← subscribes to <prefix>/+/+ on the broker
  └ mqttclient1_callbacks  parses each message
webserver1 (Web Server DAT, port 9980)   ← direct link, no broker (testing)
  └ webserver1_callbacks
both write into
osc_values (Table DAT)       one row per parameter: monolith_2_param3  0.52
  → values (DAT to CHOP)     15 channels
  → all_values (Null CHOP)
  → select_mN → lag_mN → monolithN (Null CHOP) → outN     for N = 1 … 5
mqtt_status (Text DAT)       last broker event
broker_settings (Parameter Execute DAT)  reconnects when the Broker page changes
clients (Table DAT)          dashboards connected directly
menhir_colors (Table DAT)    each menhir's colour: r g b (0–1) and hex
```

Inside TouchDesigner the names stay `monolith…` / `param1–3`, so references made before the switch to MQTT keep working. `lag_mN` smooths changes over 0.05 s; set `LAG_SECONDS = 0` in the script to turn it off.

### Outputs

The COMP has **5 CHOP outputs**, one per menhir. Each output's chain is coloured with the menhir's colour, and hovering an output connector shows its label. Every output has 3 channels, 0 to 1:

| Output | Null CHOP | Menhir | Colour | Hex | TD colour (r g b) |
| --- | --- | --- | --- | --- | --- |
| 1 | `monolith1` | Menhir 1 | red | `#CC3333` | 0.8  0.2008  0.2008 |
| 2 | `monolith2` | Menhir 2 | amber | `#B68729` | 0.714  0.5298  0.1614 |
| 3 | `monolith3` | Menhir 3 | green | `#33CC33` | 0.2008  0.8  0.2008 |
| 4 | `monolith4` | Menhir 4 | blue | `#3494C3` | 0.2058  0.5786  0.765 |
| 5 | `monolith5` | Menhir 5 | violet | `#8729B6` | 0.5298  0.1614  0.714 |

| Channel | Dashboard fader | MQTT topic word |
| --- | --- | --- |
| `param1` | LED | `led` |
| `param2` | SCREEN | `screen` |
| `param3` | VOLUME | `volume` |

The colours come from TouchDesigner's operator colour palette (`Config/opColorPalette.def` in the install folder), so they can be picked as node colours too.

### Connecting to your patch

- **Wires:** connect `menhir_OSC`'s outputs. Use a **Math CHOP** to scale 0–1 to the real range (for example 0–255 for DMX, or −60–0 dB for volume).
- **References:** drag a channel onto a parameter → **CHOP Reference**, or type an expression:
  ```python
  op('menhir_OSC/monolith2')['param3']     # Menhir 2 VOLUME
  ```
- **Colours in visuals:** `op('menhir_OSC/menhir_colors')['monolith4', 'hex']`, or the `r` `g` `b` columns.

### Building the COMP

Open the Textport (`Alt+T`) and run, with the real path to this folder:

```python
exec(open(r'C:\path\to\menhir-control\touchdesigner\build_monolith_comp.py', encoding='utf-8').read())
```

It builds `/project1/menhir_OSC` and prints what it set up. No `/project1`? Paste the script into a Text DAT and right-click it → **Run Script**: it builds next to the Text DAT. Running it again rebuilds the COMP with the same name and path, so references keep working.

The settings at the top of the script (`BROKER`, `USERNAME`, `PASSWORD`, `TOPIC_PREFIX`) only pre-fill the **Broker** page; leave them empty and fill the page in TouchDesigner instead if you'd rather not keep a password in the file.

To update `menhir_OSC.tox`, right-click the COMP → **Save Component .tox**, or set `TOX_PATH` in the script and run it again. Clear the Broker page's password before saving a `.tox` you'll share.

---

## Without a broker (testing on one computer)

Set `transport: "websocket"` in `js/config.js`, pick **TouchDesigner directly** in the ⚙ panel, or open `http://localhost:8765/?ws=ws://localhost:9980`. The dashboard then talks straight to the COMP's Web Server DAT on port 9980 (tag **WS · on**), sending JSON text: `{"address": "/monolith/2/param3", "args": [0.52]}`. No sync between dashboards in this mode.

---

## Network

| Port | Where | For |
| --- | --- | --- |
| 8765 | computer running `serve.py` | the dashboard page |
| broker WebSocket port (e.g. 9001) | broker | dashboards |
| 1883 (or 8883 with TLS) | broker | TouchDesigner |
| 9980 | TouchDesigner computer | direct link only |

On Windows, open a port with an **administrator** PowerShell, for example for `serve.py`:

```powershell
New-NetFirewallRule -DisplayName "Menhir dashboard" -Direction Inbound -Protocol TCP -LocalPort 8765 -Action Allow -Profile Private
```

Use `-Profile Any` if Windows lists the network as *Public*.

**School, venue and public Wi-Fi (eduroam and similar) usually block devices from reaching each other.** Put the broker, the TouchDesigner computer and the phones on the show network or a dedicated router.

---

## Customizing

| What | Where |
| --- | --- |
| Broker, login, topic prefix, retain, QoS | `js/config.js` → `mqtt` (and the COMP's Broker page) |
| Page title word, fader labels | `js/config.js` → `name`, `params[].label` |
| Topic words | `js/config.js` → `params[].key` **and** `PARAM_KEYS` in the script |
| Number of menhirs | `js/config.js` → `menhirs` **and** `MONOLITHS` in the script |
| Fader range, Reset value | `CONFIG` at the top of `js/app.js` |
| Page colours | `[data-page]` rules at the top of `css/dashboard.css` **and** `PAGE_COLORS` in the script |

After changing the script, run it again in TouchDesigner.

---

## Troubleshooting

Open the ⚙ panel: its first line says what the connection is doing.

| Symptom | Check |
| --- | --- |
| "cannot reach ws://…" | Is that the broker's **WebSocket** port (not 1883)? Does the address need a path such as `/mqtt`? Firewall on the broker? |
| "no answer from broker" | The address answers WebSocket but not MQTT: usually the wrong port or path. |
| "wrong username or password" / "not authorised" | The broker user; check its ACL allows `menhir/#`. |
| "not allowed to subscribe" | The ACL lets the dashboard publish but not read: dashboards won't sync, TouchDesigner still works. |
| Works on `http://` but not `https://` | Browsers block `ws://` from https pages: use the broker's `wss://` listener. |
| Dashboard on, TouchDesigner doesn't move | `menhir_OSC/mqtt_status`; Broker page address uses `tcp://` and port 1883; same topic prefix on both sides. Watch the topics with `mosquitto_sub -h <broker> -t 'menhir/#' -v`. |
| Values move in `osc_values` but not in the patch | Look at the `monolithN` Null CHOPs. Your references must point inside `menhir_OSC`. |
| Changes to the files don't show | Reload without cache with **Ctrl+Shift+R**. |

---

## Status

- **Dashboard (MQTT):** tested in the in-app Chrome browser against a stand-in MQTT-over-WebSocket broker: publish with retain, two dashboards syncing each other, retained values loaded by a fresh dashboard, username/password accepted and refused, broker restart with automatic reconnect and resync, and the ⚙ panel on desktop and at 360 × 800. **Not yet tested against a real broker** (Mosquitto, EMQX…): do that first on the show network.
- **TouchDesigner (MQTT):** the generated callback code was tested in Python with stand-in TouchDesigner objects (topic parsing, bad topics and payloads ignored, reconnect on settings change). The script hasn't been run in TouchDesigner since MQTT was added, and `menhir_OSC.tox` in the repo is the earlier WebSocket-only build until it is re-saved from the new script.
- **Direct WebSocket mode:** same message format as before, checked against a stand-in receiver.

---

## Credits

Visual style from Hubert Crépin's style guide (`css/core.css`, themes, pixel art in `assets/`). Fonts are loaded from Google Fonts (Doto, Pixelify Sans, Space Grotesk, VT323), so the dashboard needs internet access for the fonts. Without it, it still works with fallback fonts.
