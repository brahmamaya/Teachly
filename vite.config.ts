import { fileURLToPath } from 'node:url';
import { readdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** The maths box's fonts (public/mathlive/fonts): kept offline like the app's own fonts. */
const mathFonts = readdirSync('public/mathlive/fonts').filter((f) => f.endsWith('.woff2')).map((f) => `mathlive/fonts/${f}`);
/** The handwriting reader and its word list (public/hwr): on the device, so handwriting becomes text offline. */
const hwrFiles = ['hwr/line.bin', 'hwr/words.txt', 'hwr/LICENSE.txt'];

/**
 * Writes precache.json: every file of the build, so the service worker can
 * download the whole app on install and it keeps working fully offline
 * (PDF and PowerPoint import included).
 */
function precacheList(): Plugin {
  return {
    name: 'teachly-precache',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const extra = ['./', 'index.html', 'download.html', 'qr.svg', 'fonts/orbitron.woff2', 'fonts/exo2.woff2', 'fonts/figtree.woff2', 'fonts/figtree-ext.woff2', 'manifest.webmanifest', 'favicon.png', 'og.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', ...mathFonts, ...hwrFiles];
      this.emitFile({ type: 'asset', fileName: 'precache.json', source: JSON.stringify([...new Set([...extra, ...files])]) });
      // app-update.json: what the Android app downloads to update itself
      // (only the app's own files; it never sends anything).
      const appFiles = [...new Set(['index.html', 'fonts/orbitron.woff2', 'fonts/exo2.woff2', 'fonts/figtree.woff2', 'fonts/figtree-ext.woff2', 'favicon.png', 'icon-192.png', 'icon-512.png', ...mathFonts, ...hwrFiles, ...files])].filter((f) => f !== 'precache.json');
      this.emitFile({
        type: 'asset',
        fileName: 'app-update.json',
        source: JSON.stringify({ version: Date.now().toString(36), nativeMin: 1, files: appFiles }),
      });
    },
  };
}

/**
 * Content-Security-Policy for the web build: only Teachly's own files run,
 * nothing is loaded from or sent to other sites ('wasm-unsafe-eval' only lets the bundled handwriting reader's
 * WebAssembly run; it does not allow eval of scripts). (Not in the single-file
 * pen-drive version, which inlines its scripts.)
 */
const CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; " +
  "media-src 'self' data: blob:; connect-src 'self' data: blob:; worker-src 'self' blob:; manifest-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";
/**
 * The PDF library (jsPDF) contains the address of a public CDN for one output mode that Teachly never uses.
 * It is removed from the build so no file of the app can even name another website's script.
 */
function noOutsideAddresses(): Plugin {
  return {
    name: 'teachly-no-outside-addresses',
    apply: 'build',
    renderChunk(code) {
      return code.includes('https://cdnjs.cloudflare.com/') ? code.replace(/https:\/\/cdnjs\.cloudflare\.com\/[A-Za-z0-9./_-]*/g, '') : null;
    },
  };
}

function csp(): Plugin {
  return {
    name: 'teachly-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
    },
  };
}

export default defineConfig({
  base: './',
  define: {
    __BUILD__: JSON.stringify(new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })),
  },
  plugins: [precacheList(), csp(), noOutsideAddresses()],
  // the PDF library's SVG and HTML parts are never used: leave them out (src/io/nothing.ts)
  resolve: { alias: { canvg: fileURLToPath(new URL('./src/io/nothing.ts', import.meta.url)), dompurify: fileURLToPath(new URL('./src/io/nothing.ts', import.meta.url)) } },
  build: {
    // Older Android boards run older browsers: translate newer syntax.
    target: ['es2019', 'chrome80', 'safari14'],
    chunkSizeWarningLimit: 1500,
  },
});
