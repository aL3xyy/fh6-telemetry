import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/saira/wdth.css";
import "@fontsource-variable/saira/wdth-italic.css";
import "./styles.css";
import App from "./App";
import { sim, hud } from "./sim/engine";
import { T } from "./sim/telemetry";

// handy for poking at the simulation from devtools while developing
if (import.meta.env.DEV) Object.assign(window, { sim, hud, T });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
