# Changelog

All notable changes to FreeTST are documented in this file.

## [0.4.0] - 2026-12-27

### Added
- SBA item-quality linter (`Quality` button and inline Design View row/editor badges) flagging structural errors (empty stems/choices, missing or multiple correct keys, duplicate choices, missing SAQ answers) and medical-exam warnings (0 marks, longest-option cues, absolute wording, unemphasized negative stems, All/None of the above, and unordered or unlocked numeric choices) with one-click individual and batch quick fixes.
- Word (`.docx`), Moodle GIFT (`.gift`), IMS QTI 2.1 (`.xml`), and OMR / ZipGrade CSV (`.csv`) exporters via `Export > Export to Word / LMS / OMR...`, including Student Paper, Answer Key, Solution, and Compact Key Grid `.docx` modes.
- Multi-version Paper A / B / C batch generator in `Randomize` with master-ordered version cross-reference CSV export, balanced choice shuffling, automatic locking of special/numeric choices, and live MCQ answer-key distribution and consecutive-streak stats (also surfaced in the status bar).
- Undo/Redo history (`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`) with typing coalescing, debounced crash-recovery drafts with restore banner, unsaved-change confirmation guards on Open and window close, Recent Files menu, New Blank Window (`Ctrl+Shift+N`), and keyboard shortcuts (`Ctrl+N`, `Ctrl+Shift+S`, `Ctrl+D`, `Ctrl+1`–`4`).
- Dynamic Page Setup controls in Document View (A4, Letter, Legal, Portrait/Landscape, margins) with per-page CSS `@page` running headers, footers, and real page numbers, plus exposed controls for Font Family, Column Divider Line, Global MCQ Columns, MCQ Lettering, Key Color, and Header/Footer Start Page.
- 4-column Compact Key Grid toggle in Answer Sheet View for fitting an 80-MCQ key onto a single page.
- Design View search and filtering (text, type, active status, issues, category), multi-select batch actions (Activate, Deactivate, Delete, scoped Marks for All/Selected/MCQs/SAQs), Insert +MCQ/+SAQ below, Duplicate, drag-to-reorder rows, choice reordering, auto-scroll, resizable split pane, and Category / Level / Group metadata fields.
- Near-duplicate stem detection with configurable similarity threshold and Jump / Deactivate / Delete actions in the Duplicates modal.
- Mixed MCQ + SAQ `.txt` import and lossless `Notes:` round-tripping in `.txt` import/export.

### Fixed
- Font family and size edits in Document View and Solution View now persist to `<DefaultFonts>`, `EditQuestionNumberingFont`, and item/choice RTF when saving existing `.tst` files.
- Preserved custom `TitleGroup` field labels and unsupported `<TestData>` elements (such as section titles or text blocks) when saving `.tst` files, and fixed `$` replacement corruption in XML property serialization.
- Printing from Full Screen Document View now restores the configured paper layout instead of printing the scaled multi-column screen layout.
- Brought Answer Sheet View and Solution View into parity with Document View marks format/alignment, MCQ lettering, key color, and headers/footers, and rendered ruled SAQ lines when hiding SAQ answers in Solution View.
- Fixed Find/Replace All occurrence counts and prevented no-op dirty/undo states when zero matches are replaced.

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
