import "@testing-library/jest-dom/vitest";
import { afterAll, afterEach, beforeAll } from "vitest";
import { cleanup } from "@solidjs/testing-library";
import { servidor } from "./servidor.js";

// Igual que HttpTestingController: ninguna petición sale a la red real.
beforeAll(() => servidor.listen({ onUnhandledRequest: "error" }));
afterEach(() => { cleanup(); servidor.resetHandlers(); localStorage.clear(); });
afterAll(() => servidor.close());
