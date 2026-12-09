# Menhir Control

Web dashboard that controls five menhirs in TouchDesigner over **MQTT**. One page per menhir, three faders each: **LED**, **SCREEN**, **VOLUME** (0–1). Works on a computer, tablet or phone; several dashboards stay in sync.

```
dashboards ──MQTT over WebSocket──► your broker ──MQTT (tcp 1883)──► TouchDesigner (menhir_OSC)
```

## Setup

1. **Broker:** enable its WebSocket listener (Mosquitto: `listener 9001` + `protocol websockets`) and create a user for the dashboard, limited to `menhir/#`.
2. **Dashboard:** put the broker's WebSocket address and login in [`js/config.js`](js/config.js), then serve the folder: double-click [`start-dashboard.bat`](start-dashboard.bat) (or `python serve.py`) and open http://localhost:8765. The tag at the top right shows **MQTT · on**. Settings can also be changed per device with the ⚙ button.
3. **TouchDesigner:** add the COMP (drag [`menhir_OSC.tox`](menhir_OSC.tox), or run [`touchdesigner/build_monolith_comp.py`](touchdesigner/build_monolith_comp.py)), then fill in its **Broker** parameter page: `tcp://<broker-ip>:1883`, login, topic prefix `menhir`.

## Topics

`menhir/<1-5>/led`, `menhir/<1-5>/screen`, `menhir/<1-5>/volume`. Payload: the value as text, `0.523`. Published with retain.

## Outputs

`menhir_OSC` has 5 CHOP outputs, one per menhir, each with `param1` = LED, `param2` = SCREEN, `param3` = VOLUME.

| Output | Menhir | Colour |
| --- | --- | --- |
| 1 | Menhir 1 | red `#CC3333` |
| 2 | Menhir 2 | amber `#B68729` |
| 3 | Menhir 3 | green `#33CC33` |
| 4 | Menhir 4 | blue `#3494C3` |
| 5 | Menhir 5 | violet `#8729B6` |

```python
op('menhir_OSC/monolith2')['param3']   # Menhir 2 VOLUME
```

## Repo

| Path | |
| --- | --- |
| `js/config.js` | **Show settings**: broker, login, topics, names |
| `index.html`, `js/`, `css/`, `assets/` | Dashboard (no library, no build step) |
| `menhir_OSC.tox` | Receiving COMP for TouchDesigner |
| `touchdesigner/build_monolith_comp.py` | Script that rebuilds the COMP |
| `serve.py`, `start-dashboard.bat` | Local server |

**Full guide:** [docs/GUIDE.md](docs/GUIDE.md): setup checklist, broker examples, testing without a broker, customizing, troubleshooting.

Requires an MQTT broker with a WebSocket listener, TouchDesigner 2023+, Python 3.7+ (for `serve.py`) and a current browser.
