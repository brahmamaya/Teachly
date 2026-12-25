import { icon } from './icons';
import { fadeOut } from './panel';

// Privacy policy and Terms of use, shown inside the app (they work offline).
// Every sentence must stay true to what the code does: if a feature changes
// what is stored or sent, change these texts in the same commit and update
// the date.

const UPDATED = '24 December 2026';

const PRIVACY = `
<h1>Privacy policy</h1>
<p class="lg-date">Physica Notes · Last updated ${UPDATED}</p>
<div class="lg-short"><b>In short</b>
  <ul>
    <li>No account, no sign-in, no ads, no tracking, no analytics.</li>
    <li>Your lessons and notebooks stay on your own device. We never receive them.</li>
    <li>The Google Play version of the Android app has no internet permission at all. The website version uses the internet only to load Physica Notes' own files.</li>
  </ul>
</div>

<h2>1. What stays on your device</h2>
<p>Everything you make in Physica Notes is saved only on the device you are using, in the storage of your browser or of the Physica Notes Android app:</p>
<ul>
  <li>notebooks, pages, writing, shapes, graphs, text, folders and the Trash;</li>
  <li>PDF files, Word files and pictures you open in Physica Notes (they are read on your device and are not uploaded);</li>
  <li>each picture on a page is kept on your device as a separate file, and when Physica Notes updates an older notebook to the newest format it keeps an untouched copy of the old version on your device; both are removed when the notebook is deleted for good;</li>
  <li>drawings you keep under <b>My elements</b> (Select ▸ Keep), until you remove them there;</li>
  <li>a copy of each PDF file you open, and pictures of its pages (small ones made soon after you open it, for the page list and a quick first view, and full-size ones made when you look at a page), kept with the notebook so that big books open fast and <b>Save as PDF</b> can reuse the real pages (small and sharp); they are removed when the notebooks using them are deleted for good;</li>
  <li>your settings (for example pen colours, recent colours, board colour, graph settings) and the place where you stopped, so Physica Notes can open where you left off;</li>
  <li>a short list of the last times the app stopped answering (when, for how long, and what it was doing, such as saving or opening a PDF page), shown only on the Check writing speed card so you can show it when asking for help; you can clear it there;</li>
  <li>names you type into the name picker, and team names and scores in the scoreboard.</li>
</ul>
<p>None of this is sent to us or to anyone else.</p>

<h2>2. What we do not collect</h2>
<p>Physica Notes does not ask for or collect your name, email, phone number, contacts, location, photos from your gallery (only a file you choose yourself is opened), or any information about your students. Physica Notes has no advertising, no analytics and no tracking cookies, and we do not sell or share any data, because we do not have any.</p>

<h2>3. When Physica Notes uses the internet</h2>
<ul>
  <li><b>No other websites.</b> Physica Notes' fonts, pictures and code are part of Physica Notes itself. The app never asks Google, a content network or any other site for anything while you use it, and it tells the browser not to pass on where you came from. So no other website learns your device's address or anything about your use.</li>
  <li><b>Website version:</b> your browser downloads Physica Notes' files from the website host. Like every website host, it receives the technical details needed to send the files (such as your IP address, browser type and time) and may keep them in its own logs under its own privacy policy. Physica Notes adds nothing to this. After the first visit Physica Notes also works without internet.</li>
  <li><b>Android app from Google Play:</b> the app does not use the internet. It contains all its files, and Google Play delivers updates. (Only a copy of the app installed outside Google Play may check the website for newer app files; nothing about you or your lessons is sent.)</li>
  <li><b>Share Physica Notes:</b> only when you tap it, your device's share menu opens with a link to physica.in.</li>
  <li><b>Save PDF ▸ Small file:</b> on a phone or tablet your device's share menu opens with the PDF; it goes only to the app or person you pick.</li>
  <li><b>Links:</b> a web link you open from Physica Notes opens in your browser.</li>
</ul>

<h2>4. Microphone and camera</h2>
<p>Physica Notes does not use the microphone or the camera. The Android app from Google Play asks for no permissions.</p>

<h2>5. Files you save</h2>
<p>PDFs and pictures you save from Physica Notes are saved on your device (on Android in Downloads / Physica Notes; on iPad through the share menu, for example Save to Files). What happens to them after that is up to you.</p>
<p><b>Backups.</b> Menu ▸ Backup all makes one file with all your notebooks, the pictures in them and the PDF files opened in them, saved the same way. In the Android app (Android 10 and newer) this backup file, <i>Physica Notes backup.pnbackup</i>, is also updated by itself about once a day in Downloads / Physica Notes, on your device only (there with up to about 100 MB of PDF files, those of the latest notebooks first). A copy of one notebook (a <i>.teachly</i> file) holds its pictures and PDF files too. If a new backup is suddenly much smaller than the one already there (for example after notebooks were lost), the older file is first kept beside it as <i>Physica Notes backup (kept</i> date<i>).pnbackup</i>. Anyone who can open your device's files can open these files, and they stay there after the app is removed until you delete them.</p>

<h2>6. Keeping and deleting your data</h2>
<ul>
  <li>Deleted notebooks go to the Trash; <b>Empty trash</b> removes them for good.</li>
  <li>Uninstalling the Android app, or clearing this website's data in your browser, deletes the notebooks Physica Notes kept inside the app on that device. The Android app keeps its data out of Android's cloud backup. Backup files you made (and, in the Android app, the daily backup file in Downloads / Physica Notes) are not deleted: open one with <b>Open file</b> or <b>Restore a backup</b> to bring your notebooks back.</li>
  <li>On iPad and iPhone, removing Physica Notes from the Home Screen deletes its notebooks. Make a backup first (Menu ▸ Backup all, then Save to Files).</li>
  <li>Safari on iPad and iPhone may remove the data of websites that have not been used for some time. Adding Physica Notes to the Home Screen avoids this. Save important lessons as PDF as well.</li>
  <li>Because we never receive your data, we cannot recover it for you.</li>
</ul>

<h2>7. Security</h2>
<p>Your lessons are protected by your device's own security, such as its screen lock. Anyone who can use your device can open Physica Notes and see your notebooks.</p>

<h2>8. Children</h2>
<p>Physica Notes is made for teachers. It collects no personal data from anyone, including students. Student names typed into the name picker or scoreboard stay only on that device.</p>

<h2>9. Changes to this policy</h2>
<p>If this policy changes, the new version will be shown here with a new date.</p>

<h2>10. Contact</h2>
<p>Questions about privacy: <b>easy@physica.in</b></p>
`;

const TERMS = `
<h1>Terms of use</h1>
<p class="lg-date">Physica Notes · Last updated ${UPDATED}</p>
<div class="lg-short"><b>In short</b>
  <ul>
    <li>Physica Notes is free to use for teaching and learning.</li>
    <li>What you make is yours, and it stays on your device, so keep your own copies.</li>
    <li>Use it fairly and lawfully.</li>
  </ul>
</div>

<h2>1. Using Physica Notes</h2>
<p>Physica Notes (earlier called Teachly) is an interactive whiteboard made by Physica. Teachers, students and schools may use it free of charge to teach and learn. Using Physica Notes means you accept these terms.</p>

<h2>2. Your content</h2>
<ul>
  <li>Your notebooks and writing belong to you.</li>
  <li>You are responsible for what you put into Physica Notes. Only open or show PDFs, slides, pictures and other material you are allowed to use.</li>
  <li>Do not use Physica Notes for anything unlawful, harmful or abusive.</li>
</ul>

<h2>3. Your data is kept by you</h2>
<p>Physica Notes saves everything only on your device (see the Privacy policy). We do not keep a copy, so we cannot restore lost or deleted notebooks. Please keep your own copies of important lessons, for example as PDF.</p>

<h2>4. Updates</h2>
<p>The website version updates when your device is online; the Google Play version is updated by Google Play. Features may be added, changed or removed over time.</p>

<h2>5. Physica Notes' name and design</h2>
<p>The Physica Notes and Physica names, logos and design belong to Physica. Please do not sell Physica Notes or present it as your own.</p>

<h2>6. No guarantee</h2>
<p>Physica Notes is provided "as is". We work to make it reliable, but we cannot promise that it will always work without errors on every device. As far as the law allows, Physica is not responsible for any loss, including lost lessons or data, that comes from using Physica Notes.</p>

<h2>7. Changes to these terms</h2>
<p>If these terms change, the new version will be shown here with a new date.</p>

<h2>8. Contact</h2>
<p>Questions: <b>easy@physica.in</b></p>
`;

/** Open the Privacy policy or the Terms of use as a full-screen page. */
export function showLegal(host: HTMLElement, which: 'privacy' | 'terms'): void {
  host.querySelector('.legal')?.remove();
  const el = document.createElement('section');
  el.className = 'legal';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', which === 'privacy' ? 'Privacy policy' : 'Terms of use');
  // Fixed texts from this file only (no user input).
  el.innerHTML = `
    <header class="lg-head">
      <div class="lg-tabs">
        <button class="lg-tab ${which === 'privacy' ? 'on' : ''}" data-lg="privacy">Privacy policy</button>
        <button class="lg-tab ${which === 'terms' ? 'on' : ''}" data-lg="terms">Terms of use</button>
      </div>
      <button class="icon-btn" data-lg="close" title="Close" aria-label="Close">${icon('close', 22)}</button>
    </header>
    <article class="lg-body">${which === 'privacy' ? PRIVACY : TERMS}</article>`;
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-lg]') as HTMLElement | null;
    if (!b) return;
    if (b.dataset.lg === 'close') return fadeOut(el, 180);
    const next = b.dataset.lg as 'privacy' | 'terms';
    (el.querySelector('.lg-body') as HTMLElement).innerHTML = next === 'privacy' ? PRIVACY : TERMS;
    el.querySelectorAll('.lg-tab').forEach((t) => t.classList.toggle('on', t === b));
    (el.querySelector('.lg-body') as HTMLElement).scrollTop = 0;
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') fadeOut(el, 180);
  });
  host.appendChild(el);
  (el.querySelector('[data-lg=close]') as HTMLElement).focus();
}
