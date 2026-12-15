// Shared helpers for the modules. Change this file only in a task that says so.
// Anim.loop(canvas, draw) calls draw(ctx, t, w, h) about 60 times a second, t in seconds,
// and wires a play/pause button: <button data-play>Pause</button> inside the same .animation.
// It starts paused when the visitor asked the system for reduced motion.
window.Anim = {
  loop(canvas, draw) {
    const ctx = canvas.getContext("2d");
    const box = canvas.closest(".animation") || document;
    const button = box.querySelector("[data-play]");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let running = !still, t = 0, last = null;
    function fit() {
      const ratio = window.devicePixelRatio || 1;
      const w = canvas.clientWidth, h = canvas.clientHeight || w * 0.5;
      if (canvas.width !== Math.round(w * ratio)) {
        canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      return [w, h];
    }
    function frame(now) {
      if (last !== null && running) t += (now - last) / 1000;
      last = now;
      const [w, h] = fit();
      ctx.clearRect(0, 0, w, h);
      draw(ctx, t, w, h);
      requestAnimationFrame(frame);
    }
    if (button) {
      const label = () => { button.textContent = running ? "Pause" : "Play"; };
      button.addEventListener("click", () => { running = !running; label(); });
      label();
    }
    requestAnimationFrame(frame);
  },
  // A color of the shared look as the canvas can use it, e.g. Anim.color("--resist").
  // The look defines its colors with light-dark(), which a canvas does not understand, so the
  // browser resolves it on a hidden element first (light or dark, as the page is shown now).
  color(name) {
    if (!this._colors) {
      this._colors = new Map();
      const forget = () => this._colors.clear();
      window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", forget);
      new MutationObserver(forget).observe(document.documentElement, { attributes: true });
    }
    if (!this._colors.has(name)) {
      const probe = document.createElement("span");
      probe.style.display = "none";
      probe.style.color = `var(${name})`;
      document.body.appendChild(probe);
      this._colors.set(name, getComputedStyle(probe).color);
      probe.remove();
    }
    return this._colors.get(name);
  },
};

// Previous and next links at the bottom of every module page, added by this file so no module
// has to be edited (task T20). The order is the order of the folders in modules/, 01 to 18.
(function () {
  const modules = [
    ["01-what-is-dlw", "What is direct laser writing?"],
    ["02-two-photon-absorption", "Two-photon absorption"],
    ["03-voxel", "The voxel: size and shape"],
    ["04-threshold", "The polymerization threshold"],
    ["05-photoresists", "Photoresists: negative and positive"],
    ["06-setup", "The DLW setup"],
    ["07-scanning", "Galvo or piezo: moving the focus"],
    ["08-slicing-hatching", "Slicing and hatching"],
    ["09-immersion", "Oil immersion, dip-in and air objectives"],
    ["10-proximity-dose", "Dose and the proximity effect"],
    ["11-development", "Development"],
    ["12-shrinkage", "Shrinkage and distortion"],
    ["13-resolution", "Resolution: how small can DLW go?"],
    ["14-structures", "What people build with DLW"],
    ["15-stitching", "Stitching"],
    ["16-safety", "Safety in the DLW lab"],
    ["17-glossary", "Glossary"],
    ["18-quiz", "Quiz: test yourself"],
  ];
  let folder = (location.pathname.replace(/index\.html$/, "").match(/modules\/([^/]+)\/?$/) || [])[1];
  try { folder = folder && decodeURIComponent(folder); } catch (e) { /* leave it as it is */ }
  const i = modules.findIndex(function (m) { return m[0].toLowerCase() === (folder || "").toLowerCase(); });
  if (i < 0) return; // not a module page: change nothing

  if (!document.getElementById("module-nav-style")) {
    const css = document.createElement("style");
    css.id = "module-nav-style";
    css.textContent =
      ".module-nav{display:flex;gap:14px;margin-top:36px;padding-top:16px;border-top:1px solid var(--line)}" +
      ".module-nav a{flex:0 1 50%;text-decoration:none;color:var(--accent)}" +
      ".module-nav a:hover{color:var(--laser)}" +
      ".module-nav a.next{text-align:right;margin-left:auto}" +
      ".module-nav .dir{display:block;font-size:13px;color:var(--mute)}";
    document.head.appendChild(css);
  }
  function link(pos, entry) {
    const a = document.createElement("a");
    a.className = pos;
    a.href = "../" + entry[0] + "/index.html";
    const dir = document.createElement("span");
    dir.className = "dir";
    dir.textContent = pos === "prev" ? "← Previous module" : "Next module →";
    a.appendChild(dir);
    a.appendChild(document.createTextNode(entry[1]));
    return a;
  }
  const nav = document.createElement("nav");
  nav.className = "module-nav";
  nav.setAttribute("aria-label", "More modules");
  if (i > 0) nav.appendChild(link("prev", modules[i - 1]));
  if (i < modules.length - 1) nav.appendChild(link("next", modules[i + 1]));
  (document.querySelector("main") || document.body).appendChild(nav);
})();
