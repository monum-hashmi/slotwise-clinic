// Cloud databases need an encrypted connection; a local one does not.
// Supabase uses its own certificate authority, so the certificate is not verified here.
export function pgConfig(url) {
  if (!url) throw new Error("DATABASE_URL is missing");
  const u = new URL(url);
  u.searchParams.delete("sslmode");
  u.searchParams.delete("channel_binding");
  const local = ["localhost", "127.0.0.1"].includes(u.hostname);
  return { connectionString: u.toString(), ssl: local ? false : { rejectUnauthorized: false } };
}
