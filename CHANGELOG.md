# Changelog

This project follows [Semantic Versioning](https://semver.org/).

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
