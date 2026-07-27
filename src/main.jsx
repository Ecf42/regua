import React from "react";
import { createRoot } from "react-dom/client";
import "./storage.js";       // precisa vir antes do App
import App from "./App.jsx";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
