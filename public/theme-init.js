(function () {
  try {
    var stored = localStorage.getItem("verba-theme");
    var theme =
      stored === "dark" || stored === "light"
        ? stored
        : window.matchMedia &&
            window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    var root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.toggle("dark", theme === "dark");
  } catch (e) {}
})();
