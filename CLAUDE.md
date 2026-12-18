# Teachly: working rules (owner's standing rules)

Every change, big or small, must keep all of these:

1. **Quality**: sharp ink, text, graphs, PDFs and videos at every zoom and screen (phone, iPad, laptop, 86" board).
2. **Smoothness and speed**: no lag while writing, ever (the teacher teaches live). Measure on the "lite" path too
   (`liteDevice()` in `src/board.ts`: classroom boards). Heavy work only on demand, never per pointer move.
3. **No jolts**: every button press, open and close feels smooth. Use the shared pieces: buttons scale softly on
   press, `fadeOut()` (`src/ui/panel.ts`) to close things, `soft-in` / `box-in` / `fade-in` animations to open
   them. Only opacity and small moves/scales (cheap); respect `prefers-reduced-motion`.
   Motion standard (owner's video, 2026-12-17, measured at 60 fps): a window grows out of the button that opened it,
   from a dot to almost full size in ~100 ms with a light spring (~3% past, settled by ~300 ms), and closes back into
   the button in ~120-150 ms. Switching tabs/lists: the new content is there at once and fades in (~150 ms), no slide.
   Scroll lists natively (momentum and edge stretch), never by script. Every new window/tab must follow this.
   Liquid glass (owner's video, 2026-12-18): menus open as a glass drop out of their button that stretches toward
   the menu, swells into it (~300 ms, content blurred until the end) and pour back into the button on close (~150 ms);
   frosted see-through panels. Shared keyframes `liquid-open*` / `liquid-close*` in styles.css; plain fade on `.lite`.
   Every popover, the pen tray and every window in `LIQUID` (`liquidWindows()` in ui/panel.ts) uses it: add a new
   window's class there. Phones (<=700px wide or <=520px tall) must stay lag-free: no blur filter while moving,
   lighter backdrop blur, full-screen windows only fade (owner, 2026-12-18).
4. **Privacy**: the teacher's data stays on the device; no tracking; no extra Android permissions
   (INTERNET for updates, RECORD_AUDIO for lesson recording only, asked only when the teacher taps that
   feature). There is no camera feature and no CAMERA permission (owner's decision, 2026-11-19).
   No third-party requests, ever (owner, 2026-12-17): a user's ID and IP address must never reach any other site. Fonts,
   icons and pictures are free-licence files bundled in the app (`public/fonts/`, with their licence); never load a
   font, script, image or analytics from another host (no Google Fonts / CDN links).
5. **No personal names shown**: the owner's name / GitHub must not appear anywhere users can see (links, QR codes,
   share text, pages). Share links point to physica.in.
6. **Never commit the signing key** (it lives outside the repo).
7. Toolbar touches the screen edge: bottom by default, top if the teacher picks it in Edit toolbar.
8. **Privacy policy / Terms of use** (`src/ui/legal.ts`) must stay true: when a change affects what is stored, sent,
   or which permission is used, update those texts and their date in the same commit. Never invent legal facts
   (company names, addresses); a lawyer should review them.

Before pushing: `npx tsc --noEmit -p .`, `npx vitest run`, a browser check of what changed, then build the APK
and deploy (old `assets/` are kept on gh-pages so an open older version still loads its parts).

Replies to the owner are in simple Hinglish.
