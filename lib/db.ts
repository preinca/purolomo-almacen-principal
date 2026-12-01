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
