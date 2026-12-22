// Decorative falling layer behind the UI. Christmas = snowflakes, NYE = stars.
// Auto-starts with the default on import; call setDecor(theme) to swap glyphs
// when a quiz theme is applied (the host on pick, the phone from game state).

const GLYPHS: Record<string, string[]> = {
  christmas: ["❄", "❅", "❆", "•"],
  nye: ["★", "✦", "✧", "✫", "·"],
};

function build(theme: string, count = 45): void {
  document.querySelector(".snow")?.remove(); // replace any existing layer
  const glyphs = GLYPHS[theme] || GLYPHS.christmas;
  const layer = document.createElement("div");
  layer.className = "snow";
  layer.setAttribute("aria-hidden", "true");
  for (let i = 0; i < count; i++) {
    const f = document.createElement("span");
    f.className = "flake";
    f.textContent = glyphs[Math.floor(Math.random() * glyphs.length)];
    f.style.left = Math.random() * 100 + "vw";
    f.style.fontSize = 0.6 + Math.random() * 1.4 + "em";
    f.style.animationDuration = 6 + Math.random() * 9 + "s"; // fall speed
    f.style.animationDelay = -Math.random() * 14 + "s"; // stagger the start
    f.style.opacity = String(0.35 + Math.random() * 0.55);
    layer.appendChild(f);
  }
  document.body.appendChild(layer);
}

let current = "christmas";

// Swap the decoration to match a theme. No-op if it's already showing.
export function setDecor(theme: string): void {
  if (theme === current && document.querySelector(".snow")) return;
  current = theme;
  build(theme);
}

build(current); // auto-start with the default
