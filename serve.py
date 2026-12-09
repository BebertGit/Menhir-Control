"""
Serve the Menhir dashboard on this computer.

    python serve.py              # port 8765, opens the browser
    python serve.py 9000         # another port
    python serve.py --no-browser

Python 3.7+, standard library only. Files are sent with caching disabled,
so edits show up on a normal reload.
"""
import functools
import http.server
import os
import socket
import sys
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass  # keep the console readable


def lan_address():
    """This computer's address on the local network (no data is sent)."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            return s.getsockname()[0]
    except OSError:
        return None


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    port = int(args[0]) if args else 8765

    handler = functools.partial(NoCacheHandler, directory=ROOT)
    try:
        server = http.server.ThreadingHTTPServer(("", port), handler)
    except OSError as e:
        sys.exit(f"Port {port} is busy ({e}). Close the other server or run: python serve.py {port + 1}")

    local = f"http://localhost:{port}"
    lan = lan_address()
    print("Menhir dashboard")
    print(f"  this computer:   {local}")
    if lan:
        print(f"  other devices:   http://{lan}:{port}   (same network; allow Python in the firewall)")
    print("  TouchDesigner:   Web Server DAT on port 9980 (see docs/GUIDE.md)")
    print("Press Ctrl+C to stop.")

    if "--no-browser" not in sys.argv:
        webbrowser.open(local)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
