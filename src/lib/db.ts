import dns from "node:dns";
import net from "node:net";
import { neon } from "@neondatabase/serverless";

/**
 * Some networks resolve Neon's AAAA records but have no working IPv6 route.
 * Node's Happy Eyeballs then waits on IPv6 until it fails with
 * `ETIMEDOUT` ("fetch failed") instead of falling back to the A record.
 * Prefer IPv4 so the Neon HTTP driver connects reliably — the same guard
 * `scripts/import-products.mjs` uses.
 */
dns.setDefaultResultOrder("ipv4first");
net.setDefaultAutoSelectFamily?.(false);

/**
 * Creates a SQL tagged-template function using the Neon serverless driver.
 * Reads the connection string from the DATABASE_URL environment variable.
 *
 * Usage:
 *   import { sql } from "@/lib/db";
 *   const rows = await sql`SELECT * FROM jobs ORDER BY created_at DESC`;
 */
export function getDb() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL environment variable is not set. Please configure it in your .env.local file."
    );
  }
  return neon(databaseUrl);
}
