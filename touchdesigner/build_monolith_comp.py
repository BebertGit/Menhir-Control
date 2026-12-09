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

It builds a Base COMP named "menhir_OSC" that takes values two ways:

  mqttclient1 (MQTT Client DAT)            <- subscribes to menhir/+/+ on your broker
  webserver1  (Web Server DAT, port 9980)  <- or the dashboard connects here directly
      both callbacks write each value into
  osc_values (Table DAT)                   one row per parameter: name, value
      -> values (DAT to CHOP)              15 channels: monolith_1_param1 ...
      -> all_values (Null CHOP)
      -> select_m1..m5 -> lag_m1..m5 -> monolith1..5 (Null CHOPs) -> out1..out5
  menhir_colors (Table DAT)                each menhir's colour: r g b (0..1) and hex
  mqtt_status (Text DAT)                   last connection event from the broker

The broker is set on the COMP itself: select it, open the parameters, "Broker" page.
Changing them there reconnects; no need to run this script again.

MQTT topics (same as the dashboard, js/config.js):
  <prefix>/<menhir 1-5>/<led|screen|volume>   payload: the value as text, e.g. 0.523

The COMP has 5 CHOP outputs, one per menhir, each with 3 channels (0..1):
  param1 = LED, param2 = SCREEN, param3 = VOLUME
Each output's chain is coloured with that menhir's dashboard colour.
Use them with a CHOP Reference, e.g. Menhir 2 VOLUME:
  op('menhir_OSC/monolith2')['param3']

Running it again rebuilds the COMP (same name and path, so references keep working).
"""

NAME = 'menhir_OSC'      # same name as menhir_OSC.tox in the repo
MONOLITHS = 5
PARAM_LABELS = ['LED', 'SCREEN', 'VOLUME']   # param1..3, as on the dashboard
PARAM_KEYS = ['led', 'screen', 'volume']     # MQTT topic words: must match js/config.js
PARAMS = len(PARAM_KEYS)
LAG_SECONDS = 0.05   # smoothing; set 0 for none

# --- MQTT: starting values for the COMP's "Broker" page (editable there later) ---
# TouchDesigner talks plain MQTT to the broker (tcp://, usually port 1883),
# while browsers use the broker's WebSocket port (see js/config.js).
BROKER = ''              # e.g. 'tcp://192.168.1.10:1883'; empty = MQTT off until set
USERNAME = ''
PASSWORD = ''
TOPIC_PREFIX = 'menhir'

# --- Direct WebSocket (testing without a broker) ---
WEBSOCKET = True
PORT = 9980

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


# Shared by both callback DATs: write one value into osc_values
STORE = r'''
def store(m, p, value):
	name = 'monolith_{}_param{}'.format(m, p)
	t = op('osc_values')
	if t.row(name) is None:
		t.appendRow([name, value])
	else:
		t[name, 1] = value
'''


MQTT_CALLBACKS = (r'''
# MQTT Client DAT callbacks, written by build_monolith_comp.py
# Topics: <prefix>/<menhir>/<key>, payload: the value as text ("0.523")
import json
import time

KEYS = __KEYS__
MENHIRS = __MENHIRS__
''' + STORE + r'''

def prefix():
	return parent().par.Prefix.eval().strip().strip('/')


def status(text):
	op('mqtt_status').text = time.strftime('%H:%M:%S') + '  ' + text


def onConnect(dat):
	topic = prefix() + '/+/+'
	dat.subscribe(topic, qos=0)
	status('connected, subscribed to ' + topic)
	return


def onConnectFailure(dat, msg):
	status('connection failed: ' + str(msg))
	return


def onConnectionLost(dat, msg):
	status('connection lost: ' + str(msg))
	return


def onSubscribe(dat):
	return


def onSubscribeFailure(dat, msg):
	status('subscribe refused: ' + str(msg))
	return


def onUnsubscribe(dat):
	return


def onUnsubscribeFailure(dat, msg):
	return


def onPublish(dat, topic):
	return


def onMessage(dat, topic, payload, qos, retained, dup):
	head = prefix() + '/'
	if not topic.startswith(head):
		return
	parts = topic[len(head):].split('/')
	if len(parts) != 2 or parts[1].lower() not in KEYS:
		return
	try:
		m = int(parts[0])
	except ValueError:
		return
	if not 1 <= m <= MENHIRS:
		return
	if isinstance(payload, (bytes, bytearray)):
		payload = payload.decode('utf-8', 'replace')
	try:
		value = float(str(payload).strip())
	except ValueError:
		try:                                  # also accept {"value": 0.5}
			value = float(json.loads(payload)['value'])
		except Exception:
			return
	store(m, KEYS.index(parts[1].lower()) + 1, value)
	return
''').replace('__KEYS__', repr(PARAM_KEYS)).replace('__MENHIRS__', str(MONOLITHS))


WS_CALLBACKS = r'''
# Web Server DAT callbacks, written by build_monolith_comp.py
# The dashboard sends JSON text: {"address": "/monolith/2/param3", "args": [0.52]}
import json
''' + STORE + r'''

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
		parts = msg['address'].strip('/').split('/')    # monolith / 2 / param3
		m, p = int(parts[1]), int(parts[2].replace('param', ''))
		value = float(msg['args'][0])
	except Exception:
		return
	store(m, p, value)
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


PAREXEC_CALLBACKS = r'''
# Reconnect to the broker when a setting on the "Broker" page changes
def onValueChange(par, prev):
	if par.name in ('Broker', 'User', 'Password', 'Prefix'):
		op('mqttclient1').par.reconnect.pulse()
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


def callbacks_for(o, name, text, x, y):
	"""Fill the callbacks DAT TouchDesigner docks to a new DAT, or make one."""
	cb = o.par.callbacks.eval()
	if cb is None:
		cb = o.parent().create(textDAT, name)
		cb.nodeX, cb.nodeY = x, y
	cb.text = text.strip() + '\n'
	o.par.callbacks = cb.name
	return cb


def add_custom_pars(comp):
	page = comp.appendCustomPage('Broker')
	page.appendStr('Broker', label='Broker address')
	page.appendStr('User', label='Username')
	page.appendStr('Password', label='Password')
	page.appendStr('Prefix', label='Topic prefix')
	page.appendToggle('Mqtt', label='MQTT on')
	page.appendToggle('Websocket', label='Direct WebSocket (port {})'.format(PORT))
	for name, value in (('Broker', BROKER), ('User', USERNAME), ('Password', PASSWORD),
	                    ('Prefix', TOPIC_PREFIX), ('Mqtt', True), ('Websocket', WEBSOCKET)):
		p = getattr(comp.par, name)
		p.val = value
		p.default = value
	comp.par.Password.password = True
	comp.par.Broker.help = 'tcp://<ip>:1883 (plain MQTT), ssl://<ip>:8883, or ws://<ip>:<port>'


def build():
	old = TARGET.op(NAME)
	if old is not None:
		old.destroy()

	comp = TARGET.create(baseCOMP, NAME)
	if FROM_DAT:
		comp.nodeX, comp.nodeY = me.nodeX + 200, me.nodeY
	comp.color = (0.61, 0.29, 0.16)   # terracotta, like the dashboard accent
	add_custom_pars(comp)

	# --- MQTT client ---------------------------------------------------------
	mq = comp.create(mqttclientDAT, 'mqttclient1')
	mq.nodeX, mq.nodeY = 0, 400
	mq.par.netaddress.expr = "parent().par.Broker"
	mq.par.username.expr = "parent().par.User"
	mq.par.password.expr = "parent().par.Password"
	callbacks_for(mq, 'mqttclient1_callbacks', MQTT_CALLBACKS, 0, 600)

	mstat = comp.create(textDAT, 'mqtt_status')
	mstat.text = 'not connected' if BROKER else 'no broker set: fill in the Broker page'
	mstat.nodeX, mstat.nodeY = 200, 400

	pex = comp.create(parameterexecuteDAT, 'broker_settings')
	pex.text = PAREXEC_CALLBACKS.strip() + '\n'
	set_par(pex, 'op', '..')
	set_par(pex, 'pars', 'Broker User Password Prefix')
	set_par(pex, 'valuechange', True)
	set_par(pex, 'custom', True)
	set_par(pex, 'builtin', False)
	pex.nodeX, pex.nodeY = 400, 400

	# --- Direct WebSocket server ---------------------------------------------
	ws = comp.create(webserverDAT, 'webserver1')
	ws.par.port = PORT
	ws.nodeX, ws.nodeY = 0, 0
	callbacks_for(ws, 'webserver1_callbacks', WS_CALLBACKS, 0, 200)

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

	# Switch the inputs on last, once everything they write to exists
	ws.par.active.expr = "parent().par.Websocket"
	mq.par.active.expr = "parent().par.Mqtt and bool(parent().par.Broker.eval().strip())"

	print('[menhir_OSC] built', comp.path)
	print('[menhir_OSC]   MQTT:', BROKER or 'no broker yet - set it on the COMP > Broker page',
	      '| topics', TOPIC_PREFIX + '/+/+')
	if WEBSOCKET:
		print('[menhir_OSC]   direct WebSocket: ws://localhost:{}'.format(PORT))

	if TOX_PATH:
		comp.save(TOX_PATH, createFolders=True)
		print('[menhir_OSC] saved', TOX_PATH)
	return comp


build()
