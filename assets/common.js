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
