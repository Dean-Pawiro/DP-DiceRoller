# DnD Dice Roller

A 3D dice roller that runs on your own Windows PC, with quick presets and a system tray icon.

## Setup

You need [Node.js](https://nodejs.org/) 20.19+ or 22.12+ and [Python](https://www.python.org/) 3.10+ (for the tray icon).

1. In the app folder, run:
   ```
   npm install
   python -m pip install -r requirements.txt
   ```
2. Double-click `CREATE-SHORTCUT.bat` to put a "DnD Roller" shortcut on your desktop.

## Use

- Start the app with the desktop shortcut. It opens in your browser at http://127.0.0.1:5173.
- Click dice to build a formula, or type one such as `2d6+3`, then press Enter or **Roll**.
- Choose **Advantage** or **Disadvantage** to throw two d20s and keep the higher or lower one. It applies when the formula has exactly one d20.
- A natural 20 or natural 1 on a single d20 plays an animation. Click or press a key to skip it.
- Set the volume and dice colour at the top of the table. The last 20 rolls are listed under **History**.
- Open the **Spells** tab, press **Stats** to enter your level and spellcasting modifier, and **Choose** to pick your spells. Click a spell, choose the level to cast it at, and roll. Spells that are not in the free rules can be added with **Add my own**. Your spells are saved in `spellbook.json`.
- The **spell bar** under the dice table shows your spells as icons. Click one to open it, or double-click to roll it right away.
- Click **Edit** and then a preset to change it. Presets are saved in `presets.json`.
- Right-click the tray icon for **Open** and **Quit**.

`start.bat` starts the app in a console window instead, without the tray icon.

## Troubleshooting

- **Port 5173 is in use:** close the other program, or change the port in `vite.config.js`, `tray.py` and `script.js`.
- **Nothing happens when you start it:** run `python tray.py` in the app folder to see the error.

## Versions

The version number is shown under the app title and follows [Semantic Versioning](https://semver.org/).
It comes from `package.json`; change it with `npm version patch`, `minor` or `major`.
See [CHANGELOG.md](CHANGELOG.md) for what changed.

## Licences

The spells come from the SRD 5.1 by Wizards of the Coast (CC BY 4.0). The spell icons use shapes from [game-icons.net](https://game-icons.net) (CC BY 3.0). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Files

- `index.html`, `script.js`, `style.css`: the page
- `formula.js`, `presets.js`, `history.js`, `storage.js`: formulas, presets, roll history and browser storage
- `crit-animation.js`, `sound.js`: critical animations and all sounds
- `vite.config.js`: server settings
- `data-api.js`, `synced-store.js`: save `presets.json` and `spellbook.json`, on the server and page side
- `spell-tab.js`, `spells.js`: the Spells tab
- `data/spells.json`: the spell list, made by `tools/build-spells.mjs`
- `public/spell-icons/`: the spell icons, drawn by `tools/build-spell-icons.py` from the designs in `tools/spell-icons.txt`
- `tray.py`, `launcher.vbs`: tray app and its hidden launcher
