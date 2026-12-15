# Changelog

This project follows [Semantic Versioning](https://semver.org/).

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
