# Contributing

Flowcharted aims to be simple to deploy, build and use, so small changes are the most welcome. There is no build step, and the app itself uses no third-party packages. Only the desktop version needs any: [Electron](https://www.electronjs.org/) for its window, and electron-builder to pack it.

Before you start, read [CLAUDE.md](CLAUDE.md). It lists the project's tenets, what to leave for last, and what makes a good pull request.

## Files

| File | What it does |
| --- | --- |
| `server.js` | Serves the page and answers its requests |
| `charts.js` | Checks charts and reads and writes their files |
| `public/index.html`, `public/style.css` | The page |
| `public/app.js` | Editing, saving, opening and importing |
| `public/guide.md` | The how-to guide, shown in the Help box and linked from the README |
| `public/guide.js` | Turns the guide into the Help box |
| `public/csv.js` | Turns a CSV file into a chart |
| `public/layout.js` | Arranges charts, for Tidy up and CSV import |
| `public/shapes.js` | How boxes and lines look, and picture export |
| `example.json` | The example chart |
| `desktop/main.js` | The desktop app: a window around the same server and page |
| `desktop/builder.yaml` | How the desktop app is packed for each system |
| `test/` | The tests |

## Run it without Docker

You need [Node.js](https://nodejs.org/) 22 or later.

```sh
npm start
```

Then open `http://localhost:8090`. Charts are saved in `data`. Set `PORT` to use another port.

## Run the tests

```sh
npm test                 # server, CSV import and layout

npm install              # for the browser and desktop tests
npx playwright install chromium
npm run test:browser
npm run test:desktop

npm run test:container   # needs Docker
```

## Run your changes in Docker

```sh
docker build -t ghcr.io/patelpirata/flowcharted:latest .
docker compose up -d
```

To go back to the published image, run `docker compose pull`, then `docker compose up -d`.

## Run or build the desktop app

```sh
npm install
npm run desktop          # opens it
npm run desktop:build    # packs it for this system, in dist
```

It keeps its charts apart from those of `npm start`, in the folder the README names. Parts of the page marked `web` show only in a browser, and parts marked `app` only in the desktop app.

A pull request builds and tests the app on Mac, Windows and Linux. To try one of those builds, open the **Desktop** run under **Actions** and download it from **Artifacts**.

## Make a release

1. Raise `version` in `package.json` and `package-lock.json`, and merge that into `main`.
2. On GitHub, choose **Actions**, **Release**, then **Run workflow**.

This runs all the tests, builds the desktop apps, uploads the Docker image and creates the GitHub release with the apps attached. If a test or a build fails, nothing is published.
