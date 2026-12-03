import postgres from "postgres";

let client: ReturnType<typeof postgres> | undefined;

export function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL.");
  if (!client) {
    client = postgres(url, {
      prepare: false,
      fetch_types: false,
      max: 1,
      idle_timeout: 20,
      connect_timeout: 10,
      query_timeout: 20,
      queue_timeout: 20,
      ssl: "require",
    });
  }
  return client;
}

function timedOut(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error)) return false;
  const code = String(error.code);
  return code === "QUERY_TIMEOUT" || code === "CONNECT_TIMEOUT" || code === "CANCEL_UNANSWERED" || code === "CONNECTION_CLOSED" || code === "CONNECTION_ENDED";
}

export async function dropClient() {
  const current = client;
  client = undefined;
  if (!current) return;
  try {
    await current.end({ timeout: 1 });
  } catch {
    return;
  }
}

export async function releaseIfTimedOut(error: unknown) {
  if (!timedOut(error)) return;
  await dropClient();
}
