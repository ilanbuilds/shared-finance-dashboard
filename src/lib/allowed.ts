/** Only these people can use the site. An empty list lets nobody in. */
export function isAllowed(email: string | null | undefined, verified: boolean): boolean {
  if (!email || !verified) return false;
  const allowed = (process.env.ALLOWED_EMAILS ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(email.trim().toLowerCase());
}
