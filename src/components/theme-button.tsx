"use client";

/** Switch between light and dark. Going back to what the device uses clears the choice. */
export function ThemeButton() {
  const change = () => {
    const root = document.documentElement;
    const device = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    const next = (root.dataset.theme ?? device) === "dark" ? "light" : "dark";
    if (next === device) delete root.dataset.theme;
    else root.dataset.theme = next;
    // Remembered on this device only, and read by the server so pages don't flash
    document.cookie = `theme=${next}; path=/; samesite=lax; max-age=${next === device ? 0 : 31_536_000}`;
  };
  return (
    <button type="button" className="theme" onClick={change} aria-label="Switch between light and dark">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path className="moon" d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />
        <path className="sun" d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2.5M12 19.5v2.5M2 12h2.5M19.5 12H22M5 5l1.7 1.7M17.3 17.3L19 19M19 5l-1.7 1.7M6.7 17.3L5 19" />
      </svg>
    </button>
  );
}
