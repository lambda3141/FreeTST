# FreeTST

A fast, lightweight, free and open-source desktop alternative to Schoolhouse Test 6 for creating, editing, randomizing, and printing SBA MCQ and SAQ exams with two-way `.tst` XML compatibility.

## Features (Planned)

- **Two-way `.tst` compatibility**: Open and save Schoolhouse Test 6 `.tst` files while preserving layout settings and RTF compatibility.
- **SBA MCQs and SAQs**: Fast, plain-text-first editing for Multiple Choice and Short Answer questions.
- **Direct `.txt` import**: Import MCQs (Aiken-style `A.`/`B.`/`C.`/`D.` + `Answer: X`) and SAQs (stem + `Model answer:`) directly from Notepad / Notepad++ files, automatically stripping manual question numbers (`Q1.`, `1.`).
- **Four Views**: Design View, Document View (student paper + Answer Key toggle), Answer Sheet View, and Solution View.
- **Version randomization**: Shuffle question and choice order deterministically for Paper A / B / C generation.
- **Fast native desktop app**: Built with Tauri v2 (TypeScript + React + Rust + WebView2) for low memory usage and crisp HTML/CSS print and PDF output.

## Documentation

See [docs/PLAN.md](docs/PLAN.md) for the full architecture and phased build plan.

## License

MIT
