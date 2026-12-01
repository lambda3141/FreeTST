# FreeTST: Architecture & Build Plan

A fast, lightweight, FOSS Windows desktop alternative to Schoolhouse Test 6 built with Tauri v2, supporting two-way `.tst` XML compatibility for SBA MCQs and SAQs.

## 1. `.tst` File Format Overview

Schoolhouse Test 6 `.tst` files are UTF-8 (with BOM) XML documents under the namespace `http://www.schoolhousetech.com`.

Top-level sections:
- `<Info>`: Application name, version numbers (`6.1.6.0`), `FileType`, and `DocumentInfo`.
- `<TestOptions>`: `IsRightToLeft`, `CurrentTestVersion`, `SerialNumber`, and `<DefaultFonts>`.
- `<DocumentOptions>`: `Layout`, `QuestionItems`, `DesignItems`, `PageSettings`, `DocumentHeader`, `DocumentFooter`, and `DocumentTitleGroup`.
- `<AnswerSheetOptions>` & `<AnswerSheetZGOptions>`: Separate layout/header/footer/page settings for Answer Sheet views.
- `<SolutionOptions>`: Hidden text color/leader, hide SAQ answers/lines toggles, and notes display settings.
- `<TestData>`: Ordered list of `<ShortAnswer>` and `<MultipleChoice>` elements (with both plain-text `TextString*` and RTF `TextRtf*` properties).
- `<Thumbnail>`: Base64-encoded preview image.

## 2. Scope & Requirements

- **Two-way `.tst` compatibility**: Open existing `.tst` files, edit them, and save back to `.tst` so Schoolhouse Test 6 can still open them cleanly.
- **Question types**: Single Best Answer (SBA) MCQs (`<MultipleChoice>`) and Short Answer Questions (`<ShortAnswer>`), text-only (no images).
- **Views**: Design View, Document View, Answer Sheet View, and Solution View (ZipGrade View excluded).
- **Direct plain-text import**: Import directly from `.txt` files created in Notepad / Notepad++:
  - MCQs: blank-line-separated blocks with stem, `A.`/`B.`/`C.`/`D.` choices, and `Answer: X`.
  - SAQs: stem (single or multi-line), blank line, `Model answer:` followed by answer lines.
  - Automatically strip any leading manual question numbering (such as `Q1.`, `Q2.`, `1.`) on import.
- **Distribution**: Standalone Windows desktop app built with Tauri v2.

## 3. Architecture

- **Frontend (TypeScript + React + Vite in WebView2)**: Design View, Document View, Answer Sheet View, Solution View, Plain-Text Import modal, and CSS Paged Media print/PDF rendering.
- **Core Engine (Pure TypeScript Library)**: Two-way `.tst` XML parser/serializer with minimal valid RTF generation, MCQ/SAQ `.txt` importer, deterministic version randomizer, and duplicate checker. Covered by automated unit tests (Vitest).
- **Tauri v2 Rust Backend**: Native file open/save dialogs, Windows `.tst` file association, and print/PDF hooks.

## 4. Phased Build Roadmap

1. **Phase 1: Core Engine & Round-Trip Tests**
   - Build the `.tst` XML parser/serializer + RTF wrapper generator and verify lossless round-trip compatibility with Schoolhouse Test 6.
   - Build and test the `.txt` MCQ and SAQ parsers.
2. **Phase 2: Tauri App Shell & Design View**
   - Scaffold Tauri v2 + React + TypeScript + Vite (requires Rust and Visual Studio C++ Build Tools on Windows).
   - Native Open/Save dialogs, `.txt` import modal with validation preview, virtualized item list, fast MCQ/SAQ editor, bulk marks, find/replace, and duplicate check.
3. **Phase 3: Print Views & PDF Export**
   - Document View (student paper, Answer Key toggle, columns, marks alignment, headers/footers/title group, page setup).
   - Solution View (red model answers, hide answers/lines toggles, notes).
   - Answer Sheet View (separate student sheet + key) and native Print/PDF export.
4. **Phase 4: Randomization, Polish & Packaging**
   - Version randomization (questions and choices) and multi-version export (Paper A/B).
   - Windows `.tst` file association and standalone `.msi` / `.exe` installer.
