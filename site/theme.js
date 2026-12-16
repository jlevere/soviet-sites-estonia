(() => {
  const root = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  function apply(theme) {
    const dark = theme === "dark";
    root.setAttribute("saved-theme", theme);
    document.querySelector('meta[name="theme-color"]').content = dark ? "#1c1a16" : "#ece6d6";
    const button = document.getElementById("theme");
    if (button) {
      button.textContent = dark ? "Light" : "Dark";
      button.setAttribute("aria-label", dark ? "Use light theme" : "Use dark theme");
    }
  }
  function sync() {
    let value;
    try {
      value = localStorage.getItem("theme");
    } catch {
      value = null;
    }
    apply(value || (system.matches ? "dark" : "light"));
  }
  sync();
  window.addEventListener("pageshow", sync);
  window.addEventListener("storage", sync);
  system.addEventListener("change", sync);
  document.addEventListener("DOMContentLoaded", () => {
    sync();
    if (location.pathname === "/estonia/" || location.pathname === "/estonia/index.html") {
      document.querySelector(".masthead a").href = "../";
    }
    document.getElementById("theme").onclick = () => {
      const theme = root.getAttribute("saved-theme") === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("theme", theme);
      } catch {
        // Storage can be disabled in private browsing.
      }
      apply(theme);
    };
  });
})();
