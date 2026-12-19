// Builds the CrazyGames upload: build/crazygames/ and build/chocolate-ticket-hunt-crazygames.zip
// Run: node tools/build-crazygames.mjs   (BONUS=1 keeps the Bonus button, for Full Launch with ads)
//
// Differences from the website version:
// - loads the CrazyGames SDK; js/ads.js initialises it and reports gameplay start/stop
// - saves through the SDK's Data module, so js/game.js starts once the SDK is ready
//   (pick "Yes, using the Data Module from the CrazyGames SDK" when submitting)
// - no links out of the game (CrazyGames rule): no Classic 2D button, no privacy/terms links,
//   no ideas form or gift codes (so no welcome popup either) and no studio social links
// - no play counts (js/stats.js is left out; CrazyGames has its own statistics)
// - no Move save button (js/cloudsave.js is left out; CrazyGames keeps saves through its SDK)
// - no Bonus button while ads are switched off during Basic Launch
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'build', 'crazygames');
const zip = join(root, 'build', 'chocolate-ticket-hunt-crazygames.zip');
const keepBonus = process.env.BONUS === '1';

// All files sit next to index.html: the CrazyGames upload takes loose files, not a zip,
// and files picked one by one lose their folders.
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const files = [];
for (const dir of ['js', 'lib', 'fonts']) {
  for (const f of readdirSync(join(root, dir))) {
    if (f === 'stats.js' || f === 'cloudsave.js') continue;
    if (files.includes(f)) throw new Error('build-crazygames: two files named ' + f);
    cpSync(join(root, dir, f), join(out, f));
    files.push(f);
  }
}

let html = readFileSync(join(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const swap = (from, to) => {
  if (!html.includes(from)) throw new Error('build-crazygames: text not found in index.html: ' + from);
  html = html.replace(from, to);
};
swap('<script src="js/stats.js" data-game="3d"></script>\n', '');
html = html.replace(/[ \t]*<script src="js\/cloudsave\.js"><\/script>\n?/, ''); // Move save: website only
swap('<script src="js/ads.js"></script>', '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>\n<script src="js/ads.js"></script>');
// the game reads its save at start, so it waits until the SDK (and its Data module) is ready
swap('<script src="js/game.js"></script>', '<script>CTHPlatform.ready.then(function () { var g = document.createElement(\'script\'); g.src = \'js/game.js\'; document.body.appendChild(g); });</script>');
swap('<a class="ghost" href="classic.html">Classic 2D game</a>', '');
// no ideas form, gift codes or studio links: they all lead outside the game
swap('\n      <button class="ghost" id="giftBtn">Ideas &amp; gift</button>', '');
const webOnly = html.match(/[ \t]*<!-- website only:[\s\S]*?<!-- \/website only -->\n\n?/g) || [];
if (webOnly.length !== 3) throw new Error('build-crazygames: expected 3 website-only blocks in index.html (2D switch, gift popup, studio links), found ' + webOnly.length);
for (const block of webOnly) html = html.replace(block, '');
swap('<p class="legal"><a href="privacy.html">Privacy</a> · <a href="terms.html">Terms &amp; credits</a></p>', '');
swap('<a href="classic.html" style="color:var(--gold)">Play the classic 2D game</a> instead.', 'Try another browser, or turn on hardware acceleration in your browser settings.');
if (!keepBonus) swap('</style>', '#bonusBtn{display:none!important}\n</style>');
if (/classic\.html|privacy\.html|terms\.html|stats\.js|cloudsave\.js|docs\.google\.com|id="gift|instagram\.com|x\.com\//.test(html)) throw new Error('build-crazygames: a website-only link is left in index.html');
html = html.replace(/(["'])(?:js|lib|fonts)\//g, '$1'); // flat layout
if (/["'](?:js|lib|fonts)\//.test(html)) throw new Error('build-crazygames: a folder path is left in index.html');
writeFileSync(join(out, 'index.html'), html);

// Windows' own tar (bsdtar) writes .zip files; index.html sits at the root of the zip.
const tar = process.platform === 'win32' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'bsdtar';
rmSync(zip, { force: true });
execFileSync(tar, ['-a', '-c', '-f', zip, '-C', out, 'index.html', ...files], { stdio: 'inherit' });
console.log('Built ' + out + '\nZip   ' + zip + (keepBonus ? '\n(Bonus button kept)' : ''));
