# Menhir Control

Web dashboard that controls five menhirs in TouchDesigner. One page per menhir, three faders each: **LED**, **SCREEN**, **VOLUME** (0–1). Works on a computer, tablet or phone.

The browser sends OSC-style messages over a WebSocket to a Web Server DAT inside TouchDesigner (port 9980). Nothing to install in between.

## Quick start

1. **TouchDesigner:** drag [`menhir_OSC.tox`](menhir_OSC.tox) into your network.
2. **Dashboard:** double-click [`start-dashboard.bat`](start-dashboard.bat) (or run `python serve.py`). It opens http://localhost:8765.
3. The tag at the top right shows **OSC · on**. Move a fader and wire the COMP's outputs into your patch.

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
| `index.html`, `js/`, `css/`, `assets/` | Dashboard (settings in `CONFIG` at the top of `js/app.js`) |
| `menhir_OSC.tox` | Receiving COMP for TouchDesigner |
| `touchdesigner/build_monolith_comp.py` | Script that rebuilds the COMP |
| `serve.py`, `start-dashboard.bat` | Local server |

**Full guide:** [docs/GUIDE.md](docs/GUIDE.md): message format, phone/tablet setup and firewall, customizing, troubleshooting.

Requires TouchDesigner 2023+, Python 3.7+ and a current browser.
