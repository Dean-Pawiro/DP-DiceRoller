# Changelog

This project follows [Semantic Versioning](https://semver.org/).

## 1.5.0 - 2026-12-16

### Added
- Double-click a spell in the spell bar to roll it right away.

### Changed
- The spell icons have no background any more, so the table shows behind them.

## 1.4.0 - 2026-12-16

### Added
- Spell bar under the dice table: one click opens a spell, ready to roll.
- An icon for every spell, also in the spell list and the spell picker.
- Icons for popular spells outside the free rules, used when you add a spell with that name. Other spells of your own get an icon for their damage type.

## 1.3.0 - 2026-12-16

### Added
- Spells tab with the 319 spells from the free 5e rules (SRD 5.1), 105 of them with dice to roll.
- Pick the spells you have, choose the level to cast at, and roll attacks, damage and healing.
- Spell attack bonus and save DC, worked out from your level and spellcasting modifier.
- Critical hits double the damage dice, ticked automatically after a natural 20 on the attack.
- Your own spells, for ones that are not in the free rules.

### Changed
- The dice limit is now 40, enough for Meteor Swarm.
- More than five of the same die are shown on one line.

## 1.2.0 - 2026-12-16

### Added
- Full-screen animation and sound for a natural 20 or natural 1. Click or press a key to skip it.
- Advantage and disadvantage for formulas with one d20.
- History of the last 20 rolls.
- Volume slider and mute button.
- Dice colour picker, or random colours as before.

### Changed
- Presets show their names, and are edited in a form with a choice of icon.
- The total stays visible over the dice until the next roll.
- Copy also copies the total.

### Fixed
- The formula box and Roll button stay in view in small windows.
- A die result that cannot be read now shows an error instead of a made-up number.

## 1.1.0 - 2026-12-15

### Added
- Version number under the title and in the tray tooltip.
- Enter in the formula box rolls the dice.
- Error messages when the tray app cannot start.

### Fixed
- Quit now stops the server.
- Starting the app twice opens the running app instead of a second server.
- Presets are saved to `presets.json` with both launchers, and edits are no longer overwritten.
- Preset icons load in the production build.
- The desktop shortcut shows the dice icon.

### Security
- Other websites can no longer read or change presets, and saved presets are validated.
- Updated Vite to 8.4.2 and removed the unused `open` package; `npm audit` reports no issues.

### Changed
- Much smaller images, and unused launcher files removed.

## 1.0.0 - 2026-03-19

- First version.
