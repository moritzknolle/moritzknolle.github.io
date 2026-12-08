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
  // glides back home once clicked or when the contact section leaves the
  // screen. Only on computers: it needs a mouse or trackpad that can hover and
  // a screen wider than a phone's. Not with reduced motion; keyboard focus,
  // phones and tablets work as usual.
  var shy = document.querySelector("#contact a[data-email]");
  var fine = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 701px)").matches;
  var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (shy && fine && !still) {
    var ESCAPES = 5, NEAR = 45, MARGIN = 16;
    var escapes = 0, flying = false, dx = 0, dy = 0, done = false;
    shy.classList.add("shy");
    var move = function (x, y) {
      dx = x; dy = y;
      shy.style.transform = x || y ? "translate(" + x + "px," + y + "px)" : "";
    };
    var home = function () {
      if (!dx && !dy) return;
      shy.classList.remove("shy-out");
      move(0, 0);
    };
    var flee = function (px, py) {
      var r = shy.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
      // The link's place on the page without the current shift.
      var hx = r.left - dx, hy = r.top - dy, best = null, bestD = -1;
      // Try a few random spots on the screen and run to one far from the
      // pointer (but not always the farthest, so it stays unpredictable).
      for (var i = 0; i < 12; i++) {
        var x = MARGIN + Math.random() * Math.max(0, vw - r.width - 2 * MARGIN);
        var y = 70 + Math.random() * Math.max(0, vh - r.height - 70 - MARGIN);
        var d = Math.hypot(x + r.width / 2 - px, y + r.height / 2 - py) * (0.75 + 0.5 * Math.random());
        if (d > bestD) { bestD = d; best = [x, y]; }
      }
      flying = true;
      shy.classList.add("shy-out");
      move(Math.round(best[0] - hx), Math.round(best[1] - hy));
      setTimeout(function () { flying = false; }, 380);
      // Out of breath: it stands still and can be caught.
      if (++escapes >= ESCAPES) done = true;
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
  }

  var year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();
})();
