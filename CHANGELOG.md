# Changelog

All notable changes to FreeTST are documented in this file.

## [0.3.0] - 2026-12-17

### Added
- Drag and drop `.tst` or `.txt` files directly onto any FreeTST window with a visual drop overlay and choice modal to import into the current test, open as a new test in a new window, or open directly in a blank window.
- Multi-window support in Tauri so multiple tests can be opened side by side, each with its own file state, drag-and-drop support, and dynamic window title.
- Pre-populated `.tst` and `.txt` import modals when importing dropped files or opening a `.txt` file in a new window.

## [0.2.0] - 2026-12-14

### Added
- Import questions from one or more `.tst` files (`Import > Import from .tst...`) with MCQ/SAQ/active filtering, per-question selection, duplicate detection against the open test, and append/replace modes.
- Export questions to plain-text `.txt` (`Export > Export to .txt...`) compatible with FreeTST's `.txt` importer, with scope, answers, numbering, notes, MCQ label controls, live preview, and clipboard copy.
- Full-Screen Document View (`Full Screen View` button or `F11`, `Esc` to exit) inside the current window with Auto Fit or 1–4 column layout, font zoom (`Ctrl+=` / `Ctrl+-` / `Ctrl+0`), Answer Key toggle, and optional Compact mode for checking papers.

### Changed
- Consolidated toolbar import and export actions into single `Import` (`.txt`, `.tst`) and `Export` (`.txt`, Print / Save PDF) dropdown buttons.

## [0.1.1] - 2026-12-01

### Fixed
- SAQ model answers in Key View and Solution View now sit directly on ruled horizontal answer lines instead of printing above a duplicate block of blank lines.
- Resolved Schoolhouse Test header and footer tokens (`<D>`, `<V>`, `<SN>`, `<P>`, `[Page]`) so dates and metadata render properly instead of literal tokens.
- Matched Schoolhouse Test's horizontal marks format (`___/1`).
- Clamped `RandomActivationLimit` (>= 2), `NumberOfChoicesColumns` (>= 1), and `ChoiceItem.Active` (`0`) so newly created and `.txt`-imported MCQs open cleanly in Schoolhouse Test 6 without `RadSpinEditor` range errors.

### Added
- Vector SVG app icon (`assets/icon.svg`) and regenerated Windows `.ico`/PNG icon bundle.
- Automated GitHub Actions Windows release workflow for `v*` tags.

## [0.1.0] - 2026-12-01

### Added
- Initial standalone Windows desktop release built with Tauri v2 (React + TypeScript + Rust + WebView2).
- Lossless two-way Schoolhouse Test 6 (`.tst`) XML parser, serializer, and Calibri RTF wrapper.
- Direct plain-text `.txt` importer for SBA MCQs and SAQs with automatic `Q1.`/`1.` prefix stripping.
- Design View, Document View (with Answer Key toggle), Answer Sheet View, and Solution View with `@media print` / `@page` PDF printing.
- Deterministic seeded version randomization, find/replace, bulk marks, and duplicate stem detection.
- Windows MSI installer with `.tst` file association and CLI startup file opening.
