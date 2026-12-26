# Regex Visual Debugger

![License](https://img.shields.io/badge/License-MIT-blue.svg)
![HTML5](https://img.shields.io/badge/HTML5-Semantic-E34F26?logo=html5&logoColor=white)
![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-Play_CDN-38B2AC?logo=tailwindcss&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla_ES6-F7DF1E?logo=javascript&logoColor=black)
![Responsive](https://img.shields.io/badge/Responsive-360px%2B-0aac23)
![Offline Ready](https://img.shields.io/badge/Mode-Offline_%2F_file%3A%2F%2F-c2410c)

> **English:** A keyboard-first, command-center regular expression debugger featuring a live SVG railroad diagram, AST token breakdown, capture group matrix, substitution preview, and match length distribution chart.
>
> **Bahasa Indonesia:** Debugger regular expression bergaya command-center dengan diagram railroad SVG live, pemecah token AST, matriks capture group, pratinjau substitusi, dan grafik distribusi panjang match.

---

## Preview / Showcase

- **Command-Center 3-Pane Studio + Railroad Dock**: Pattern command bar with flag toggles (`g`, `i`, `m`, `s`, `u`), `Ctrl+K` pattern library, and live complexity estimator.
- **Warm Amber & Graphite Theme**: Light & Dark mode toggle persisted in `localStorage`, `tabular-nums` telemetry, and zero-build `file://` compatibility.

## Features / Fitur Utama

### English
- **SVG Railroad Flow Diagram**: Renders pattern sequences, groups, escapes, and quantifiers dynamically.
- **Live Match Highlighting & Capture Matrix**: Color-coded highlights with hover index tooltips, named/numbered capture groups, and live `$1` / `$<name>` substitution preview.
- **AST Token Explainer & ReDoS Heuristic**: Breaks down every regex token and flags nested quantifier complexity risks.
- **Match Length Chart & Table View**: Interactive Chart.js bar distribution with an accessible Table View toggle.
- **Export & Audio Feedback**: CSV (UTF-8 BOM), JSON workspace Import/Export, print-ready PDF (`@media print`), and Web Audio SFX with Mute toggle.

### Bahasa Indonesia
- **Diagram Alur Railroad SVG**: Menggambar urutan pola, grup, escape, dan quantifier secara dinamis.
- **Sorotan Match & Matriks Capture Group**: Highlight berwarna dengan tooltip indeks, capture group bernama/bernomor, serta pratinjau substitusi `$1` / `$<name>`.
- **Penjelajah Token AST & Heuristik ReDoS**: Menguraikan setiap token regex dan mendeteksi risiko backtracking bersarang.
- **Grafik Panjang Match & Mode Tabel**: Grafik distribusi batang Chart.js lengkap dengan tombol Table View aksesibel.
- **Ekspor & Umpan Balik Audio**: Ekspor CSV (UTF-8 BOM), Import/Export JSON, cetak PDF (`@media print`), dan efek suara Web Audio dengan tombol Mute.

## How to Use / Cara Pakai

1. Open `index.html` directly in your browser (`file://`) or serve locally.
2. Press `Ctrl+K` (or click **Patterns**) to pick a curated preset (`Structured Server Log Line`, `SemVer`, `Email Extractor`, `URL Parser`), or type your own regex.

## Tech Stack

- Semantic HTML5, Custom CSS Semantic Tokens (`styles.css`), Vanilla JavaScript (`app.js`)
- Tailwind CSS Play CDN, Lucide Icons (`0.475.0`), Chart.js (`4.4.3`), Web Audio API

## Project Structure

```text
regex-visual-debugger/
├── index.html      # Command-center layout, railroad dock & palette modal
├── styles.css      # Warm amber & graphite Light/Dark tokens & print styles
├── app.js          # Regex tokenizer, SVG railroad renderer, matcher & telemetry
├── README.md       # Bilingual documentation (EN & ID)
└── .gitignore      # Standard ignore rules
```
