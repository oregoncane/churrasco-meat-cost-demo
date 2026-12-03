/** Shared types for the page sections. */
import type { AppState } from "./storage";
export type Ctx = { state: AppState; update: (f: (s: AppState) => AppState) => void };
