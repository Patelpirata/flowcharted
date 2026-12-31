# Contributing

Flowcharted aims to be simple to deploy, build and use, so small changes are the most welcome. There is no build step, and the app itself uses no third-party packages.

## Files

| File | What it does |
| --- | --- |
| `server.js` | Serves the page and answers its requests |
| `charts.js` | Checks charts and reads and writes their files |
| `public/index.html`, `public/style.css` | The page |
| `public/app.js` | Editing, saving, opening and importing |
| `public/csv.js` | Turns a CSV file into a chart |
| `public/layout.js` | Arranges charts, for Tidy up and CSV import |
| `public/shapes.js` | How boxes and lines look, and picture export |
| `example.json` | The example chart |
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

npm install              # only the browser tests need these two
npx playwright install chromium
npm run test:browser

npm run test:container   # needs Docker
```

## Run your changes in Docker

```sh
docker build -t ghcr.io/patelpirata/flowcharted:latest .
docker compose up -d
```

To go back to the published image, run `docker compose pull`, then `docker compose up -d`.

## Make a release

1. Raise `version` in `package.json` and `package-lock.json`, and merge that into `main`.
2. On GitHub, choose **Actions**, **Release**, then **Run workflow**.

This runs all the tests, uploads the Docker image and creates the GitHub release. If a test fails, nothing is published.
