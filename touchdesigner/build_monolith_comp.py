"""
Build the Menhir receiver COMP in TouchDesigner.

How to run (any one):
  A. Textport (Alt+T):
       exec(open(r'<path to this file>', encoding='utf-8').read())
     -> builds in /project1
  B. Paste this file into a Text DAT, right-click it > Run Script
     -> builds next to that Text DAT
  C. Copy this whole file, then in the Textport:  exec(ui.clipboard)
     (copy nothing else in between, or the clipboard no longer holds the script)

It builds a Base COMP named "menhir_OSC":

  webserver1 (Web Server DAT, port 9980)  <- the dashboard connects here
      callbacks write each message into
  osc_values (Table DAT)                   one row per parameter: name, value
      -> values (DAT to CHOP)              15 channels: monolith_1_param1 ...
      -> all_values (Null CHOP)
      -> select_m1..m5 -> lag_m1..m5 -> monolith1..5 (Null CHOPs) -> out1..out5
  menhir_colors (Table DAT)                each menhir's colour: r g b (0..1) and hex

The COMP has 5 CHOP outputs, one per menhir, each with 3 channels (0..1):
  param1 = LED, param2 = SCREEN, param3 = VOLUME
Each output's chain is coloured with that menhir's dashboard colour.
Use them with a CHOP Reference, e.g. Menhir 2 VOLUME:
  op('menhir_OSC/monolith2')['param3']

Running it again rebuilds the COMP (same name and path, so references keep working).
"""

NAME = 'menhir_OSC'      # same name as menhir_OSC.tox in the repo
PORT = 9980
MONOLITHS = 5
PARAMS = 3
PARAM_LABELS = ['LED', 'SCREEN', 'VOLUME']   # param1..3, as on the dashboard
LAG_SECONDS = 0.05   # smoothing; set 0 for none

# Optional: also save the finished COMP as a .tox, e.g. r'C:\shows\menhir\menhir_OSC.tox'
TOX_PATH = ''

# One colour per menhir, from TouchDesigner's operator colour palette
# (Config/opColorPalette.def). The dashboard pages use the same colours
# (css/dashboard.css, [data-page] rules): change both together.
PAGE_COLORS = [
	(0.8, 0.2008, 0.2008),          # 1 red     #CC3333
	(0.714, 0.529788, 0.161364),    # 2 amber   #B68729
	(0.2008, 0.8, 0.2008),          # 3 green   #33CC33
	(0.205785, 0.578595, 0.765),    # 4 blue    #3494C3
	(0.529788, 0.161364, 0.714),    # 5 violet  #8729B6
]
COLOR_NAMES = ['red', 'amber', 'green', 'blue', 'violet']

# Run from a Text DAT: builds next to it. Run from the Textport: builds in /project1.
FROM_DAT = getattr(me, 'isDAT', False) and me.parent() is not None
TARGET = me.parent() if FROM_DAT else op('/project1')


CALLBACKS = r'''
# Web Server DAT callbacks, written by build_monolith_comp.py
# The dashboard sends JSON text: {"address": "/monolith/2/param3", "args": [0.52]}
import json


def onHTTPRequest(dat, request, response):
	response['statusCode'] = 200
	response['statusReason'] = 'OK'
	response['data'] = 'Menhir receiver: connect a WebSocket to this port.'
	return response


def onWebSocketOpen(dat, client, uri):
	t = op('clients')
	if t.row(client) is None:
		t.appendRow([client])
	return


def onWebSocketClose(dat, client):
	t = op('clients')
	if t.row(client) is not None:
		t.deleteRow(client)
	return


def onWebSocketReceiveText(dat, client, data):
	try:
		msg = json.loads(data)
	except Exception:
		return
	addr = msg.get('address')
	args = msg.get('args') or []
	if not isinstance(addr, str) or not args:
		return
	try:
		value = float(args[0])
	except (TypeError, ValueError):
		return
	name = addr.strip('/').replace('/', '_')     # /monolith/2/param3 -> monolith_2_param3
	t = op('osc_values')
	if t.row(name) is None:
		t.appendRow([name, value])
	else:
		t[name, 1] = value
	return


def onWebSocketReceiveBinary(dat, client, data):
	return


def onWebSocketReceivePing(dat, client, data):
	dat.webSocketSendPong(client, data=data)
	return


def onWebSocketReceivePong(dat, client, data):
	return


def onServerStart(dat):
	return


def onServerStop(dat):
	return
'''


def set_menu(par, word):
	"""Pick a menu entry whose label contains `word` (labels are stable across builds)."""
	for i, label in enumerate(par.menuLabels):
		if word.lower() in label.lower():
			par.menuIndex = i
			return
	print('[menhir_OSC] could not set', par.name, 'to', word, '- options:', par.menuLabels)


def set_par(o, name, value):
	p = getattr(o.par, name, None)
	if p is None:
		print('[menhir_OSC] no parameter', name, 'on', o.path)
	else:
		p.val = value


def build():
	old = TARGET.op(NAME)
	if old is not None:
		old.destroy()

	comp = TARGET.create(baseCOMP, NAME)
	if FROM_DAT:
		comp.nodeX, comp.nodeY = me.nodeX + 200, me.nodeY
	comp.color = (0.61, 0.29, 0.16)   # terracotta, like the dashboard accent

	# --- WebSocket server -------------------------------------------------
	ws = comp.create(webserverDAT, 'webserver1')
	ws.par.port = PORT
	ws.nodeX, ws.nodeY = 0, 0

	# TouchDesigner gives a new Web Server DAT its own docked callbacks DAT
	# with a default template: reuse it rather than leaving a second one.
	cb = ws.par.callbacks.eval()
	if cb is None:
		cb = comp.create(textDAT, 'webserver1_callbacks')
		cb.nodeX, cb.nodeY = 0, 200
	cb.text = CALLBACKS.strip() + '\n'
	ws.par.callbacks = cb.name

	clients = comp.create(tableDAT, 'clients')     # connected dashboards
	clients.clear()
	clients.nodeX, clients.nodeY = 0, -200

	# --- Values table, pre-filled so channel order is stable --------------
	table = comp.create(tableDAT, 'osc_values')
	table.clear()
	for m in range(1, MONOLITHS + 1):
		for p in range(1, PARAMS + 1):
			table.appendRow(['monolith_{}_param{}'.format(m, p), 0])
	table.nodeX, table.nodeY = 200, 0

	values = comp.create(dattoCHOP, 'values')
	values.par.dat = table.name
	set_menu(values.par.output, 'row')          # Channel per Row
	set_menu(values.par.firstrow, 'values')     # first row is data, not names
	set_menu(values.par.firstcolumn, 'names')   # first column holds channel names
	values.nodeX, values.nodeY = 400, 0

	allv = comp.create(nullCHOP, 'all_values')
	allv.inputConnectors[0].connect(values)
	allv.nodeX, allv.nodeY = 600, 0

	# --- Colour reference table --------------------------------------------
	colors = comp.create(tableDAT, 'menhir_colors')
	colors.clear()
	colors.appendRow(['menhir', 'name', 'r', 'g', 'b', 'hex'])
	for m in range(1, MONOLITHS + 1):
		r, g, b = PAGE_COLORS[(m - 1) % len(PAGE_COLORS)]
		colors.appendRow(['monolith{}'.format(m), COLOR_NAMES[(m - 1) % len(COLOR_NAMES)], r, g, b,
			'#{:02X}{:02X}{:02X}'.format(round(r * 255), round(g * 255), round(b * 255))])
	colors.nodeX, colors.nodeY = 200, -200

	# --- One chain + output per menhir -------------------------------------
	for m in range(1, MONOLITHS + 1):
		y = 300 - (m - 1) * 150
		color = PAGE_COLORS[(m - 1) % len(PAGE_COLORS)]
		color_name = COLOR_NAMES[(m - 1) % len(COLOR_NAMES)]

		sel = comp.create(selectCHOP, 'select_m{}'.format(m))
		sel.inputConnectors[0].connect(allv)
		sel.par.channames = 'monolith_{}_*'.format(m)
		sel.par.renamefrom = 'monolith_{}_*'.format(m)
		sel.par.renameto = '*'                    # -> param1, param2, param3
		sel.nodeX, sel.nodeY = 800, y

		lag = comp.create(lagCHOP, 'lag_m{}'.format(m))
		lag.inputConnectors[0].connect(sel)
		set_par(lag, 'lag1', LAG_SECONDS)
		set_par(lag, 'lag2', LAG_SECONDS)
		lag.nodeX, lag.nodeY = 1000, y

		null = comp.create(nullCHOP, 'monolith{}'.format(m))
		null.inputConnectors[0].connect(lag)
		null.nodeX, null.nodeY = 1200, y

		out = comp.create(outCHOP, 'out{}'.format(m))
		out.inputConnectors[0].connect(null)
		# Shown when hovering the COMP's output connector
		set_par(out, 'label', 'Menhir {} ({}): {}'.format(m, color_name, ' / '.join(PARAM_LABELS)))
		set_par(out, 'connectorder', m)
		out.nodeX, out.nodeY = 1400, y

		# The whole chain, output included, takes the menhir's colour
		for o in (sel, lag, null, out):
			o.color = color
		out.comment = 'Menhir {} - {}'.format(m, color_name)

	ws.par.active = True
	print('[menhir_OSC] built {} - dashboard should connect to ws://localhost:{}'.format(comp.path, PORT))

	if TOX_PATH:
		comp.save(TOX_PATH, createFolders=True)
		print('[menhir_OSC] saved', TOX_PATH)
	return comp


build()
