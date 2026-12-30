// Landing page logic.
//
// Everyone who opens the shared link sees only "Join on my phone".
// The host reveals the "Host on the TV" option by opening the link with
// ?host (e.g. https://your-site.netlify.app/?host) or #host.
//
// This is a soft gate for convenience, not real security: someone who knew
// to open /host.html directly could still host — but that just starts their
// own separate game and can't affect yours. Add a passcode if you want more.

import "./snow";

const isHost =
  new URLSearchParams(location.search).has("host") || location.hash === "#host";

if (isHost) {
  const hostLink = document.getElementById("hostLink") as HTMLAnchorElement | null;
  if (hostLink) {
    hostLink.style.display = "inline-block";
    // Carry the ?round=N testing shortcut through to the host page.
    const round = new URLSearchParams(location.search).get("round");
    if (round) hostLink.href = "/host.html?round=" + encodeURIComponent(round);
  }
  const sub = document.getElementById("landing-sub");
  if (sub) sub.textContent = "Host view — put the game on the TV, or join on your phone.";
}
