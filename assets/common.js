// The shared script of the DLW course. Every page loads it at the end of <body>.
// Change it only in a task that says so.
//
//   PARTS  the parts of the site as the navigation lists them (course, print lab, showcase,
//          data, library), each with a switch that says whether its page is ready to be shown.
//   Anim   helpers for a module's animation (Anim.loop, Anim.color).
//   DLW    the list of chapters and modules: the one place that knows the order of the course.
//          To add a module, add one line to MODULES below and make its preview picture
//          (node tools/thumbs.js). The home page, the course rail and the previous/next
//          links all read this list.
//
// It also builds the frame of every page (navigation, course rail, the two-column text,
// previous/next), so that no module page has to carry or repeat any of it.
(function () {
  "use strict";

  // ---------------------------------------------------------------- the parts of the site
  // The navigation of every page, in this order. A part is shown only when its last entry is
  // true: set it to true when the page exists, and add the folder to the copy step of
  // .github/workflows/site.yml if it is not there yet. Nothing else has to change.
  // name in the navigation, folder (the page is <folder>/index.html), ready?
  const PARTS = [
    ["Course", "", true], // the home page and the modules
    ["Print lab", "lab", true],
    ["Showcase", "showcase", true],
    ["Data", "dashboard", true],
    ["Library", "library", true],
  ];

  // ---------------------------------------------------------------- the course
  const CHAPTERS = [
    ["The idea", "Why light can harden a single point inside a liquid."],
    ["Resist and machine", "How the resist answers to light, the setup that delivers it, and how to work with both safely."],
    ["Planning the write", "Moving the focus, turning a model into lines, choosing the objective."],
    ["From exposure to structure", "The right dose, washing the structure free, and what drying does to it."],
    ["Limits and scale", "How small it goes, what people build, and how to go large."],
    ["Review", "Look a term up, then test yourself."],
  ];
  // folder, short title, chapter (counted from 0), one line for the course overview.
  // The order of this list is the order of the course and gives every module its number; the
  // folders keep their names (stable addresses), so a folder's number need not be its module's
  // number (16-safety is module 7, 19-waveguides is module 16).
  const MODULES = [
    ["01-what-is-dlw", "What is direct laser writing?", 0, "An overview of how a laser draws in three dimensions, smaller than a micrometre."],
    ["02-two-photon-absorption", "Two-photon absorption", 0, "Why the resist hardens only in the focus: the square of the intensity."],
    ["03-voxel", "The voxel: size and shape", 0, "Change power and time and watch one exposure harden a grain of light."],
    ["04-threshold", "The polymerization threshold", 1, "Where the intensity peak cuts the threshold decides how fine the line becomes."],
    ["05-photoresists", "Photoresists: negative and positive", 1, "Watch negative and positive resists change under exposure and development."],
    ["06-setup", "The DLW setup", 1, "Follow the beam from the laser to the sample through a real setup."],
    ["16-safety", "Safety in the DLW lab", 1, "What a DLW lab asks of you: invisible light, chemicals, and careful habits."],
    ["07-scanning", "Galvo or piezo: moving the focus", 2, "Moving mirrors or a moving sample: two ways to steer the focus."],
    ["08-slicing-hatching", "Slicing and hatching", 2, "How a 3D model becomes laser lines: layer by layer, line by line."],
    ["09-immersion", "Oil immersion, dip-in and air objectives", 2, "Three ways to bring the objective to the resist, and why oil helps."],
    ["10-proximity-dose", "Dose and the proximity effect", 3, "How the doses of neighbouring lines add up while the resist remembers them."],
    ["11-development", "Development", 3, "Watch the unwritten resist wash away and the structure stand."],
    ["12-shrinkage", "Shrinkage and distortion", 3, "Why written structures shrink and distort while developing and drying."],
    ["13-resolution", "Resolution: how small can DLW go?", 4, "Play with wavelength and numerical aperture, then go below the focus size."],
    ["14-structures", "What people build with DLW", 4, "A photonic crystal, a waveguide block, a trap for light and a calibration surface, each as a print job."],
    ["19-waveguides", "Waveguides", 4, "Light held inside a core: arrays of channels, printed as the inverse, for photonics experiments."],
    ["20-infiltration", "Infiltration: filling hollow channels", 4, "A liquid is drawn into the printed channels and hardened. A printed base sorts two liquids."],
    ["15-stitching", "Stitching", 4, "How structures bigger than the writing field are written block by block, and how parts are joined."],
    ["17-glossary", "Glossary", 5, "Every term from all modules, briefly explained, with a filter box."],
    ["18-quiz", "Quiz: test yourself", 5, "Sixteen questions, each with its explanation."],
  ];

  const script = document.currentScript;
  const ROOT = script && script.src ? new URL("../", script.src).href : "";
  const SOURCE = "https://github.com/AlaaPh/Weihnachten";

  const modules = MODULES.map(function (m, i) {
    return {
      number: i + 1, label: String(i + 1).padStart(2, "0"), folder: m[0], title: m[1], chapter: m[2],
      about: m[3], url: ROOT + "modules/" + m[0] + "/index.html", thumb: ROOT + "assets/thumbs/" + m[0] + ".jpg",
    };
  });
  const chapters = CHAPTERS.map(function (c, i) {
    return { number: i + 1, title: c[0], about: c[1], modules: modules.filter(function (m) { return m.chapter === i; }) };
  });

  // What the visitor opened is remembered in this browser only (nothing is sent anywhere).
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem("dlw:" + key); return v === null ? fallback : JSON.parse(v); }
      catch (e) { return fallback; }
    },
    set(key, value) {
      try {
        if (value === null) localStorage.removeItem("dlw:" + key);
        else localStorage.setItem("dlw:" + key, JSON.stringify(value));
      } catch (e) { /* private window, or storage is off: the page works without it */ }
    },
  };
  function visited() {
    const list = store.get("visited", []);
    return new Set(Array.isArray(list) ? list : []);
  }

  window.DLW = {
    root: ROOT, source: SOURCE, chapters: chapters, modules: modules, visited: visited,
    last() { const f = store.get("last", null); return modules.find(function (m) { return m.folder === f; }) || null; },
  };

  // ---------------------------------------------------------------- Anim
  // Anim.loop(canvas, draw) calls draw(ctx, t, w, h) about 60 times a second, t in seconds, w and
  // h in CSS pixels, and wires a play/pause button: <button data-play>Pause</button> inside the
  // same .animation. It starts paused when the visitor asked the system for reduced motion, and
  // it rests while the canvas is scrolled out of view.
  window.Anim = {
    loop(canvas, draw, options) {
      const ctx = canvas.getContext("2d");
      const box = canvas.closest(".animation") || document;
      const button = box.querySelector("[data-play]");
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let running = !still, inView = true, drawn = false, t = 0, last = null;
      function fit() {
        // options.maxRatio keeps a very large canvas (the hero of the home page) affordable
        const ratio = Math.min(window.devicePixelRatio || 1, (options && options.maxRatio) || 8);
        const w = canvas.clientWidth, h = canvas.clientHeight || w * 0.5;
        if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
          canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
        }
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        return [w, h];
      }
      function frame(now) {
        requestAnimationFrame(frame);
        if (!inView && drawn) { last = null; return; }
        // A long gap (the tab was in the background) counts as a tenth of a second, not as a jump.
        if (last !== null && running) t += Math.min(0.1, (now - last) / 1000);
        last = now;
        const size = fit();
        ctx.clearRect(0, 0, size[0], size[1]);
        draw(ctx, t, size[0], size[1]);
        drawn = true;
      }
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (entries) {
          inView = entries[entries.length - 1].isIntersecting;
        }, { rootMargin: "120px" }).observe(canvas);
      }
      if (button) {
        const label = function () {
          button.textContent = running ? "Pause" : "Play";
          button.dataset.state = running ? "playing" : "paused";
        };
        button.addEventListener("click", function () { running = !running; label(); });
        label();
      }
      requestAnimationFrame(frame);
    },
    // A colour of the shared look as a canvas can use it, e.g. Anim.color("--resist").
    // The look defines its colours with light-dark(), which a canvas does not understand, so the
    // browser resolves it on a hidden element first. Every animation is drawn on the dark stage,
    // in the light theme too, so this is always the dark value: light ink, bright laser.
    color(name) {
      if (!this._colors) this._colors = new Map();
      if (!this._colors.has(name)) {
        const probe = document.createElement("span");
        probe.style.cssText = "display:none;color-scheme:dark";
        probe.style.color = "var(" + name + ")";
        document.body.appendChild(probe);
        this._colors.set(name, getComputedStyle(probe).color);
        probe.remove();
      }
      return this._colors.get(name);
    },
  };

  // ---------------------------------------------------------------- the frame of a page
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    (children || []).forEach(function (c) { node.append(c); });
    return node;
  }

  // The theme: the system's, unless the visitor chose the other one with the button.
  const root = document.documentElement;
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
  const chosen = store.get("theme", null);
  if (chosen === "light" || chosen === "dark") root.dataset.theme = chosen;
  function themeButton() {
    const button = el("button", { class: "theme", type: "button", "aria-label": "Switch between light and dark", title: "Light or dark" });
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.25" fill="none" ' +
      'stroke="currentColor" stroke-width="1.5"/><path d="M12 3.75a8.25 8.25 0 0 1 0 16.5z" fill="currentColor"/></svg>';
    button.addEventListener("click", function () {
      const now = root.dataset.theme || (systemDark.matches ? "dark" : "light");
      const next = now === "dark" ? "light" : "dark";
      if (next === (systemDark.matches ? "dark" : "light")) { delete root.dataset.theme; store.set("theme", null); }
      else { root.dataset.theme = next; store.set("theme", next); }
    });
    return button;
  }

  let folder = (location.pathname.replace(/index\.html$/, "").match(/modules\/([^/]+)\/?$/) || [])[1];
  try { folder = folder && decodeURIComponent(folder); } catch (e) { /* leave it as it is */ }
  const here = modules.find(function (m) { return m.folder.toLowerCase() === (folder || "").toLowerCase(); }) || null;
  // Which part of the site this page is: "" for the home page, "library" for library/index.html,
  // null for a module and for any other page (the task board).
  let part = null;
  try {
    const base = new URL(ROOT).pathname, path = location.pathname;
    if (ROOT && path.indexOf(base) === 0) {
      const rest = path.slice(base.length).replace(/index\.html$/, "").replace(/\/$/, "");
      if (rest === "" || PARTS.some(function (p) { return p[1] === rest; })) part = rest;
    }
  } catch (e) { /* no usable address: no part is lit */ }

  if (!document.querySelector("link[rel~=icon]")) {
    const icon = el("link", { rel: "icon", type: "image/svg+xml", href: "data:image/svg+xml," + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="#0a0d1b"/>' +
      '<path d="M6 3 12 16 18 3" fill="none" stroke="#ff2e5f" stroke-opacity=".6" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<circle cx="12" cy="16.5" r="4.6" fill="#ff2e5f" fill-opacity=".3"/><circle cx="12" cy="16.5" r="2.3" fill="#ff2e5f"/></svg>') });
    document.head.append(icon);
  }

  const header = document.querySelector("header.site");
  if (header && header.querySelector("a.home")) {
    Array.from(header.children).forEach(function (n) { if (!n.matches("a.home")) n.remove(); });
    const item = function (text, href, current) {
      const a = el("a", { href: href }, [text]);
      if (current) a.setAttribute("aria-current", current);
      return a;
    };
    // "Course" is lit on the home page and, as the part one is in, on every module page.
    header.append(el("nav", { class: "site-nav", "aria-label": "Site" }, PARTS.filter(function (p) { return p[2]; }).map(function (p) {
      if (p[1]) return item(p[0], ROOT + p[1] + "/index.html", p[1] === part && "page");
      return item(p[0], ROOT + "index.html#course", part === "" ? "page" : here ? "true" : false);
    }).concat([themeButton()])));
  }

  // A part of the site that is not a module (print lab, showcase, data, library) gets the same
  // footer as a module, without the module count.
  const partHere = PARTS.find(function (p) { return p[1] && p[1] === part; });
  const partFooter = partHere && document.querySelector("footer.site");
  if (partFooter) {
    partFooter.textContent = "";
    partFooter.append(
      el("span", {}, [partHere[0] + " · part of the direct laser writing course · built in a workshop by people and their coding agents"]),
      el("span", {}, [
        el("a", { href: ROOT + "index.html#course" }, ["Course overview"]),
        el("a", { href: ROOT + "board.html" }, ["Task board"]),
        el("a", { href: SOURCE }, ["Source"]),
      ]));
  }

  // Parts of a page rise into place when they scroll into view: DLW.reveal(elements).
  // Without JavaScript, or when the visitor asked for reduced motion, they are simply there.
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const watcher = !calm && "IntersectionObserver" in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) { entry.target.classList.add("in"); watcher.unobserve(entry.target); }
    });
  }, { rootMargin: "0px 0px -6% 0px" }) : null;
  window.DLW.reveal = function (nodes, step) {
    if (!watcher) return;
    Array.from(nodes).forEach(function (node, i) {
      node.classList.add("reveal");
      if (step) node.style.setProperty("--d", (i % 6) * step + "ms");
      watcher.observe(node);
    });
  };

  const main = document.querySelector("main");
  if (!here || !main) return; // the home page and other pages get the header only

  main.dataset.n = here.label;
  // The laser line under the header shows how far down the page the reader is.
  if (header) {
    const read = function () {
      const room = document.documentElement.scrollHeight - window.innerHeight;
      header.style.setProperty("--read", room > 40 ? Math.min(1, window.scrollY / room).toFixed(3) : "0");
    };
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    read();
  }

  const seen = visited();
  seen.add(here.folder);
  store.set("visited", Array.from(seen));
  store.set("last", here.folder);

  // The course rail: one segment per module, grouped by chapter; this one is lit.
  const segments = modules.map(function (m, i) {
    const a = el("a", { href: m.url, title: m.label + " · " + m.title, "aria-label": "Module " + m.number + ": " + m.title });
    if (seen.has(m.folder)) a.classList.add("visited");
    if (m === here) { a.classList.add("current"); a.setAttribute("aria-current", "page"); }
    const li = el("li", {}, [a]);
    if (i > 0 && modules[i - 1].chapter !== m.chapter) li.className = "gap";
    return li;
  });
  const label = el("p", { class: "rail-label" }, [el("b", {}, ["Module " + here.label]), " of " + modules.length]);
  const rail = el("div", { class: "rail" }, [el("div", { class: "rail-in" }, [
    label, el("ol", { "aria-label": "All modules" }, segments)])]);
  if (header) header.after(rail); else main.before(rail);

  // Above the title: which chapter this is.
  const chapter = chapters[here.chapter];
  const h1 = main.querySelector("h1");
  if (h1) {
    h1.before(el("p", { class: "crumb" }, [
      el("a", { href: ROOT + "index.html#chapter-" + chapter.number }, ["Chapter " + chapter.number + " · " + chapter.title])]));
  }

  // The explanation and its key points, side by side on a wide screen.
  const points = main.querySelector(":scope > .keypoints");
  if (points) {
    const before = points.previousElementSibling;
    const heading = before && /^H[23]$/.test(before.tagName) ? before : null;
    const run = [];
    let node = (heading || points).previousElementSibling;
    while (node && node.matches("h2,h3,h4,p:not(.lead):not(.crumb),ul,ol,blockquote,table,figure")) {
      run.unshift(node);
      node = node.previousElementSibling;
    }
    if (run.length >= 2) {
      const grid = el("div", { class: "body-grid" });
      run[0].before(grid);
      grid.append(el("div", { class: "prose" }, run), el("aside", { class: "aside" }, heading ? [heading, points] : [points]));
    }
  }

  // Previous and next, at the bottom (task T20).
  const old = main.querySelector(".module-nav");
  if (old) old.remove();
  const step = function (pos, text, title, href) {
    return el("a", { class: pos, href: href }, [el("span", { class: "dir" }, [text]), el("b", {}, [title])]);
  };
  const nav = el("nav", { class: "module-nav", "aria-label": "Previous and next module" });
  const prev = modules[here.number - 2], next = modules[here.number];
  if (prev) nav.append(step("prev", "← Previous", prev.label + " · " + prev.title, prev.url));
  nav.append(next
    ? step("next", "Next →", next.label + " · " + next.title, next.url)
    : step("next", "You reached the end →", "Back to the course overview", ROOT + "index.html#course"));
  main.append(nav);

  window.DLW.reveal(main.querySelectorAll(":scope > .animation, :scope > .body-grid, :scope > .gallery, :scope > .module-nav"));

  const footer = document.querySelector("footer.site");
  if (footer) {
    footer.textContent = "";
    footer.append(
      el("span", {}, ["Module " + here.number + " of " + modules.length + " · built in a workshop by people and their coding agents"]),
      el("span", {}, [
        el("a", { href: ROOT + "index.html#course" }, ["Course overview"]),
        el("a", { href: ROOT + "board.html" }, ["Task board"]),
        el("a", { href: SOURCE }, ["Source"]),
      ]));
  }
})();
