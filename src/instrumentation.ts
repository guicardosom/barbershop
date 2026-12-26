// Runs once when the server starts, before it handles a request.
import { withoutQuery } from "@/lib/safe-console";

export function register() {
  const write = console.error.bind(console);
  console.error = (...values: unknown[]) => write(...values.map(withoutQuery));
}
