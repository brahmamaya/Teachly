# Handwriting reader (public/hwr/line.bin)

How the Text tool's handwriting-to-text reader was made. Nothing here runs in the app; the app only loads
`public/hwr/line.bin` (int8 weights, ~1.6 MB) and `public/hwr/words.txt`.

1. Training pictures, `gen.py SEED COUNT out.npz [test]`: lines of text (common English words, school physics words,
   formulas) drawn with ~100 free handwriting fonts (SIL OFL, from the `@fontsource/*` npm packages, put in
   `/tmp/hf/fonts/`) and built from real handwritten EMNIST letters (byclass set in `/tmp/em/`), slanted, unevenly
   spaced, mostly redrawn with even strokes like the app's pen, 32 px high. Every 11th font is kept out for testing.
   200 000 lines: `seq 1 16 | xargs -P 4 -I{} python gen.py {} 12500 data/tr{}.npz`; test: `python gen.py 101 3000 data/te1.npz test`;
   tight formulas (F=ma): `FORMULA_P=0.6 python gen.py 201 12500 data/tf201.npz` (and 202, 203).
2. `train_line.py EPOCHS [start.pt]`: CRNN (5 convolutions, 2 two-way LSTM layers, CTC), PyTorch on the CPU
   (~25 min per epoch on 4 cores). 6 epochs gave 2.4 % character errors on the held-out fonts; then 1 epoch from
   that checkpoint with the tight formulas.
3. `export_line.py model.pt public/hwr/line.bin`: folds batch norm, writes int8 weights for `src/hwr/net.ts`.
   The JavaScript reader matches PyTorch to 0.0003 (checked when the format changes).

Licences: EMNIST is built from NIST Special Database 19; the fonts are only drawn into training pictures (no font
ships); the word list is SCOWL (notice in `public/hwr/LICENSE.txt`).

## Fast loops (WebAssembly SIMD)

`src/hwr/simd.ts` holds the convolution and dense loops as WebAssembly SIMD (~1.7 KB, made by
`node tools/hwr/gen-simd.mjs`, which needs the dev-only package `wabt`: `WABT=<path to wabt> node tools/hwr/gen-simd.mjs`).
Without WebAssembly SIMD the reader uses the same loops in plain JavaScript (same results; tested in tests/hwr.test.ts).
The page CSP allows `wasm-unsafe-eval` only for this; it does not allow eval of scripts.
