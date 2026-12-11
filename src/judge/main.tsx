import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { auth } from "../shim/auth";
import Judge from "./Judge";
import "./judge.css";

auth.setup().catch(() => {});
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Judge />
  </StrictMode>,
);
