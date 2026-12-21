import { validateSessionEnvironment } from "./lib/auth/session-config";

export function register() {
  validateSessionEnvironment();
  if (process.env.NEXT_RUNTIME === "nodejs") {
    return import("./lib/monitoring/tracing").then(({ startTracing }) => startTracing());
  }
}
