import { validateSessionEnvironment } from "./lib/auth/session-config";

export function register() {
  validateSessionEnvironment();
}
