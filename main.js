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
  // from the pointer, up or down as well as sideways. After a few escapes it
  // gives up and can be clicked; it returns home once clicked or when the
  // contact section leaves the screen.
  // It never covers other text: it only stops in empty space, and only dashes
  // along a path that touches no text, either straight or around one corner
  // (so it can slip out along its line into an empty margin and run up or down
  // there). Where no such path exists it fades out and reappears at the new
  // spot instead.
  // Only on computers: it needs a mouse or trackpad that can hover and a
  // screen wider than a phone's. Not with reduced motion; keyboard focus,
  // phones and tablets work as usual.
  var shy = document.querySelector("#contact a[data-email]");
  var fine = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 701px)").matches;
  var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (shy && fine && !still && document.createTreeWalker && document.createRange && shy.animate) {
    var ESCAPES = 5, NEAR = 45, MARGIN = 16, GAP = 10, DASH = 380, FADE = 130;
    var escapes = 0, flying = false, dx = 0, dy = 0, done = false;
    var bar = document.querySelector(".topbar");
    shy.classList.add("shy");

    var move = function (x, y) {
      dx = x; dy = y;
      shy.style.transform = x || y ? "translate(" + x + "px," + y + "px)" : "";
    };
    // Jumps without animating (used while it is invisible or when the page
    // layout changes under it), stopping any dash under way.
    var jump = function (x, y) {
      if (shy.getAnimations) shy.getAnimations().forEach(function (a) { a.cancel(); });
      shy.style.transition = "none";
      move(x, y);
      void shy.offsetWidth;
      shy.style.transition = "";
    };
    // Dashes through a list of shifts, from where it is now: straight, or
    // around a corner. The whole run eases out without overshooting, so it
    // takes the corner at speed and stops exactly on its spot. Returns how
    // long the run takes.
    var run = function (pts) {
      var at = [0], total = 0, end = pts[pts.length - 1];
      for (var i = 1; i < pts.length; i++) {
        total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        at.push(total);
      }
      var time = pts.length > 2 ? DASH * 1.4 : DASH;
      jump(end[0], end[1]);
      shy.animate(pts.map(function (p, i) {
        return { transform: "translate(" + p[0] + "px," + p[1] + "px)", offset: total ? at[i] / total : i / (pts.length - 1) };
      }), { duration: time, easing: "cubic-bezier(.2, .9, .3, 1)" });
      return time;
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
    // Parts of the page that lie entirely off the screen are skipped without
    // looking inside them, so this stays quick on a long page.
    var obstacles = function (vw, vh) {
      var out = [];
      var off = function (q) { return q.bottom <= 0 || q.top >= vh || q.right <= 0 || q.left >= vw; };
      var add = function (q) { if (q.width && q.height && !off(q)) out.push(q); };
      var walk = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, function (node) {
        if (node.nodeType === 3) return NodeFilter.FILTER_ACCEPT;
        var q = node.getBoundingClientRect();
        // (An element without a box of its own may still hold visible text.)
        return (q.width || q.height) && off(q) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      }, false), range = document.createRange(), n;
      while ((n = walk.nextNode())) {
        var el = n.parentElement;
        if (!/\S/.test(n.nodeValue) || !el || shy.contains(n) || getComputedStyle(el).visibility === "hidden") continue;
        range.selectNodeContents(n);
        Array.prototype.forEach.call(range.getClientRects(), add);
      }
      Array.prototype.forEach.call(document.querySelectorAll("svg, img, button, input, select, textarea"), function (el) {
        if (shy.contains(el)) return;
        var q = el.getBoundingClientRect();
        if (!off(q) && getComputedStyle(el).visibility !== "hidden") add(q);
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
    // When (as a share of the way, 0–1) a point that starts at p and moves by
    // m is strictly between a and b.
    var during = function (p, m, a, b) {
      if (!m) return p > a && p < b ? [-Infinity, Infinity] : null;
      var t1 = (a - p) / m, t2 = (b - p) / m;
      return t1 < t2 ? [t1, t2] : [t2, t1];
    };
    // Whether the box can travel in a straight line from (x0, y0) to (x1, y1)
    // without touching anything (from its first few pixels on, as it may set
    // off right next to text). For each obstacle this works out exactly when
    // the box would overlap it across and when down; if both happen at once,
    // it would touch it.
    var clearPath = function (x0, y0, x1, y1, w, h, obs) {
      var mx = x1 - x0, my = y1 - y0, from = Math.min(1, 6 / (Math.hypot(mx, my) || 1));
      for (var i = 0; i < obs.length; i++) {
        var q = obs[i], u = during(x0, mx, q.left - w - 1, q.right + 1), v = u && during(y0, my, q.top - h - 1, q.bottom + 1);
        if (v && Math.max(u[0], v[0], from) < Math.min(u[1], v[1], 1)) return false;
      }
      return true;
    };
    // A way from (x0, y0) to (x1, y1) that touches nothing: straight if it can,
    // otherwise around one corner (first across, then up or down, or the other
    // way round). Returns the corners passed (none for a straight dash), or
    // null if there is no such way.
    var route = function (x0, y0, x1, y1, w, h, obs) {
      if (clearPath(x0, y0, x1, y1, w, h, obs)) return [];
      var corners = [[x1, y0], [x0, y1]];
      for (var i = 0; i < corners.length; i++) {
        var c = corners[i];
        if (clearPath(x0, y0, c[0], c[1], w, h, obs) && clearPath(c[0], c[1], x1, y1, w, h, obs)) return [c];
      }
      return null;
    };

    // The shifts for a dash from where it is now, past the given corners, to
    // the spot (x, y) on the screen; (hx, hy) is where it sits at home.
    var path = function (via, hx, hy, x, y) {
      return [[dx, dy]].concat(via.map(function (c) {
        return [Math.round(c[0] - hx), Math.round(c[1] - hy)];
      }), [[Math.round(x - hx), Math.round(y - hy)]]);
    };

    // Finishes any dash under way, so the next one sets off from where it ends.
    var arrive = function () {
      if (shy.getAnimations) shy.getAnimations().forEach(function (a) { a.finish(); });
    };

    var flee = function (px, py) {
      arrive();
      var r = shy.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight;
      var obs = obstacles(vw, vh), w = r.width, h = r.height;
      // The link's place on the page without the current shift.
      var hx = r.left - dx, hy = r.top - dy;
      var minY = (bar ? bar.getBoundingClientRect().bottom : 0) + GAP, maxX = vw - w - MARGIN, maxY = vh - h - MARGIN;
      if (maxX < MARGIN || maxY < minY) return;
      // Candidate spots: some along its current row, some along its column
      // (runs through empty space are likely there), and some anywhere. Only
      // spots in empty space count. The score favours spots far from the
      // pointer, counting distance up or down double (the screen is wider than
      // it is tall), so it escapes up or down as often as sideways; some
      // randomness keeps it unpredictable.
      var spots = [];
      for (var i = 0; i < 160; i++) {
        var x = MARGIN + Math.random() * (maxX - MARGIN), y = minY + Math.random() * (maxY - minY);
        if (i % 3 === 0) y = Math.min(maxY, Math.max(minY, r.top));
        else if (i % 3 === 1) x = Math.min(maxX, Math.max(MARGIN, r.left));
        if (hits(x, y, w, h, obs, GAP)) continue;
        var ax = x + w / 2 - px, ay = y + h / 2 - py;
        if (Math.hypot(ax, ay) < 120) continue;
        spots.push({ x: x, y: y, score: Math.hypot(ax, 2 * ay) * (0.7 + 0.6 * Math.random()) });
      }
      if (!spots.length) return;
      spots.sort(function (a, b) { return b.score - a.score; });
      // Dash to the best spot it can reach; if none can be reached, vanish and
      // reappear at the best spot.
      var to = null, via = null;
      for (var j = 0; j < spots.length && j < 40 && !to; j++) {
        via = route(r.left, r.top, spots[j].x, spots[j].y, w, h, obs);
        if (via) to = spots[j];
      }
      flying = true;
      shy.classList.add("shy-out");
      var time;
      if (to) time = run(path(via, hx, hy, to.x, to.y));
      else {
        blink(Math.round(spots[0].x - hx), Math.round(spots[0].y - hy));
        time = 2 * FADE;
      }
      setTimeout(function () { flying = false; }, time);
      // Out of breath: it stands still and can be caught.
      if (++escapes >= ESCAPES) done = true;
    };

    // Home again: a dash if there is a clear way, otherwise a fade.
    var home = function () {
      if (!dx && !dy) return;
      arrive();
      var r = shy.getBoundingClientRect(), obs = obstacles(document.documentElement.clientWidth, window.innerHeight);
      var hx = r.left - dx, hy = r.top - dy;
      var landed = function () { shy.classList.remove("shy-out"); };
      var via = route(r.left, r.top, hx, hy, r.width, r.height, obs);
      if (via) setTimeout(landed, run(path(via, hx, hy, hx, hy)));
      else blink(0, 0, landed);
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
