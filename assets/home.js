// The home page: the course overview (cards, filter, "continue"), and the film at the top.
// Loaded by index.html after assets/common.js.

// ------------------------------------------------------------------ the course overview
(function () {
  const wrap = document.getElementById("chapters");
  const seen = DLW.visited();
  const make = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  DLW.chapters.forEach((ch) => {
    const section = make("section", "chapter");
    section.id = "chapter-" + ch.number;
    const head = make("div", "chapter-head");
    head.append(make("p", "no", "Chapter " + ch.number), make("h3", "", ch.title), make("p", "", ch.about));
    const mods = make("div", ch.modules.length % 2 ? "mods" : "mods pairs");
    ch.modules.forEach((m) => {
      const a = make("a", "mod");
      a.href = m.url;
      a.dataset.text = (m.label + " " + m.title + " " + m.about + " " + ch.title).toLowerCase();
      const shot = make("div", "shot");
      const img = new Image();
      img.alt = ""; img.loading = "lazy"; img.decoding = "async"; img.width = 960; img.height = 480;
      img.onerror = () => img.remove(); // a module without a preview picture keeps the plain stage
      img.src = m.thumb;
      shot.append(img);
      const meta = make("div", "meta");
      meta.append(make("span", "no", m.label));
      if (seen.has(m.folder)) meta.append(make("span", "seen", "opened"));
      a.append(shot, meta, make("b", "", m.title), make("p", "", m.about));
      mods.append(a);
    });
    section.append(head, mods);
    wrap.append(section);
  });
  const none = make("p", "none");
  none.hidden = true;
  wrap.append(none);

  DLW.reveal(wrap.querySelectorAll(".chapter-head"));
  wrap.querySelectorAll(".mods").forEach((group) => DLW.reveal(group.children, 70));
  DLW.reveal(document.querySelectorAll(".made, .course-head, .sources"));

  // The filter box (task T19): type, and only the modules that match stay.
  const filter = document.getElementById("filter"), count = document.getElementById("count");
  const all = Array.from(wrap.querySelectorAll(".mod"));
  function apply() {
    const words = filter.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    all.forEach((a) => {
      const hit = words.every((word) => a.dataset.text.includes(word));
      a.hidden = !hit;
      if (hit) shown++;
    });
    wrap.querySelectorAll(".chapter").forEach((s) => { s.hidden = !s.querySelector(".mod:not([hidden])"); });
    none.hidden = shown > 0;
    none.textContent = shown ? "" : "No module matches “" + filter.value.trim() + "”. Try “voxel”, “resist” or “dose”.";
    count.textContent = words.length ? shown + " of " + all.length + " modules" : "";
  }
  filter.addEventListener("input", apply);
  filter.addEventListener("keydown", (e) => { if (e.key === "Escape") { filter.value = ""; apply(); } });

  // Come back later and carry on where you were.
  const last = DLW.last();
  if (last) {
    const resume = document.getElementById("resume");
    resume.href = last.url;
    resume.textContent = "Continue: " + last.label + " · " + last.title;
    document.getElementById("progress").textContent = "You opened " + seen.size + " of " + DLW.modules.length + " modules.";
  }
})();

// ------------------------------------------------------------------ the film at the top
// The page shows a still picture (index.html). When the browser can play the film of the same
// structure, the film fades in over it; its first frame is framed like the still. Asked for
// reduced motion or for less data, the page keeps the still and offers the film as a button.
// How picture and film were made: tools/blender/README.md.
(function () {
  const box = document.getElementById("film"), button = document.getElementById("film-button");
  if (!box || !button) return;
  const video = document.createElement("video");
  if (!video.canPlayType || !video.canPlayType('video/mp4; codecs="avc1.640020"')) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const saving = !!(navigator.connection && navigator.connection.saveData);
  video.muted = true; video.loop = true; video.playsInline = true; video.preload = "none";
  video.setAttribute("aria-hidden", "true");             // the still under it carries the words
  video.tabIndex = -1;
  video.src = "assets/renders/hero.mp4";
  box.append(video);

  let wanted = !calm && !saving, inView = true;
  const say = () => { button.textContent = wanted ? "Pause the film" : "Play the film"; };
  const run = () => {
    if (wanted && inView && !document.hidden) {
      const p = video.play();
      if (p) p.catch((e) => { if (e.name === "NotAllowedError") { wanted = false; say(); } });
    } else video.pause();
  };
  video.addEventListener("playing", () => video.classList.add("on"));
  video.addEventListener("error", () => { video.remove(); button.hidden = true; });
  button.addEventListener("click", () => { wanted = !wanted; say(); run(); });
  document.addEventListener("visibilitychange", run);
  if ("IntersectionObserver" in window) new IntersectionObserver((list) => { inView = list[list.length - 1].isIntersecting; run(); }).observe(box);
  say();
  button.hidden = false;
  if (document.readyState === "complete") run(); else window.addEventListener("load", run);
})();
