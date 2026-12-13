(() => {
  const key = "ski-resorts-theme";
  let theme = "light";
  try { if (localStorage.getItem(key) === "dark") theme = "dark"; } catch (_) {}
  function apply() {
    document.documentElement.dataset.theme = theme;
    const button = document.getElementById("theme-toggle");
    if (button) {
      button.textContent = theme === "dark" ? "☀ Hellmodus" : "☾ Darkmode";
      button.setAttribute("aria-pressed", String(theme === "dark"));
    }
  }
  apply();
  document.addEventListener("DOMContentLoaded", () => {
    apply();
    document.getElementById("theme-toggle").addEventListener("click", () => {
      theme = theme === "dark" ? "light" : "dark";
      try { localStorage.setItem(key, theme); } catch (_) {}
      apply();
    });
  });
  window.addEventListener("storage", e => { if(e.key === key) { theme = e.newValue === "dark" ? "dark" : "light"; apply(); } });
})();
