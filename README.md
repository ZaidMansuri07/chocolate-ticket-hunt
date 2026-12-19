# Chocolate ticket hunt

A browser game about a chocolate factory. Lot M holds 1,000,000 chocolate bars and 5 golden tickets are hidden among them. Open the bars to hunt for tickets, then rewrap, seal, box and sell them to grow the business.

**Play it:** https://chocolate-ticket-hunt.pages.dev

## Two versions

- **3D (`index.html`)**: walk a chef around the factory floor. Carry a crate from Lot M to the Unwrap table, unwrap the bars (each one can hold a ticket), then take them to the Wrapping table, the Heat sealer and the Packing table, and sell the full box at the Sales counter. Hire workers who walk the route for you, take rush orders, buy outfits and upgrades.
- **Classic 2D (`classic.html`)**: the original click-and-idle version on a shop counter.

## Controls (3D)

| Action | Keyboard | Phone |
|---|---|---|
| Walk | W A S D or arrow keys | Joystick |
| Work at a station | E or Space (hold to keep going) | Pink Action button |
| Turn the camera | Drag the floor | Drag the floor |
| Menu | P or Esc | Menu button |

Progress saves automatically in the browser.

## How it's built

Plain HTML, CSS and JavaScript with no build step.

- `js/game.js`: game rules, stations, workers, customers, UI
- `js/models.js`: low-poly 3D models made from simple shapes
- `js/physics.js`: light physics for loose boxes and flying scraps
- `js/audio.js`: sound effects and music made with WebAudio
- `js/ads.js`: rewarded-ad bonuses (test mode; uses the CrazyGames SDK when available)
- `js/stats.js`: anonymous daily play counts, sent only from the official site
- `functions/api/count.js`: the server side of those counts, a Cloudflare Pages Function that adds to daily totals in a D1 database (`schema.sql` creates the table)
- `lib/three.min.js`: [Three.js](https://threejs.org) r149, MIT license (see `lib/three-LICENSE.txt`)
- `fonts/`: the Lilita One and Nunito fonts, hosted with the game (SIL Open Font License, see the `OFL-*.txt` files)
- `privacy.html`, `terms.html`, `legal.css`: privacy policy and terms of use
- `tools/build-crazygames.mjs`: makes the CrazyGames copy of the 3D game (see below)
- `tools/cover.html`: cover art built from the game's own models; open it at the cover's size (1920×1080, 800×1200 or 800×800) and take a screenshot

To run it locally, serve the folder with any static web server and open `index.html`.

## Hosting

Cloudflare Pages and D1, both on the free plan. To deploy, copy the site files into `dist/`, then run Wrangler from this folder (`wrangler.toml` connects the counts endpoint to the database):

```
mkdir dist
cp -r index.html classic.html privacy.html terms.html legal.css js lib fonts dist/
npx wrangler pages deploy --branch main
```

To see the play counts:

```
npx wrangler d1 execute chocolate-ticket-hunt --remote --command "SELECT day, event, n FROM counts ORDER BY day DESC, event"
```

## Ideas form and gift code

On the website, the 3D game's **Ideas & gift** button (also shown once, on a player's first visit) links to a Google Form for ideas and bug reports. The form collects no email addresses. After someone sends it, its confirmation message shows a gift code. Entering the code in the game unlocks the Inventor outfit and the Robo helper (beta), a free robot worker that works 2-minute shifts and then charges at its dock for 1 minute.

The code isn't in this repository. `js/game.js` only holds its SHA-256 (`GIFT_HASH`), taken over the code in capitals without dashes or spaces. To change the code, put the new code in the form's confirmation message (Settings, then Presentation) and its hash in `GIFT_HASH`:

```
node -e "console.log(require('crypto').createHash('sha256').update(process.argv[1].toUpperCase().replace(/[^A-Z0-9]/g,'')).digest('hex'))" NEW-CODE-HERE
```

The check runs in the player's browser, so a determined player can get around it. That's fine for free cosmetic items.

## CrazyGames build

`node tools/build-crazygames.mjs` writes `build/crazygames/` and `build/chocolate-ticket-hunt-crazygames.zip` (Windows, uses the built-in `tar`). That copy loads the CrazyGames SDK, tells it when play starts and stops, uses its device type to pick keyboard or touch controls, and saves through the SDK's Data module (so the game starts once the SDK is ready, and a logged-in player's factory follows them between devices). It leaves out the play counts, the Classic 2D link, the privacy and terms links (CrazyGames has its own), the ideas form, gift codes and the studio's Instagram and X links (links out of the game aren't allowed there) and, while the game is on Basic Launch where ads are off, the Bonus button. Run `BONUS=1 node tools/build-crazygames.mjs` to keep the Bonus button once ads are allowed.

## Privacy and terms

- [Privacy policy](https://chocolate-ticket-hunt.pages.dev/privacy): no accounts, no cookies and no tracking. Saves stay in the player's browser.
- [Terms of use](https://chocolate-ticket-hunt.pages.dev/terms)

## License

All rights reserved; see [LICENSE](LICENSE). The code is public to read, not to reuse. Parts made by others keep their own licenses: three.js (MIT) and the Lilita One and Nunito fonts (SIL Open Font License).
