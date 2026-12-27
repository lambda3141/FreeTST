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

- **Two-way `.tst` compatibility**: Open and save Schoolhouse Test 6 `.tst` files while preserving untouched XML layout sections, custom title labels, non-MCQ/SAQ elements, UTF-8 BOM, derived counters, and synced RTF wrappers.
- **SBA MCQs and SAQs**: Fast plain-text-first editing in a dense, classic Windows desktop layout with search/filtering, multi-select batch editing, drag-to-reorder, Category/Level/Group metadata, undo/redo, crash-recovery drafts, and Recent Files.
- **SBA Item-Quality Linter**: Flags structural issues and common medical-exam item-writing flaws (longest-option cues, absolute terms, unemphasized negative stems, unordered/unlocked numeric or All/None choices) with one-click fixes.
- **Direct `.txt` and `.tst` import, plus Word, LMS & OMR exports**: Import MCQ, SAQ, or mixed `.txt` files (stripping manual numbering and preserving `Notes:`), merge questions from other `.tst` files, and export to `.txt`, Word `.docx`, Moodle GIFT, IMS QTI 2.1 XML, and OMR / ZipGrade CSV.
- **Four Views + Full-Screen Key Mode**: Design View, Document View (dynamic A4/Letter/Legal Page Setup, running print headers/footers with page numbers, Answer Key toggle, and Full-Screen mode), Answer Sheet View (with 4-column Compact Key Grid), and Solution View.
- **Tools**: Deterministic and balanced randomization, multi-version Paper A / B / C batch generation with cross-reference CSV, live MCQ key-balance stats, find/replace, scoped bulk marks, and exact + near-duplicate stem detection.
- **Native Windows desktop app**: Built with Tauri v2 (TypeScript + React + Rust + WebView2) with multi-window drag-and-drop and `.tst` file association in the MSI installer.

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
