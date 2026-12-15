"""
System tray launcher for DnD Roller.
Shows an icon in the system tray while running with Open and Quit options.
"""

import subprocess
import sys
import threading
import time
import webbrowser
import json
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

try:
    import pystray
    from PIL import Image, ImageDraw
except ImportError:
    print("ERROR: Missing tray dependencies.")
    print("Install with: pip install pystray pillow")
    sys.exit(1)


APP_DIR = Path(__file__).resolve().parent
APP_URL = "http://127.0.0.1:5173"
PRESET_API_HOST = "127.0.0.1"
PRESET_API_PORT_CANDIDATES = [5174, 5184, 5294]
PRESETS_PATH = APP_DIR / "presets.json"
TRAY_ICON_PATHS = [
    APP_DIR / "assets" / "icons" / "dice-tray.ico",
    APP_DIR / "assets" / "icons" / "tray-icon.ico",
    APP_DIR / "assets" / "icons" / "Dice-Icon.ico",
]


def _resolve_npm_cmd() -> str | None:
    """Resolve npm.cmd path for hidden/background process startup on Windows."""
    candidates = [
        "C:\\Program Files\\nodejs\\npm.cmd",
        str(Path.home() / "AppData" / "Roaming" / "npm" / "npm.cmd"),
    ]
    for candidate in candidates:
        if Path(candidate).exists():
            return candidate
    return None


def create_dice_icon() -> Image.Image:
    """Load tray icon from project ICO file; fallback to generated icon."""
    for icon_path in TRAY_ICON_PATHS:
        if icon_path.exists():
            try:
                return Image.open(icon_path)
            except Exception:
                pass

    size = 64
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    
    # Try dice emoji
    try:
        from PIL import ImageFont
        font = ImageFont.truetype("seguiemj.ttf", 44)
        draw.text((8, 8), "🎲", font=font, fill=(255, 255, 255, 255))
        return image
    except Exception:
        pass
    
    # Fallback: draw a simple dice/cube
    draw.rectangle((10, 10, 54, 54), outline=(200, 100, 200, 255), width=2, fill=(100, 50, 150, 255))
    draw.ellipse((20, 20, 30, 30), fill=(255, 255, 255, 255))
    draw.ellipse((42, 42, 52, 52), fill=(255, 255, 255, 255))
    
    return image


class PresetRequestHandler(BaseHTTPRequestHandler):
    """Tiny local API that stores quick presets in presets.json."""

    file_lock = threading.Lock()

    def log_message(self, format, *args):
        # Keep tray mode quiet.
        return

    def _send_json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self._send_json(200, {"ok": True})

    def do_GET(self):
        if self.path != "/presets":
            self._send_json(404, {"ok": False, "error": "Not found"})
            return

        if not PRESETS_PATH.exists():
            self._send_json(200, {"ok": True, "presets": []})
            return

        try:
            with PresetRequestHandler.file_lock:
                raw = PRESETS_PATH.read_text(encoding="utf-8")
            parsed = json.loads(raw)
            presets = parsed if isinstance(parsed, list) else parsed.get("presets", [])
            if not isinstance(presets, list):
                presets = []
            self._send_json(200, {"ok": True, "presets": presets})
        except Exception as exc:
            self._send_json(500, {"ok": False, "error": str(exc)})

    def do_POST(self):
        if self.path != "/presets":
            self._send_json(404, {"ok": False, "error": "Not found"})
            return

        try:
            content_len = int(self.headers.get("Content-Length", "0"))
            raw_body = self.rfile.read(content_len) if content_len > 0 else b"{}"
            body = json.loads(raw_body.decode("utf-8"))
            presets = body if isinstance(body, list) else body.get("presets", [])

            if not isinstance(presets, list):
                self._send_json(400, {"ok": False, "error": "presets must be an array"})
                return

            payload = {
                "version": 1,
                "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "presets": presets,
            }

            with PresetRequestHandler.file_lock:
                PRESETS_PATH.write_text(json.dumps(payload, indent=2), encoding="utf-8")

            self._send_json(200, {"ok": True})
        except Exception as exc:
            self._send_json(500, {"ok": False, "error": str(exc)})


class DiceRollerTray:
    def __init__(self) -> None:
        self.server_process = None
        self.preset_api_server = None
        self.preset_api_thread = None
        self.preset_api_port = None
        self.icon = None
        self._stopping = False
        self._opened_once = False

    def start_preset_api(self) -> None:
        """Start local presets API for file-based quick preset persistence."""
        for port in PRESET_API_PORT_CANDIDATES:
            try:
                self.preset_api_server = ThreadingHTTPServer((PRESET_API_HOST, port), PresetRequestHandler)
                self.preset_api_port = port
                self.preset_api_thread = threading.Thread(target=self.preset_api_server.serve_forever, daemon=True)
                self.preset_api_thread.start()
                print(f"[TRAY] Preset API running on http://{PRESET_API_HOST}:{port}/presets")
                return
            except OSError:
                continue

        raise RuntimeError("Could not bind preset API to any fallback port.")

    def stop_preset_api(self) -> None:
        """Stop local presets API."""
        if not self.preset_api_server:
            return

        try:
            self.preset_api_server.shutdown()
            self.preset_api_server.server_close()
        except Exception:
            pass
        finally:
            self.preset_api_server = None

    def start_server(self) -> None:
        """Start the Vite development server."""
        print("[TRAY] Starting Vite server...")
        npm_cmd = _resolve_npm_cmd()
        if not npm_cmd:
            raise RuntimeError("Could not find npm.cmd. Please install Node.js and npm.")

        self.server_process = subprocess.Popen(
            [npm_cmd, "run", "local"],
            cwd=str(APP_DIR),
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        # Wait for server to start
        time.sleep(2)

    def stop_server(self) -> None:
        """Stop the Vite development server."""
        if not self.server_process:
            return

        print("[TRAY] Stopping server...")
        if self.server_process.poll() is None:
            self.server_process.terminate()
            try:
                self.server_process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.server_process.kill()

    def open_app(self, icon, item) -> None:
        """Open the app in the default browser."""
        print("[TRAY] Opening app in browser...")
        webbrowser.open_new_tab(APP_URL)

    def quit_app(self, icon, item) -> None:
        """Quit the application."""
        print("[TRAY] Quitting...")
        self._stopping = True
        self.stop_preset_api()
        self.stop_server()
        icon.stop()

    def watch_server(self) -> None:
        """Monitor the server and stop tray if server crashes."""
        while not self._stopping:
            if self.server_process and self.server_process.poll() is not None:
                print("[TRAY] Server stopped unexpectedly")
                self._stopping = True
                if self.icon:
                    self.icon.stop()
                break
            time.sleep(2)

    def run(self) -> None:
        """Start the tray icon and server."""
        self.start_preset_api()
        self.start_server()

        # Open exactly one tab on startup.
        if not self._opened_once:
            self._opened_once = True
            webbrowser.open_new_tab(APP_URL)

        # Create menu
        menu = pystray.Menu(
            pystray.MenuItem("Open", self.open_app),
            pystray.MenuItem("Quit", self.quit_app),
        )

        # Create tray icon
        self.icon = pystray.Icon(
            "dnd_roller",
            create_dice_icon(),
            "DnD Roller",
            menu,
        )

        # Start watcher thread
        watcher = threading.Thread(target=self.watch_server, daemon=True)
        watcher.start()

        print("[TRAY] System tray initialized. Right-click for menu.")
        self.icon.run()


if __name__ == "__main__":
    app = DiceRollerTray()
    try:
        app.run()
    except KeyboardInterrupt:
        print("[TRAY] Interrupted")
        app.stop_preset_api()
        app.stop_server()
        sys.exit(0)
    except Exception as e:
        print(f"[TRAY] Error: {e}")
        app.stop_preset_api()
        app.stop_server()
        sys.exit(1)
