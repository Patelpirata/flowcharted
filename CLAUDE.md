# Flowcharted

A simple flow chart editor that runs on your own machine, in one Docker container or as a desktop app. This file is for anyone who wants to change it, fork it or send a pull request, and for their Claude Code. It says what the project stands for and what to watch for in the code.

The list of files, and how to run, test and build the app, are in [CONTRIBUTING.md](CONTRIBUTING.md). Claude Code loads it from this line: @CONTRIBUTING.md

## Tenets

1. **Simplicity comes first,** in deployment, build and use. A change that makes any of them harder needs a very good reason.
2. **Local first.** Everything runs on the user's own machine, with no cloud. The app must make no outside connections.
3. **No accounts.** You open it and start drawing.
4. **Charts are plain files.** They are readable JSON in an ordinary `data` folder, so a backup is just a copy.
5. **Open source under MIT.** Anyone may use, change or fork it.
6. **Built for computers.** The page adapts to a small window, but phones and tablets get no features or design work of their own.
7. **No third-party packages in the app itself, and no build step.** The server uses only what Node.js includes, and the page is plain HTML, CSS and JavaScript. Electron runs the desktop window, electron-builder packs it, and Playwright is only for tests.
8. **Never lose someone's work.** Charts save themselves, edits can be undone, and deleted charts go to the trash.
9. **Every menu and setting must earn its place.** Choose a good default before adding an option.
10. **One app everywhere.** Docker and the desktop app share the same server, page and features. They differ only where they must, such as in how a file is saved.

## What comes last

These complicate the project, so they are the very last things to work on:

- Logins
- Live collaboration
- Tracking
- Large shape libraries

Cloud storage is shelved for later.

Before you build any of these, or anything else large, open an issue to talk it over. In your own fork, build what you like.

## When you change the code

- **Outside connections:** load no fonts, scripts or pictures from elsewhere. The page's security policy in `server.js` blocks them, and the browser and desktop tests fail if the page asks for one. Electron can also connect by itself, so the desktop test checks for that at startup on each system.
- **Saved charts:** `charts.js` checks everything that is saved or imported, and drops any field it does not know. Add a new field there as well as in the page, with a default so that older charts still open. Raise `VERSION` only if an older app would misread the new files, and keep reading the old ones.
- **Writing files:** go through `Store` in `charts.js`. It swaps in a finished file, so a crash cannot leave half a chart. Importing, restoring and exporting never overwrite a file.
- **Edits to a chart:** go through `commit` in `public/app.js`, which also handles Undo and saving.
- **Text from a chart or file:** put it on the page with `textContent`, never `innerHTML`.
- **New files:** the server picks up files placed directly in `public`, if `TYPES` in `server.js` lists their extension. A new file the app needs outside `public` must be added to both `Dockerfile` and `desktop/builder.yaml`.
- **Docker and desktop:** try a change to the page in both. Mark an element `web` or `app` only when it cannot make sense in the other.
- **Style:** match the code around you. Comments are short and say why. Words on screen are plain, and an error says what went wrong and, where possible, what to do next.

## A good pull request

- Does one thing, and says what it does for the person using the app.
- Adds no package to the app itself.
- Comes with a test for new behavior or a fixed bug, and passes the tests in CONTRIBUTING.md that cover what it touches. GitHub runs all of them.
- Updates `public/guide.md`, which the Help box shows, when a shortcut or a way of working changes, and the README when a feature does.
- Includes a screenshot if it changes how the app looks.
