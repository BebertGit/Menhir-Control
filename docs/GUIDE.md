# Menhir Control: full guide

Short version: [README](../README.md).

A web dashboard that controls five menhirs in TouchDesigner. Each menhir has its own page with three faders: **LED**, **SCREEN** and **VOLUME**. It works on a computer, a tablet or a phone.

```
 Browser (dashboard)                         TouchDesigner
 ┌──────────────────────┐   WebSocket   ┌──────────────────────────────────┐
 │ Menhir 1 … 5         │  port 9980    │ menhir_OSC (Base COMP)           │
 │ LED / SCREEN / VOLUME├──────────────►│  Web Server DAT → table → CHOPs  │
 │ faders, 0 … 1        │  JSON, OSC-   │  5 outputs, one per menhir       │
 └──────────────────────┘  style addr.  └──────────────────────────────────┘
```

A browser can't send UDP OSC, so the dashboard sends OSC-style messages over a WebSocket to a **Web Server DAT** inside TouchDesigner. Nothing else needs to be installed or run between the two.

---

## Contents

| Path | What it is |
| --- | --- |
| `index.html` | The dashboard page |
| `js/app.js` | Pages, faders, navigation. **Settings are in `CONFIG` at the top** |
| `js/osc.js` | WebSocket connection: sending, auto-reconnect, status |
| `css/dashboard.css` | Dashboard components and the **five menhir colours** |
| `css/core.css`, `css/theme-*.css`, `js/theme-toggle.js`, `assets/` | Shared style guide (two themes, switched with the ⚔ button) |
| `menhir_OSC.tox` | **The receiving COMP, ready to drop into TouchDesigner** |
| `touchdesigner/build_monolith_comp.py` | Script that builds the same COMP from scratch (to rebuild or change it) |
| `serve.py`, `start-dashboard.bat` | Serves the dashboard locally |

---

## Quick start

Needs **TouchDesigner 2023 or newer** and **Python 3.7+** for the local server. Firefox, Chrome, Edge or Safari for the dashboard.

1. **Add the COMP to TouchDesigner.** Drag `menhir_OSC.tox` from the file explorer into your network. It appears as `menhir_OSC` and starts listening on port 9980 straight away.

   **Or build it with the script**, for example after changing a setting. Open the Textport (`Alt+T`) and run, with the real path to this folder:
   ```python
   exec(open(r'C:\path\to\menhir-control\touchdesigner\build_monolith_comp.py', encoding='utf-8').read())
   ```
   The Textport prints `[menhir_OSC] built /project1/menhir_OSC`.
   No `/project1` in your project? Paste the script into a Text DAT instead, then right-click it → **Run Script**. That builds the COMP next to the Text DAT.

   Keep the COMP named `menhir_OSC`: the paths in this README use that name.
2. **Start the dashboard.** Double-click `start-dashboard.bat`, or run `python serve.py`. It opens **http://localhost:8765** in the browser.
3. **Check the connection.** The tag at the top right turns to **OSC · on**. Move a fader: the matching row changes in the `osc_values` table inside the COMP.
4. **Connect the outputs** to your patch (see below), and save the `.toe`.

The dashboard also works without a server: double-click `index.html`. It then connects to `ws://localhost:9980`.

---

## Using the dashboard

- **Pages:** tabs M01–M05 (bottom bar on phones), keys `1`–`5`, `←` `→`, or swipe sideways on a phone or tablet.
- **Faders:** 0 to 1. While you hold one, its box lights up in the page colour. Double-click (or double-tap) a fader to set it back to 0. **Reset** sets the whole page to 0.
- **Tab dots:** a dot on a tab means that menhir has at least one value above 0.
- **Values are kept in the browser** (localStorage) and restored on reload. When the connection opens, all 15 values are sent, so TouchDesigner always matches the faders.
- **Outgoing OSC** (bottom of the page): the last 50 messages. Greyed lines marked "not sent" were made while disconnected.
- **⚔ button:** switches between the classic (light) and medieval (dark) themes.

---

## TouchDesigner

### What the script builds

`menhir_OSC` (Base COMP), rebuilt with the same name and path each time the script runs, so existing references keep working:

```
webserver1 (Web Server DAT, port 9980)  ← the dashboard connects here
  └ webserver1_callbacks  parses each message into
osc_values (Table DAT)       one row per parameter: monolith_2_param3  0.52
  → values (DAT to CHOP)     15 channels
  → all_values (Null CHOP)
  → select_mN → lag_mN → monolithN (Null CHOP) → outN     for N = 1 … 5
clients (Table DAT)          dashboards currently connected
menhir_colors (Table DAT)    each menhir's colour: r g b (0–1) and hex
```

`lag_mN` smooths changes over 0.05 s; set `LAG_SECONDS = 0` in the script to turn it off.

### Outputs

The COMP has **5 CHOP outputs**, one per menhir. Each output's chain is coloured with the menhir's colour, and hovering an output connector shows its label. Every output has 3 channels, 0 to 1:

| Output | Null CHOP | Menhir | Colour | Hex | TD colour (r g b) |
| --- | --- | --- | --- | --- | --- |
| 1 | `monolith1` | Menhir 1 | red | `#CC3333` | 0.8  0.2008  0.2008 |
| 2 | `monolith2` | Menhir 2 | amber | `#B68729` | 0.714  0.5298  0.1614 |
| 3 | `monolith3` | Menhir 3 | green | `#33CC33` | 0.2008  0.8  0.2008 |
| 4 | `monolith4` | Menhir 4 | blue | `#3494C3` | 0.2058  0.5786  0.765 |
| 5 | `monolith5` | Menhir 5 | violet | `#8729B6` | 0.5298  0.1614  0.714 |

| Channel | Dashboard fader |
| --- | --- |
| `param1` | LED |
| `param2` | SCREEN |
| `param3` | VOLUME |

The colours come from TouchDesigner's operator colour palette (`Config/opColorPalette.def` in the install folder), so they can be picked as node colours too.

### Connecting to your patch

- **Wires:** connect `menhir_OSC`'s outputs. Use a **Math CHOP** to scale 0–1 to the real range (for example 0–255 for DMX, or −60–0 dB for volume).
- **References:** drag a channel onto a parameter → **CHOP Reference**, or type an expression:
  ```python
  op('menhir_OSC/monolith2')['param3']     # Menhir 2 VOLUME
  ```
- **Colours in visuals:** `op('menhir_OSC/menhir_colors')['monolith4', 'hex']`, or the `r` `g` `b` columns.

### Saving a .tox

`menhir_OSC.tox` in this repo was built with the script. To make a new one after changes, right-click the COMP → **Save Component .tox**. Or set `TOX_PATH` near the top of the script and run it again: it saves the `.tox` as well.

The repo's `.tox` holds one unused extra DAT, `webserver1_callbacks1` (a default template TouchDesigner adds to a new Web Server DAT). It does nothing; the current script reuses that DAT, so new builds don't have it.

---

## Messages

Each fader move sends one WebSocket **text** message, at most once per screen frame per fader:

```json
{"address": "/monolith/2/param3", "args": [0.52]}
```

- Address `/monolith/<1-5>/param<1-3>` (menhir number, parameter number); value 0.0–1.0, sent with 3 decimals.
- On connect, all 15 current values are sent.
- If the connection drops, the dashboard retries on its own (0.5 s, growing to 5 s). TouchDesigner can start before or after the page.
- Anything that speaks this format can replace the TouchDesigner side, for example a bridge to real UDP OSC.

---

## Network setups

| Setup | How |
| --- | --- |
| Dashboard and TouchDesigner on the **same computer** | Nothing to do. Works on any network, eduroam included. |
| **Phone or tablet** as the controller | Same network as the TouchDesigner computer. Open the "other devices" address that `serve.py` prints, for example `http://192.168.1.20:8765`. The page connects back to that same computer on port 9980. |
| TouchDesigner on a **different computer** from the server | Add `?ws=` to the page address: `http://localhost:8765/?ws=ws://192.168.1.30:9980` |

For other devices, the TouchDesigner computer must accept connections on **8765** (dashboard) and **9980** (TouchDesigner). On Windows, run this in an **administrator** PowerShell:

```powershell
New-NetFirewallRule -DisplayName "Menhir dashboard" -Direction Inbound -Protocol TCP -LocalPort 8765,9980 -Action Allow -Profile Private
```

Use `-Profile Any` if Windows lists the network as *Public*. Remove the rule afterwards with `Remove-NetFirewallRule -DisplayName "Menhir dashboard"`.

**School, venue and public Wi-Fi (eduroam and similar) usually block devices from reaching each other**, whatever the firewall says. For a show, use a dedicated router, or a phone hotspot that both devices join.

---

## Customizing

All dashboard settings are in `CONFIG` at the top of `js/app.js`:

| Setting | Default | |
| --- | --- | --- |
| `name` | `"Menhir"` | Page titles |
| `paramLabels` | `["LED", "Screen", "Volume"]` | Fader labels (shown in capitals) |
| `monoliths`, `params` | `5`, `3` | Number of pages and faders per page |
| `min`, `max`, `step`, `default` | `0`, `1`, `0.001`, `0` | Fader range; `default` is the Reset value |
| `address` | `/monolith/m/param p` | OSC-style address pattern |
| `wsUrl` | same host, port 9980 | TouchDesigner address; `?ws=` overrides it |

**Keep the two sides in step.** If you change the number of menhirs or parameters, the colours, or the address pattern, change these in `touchdesigner/build_monolith_comp.py` as well, then run it again:

- colours: the `[data-page]` rules at the top of `css/dashboard.css`, and `PAGE_COLORS` in the script;
- counts: `MONOLITHS` and `PARAMS` in the script;
- labels: `PARAM_LABELS` in the script;
- port: `wsUrl` in `js/app.js`, and `PORT` in the script.

---

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Tag stays **OSC · off** | Is `menhir_OSC/webserver1` **Active**, on port 9980? Is another operator or program using 9980? Only one can. |
| Page loads on the computer but not on a phone | The firewall rule above, both devices on the same network, and no client isolation on the Wi-Fi. `localhost` on a phone means the phone itself, so it never works there. |
| Changes to the files don't show | Reload without cache with **Ctrl+Shift+R**. `serve.py` disables caching, but other servers may not. |
| Values move in `osc_values` but not in the patch | Look at the `monolithN` Null CHOPs. Your references must point inside `menhir_OSC`. |
| The Textport script stops with an error | Paste the error into your notes or an issue. Running the script again is safe: it rebuilds the COMP. |

**Status:** the dashboard was tested in Chrome and Firefox 161, on desktop and at a 360 × 800 phone size, including the WebSocket messages against a stand-in receiver. `menhir_OSC.tox` was built by running the script in TouchDesigner; its contents (colours, labels, callbacks, active Web Server DAT) were checked with `toeexpand`. Test the full link (dashboard → TouchDesigner) once on the show machine before the show.

---

## Credits

Visual style from Hubert Crépin's style guide (`css/core.css`, themes, pixel art in `assets/`). Fonts are loaded from Google Fonts (Doto, Pixelify Sans, Space Grotesk, VT323), so the dashboard needs internet access for the fonts. Without it, it still works with fallback fonts.
