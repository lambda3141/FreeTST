<p align="center">
  <img src="assets/icon.svg" alt="FreeTST Icon" width="96" height="96" />
</p>

<h1 align="center">FreeTST</h1>

<p align="center">
  A fast, lightweight, free and open-source Windows desktop alternative to Schoolhouse Test 6 with two-way <code>.tst</code> XML compatibility.
</p>

## Why this exists

I built FreeTST for personal use in my own workspace because Schoolhouse Test is painfully slow and heavy. Because it is built around my own workflow, it intentionally focuses on Single Best Answer (SBA) MCQs and Short Answer Questions (SAQs) without image clutter or the dozen other question types I never touch.

## Features

- **Two-way `.tst` compatibility**: Open and save Schoolhouse Test 6 `.tst` files while preserving untouched XML layout sections, UTF-8 BOM, derived counters, and synced Calibri RTF wrappers.
- **SBA MCQs and SAQs**: Fast plain-text-first editing in a dense, classic Windows desktop layout.
- **Direct `.txt` and `.tst` import, plus `.txt` export**: Import MCQs (Aiken-style `A.`/`B.`/`C.`/`D.` + `Answer: X`) and SAQs (stem + `Model answer:`) directly from Notepad / Notepad++ files (automatically stripping manual question numbers like `Q1.`, `1.`), merge questions from other `.tst` files with filtering and duplicate skipping, and export back to `.txt`.
- **Four Views + Full-Screen Key Mode**: Design View, Document View (student paper, Answer Key toggle, and in-window Full-Screen mode with Auto Fit / 1–4 columns), Answer Sheet View, and Solution View, with `@media print` / `@page` PDF printing.
- **Tools**: Deterministic seeded version randomization (questions and unlocked choices), find/replace, bulk marks, and duplicate stem detection.
- **Native Windows desktop app**: Built with Tauri v2 (TypeScript + React + Rust + WebView2) with `.tst` file association in the MSI installer.

## Screenshots

### Design View
![Design View](assets/screenshots/design-view.jpg)

### Document View
![Document View](assets/screenshots/document-view.jpg)

### Solution View
![Solution View](assets/screenshots/solution-view.jpg)

## Development & Building

```bash
npm install
npm test
npm run tauri build
```

See [docs/PLAN.md](docs/PLAN.md) for the architecture notes.

## License

MIT
