"""
System tray launcher for DnD Roller.
Shows an icon in the system tray while running with Open and Quit options.
"""

import ctypes
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

APP_NAME = "DnD Roller"
APP_DIR = Path(__file__).resolve().parent
APP_URL = "http://127.0.0.1:5173"
VITE_SCRIPT = APP_DIR / "node_modules" / "vite" / "bin" / "vite.js"
START_TIMEOUT_SECONDS = 30
TRAY_ICON_PATHS = [
    APP_DIR / "assets" / "icons" / "dice-tray.ico",
    APP_DIR / "assets" / "icons" / "tray-icon.ico",
    APP_DIR / "assets" / "icons" / "Dice-Icon.ico",
]


def show_error(message: str) -> None:
    """Show a message box, because pythonw has no console to print to."""
    mb_iconerror = 0x10
    ctypes.windll.user32.MessageBoxW(None, message, APP_NAME, mb_iconerror)


try:
    import pystray
    from PIL import Image, ImageDraw
except ImportError:
    show_error(
        "Python packages are missing. Run this in the app folder:\n\n"
        f'"{sys.executable.replace("pythonw.exe", "python.exe")}" -m pip install -r requirements.txt'
    )
    sys.exit(1)


def find_node() -> str:
    """Locate node.exe, also when PATH does not include it."""
    candidates = [
        shutil.which("node"),
        str(Path(os.environ.get("ProgramFiles", "C:\\Program Files")) / "nodejs" / "node.exe"),
    ]
    for candidate in candidates:
        if candidate and Path(candidate).exists():
            return candidate
    raise RuntimeError("Node.js was not found. Install it from https://nodejs.org and try again.")


def app_version() -> str:
    return json.loads((APP_DIR / "package.json").read_text(encoding="utf-8"))["version"]


def app_is_running() -> bool:
    """Check that this app, and not some other program, answers on APP_URL."""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(f"{APP_URL}/api/presets", timeout=2) as response:
            return json.load(response).get("app") == "dnd-dice-roller"
    except (OSError, ValueError, AttributeError):
        return False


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


class DiceRollerTray:
    def __init__(self) -> None:
        self.server_process = None
        self.icon = None
        self._stopping = False

    def start_server(self) -> None:
        """Start the Vite server and wait until it answers."""
        if not VITE_SCRIPT.exists():
            raise RuntimeError("The app is not installed yet. Run 'npm install' in the app folder first.")

        # Run node directly, not through npm, so Quit stops the real server.
        # The server also exits when this stdin pipe closes (see vite.config.js),
        # so it does not stay behind if the tray app is killed.
        self.server_process = subprocess.Popen(
            [find_node(), str(VITE_SCRIPT)],
            cwd=str(APP_DIR),
            env={**os.environ, "DICE_ROLLER_TRAY": "1"},
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )

        deadline = time.monotonic() + START_TIMEOUT_SECONDS
        while time.monotonic() < deadline:
            if self.server_process.poll() is not None:
                raise RuntimeError("The server could not start. Port 5173 may be in use by another program.")
            if app_is_running():
                return
            time.sleep(0.2)
        raise RuntimeError("The server took too long to start.")

    def stop_server(self) -> None:
        """Stop the Vite server."""
        self._stopping = True
        if not self.server_process or self.server_process.poll() is not None:
            return

        self.server_process.terminate()
        try:
            self.server_process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self.server_process.kill()

    def open_app(self, icon, item) -> None:
        """Open the app in the default browser."""
        webbrowser.open_new_tab(APP_URL)

    def quit_app(self, icon, item) -> None:
        """Quit the application."""
        self.stop_server()
        icon.stop()

    def watch_server(self) -> None:
        """Close the tray icon if the server stops unexpectedly."""
        self.server_process.wait()
        if not self._stopping:
            self.icon.stop()
            show_error("The dice roller server stopped unexpectedly. Start the app again.")

    def run(self) -> None:
        """Start the server and the tray icon."""
        if app_is_running():
            webbrowser.open_new_tab(APP_URL)
            return

        self.start_server()
        webbrowser.open_new_tab(APP_URL)

        self.icon = pystray.Icon(
            "dnd_roller",
            create_dice_icon(),
            f"{APP_NAME} v{app_version()}",
            pystray.Menu(
                pystray.MenuItem("Open", self.open_app, default=True),
                pystray.MenuItem("Quit", self.quit_app),
            ),
        )

        watcher = threading.Thread(target=self.watch_server)
        watcher.start()
        self.icon.run()


if __name__ == "__main__":
    app = DiceRollerTray()
    try:
        app.run()
    except Exception as error:
        show_error(str(error))
        sys.exit(1)
    finally:
        app.stop_server()
