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
  color(name) {  // a color of the shared look, e.g. Anim.color("--laser")
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  },
};
