// Runs before the first paint (a plain script in <head>), so the page never flashes the wrong theme.
// The choice ("auto", "light" or "dark") is saved by Settings as potd.theme; "auto" follows the system.
(() => {
  const root = document.documentElement, system = matchMedia("(prefers-color-scheme: dark)");
  const choice = () => { try { return JSON.parse(localStorage.getItem("potd.theme")) ?? "auto"; } catch { return "auto"; } };
  const apply = () => {
    const c = choice(), theme = c === "light" || c === "dark" ? c : system.matches ? "dark" : "light";
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#111215" : "#ffffff");
  };
  apply();
  system.addEventListener("change", apply);
  window.potdTheme = { apply, choice };
})();
