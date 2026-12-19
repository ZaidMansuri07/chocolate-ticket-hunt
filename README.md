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
| Menu | Esc | Menu button |

Progress saves automatically in the browser.

## How it's built

Plain HTML, CSS and JavaScript with no build step.

- `js/game.js`: game rules, stations, workers, customers, UI
- `js/models.js`: low-poly 3D models made from simple shapes
- `js/physics.js`: light physics for loose boxes and flying scraps
- `js/audio.js`: sound effects and music made with WebAudio
- `js/ads.js`: rewarded-ad bonuses (test mode; uses the CrazyGames SDK when available)
- `lib/three.min.js`: [Three.js](https://threejs.org) r149, MIT license (see `lib/three-LICENSE.txt`)

To run it locally, serve the folder with any static web server and open `index.html`.

## Hosting

Static files on Cloudflare Pages (free plan).
