# Flowcharted

A simple flow chart editor that runs in one container, or as an app on your computer, and keeps your charts in your own filesystem. No accounts, no cloud, no outside connections. Simple. 

[Demo Site](https://elpirata.dev/flowcharted/demo/)

![A flow chart open in Flowcharted, with tabs along the top and the toolbox at the right](docs/screenshot.png)

## Features

- **Flow chart shapes:** steps, decisions, start and end points, and groups, with six colors and solid, dashed or dotted lines.
- **Select several boxes:** move, color, duplicate or delete them together.
- **Copy and paste:** within a chart, or into another tab.
- **Tabs:** keep several charts open, each with its own undo history.
- **Automatic saving:** every change is saved to a plain folder on your machine.
- **CSV import:** turn a table into a chart, such as an org chart.
- **Tidy up:** one button arranges the whole chart, and Undo brings the old layout back.
- **Export and print:** PDF, PNG, SVG and JSON.
- **Trash and backup:** restore a deleted chart, or download all your charts as one file.
- **Your preferences:** snap to grid, light or dark mode, and a usual export format.

## Install

Use Docker to open Flowcharted from any device on your network, or the desktop app to use it on one computer.

### With Docker

You will need [Docker](https://docs.docker.com/get-started/get-docker/) with Docker Compose.

1. Make a folder and download one file, [`docker-compose.yaml`](https://raw.githubusercontent.com/Patelpirata/flowcharted/main/docker-compose.yaml), into it.

   ```sh
   mkdir flowcharted
   cd flowcharted
   curl -O https://raw.githubusercontent.com/Patelpirata/flowcharted/main/docker-compose.yaml
   ```

2. Start it.

   ```sh
   docker compose up -d
   ```

3. Open `http://<your machine's IP address>:8090`, then start a blank chart, open a saved one, or import a file.

**There is no login.** Anyone who can reach the address can view and change every chart, so keep it on a network you trust. Do not open the port to the internet.

To use another port, change the first number of `8090:8090` in `docker-compose.yaml`.

### As a desktop app

Download the file for your computer from the [latest release](https://github.com/Patelpirata/flowcharted/releases/latest). The apps are not signed with a paid certificate, so Mac and Windows warn you the first time. Open them only if you downloaded them from that page.

| System | File | First start |
| --- | --- | --- |
| **Mac** (macOS 13 or later) | `.dmg` | Drag Flowcharted into Applications and open it. When the Mac refuses, open **System Settings**, **Privacy & Security**, scroll down and choose **Open Anyway**. |
| **Windows** (64-bit) | `.exe` | Run it. If Windows shows a blue warning, choose **More info**, then **Run anyway**. |
| **Linux** (64-bit Intel or AMD) | `.AppImage` | Allow it to run with `chmod +x Flowcharted-*.AppImage`, then open it. |

The app does not update itself. To upgrade, download the new version and install it the same way. Your charts stay where they are.

## How to use it

The [how-to guide](public/guide.md) covers drawing, connecting, grouping, saving, exporting and every shortcut. The same guide is in the app: choose **Help**, or press `/`.

## Your charts

With Docker, everything is in the `data` folder next to `docker-compose.yaml`, which is created on the first start:

- `data/charts` holds one readable JSON file per chart. **Save** and **Save as** put charts here.
- `data/exports` holds files you choose to export to this machine. Other exports download to the device you are using.
- `data/trash` holds deleted charts until you remove them.

The desktop app has the same `data` folder, and asks where to save each export. To open the folder, choose **File**, **Show Charts Folder** in the menu bar. On Windows and Linux, press Alt to see the menu bar. The folder is in:

- **Mac:** `~/Library/Application Support/Flowcharted`
- **Windows:** `%APPDATA%\Flowcharted`
- **Linux:** `~/.config/Flowcharted`

**To back up,** copy the `data` folder.

**To move charts** between Docker and the desktop app, choose **Back up all charts** in one and import that file in the other.

**To upgrade with Docker,** run this in the same folder. Your charts stay where they are.

```sh
docker compose pull
docker compose up -d
```

## Import a CSV

Choose **File**, **Import** and pick a `.csv`. Each row becomes a box, and one column says which box it follows. The layout is automatic, and you can edit everything afterwards.

```csv
Name,Detail,Parent
Dana,Director,
Sam,Manager,Dana
Lee,Analyst,Sam
```

The first row must hold the column names. `Title` or `Department` also works for Detail, and `Manager` or `Reports to` for Parent. If two rows share a name, add an `ID` column and use the IDs under Parent.

## Use of AI-Assisted Development

Flowcharted is developed with AI. Drafts of code, basic testing, and documentation have been produced and iterated with AI support, then reviewed, tested, and adjusted by the maintainer. Just like with any software - review it yourself, test it yourself, and submit any issues you find (If you want). Feel free to fork, use, modify how you see fit. 

## Contributing

There is no build step, and the app itself uses no third-party packages. The desktop version adds [Electron](https://www.electronjs.org/), which supplies its window. [CONTRIBUTING.md](CONTRIBUTING.md) explains the files and how to run the tests.

## Thanks

Thank you to Greg ([@gsmalleus](https://github.com/gsmalleus)) for many fixes to the interface.

## License

MIT. The bundled Figtree font is under the SIL Open Font License, in `public/figtree-LICENSE.txt`.
