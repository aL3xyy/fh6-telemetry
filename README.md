# FH6 Telemetry

A telemetry application for Forza Horizon 6, written in Go.

**Street mode**

![Street mode](docs/hud-street.png)

**Race mode**

![Race mode](docs/hud-race.png)

## Overview

FH6 Telemetry is a project focused on extracting and displaying real-time vehicle data from Forza Horizon 6. The goal is to provide a lightweight telemetry solution that makes in-game vehicle data accessible for monitoring, analysis, and potential integration with external tools.

Built with Go, the project aims to keep the telemetry pipeline efficient and straightforward while providing a foundation for future extensions.

The current implementation runs in the terminal, with the telemetry interface designed and ready for integration. Development is focused on establishing communication with the game, parsing incoming telemetry data, and connecting the data stream to the existing display.

## Current Progress

* Terminal-based telemetry interface
* Telemetry display design completed
* Data integration and packet parsing pending
* Standalone Windows executable planned

## Roadmap

* Integrate the game's telemetry data stream
* Parse and process incoming telemetry packets
* Display live vehicle data
* Build a standalone Windows executable

## How it works

```
Forza ──UDP :9999──▶ Go server ──SSE /telemetry──▶ browser HUD (localhost:8080)
```

- `telemetry.go`: the packet layout as a Go struct.
- `main.go`: decodes each UDP packet, serves the HUD from `web/`, and streams the latest packet as JSON over Server-Sent Events.
- `frontend/`: the dashboard source, a React + TypeScript app built with Vite.
- `web/`: the production build of `frontend/`, served by the Go server. It's committed so you can run the project with Go alone.

## Run it

1. Start the server:
   ```
   go run .
   ```
2. In the game, go to **Settings → HUD and Gameplay** and set:
   - Data Out: **On**
   - Data Out IP Address: **127.0.0.1** (or this PC's IP if the game runs on another device)
   - Data Out IP Port: **9999**
3. Open **http://localhost:8080** and start driving. The badge under the cluster switches from "Simulator" to "Live from game" once packets arrive.

Without the game running, the HUD runs a built-in simulator (W/S to drive, A/D to steer, M to switch Street/Race).

## Editing the dashboard

You only need Node.js if you want to change the HUD. With [Node.js](https://nodejs.org) installed:

```
cd frontend
npm install
npm run dev      # live preview at http://localhost:5173 (start go run . too for live data)
npm run build    # rebuilds the dashboard into ../web
```

## Tech Stack

**Backend**
* **Go**: standard library only (UDP decoding, HTTP server, Server-Sent Events)

**Frontend**
* **React 19**: UI components
* **TypeScript**
* **Vite**: dev server and build tool
* **Motion**: animations
* **Saira**: typeface, via Fontsource

## Status

Work in progress. This is **v1**.

**Coming in v2:**

* Bug fixes
* Additional features
* A dedicated standalone executable, so you can run it without installing Go
