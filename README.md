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
- `web/`: the prebuilt dashboard.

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

## Tech Stack

* **Go**

## Status

Work in progress. This is **v1**.

**Coming in v2:**

* Bug fixes
* Additional features
* A dedicated standalone executable, so you can run it without installing Go
