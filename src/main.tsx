import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

const el = document.getElementById("root");
if (!el) throw new Error("#root não encontrado");
createRoot(el).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
