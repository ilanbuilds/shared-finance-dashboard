/** Add the current person to a link, if one is chosen. */
export function withView(href: string, owner: string | null): string {
  if (!owner) return href;
  return `${href}${href.includes("?") ? "&" : "?"}view=${encodeURIComponent(owner)}`;
}
