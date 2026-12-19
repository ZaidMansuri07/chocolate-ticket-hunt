// Builds the CrazyGames upload: build/crazygames/ and build/chocolate-ticket-hunt-crazygames.zip
// Run: node tools/build-crazygames.mjs   (BONUS=1 keeps the Bonus button, for Full Launch with ads)
//
// Differences from the website version:
// - loads the CrazyGames SDK; js/ads.js initialises it and reports gameplay start/stop
// - saves through the SDK's Data module, so js/game.js starts once the SDK is ready
//   (pick "Yes, using the Data Module from the CrazyGames SDK" when submitting)
// - no links out of the game (CrazyGames rule): no Classic 2D button and no privacy/terms links
// - no play counts (js/stats.js is left out; CrazyGames has its own statistics)
// - no Bonus button while ads are switched off during Basic Launch
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'build', 'crazygames');
const zip = join(root, 'build', 'chocolate-ticket-hunt-crazygames.zip');
const keepBonus = process.env.BONUS === '1';

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const dir of ['js', 'lib', 'fonts']) cpSync(join(root, dir), join(out, dir), { recursive: true });
rmSync(join(out, 'js', 'stats.js'));

let html = readFileSync(join(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const swap = (from, to) => {
  if (!html.includes(from)) throw new Error('build-crazygames: text not found in index.html: ' + from);
  html = html.replace(from, to);
};
swap('<script src="js/stats.js" data-game="3d"></script>\n', '');
swap('<script src="js/ads.js"></script>', '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>\n<script src="js/ads.js"></script>');
// the game reads its save at start, so it waits until the SDK (and its Data module) is ready
swap('<script src="js/game.js"></script>', '<script>CTHPlatform.ready.then(function () { var g = document.createElement(\'script\'); g.src = \'js/game.js\'; document.body.appendChild(g); });</script>');
swap('<a class="ghost" href="classic.html">Classic 2D game</a>', '');
swap('<p class="legal"><a href="privacy.html">Privacy</a> · <a href="terms.html">Terms &amp; credits</a></p>', '');
swap('<a href="classic.html" style="color:var(--gold)">Play the classic 2D game</a> instead.', 'Try another browser, or turn on hardware acceleration in your browser settings.');
if (!keepBonus) swap('</style>', '#bonusBtn{display:none!important}\n</style>');
if (/classic\.html|privacy\.html|terms\.html|stats\.js/.test(html)) throw new Error('build-crazygames: a website-only link is left in index.html');
writeFileSync(join(out, 'index.html'), html);

// Windows' own tar (bsdtar) writes .zip files; index.html sits at the root of the zip.
const tar = process.platform === 'win32' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'bsdtar';
rmSync(zip, { force: true });
execFileSync(tar, ['-a', '-c', '-f', zip, '-C', out, 'index.html', 'js', 'lib', 'fonts'], { stdio: 'inherit' });
console.log('Built ' + out + '\nZip   ' + zip + (keepBonus ? '\n(Bonus button kept)' : ''));
