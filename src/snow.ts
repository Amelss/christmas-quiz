// Decorative falling snow — a fixed layer of drifting flakes behind the UI.
// Imported for its side effect (it starts itself once the DOM is ready).

function startSnow(count = 45): void {
  if (document.querySelector(".snow")) return; // don't double-add
  const layer = document.createElement("div");
  layer.className = "snow";
  layer.setAttribute("aria-hidden", "true");

  const glyphs = ["❄", "❅", "❆", "•"];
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

startSnow();
