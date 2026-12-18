export type HealthPayload = {
  status: "ok" | "error";
  database: "up" | "down";
  timestamp: string;
};

// Pure function so it can be unit tested without a database.
export function buildHealthPayload(
  databaseUp: boolean,
  now: Date = new Date(),
): HealthPayload {
  return {
    status: databaseUp ? "ok" : "error",
    database: databaseUp ? "up" : "down",
    timestamp: now.toISOString(),
  };
}
