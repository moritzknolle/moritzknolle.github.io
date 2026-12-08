(function () {
  "use strict";

  /* ---------------------------------------------------------- theme toggle */
  var root = document.documentElement;
  var stored = null;
  try { stored = localStorage.getItem("theme"); } catch (e) { /* private mode */ }
  if (stored === "light" || stored === "dark") root.setAttribute("data-theme", stored);

  var prefersDark = window.matchMedia("(prefers-color-scheme: dark)");

  document.getElementById("theme-toggle").addEventListener("click", function () {
    var current = root.getAttribute("data-theme") || (prefersDark.matches ? "dark" : "light");
    var next = current === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("theme", next); } catch (e) { /* ignore */ }
  });

  /* ----------------------------------------------------------- publications */
  var pubs = window.PUBLICATIONS || [];
  var list = document.getElementById("pub-list");

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  // Highlight the site owner in the author string.
  function authors(str) {
    return esc(str).replace(/(M\.(?:\s?A\.)?\s?Knolle\*?)/g, '<span class="me">$1</span>');
  }

  function render(filter) {
    var items = pubs.filter(function (p) { return filter === "all" || p.selected; });
    var years = [];
    items.forEach(function (p) { if (years.indexOf(p.year) === -1) years.push(p.year); });
    years.sort(function (a, b) { return b - a; });

    list.innerHTML = years.map(function (year) {
      var group = items.filter(function (p) { return p.year === year; }).map(function (p) {
        var links = (p.links || []).map(function (l) {
          return '<a href="' + esc(l.url) + '" rel="noopener">' + esc(l.label) + "</a>";
        }).join('<span class="sep">&middot;</span>');

        return '<article class="pub">' +
          '<h3 class="pub-title">' + esc(p.title) + "</h3>" +
          '<p class="pub-authors">' + authors(p.authors) + "</p>" +
          '<p class="pub-meta"><em>' + esc(p.venue) + "</em>" +
          (links ? '<span class="sep">&middot;</span>' + links : "") +
          "</p></article>";
      }).join("");

      return '<div class="year-group"><p class="year-label">' + year + "</p>" + group + "</div>";
    }).join("");
  }

  if (list) {
    var buttons = Array.prototype.slice.call(document.querySelectorAll(".filters button"));
    buttons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        buttons.forEach(function (b) { b.classList.toggle("active", b === btn); });
        render(btn.dataset.filter);
      });
    });

    render("selected");
  }

  /* ------------------------------------------------------------------ email */
  // Addresses are written as "name[at]domain" in the page so scrapers can't read them;
  // the real address is only assembled when someone clicks.
  Array.prototype.forEach.call(document.querySelectorAll("a[data-email]"), function (link) {
    link.addEventListener("click", function (e) {
      e.preventDefault();
      window.location.href = "mailto:" + link.getAttribute("data-email").replace("[at]", "@");
    });
  });

  /* ------------------------------------------------- email: easter egg */
  // The written-out address in the contact section runs away from the mouse
  // pointer when it comes close: it dashes to another spot on the screen, away
  // from the pointer. After a few escapes it gives up and can be clicked; it
  // returns home once clicked or when the contact section leaves the screen.
  // It never covers other text: it only stops in empty space, and only dashes
  // along a straight path that touches no text; where no such path exists it
  // fades out and reappears at the new spot instead.
  // Only on computers: it needs a mouse or trackpad that can hover and a
  // screen wider than a phone's. Not with reduced motion; keyboard focus,
  // phones and tablets work as usual.
  var shy = document.querySelector("#contact a[data-email]");
  var fine = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 701px)").matches;
  var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (shy && fine && !still && document.createTreeWalker && document.createRange) {
    var ESCAPES = 5, NEAR = 45, MARGIN = 16, GAP = 10, DASH = 380, FADE = 130;
    var escapes = 0, flying = false, dx = 0, dy = 0, done = false;
    var bar = document.querySelector(".topbar");
    shy.classList.add("shy");

    var move = function (x, y) {
      dx = x; dy = y;
      shy.style.transform = x || y ? "translate(" + x + "px," + y + "px)" : "";
    };
    // Jumps without animating (used while it is invisible or when the page
    // layout changes under it).
    var jump = function (x, y) {
      shy.style.transition = "none";
      move(x, y);
      void shy.offsetWidth;
      shy.style.transition = "";
    };
    // Fades out, moves while invisible, and fades back in.
    var blink = function (x, y, then) {
      shy.classList.add("shy-blink");
      setTimeout(function () {
        jump(x, y);
        shy.classList.remove("shy-blink");
        if (then) then();
      }, FADE);
    };

    // Everything on the screen the address must keep clear of, as rectangles
    // in screen coordinates: each line of visible text other than its own,
    // icons, images and buttons, and the band covered by the top bar.
    var obstacles = function (vw, vh) {
      var out = [];
      var add = function (q) {
        if (q.width && q.height && q.bottom > 0 && q.top < vh && q.right > 0 && q.left < vw) out.push(q);
      };
      var walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false), range = document.createRange(), n;
      while ((n = walk.nextNode())) {
        var el = n.parentElement;
        if (!/\S/.test(n.nodeValue) || !el || shy.contains(n) || getComputedStyle(el).visibility === "hidden") continue;
        range.selectNodeContents(n);
        Array.prototype.forEach.call(range.getClientRects(), add);
      }
      Array.prototype.forEach.call(document.querySelectorAll("svg, img, button, input, select, textarea"), function (el) {
        if (!shy.contains(el) && getComputedStyle(el).visibility !== "hidden") add(el.getBoundingClientRect());
      });
      var top = bar ? bar.getBoundingClientRect().bottom : 0;
      out.push({ left: -1e4, right: 1e4, top: -1e4, bottom: top });
      return out;
    };
    // Whether a w x h box at (x, y), with `pad` pixels around it, touches any
    // of the obstacles.
    var hits = function (x, y, w, h, obs, pad) {
      for (var i = 0; i < obs.length; i++) {
        var q = obs[i];
        if (x - pad < q.right && x + w + pad > q.left && y - pad < q.bottom && y + h + pad > q.top) return true;
      }
      return false;
    };
    // Whether the box can travel in a straight line from (x0, y0) to (x1, y1)
    // without touching anything, checked every few pixels along the way.
    var clearPath = function (x0, y0, x1, y1, w, h, obs) {
      var steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6));
      for (var k = 1; k <= steps; k++) {
        var t = k / steps;
        if (hits(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, w, h, obs, 1)) return false;
      }
      return true;
    };

    var flee = function (px, py) {
      var r = shy.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight;
      var obs = obstacles(vw, vh), w = r.width, h = r.height;
      // The link's place on the page without the current shift.
      var hx = r.left - dx, hy = r.top - dy;
      var minY = (bar ? bar.getBoundingClientRect().bottom : 0) + GAP, maxX = vw - w - MARGIN, maxY = vh - h - MARGIN;
      if (maxX < MARGIN || maxY < minY) return;
      // Candidate spots: some along its current row, some along its column
      // (straight runs through empty space are likely there), and some
      // anywhere. Only spots in empty space count; the score favours spots
      // far from the pointer, with some randomness so it stays unpredictable.
      var spots = [];
      for (var i = 0; i < 160; i++) {
        var x = MARGIN + Math.random() * (maxX - MARGIN), y = minY + Math.random() * (maxY - minY);
        if (i % 3 === 0) y = Math.min(maxY, Math.max(minY, r.top));
        else if (i % 3 === 1) x = Math.min(maxX, Math.max(MARGIN, r.left));
        if (hits(x, y, w, h, obs, GAP)) continue;
        var d = Math.hypot(x + w / 2 - px, y + h / 2 - py);
        if (d < 120) continue;
        spots.push({ x: x, y: y, score: d * (0.7 + 0.6 * Math.random()) });
      }
      if (!spots.length) return;
      spots.sort(function (a, b) { return b.score - a.score; });
      // Dash to the best spot it can reach in a straight line; if none can be
      // reached, vanish and reappear at the best spot.
      var to = null, dash = false;
      for (var j = 0; j < spots.length && j < 40; j++) {
        if (clearPath(r.left, r.top, spots[j].x, spots[j].y, w, h, obs)) { to = spots[j]; dash = true; break; }
      }
      if (!to) to = spots[0];
      var nx = Math.round(to.x - hx), ny = Math.round(to.y - hy);
      flying = true;
      shy.classList.add("shy-out");
      if (dash) move(nx, ny); else blink(nx, ny);
      setTimeout(function () { flying = false; }, dash ? DASH : 2 * FADE);
      // Out of breath: it stands still and can be caught.
      if (++escapes >= ESCAPES) done = true;
    };

    // Home again: a dash if the way is clear, otherwise a fade.
    var home = function () {
      if (!dx && !dy) return;
      var r = shy.getBoundingClientRect(), obs = obstacles(document.documentElement.clientWidth, window.innerHeight);
      var landed = function () { shy.classList.remove("shy-out"); };
      if (clearPath(r.left, r.top, r.left - dx, r.top - dy, r.width, r.height, obs)) {
        move(0, 0);
        setTimeout(landed, DASH);
      } else blink(0, 0, landed);
    };

    document.addEventListener("pointermove", function (e) {
      if (done || flying || e.pointerType !== "mouse") return;
      var r = shy.getBoundingClientRect();
      var ox = Math.max(r.left - e.clientX, 0, e.clientX - r.right);
      var oy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
      if (ox * ox + oy * oy < NEAR * NEAR) flee(e.clientX, e.clientY);
    }, { passive: true });
    shy.addEventListener("click", function () { setTimeout(home, 1200); });
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (entries) {
        if (!entries[0].isIntersecting) home();
      }).observe(document.getElementById("contact"));
    }
    // If the page layout changes while it is away (the window is resized, the
    // publication list is filtered), the text around it moves: it goes
    // straight home.
    var settle = function () {
      if (!dx && !dy) return;
      jump(0, 0);
      shy.classList.remove("shy-out");
    };
    window.addEventListener("resize", settle);
    if (window.ResizeObserver) new ResizeObserver(settle).observe(document.body);
  }

  var year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();
})();
