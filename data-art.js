/* Homepage data art: a cloud of grey data points drawn from a 2D Gaussian,
   whose outermost points are red.

   At the top of the page the cloud is round, lies on a wireframe mesh and is
   at full strength behind the landing view; slow waves travel across it, and
   on the first visit of a session it builds up from the centre outwards and
   its outliers turn red. Scrolling down crossfades it into a faint
   background: the round cloud grows slightly as it fades out, while a tall,
   upright version of the cloud fades in behind it. Further down the page the
   background drifts upwards, moving along the distribution from its dense
   centre towards its sparse tail. Scrolling back up reverses this.
   With reduced motion the cloud is a still, faint background from the start.

   The cloud can be explored with the pointer: over the cloud a small text box
   says what it shows, and over a red outlier it lists that (fictional)
   patient's personal data. On touch devices a tap does the same.

   The two pictures are drawn on two canvases. The top one covers only the
   cloud and is only redrawn while its waves (~30 times a second) or the
   build-up play, which happens only at the top of the page; the background
   only when the window size or the theme changes.
   Scrolling just changes the canvases' opacity, scale and position, which the
   browser applies without redrawing them, so scrolling stays smooth on
   phones. */
(function () {
  "use strict";

  var doc = document.documentElement;
  var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var narrow = window.matchMedia ? window.matchMedia("(max-width: 700px)") : { matches: false };
  // Phones and tablets: touch is the main input and there is no hover.
  var touch = !!(window.matchMedia && window.matchMedia("(hover: none) and (pointer: coarse)").matches);

  // The build-up animation plays once per browser session.
  var buildUp = false;
  if (!reduce) {
    try {
      buildUp = !sessionStorage.getItem("intro");
      sessionStorage.setItem("intro", "1");
    } catch (e) { buildUp = true; }
  }

  // Two canvases: `hero`, the picture at the top of the page, over `back`,
  // the faint background it fades into. With reduced motion only the
  // background is shown.
  function canvasFor(cls) {
    var c = document.createElement("canvas");
    c.className = "dataart " + cls;
    c.setAttribute("aria-hidden", "true");
    return c;
  }
  var back = canvasFor("dataart-back"), hero = canvasFor("dataart-hero");
  var bctx = back.getContext && back.getContext("2d"), hctx = hero.getContext && hero.getContext("2d");
  if (!bctx || !hctx || !window.Path2D) return;
  document.body.insertBefore(hero, document.body.firstChild);
  document.body.insertBefore(back, hero);
  if (reduce) hero.style.display = "none";

  // Colours come from the theme's custom properties in styles.css.
  var colour = {};
  function readColours() {
    var cs = getComputedStyle(doc);
    colour.dot = cs.getPropertyValue("--intro-dot").trim() || "#9aa0a6";
    colour.red = cs.getPropertyValue("--intro-red").trim() || "#e34948";
  }
  readColours();
  // How strongly the background shows, once faded in.
  function levels() { return narrow.matches ? { grey: 0.06, red: 0.35 } : { grey: 0.09, red: 0.5 }; }

  /* ------------------------------------------------------------- points */
  // Seeded generator, so the cloud looks the same on every visit.
  var seed = 7;
  function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  function gauss() {
    var u = rand() || 1e-9, v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  var N = 700, OUTLIERS = 10;
  var pts = [];
  // A main cluster plus two smaller off-centre ones, for an irregular outline.
  for (var i = 0; i < N; i++) {
    var u = rand(), a, b;
    if (u < 0.86) { a = gauss(); b = gauss(); }
    else if (u < 0.94) { a = 0.6 + 0.6 * gauss(); b = -0.35 + 0.55 * gauss(); }
    else { a = -0.55 + 0.55 * gauss(); b = 0.5 + 0.6 * gauss(); }
    pts.push({ a: a, b: b, r: Math.sqrt(a * a + b * b), j: rand() });
  }
  // The outermost points (largest Mahalanobis distance) are the red ones.
  pts.slice().sort(function (p, q) { return q.r - p.r; })
    .slice(0, OUTLIERS).forEach(function (p) { p.fringe = true; });
  // Keep a little clear space around each outlier, so it stands alone.
  var fringe = pts.filter(function (p) { return p.fringe; });
  pts = pts.filter(function (p) {
    return p.fringe || fringe.every(function (f) {
      var da = p.a - f.a, db = p.b - f.b;
      return da * da + db * db > 0.35 * 0.35;
    });
  });
  // On touch devices, keep every other grey point to lighten the animation.
  // Thinning after generation keeps the cloud's shape and its red outliers.
  if (touch) pts = pts.filter(function (p, i) { return p.fringe || i % 2 === 0; });
  var rMax = 0;
  pts.forEach(function (p) { rMax = Math.max(rMax, p.r); });
  pts.forEach(function (p) { p.delay = 350 + (p.r / rMax) * 700 + p.j * 150; });

  // The data manifold: a curved sheet the points lie on, drawn as a
  // wireframe mesh. `warp` bends the plane with a gentle dome and a soft
  // ripple; it is applied to both the mesh and the points.
  // `ph` makes slow waves travel across the sheet: a diagonal wave that sways
  // the surface sideways, and a faint pulse spreading from the centre, with
  // strength `amp`. Because the points are placed on the sheet, they ride the
  // same waves. The background lies on the same sheet, without the waves.
  var phase = 0;
  function warp(a, b, ph, amp) {
    var r = Math.sqrt(a * a + b * b);
    var dome = 1 + 0.18 * Math.exp(-(a * a + b * b) / 2.2) + 0.02 * amp * Math.sin(1.5 * r - 0.8 * ph);
    var s = 0.035 * amp * Math.sin(1.3 * (0.8 * a + 0.6 * b) - ph);
    return [a * dome + 0.1 * Math.sin(1.1 * b + 0.4) - 0.6 * s,
            b * dome + 0.12 * Math.sin(1.3 * a + 0.6) + 0.8 * s];
  }
  // Each mesh line is a polyline of short segments; `lv` holds each segment's
  // step of the edge fade (see placeHero()). The smaller cloud on touch
  // screens looks just as smooth with half as many segments.
  var EXTENT = 3.2, STEP = 0.4, SEGS = touch ? 24 : 48, LEVELS = 16, MESH = [];
  function meshLine(along, at) {
    return { along: along, at: at, xs: new Float64Array(SEGS + 1), ys: new Float64Array(SEGS + 1), lv: new Uint8Array(SEGS) };
  }
  for (var m = -EXTENT; m <= EXTENT + 1e-9; m += STEP) MESH.push(meshLine("a", m), meshLine("b", m));

  /* -------------------------------------------------------------- easing */
  // CSS timing functions, so the timings match the original animations.
  function cubic(x1, y1, x2, y2) {
    function bez(u, p1, p2) { return ((1 + 3 * p1 - 3 * p2) * u + (3 * p2 - 6 * p1)) * u * u + 3 * p1 * u; }
    return function (t) {
      if (t <= 0) return 0;
      if (t >= 1) return 1;
      var lo = 0, hi = 1, s = t;
      for (var n = 0; n < 20; n++) { s = (lo + hi) / 2; if (bez(s, x1, x2) < t) lo = s; else hi = s; }
      return bez(s, y1, y2);
    };
  }
  var easeOut = cubic(0, 0, 0.58, 1), easeInOut = cubic(0.42, 0, 0.58, 1);
  function ease(u) { return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; }
  function stage(k, range) {
    return ease(Math.min(1, Math.max(0, (k - range[0]) / (range[1] - range[0]))));
  }

  /* -------------------------------------------------------------- layout */
  // `progress` runs from 0 (at the top of the page) to 1 over the first 60%
  // of a screen of scrolling. The crossfade eases over FADE of it, finishing
  // before the name has reached the middle of the screen; meanwhile the top
  // picture grows by GROW (20%) around the cloud's centre. The waves only
  // play while the page is at (or within WAVES_UNTIL of) the top: once
  // scrolling starts the picture holds still, so scrolling never redraws it.
  var FADE = [0, 0.6], GROW = 0.2, WAVES_UNTIL = 0.05;
  var W = 0, H = 0, sxEnd, placedPhase = NaN, backPlaced = false;
  // The top cloud's centre, spread and tilt (see hover), and `box`, the part
  // of the screen its canvas covers (see shapeHero()).
  var shape = { cx: 0, cy: 0, sx: 1, sy: 1, ct: 1, st: 0 };
  var box = { x: 0, y: 0, w: 1, h: 1 };

  // The top picture: a wide, slightly tilted ellipse in the empty space above
  // the hero, centred at 40% of the screen height.
  // Its canvas only covers the cloud, not the whole screen: about a third of
  // the pixels to clear, fill and put on the screen on every frame of the
  // waves. The box holds the mesh's visible part (inside the ellipse where it
  // fades out, plus half a segment) and the points, with room for the waves
  // (by warp(), they move a point by at most about 0.12 of a standard
  // deviation each way) and for the rings of the build-up (~20 px).
  function shapeHero() {
    var base = Math.min(W, H) * 0.085, sx = base * 1.12, sy = base * 0.92;
    var tilt = -0.25, ct = Math.cos(tilt), st = Math.sin(tilt);
    var cx = W / 2, cy = H * 0.4;
    shape = { cx: cx, cy: cy, sx: sx, sy: sy, ct: ct, st: st };
    var R = EXTENT * 1.05, hx = Math.hypot(R * sx * ct, R * sy * st), hy = Math.hypot(R * sx * st, R * sy * ct);
    var x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy;
    pts.forEach(function (p) {
      var w = warp(p.a, p.b, 0, 0), u = w[0] * sx, v = w[1] * sy, x = cx + u * ct - v * st, y = cy + u * st + v * ct;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    });
    var pad = 0.12 * (sx + sy) + 1.2 * EXTENT / SEGS * Math.max(sx, sy) + 24;
    x0 = Math.max(0, Math.floor(x0 - pad)); y0 = Math.max(0, Math.floor(y0 - pad));
    x1 = Math.min(W, Math.ceil(x1 + pad)); y1 = Math.min(H, Math.ceil(y1 + pad));
    box = { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
    var s = hero.style;
    s.left = box.x + "px"; s.top = box.y + "px"; s.width = box.w + "px"; s.height = box.h + "px";
    // The picture grows around the cloud's centre.
    s.transformOrigin = (cx - box.x) + "px " + (cy - box.y) + "px";
  }
  // Positions only change with the waves (and the window size), so they are
  // placed again only then.
  function placeHero() {
    if (phase === placedPhase) return;
    placedPhase = phase;
    var cx = shape.cx, cy = shape.cy, sx = shape.sx, sy = shape.sy, ct = shape.ct, st = shape.st;
    // Points and mesh both sit on the warped sheet.
    pts.forEach(function (p) {
      var w = warp(p.a, p.b, phase, 1), u = w[0] * sx, v = w[1] * sy;
      p.x = cx + u * ct - v * st; p.y = cy + u * st + v * ct;
    });
    // The mesh dissolves at its edges: a soft radial fade (opaque centre,
    // 80% at 55% of the way out, transparent at the edge) over an ellipse
    // that follows the sheet's shape, reaching ~3 SD. Each segment takes the
    // fade at its midpoint, rounded to one of LEVELS steps.
    var rx = sx * EXTENT * 1.05, ry = sy * EXTENT * 1.05;
    function fadeAt(x, y) {
      var dx = x - cx, dy = y - cy, fu = (dx * ct + dy * st) / rx, fv = (dy * ct - dx * st) / ry;
      var d = Math.sqrt(fu * fu + fv * fv);
      return d < 0.55 ? 1 - 0.2 * d / 0.55 : d < 1 ? 0.8 * (1 - d) / 0.45 : 0;
    }
    MESH.forEach(function (line) {
      for (var j = 0; j <= SEGS; j++) {
        var t = -EXTENT + 2 * EXTENT * j / SEGS;
        var w = line.along === "a" ? warp(t, line.at, phase, 1) : warp(line.at, t, phase, 1), u = w[0] * sx, v = w[1] * sy;
        line.xs[j] = cx + u * ct - v * st; line.ys[j] = cy + u * st + v * ct;
        if (j) line.lv[j - 1] = Math.round(LEVELS * fadeAt((line.xs[j] + line.xs[j - 1]) / 2, (line.ys[j] + line.ys[j - 1]) / 2));
      }
    });
  }
  // The background: the same cloud, upright and still, stretched into a tall
  // ellipse (one standard deviation reaches 45% of the screen height but only
  // `sxEnd` across) and centred on the first screen. Its canvas is a screen
  // taller than the window, so it can drift up by a screen over the page.
  function placeBack() {
    if (backPlaced) return;
    backPlaced = true;
    var cx = W / 2, cy = H * 0.5, sy = H * 0.45;
    pts.forEach(function (p) {
      var w = warp(p.a, p.b, 0, 0);
      p.bx = cx + w[0] * sxEnd; p.by = cy + w[1] * sy;
    });
  }

  /* --------------------------------------------------------------- hover */
  // The red outliers stand for patients at high privacy risk. Each gets a
  // made-up record of the kind of personal data that is at stake.
  var PATIENTS = [
    ["Ingrid Solheim", "14 March 1939", "Female", "Dextrocardia with situs inversus", "K 482 913 077"],
    ["Tomasz Wieczorek", "2 November 1987", "Male", "Cystic fibrosis", "T 107 554 286"],
    ["Amara Okonkwo", "23 June 2019", "Female", "Congenital diaphragmatic hernia", "A 930 261 418"],
    ["Rafael Montoya", "9 January 1954", "Male", "Silicosis", "R 665 008 342"],
    ["Mei-Ling Chow", "30 August 1996", "Female", "Lymphangio\u00adleiomyo\u00admatosis", "M 218 749 605"],
    ["Henrik Aalto", "17 May 1931", "Male", "Severe kyphoscoliosis", "H 353 872 190"],
    ["Leila Haddad", "5 October 1978", "Female", "Pulmonary sarcoidosis", "L 794 120 653"],
    ["Callum Fraser", "11 February 2008", "Male", "Pectus excavatum", "C 541 396 827"],
    ["Nomvula Dlamini", "26 April 1962", "Female", "Post-tuberculosis lung disease", "N 069 485 731"],
    ["Arjun Mehta", "19 December 1948", "Male", "Pleural mesothelioma", "J 876 233 914"]
  ];
  // (\u00ad marks where a long word may break, with a hyphen, on narrow screens.)
  var FIELDS = ["Date of birth", "Sex", "Diagnosis", "Insurance no."];
  fringe.forEach(function (p, i) { p.patient = PATIENTS[i % PATIENTS.length]; });

  var tip = document.createElement("div");
  tip.className = "art-tip";
  tip.setAttribute("aria-hidden", "true");
  document.body.appendChild(tip);
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }
  function fillTip(p) {
    tip.textContent = "";
    if (!p) {
      tip.appendChild(el("div", "", "A data distribution: each dot is one patient's record. Patients drawn in red experience high privacy risk."));
      return;
    }
    tip.appendChild(el("div", "art-tip-title", p.patient[0]));
    var dl = el("dl");
    FIELDS.forEach(function (label, i) {
      dl.appendChild(el("dt", "", label));
      dl.appendChild(el("dd", "", p.patient[i + 1]));
    });
    tip.appendChild(dl);
    tip.appendChild(el("div", "art-tip-note", "High privacy risk · fictional patient"));
  }

  // `pointer` is where the mouse is, or where the last tap was. `hot` is the
  // red outlier under it, `hotTop` whether it was found on the top picture
  // (rather than the background); `shown` is what the text box holds: an
  // outlier, "about" for the explanation of the cloud, or null when hidden.
  // The outlier under the pointer is marked by `ring`, a small element over
  // the canvases, so marking it needs no redraw.
  var pointer = null, hot = null, hotTop = false, shown = null, hoverDirty = false;
  var ring = document.createElement("div");
  ring.className = "art-ring";
  ring.setAttribute("aria-hidden", "true");
  document.body.insertBefore(ring, hero.nextSibling);

  // How far the top picture has faded (0–1), how much it has grown, and how
  // far both pictures have drifted up.
  function faded() { return reduce ? 1 : stage(progress, FADE); }
  function drift() { return -pageFrac * H; }
  // Where a point is on the screen: on the top picture (grown around the
  // cloud's centre) or on the background, both moved by the drift.
  function onScreen(p, top) {
    if (!top) return [p.bx, p.by + drift()];
    var s = 1 + GROW * faded();
    return [shape.cx + s * (p.x - shape.cx), shape.cy + s * (p.y - shape.cy) + drift()];
  }
  function placeRing() {
    if (!hot) { ring.classList.remove("on"); return; }
    var q = onScreen(hot, hotTop);
    ring.style.transform = "translate(" + q[0].toFixed(1) + "px," + q[1].toFixed(1) + "px)";
    ring.classList.add("on");
  }

  function hover(now) {
    hoverDirty = false;
    // Until it has mostly faded, the pointer explores the top picture;
    // after that, the background.
    var hit = null, top = !reduce && faded() < 0.5;
    if (pointer) {
      // The art lies behind the page, so it only reacts where the pointer is
      // over empty space rather than over text, links or the top bar.
      var under = document.elementFromPoint(pointer.x, pointer.y);
      var free = !under || (under.matches && under.matches("html, body, main, section"));
      var reach = pointer.touch ? 22 : 12, best = reach * reach;
      if (free && !(buildUp && now - START < RED_AT + 450)) fringe.forEach(function (p) {
        var q = onScreen(p, top), d = (q[0] - pointer.x) * (q[0] - pointer.x) + (q[1] - pointer.y) * (q[1] - pointer.y);
        if (d < best) { best = d; hit = p; }
      });
      // The explanation shows over the cloud (within ~2.7 SD of its centre)
      // while it is still the picture at the top of the page.
      if (!hit && free && top) {
        var s = 1 + GROW * faded();
        var dx = (pointer.x - shape.cx) / s, dv = (pointer.y - drift() - shape.cy) / s;
        var fu = (dx * shape.ct + dv * shape.st) / (2.7 * shape.sx), fv = (dv * shape.ct - dx * shape.st) / (2.7 * shape.sy);
        if (fu * fu + fv * fv < 1) hit = "about";
      }
    }
    var next = hit && hit !== "about" ? hit : null;
    if (next !== hot || (next && top !== hotTop)) { hot = next; hotTop = top; }
    placeRing();
    var changed = hit !== shown;
    if (changed) {
      shown = hit;
      if (hit) fillTip(hot);
      tip.classList.toggle("art-tip-about", hit === "about");
      tip.classList.toggle("on", !!hit);
    }
    if (!hit) return;
    // The visible screen, without any part of the page scrolled out sideways.
    var vw = doc.clientWidth || window.innerWidth, vh = window.innerHeight;
    var tw = tip.offsetWidth, th = tip.offsetHeight, left, topY;
    if (hot) {
      // A record stays where it appeared, beside its outlier (flipped to the
      // other side where it would leave the screen), instead of riding the
      // waves with it.
      if (!changed) return;
      var a = onScreen(hot, hotTop), gap = 12;
      left = a[0] + gap + tw > vw - 8 ? a[0] - gap - tw : a[0] + gap;
      topY = a[1] + gap + th > vh - 8 ? a[1] - gap - th : a[1] + gap;
      // Never past the right or bottom edge either (on narrow screens the
      // box can be wider than the space on both sides of the outlier).
      left = Math.min(left, vw - 8 - tw); topY = Math.min(topY, vh - 8 - th);
    } else {
      // The explanation sits still, centred below the cloud: in the space
      // between its lowest point and the name, or just below the cloud where
      // that space is too small.
      var lowest = 0;
      pts.forEach(function (p) { lowest = Math.max(lowest, onScreen(p, true)[1]); });
      lowest += 4;
      var name = document.querySelector(".hero h1"), below = name ? name.getBoundingClientRect().top : lowest + th + 24;
      left = Math.min(shape.cx - tw / 2, vw - 8 - tw);
      topY = Math.max(lowest + 6, (lowest + below - th) / 2);
    }
    tip.style.transform = "translate(" + Math.round(Math.max(8, left)) + "px," + Math.round(Math.max(8, topY)) + "px)";
  }
  function point(e) {
    var isTouch = e.pointerType ? e.pointerType === "touch" : touch;
    // The mouse hovers; a finger taps (its moves are scrolling).
    if (e.type === "pointermove" && isTouch) return;
    if (e.type === "click" && !isTouch) return;
    pointer = { x: e.clientX, y: e.clientY, touch: isTouch };
    hoverDirty = true; request();
  }
  // A tap is a touch that lifts again quickly without moving; a touch that
  // moves scrolls the page instead (and the browser cancels it). Taps are
  // read from pointer events rather than clicks because iPhones send no click
  // for taps on plain text or empty space.
  var down = null;
  function tapStart(e) {
    down = e.pointerType === "touch" ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
  }
  function tapEnd(e) {
    if (!down || e.pointerType !== "touch") return;
    var still = Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) < 12, quick = e.timeStamp - down.t < 600;
    down = null;
    if (still && quick) {
      pointer = { x: e.clientX, y: e.clientY, touch: true };
      hoverDirty = true; request();
    }
  }
  function unpoint() {
    if (!pointer) return;
    pointer = null; hoverDirty = true; request();
  }

  /* ---------------------------------------------------------------- draw */
  // Build-up timings (ms after the page loads): the mesh draws in first, then
  // the points settle onto it from the centre outwards, then the outliers
  // turn red with a ring spreading from each.
  var START = window.performance ? performance.now() : 0, RED_AT = 1450, BUILT = RED_AT + 800;
  var dpr = 1, bdpr = 1, backH = 0, progress = 0, pageFrac = 0;

  // How much of a mesh line to draw: segments up to `end`, the last of them
  // only up to the fraction `endF`. During the build-up `part` (0–1) of each
  // line's length is drawn, so the lines draw in.
  function meshExtent(line, part) {
    line.end = 0; line.endF = 1;
    if (part >= 1) { line.end = SEGS; return; }
    if (part <= 0) return;
    var xs = line.xs, ys = line.ys, total = 0, j;
    for (j = 1; j <= SEGS; j++) total += Math.hypot(xs[j] - xs[j - 1], ys[j] - ys[j - 1]);
    var left = total * part;
    for (j = 1; j <= SEGS; j++) {
      var seg = Math.hypot(xs[j] - xs[j - 1], ys[j] - ys[j - 1]);
      if (left <= seg) { line.end = j; line.endF = seg ? left / seg : 1; return; }
      left -= seg;
    }
    line.end = SEGS;
  }
  // Adds the drawn segments of a mesh line to the paths of their fade steps.
  function meshSegments(paths, line) {
    var xs = line.xs, ys = line.ys, lv = line.lv, prev = 0;
    for (var j = 1; j <= line.end; j++) {
      var L = lv[j - 1];
      if (L && L !== prev) paths[L].moveTo(xs[j - 1], ys[j - 1]);
      prev = L;
      if (!L) continue;
      var f = j === line.end ? line.endF : 1;
      paths[L].lineTo(xs[j - 1] + (xs[j] - xs[j - 1]) * f, ys[j - 1] + (ys[j] - ys[j - 1]) * f);
    }
  }
  // Adds a circle of radius r around each red outlier of the top picture.
  function outlierCircles(c, r) {
    fringe.forEach(function (p) { c.moveTo(p.x + r, p.y); c.arc(p.x, p.y, r, 0, 2 * Math.PI); });
  }

  // The top picture, at full strength (its fading is the canvas's opacity).
  function drawHero(now) {
    placeHero();
    var ctx = hctx, t = now - START, building = buildUp && t < BUILT;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, hero.width, hero.height);
    // Drawn in screen coordinates, shifted to the canvas's box.
    ctx.setTransform(dpr, 0, 0, dpr, -box.x * dpr, -box.y * dpr);

    // Mesh, dissolving at its edges: one stroke per fade step.
    var paths = [], L;
    for (L = 1; L <= LEVELS; L++) paths[L] = new Path2D();
    MESH.forEach(function (line) {
      meshExtent(line, building ? easeInOut((t - Math.abs(line.at) * 90) / 1000) : 1);
      meshSegments(paths, line);
    });
    ctx.strokeStyle = colour.dot;
    ctx.lineWidth = 0.7;
    for (L = 1; L <= LEVELS; L++) {
      ctx.globalAlpha = 0.4 * L / LEVELS;
      ctx.stroke(paths[L]);
    }

    // Grey points, filled as one shape. During the build-up each point fades
    // in on its own.
    ctx.fillStyle = colour.dot;
    var top = box.y - 4, bottom = box.y + box.h + 4;
    if (building) {
      pts.forEach(function (p) {
        var o = easeOut((t - p.delay) / 300);
        if (o <= 0 || p.y < top || p.y > bottom) return;
        ctx.globalAlpha = o;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.4, 0, 2 * Math.PI);
        ctx.fill();
      });
    } else {
      ctx.globalAlpha = 1;
      ctx.beginPath();
      pts.forEach(function (p) {
        if (p.y < top || p.y > bottom) return;
        ctx.moveTo(p.x + 2.4, p.y);
        ctx.arc(p.x, p.y, 2.4, 0, 2 * Math.PI);
      });
      ctx.fill();
    }

    // Red outliers.
    var redIn = building ? easeOut((t - RED_AT) / 450) : 1;
    if (redIn > 0) {
      ctx.globalAlpha = redIn;
      ctx.fillStyle = colour.red;
      ctx.beginPath();
      outlierCircles(ctx, 3.3);
      ctx.fill();
    }
    // During the build-up a small ring marks each outlier, then spreads out
    // and fades as the outlier turns red.
    if (building) {
      var e = easeOut((t - RED_AT) / 800), scale = 0.4 + 2.2 * e;
      ctx.globalAlpha = 0.6 * (1 - e);
      ctx.strokeStyle = colour.red;
      ctx.lineWidth = 1.2 * scale;
      ctx.beginPath();
      outlierCircles(ctx, 7 * scale);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // The background. Its canvas fades in to the red level of levels(), so the
  // red points are drawn at full strength and the grey ones in proportion.
  // The grey points are filled as one shape, so that overlapping points do
  // not darken each other.
  function drawBack() {
    placeBack();
    var ctx = bctx, lv = levels();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, back.width, back.height);
    ctx.setTransform(bdpr, 0, 0, bdpr, 0, 0);
    ctx.fillStyle = colour.dot;
    ctx.globalAlpha = lv.grey / lv.red;
    ctx.beginPath();
    pts.forEach(function (p) {
      if (p.fringe || p.by < -4 || p.by > backH + 4) return;
      ctx.moveTo(p.bx + 2.4, p.by);
      ctx.arc(p.bx, p.by, 2.4, 0, 2 * Math.PI);
    });
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = colour.red;
    ctx.beginPath();
    fringe.forEach(function (p) { ctx.moveTo(p.bx + 3.3, p.by); ctx.arc(p.bx, p.by, 3.3, 0, 2 * Math.PI); });
    ctx.fill();
  }

  // Scrolling only sets the canvases' opacity, scale and position: the top
  // picture fades out and grows, the background fades in, and both drift up
  // by a screen over the whole page.
  var setF = -1, setDy = NaN;
  function applyScroll() {
    var f = faded(), dy = Math.round(drift() * 10) / 10;
    if (f === setF && dy === setDy) return;
    setF = f; setDy = dy;
    var shift = "translate3d(0," + dy + "px,0)";
    if (!reduce) {
      hero.style.opacity = 1 - f;
      if ((f >= 1) !== (hero.style.visibility === "hidden")) hero.style.visibility = f >= 1 ? "hidden" : "";
      hero.style.transform = shift + " scale(" + (1 + GROW * f) + ")";
    }
    back.style.opacity = levels().red * f;
    back.style.transform = shift;
  }

  /* -------------------------------------------------------------- frames */
  var pageMax = 1;
  function readScroll() {
    var y = window.scrollY;
    if (reduce) { progress = 1; pageFrac = 0; return; }
    progress = Math.min(1, Math.max(0, y / (0.6 * H)));
    pageFrac = Math.min(1, Math.max(0, y / pageMax));
  }

  // One loop updates at most once per frame. It keeps running while the
  // waves move or the build-up plays, and otherwise only runs when the page
  // scrolls, resizes or changes theme.
  // The waves advance smoothly; one period takes ~7 s. They pause once the
  // page is scrolled (and resume from where they stopped back at the top),
  // and are switched off for good if the device struggles (see judge()).
  var queued = false, dirty = true, backDirty = true, lastWave = 0, lastDraw = 0, lastFrame = 0;
  var wavesOn = !reduce, gaps = [], judged = reduce, SLOW = 24, maxDpr = 2;
  function request() {
    if (!queued) { queued = true; window.requestAnimationFrame(frame); }
  }
  // Once the build-up has played, the time from one frame to the next is
  // taken over the first 40 frames of continuous motion. This covers putting
  // the picture on the screen, not just the script. If the median frame takes
  // longer than SLOW ms (under ~40 frames a second), the device is struggling:
  // the waves stop for good, and on touch screens the canvases drop to a
  // lower resolution.
  function judge(now) {
    if (lastFrame && !(buildUp && now - START < BUILT)) {
      var gap = now - lastFrame;
      if (gap < 250) gaps.push(gap);   // longer gaps: the tab was in the background
      if (gaps.length >= 40) {
        judged = true;
        gaps.sort(function (a, b) { return a - b; });
        if (gaps[20] > SLOW) {
          wavesOn = false;
          if (touch) { maxDpr = 1.5; resize(); }
        }
      }
    }
  }
  function frame(now) {
    queued = false;
    if (!judged) judge(now);
    lastFrame = 0;
    readScroll();
    applyScroll();
    var waving = wavesOn && progress <= WAVES_UNTIL;
    var animating = buildUp && now - START < BUILT;
    if (backDirty) { drawBack(); backDirty = false; }
    // When only the waves move, draw ~30 times a second: they move a point by
    // well under a pixel per frame even then, so they look just as smooth at
    // half the work.
    if (!dirty && !animating && waving && now - lastDraw < 28) { lastFrame = now; request(); if (hoverDirty) hover(now); return; }
    if (waving && lastWave) phase += Math.min(now - lastWave, 100) / 1000 * (2 * Math.PI / 7);
    lastWave = waving ? now : 0;
    var drew = false;
    if (!reduce && (dirty || waving || animating)) {
      drawHero(now);
      dirty = false; lastDraw = now; drew = true;
    }
    // With the points in place, see what is under the pointer; a marked
    // outlier on the top picture rides the waves.
    if (hoverDirty) hover(now);
    else if (drew && hot && hotTop) placeRing();
    // Keep going while something moves; the next frame then counts towards
    // judge().
    if (waving || animating) { lastFrame = now; request(); }
  }
  function update() { hoverDirty = true; request(); }

  function measurePage() { pageMax = Math.max(1, doc.scrollHeight - H); }
  function resize() {
    var w = window.innerWidth, laidOut = false;
    // On phones the address bar shows and hides while scrolling, changing
    // only the window height. The background is sized to the largest
    // viewport (styles.css) and the top picture's box is set in pixels, so the
    // cloud keeps its layout instead of jumping.
    if (!(touch && w === W && H)) {
      W = w; H = window.innerHeight;
      // Where the text column leaves side margins of at least 100px, the
      // background is wide enough that 3.2 SD falls in the middle of each
      // margin, so a few red outliers stay visible beside the text further
      // down the page.
      var main = document.querySelector("main"), textW = W;
      if (main) {
        var cs = getComputedStyle(main);
        textW = main.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      }
      sxEnd = (W - textW) / 2 >= 100 ? (W + textW) / 4 / 3.2 : Math.min(W, 1100) * 0.13;
      placedPhase = NaN; backPlaced = false; laidOut = true;
      measurePage();
      shapeHero();
      // The background is a screen taller than the largest viewport.
      back.style.height = "calc(100vh + " + H + "px)";
      back.style.height = "calc(100lvh + " + H + "px)";
    }
    dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    backH = back.clientHeight || 2 * H;
    var cw = back.clientWidth || W;
    // The background canvas is large, so it is kept to ~8 million pixels; it
    // is faint enough that the lower resolution does not show.
    bdpr = Math.min(dpr, Math.sqrt(8e6 / (cw * backH)));
    function fit(c, wide, high, scale) {
      var bw = Math.round(wide * scale), bh = Math.round(high * scale);
      if (c.width === bw && c.height === bh) return false;
      c.width = bw; c.height = bh;   // this also clears the canvas
      return true;
    }
    if (fit(hero, box.w, box.h, dpr) || laidOut) dirty = true;
    if (fit(back, cw, backH, bdpr) || laidOut) backDirty = true;
    setF = -1;   // the background's strength depends on the width
    update();
  }
  resize();

  /* -------------------------------------------------------------- events */
  window.addEventListener("scroll", update, { passive: true });
  // The pointer: hovering with a mouse, tapping with a finger. A tapped text
  // box goes away with the next scroll.
  if (window.PointerEvent) {
    window.addEventListener("pointermove", point, { passive: true });
    window.addEventListener("pointerdown", tapStart, { passive: true });
    window.addEventListener("pointerup", tapEnd, { passive: true });
    window.addEventListener("pointercancel", function () { down = null; }, { passive: true });
  } else {
    window.addEventListener("mousemove", point, { passive: true });
    window.addEventListener("click", point);
  }
  window.addEventListener("scroll", function () {
    if (pointer && pointer.touch) unpoint();
  }, { passive: true });
  doc.addEventListener("mouseleave", unpoint);
  window.addEventListener("blur", unpoint);
  window.addEventListener("resize", resize);
  // The page height changes as fonts and content load.
  if (window.ResizeObserver) new ResizeObserver(function () { measurePage(); update(); }).observe(document.body);
  else window.addEventListener("load", function () { measurePage(); update(); });
  // Follow theme changes: the toggle sets data-theme, the system sets the scheme.
  function retheme() { readColours(); dirty = true; backDirty = true; update(); }
  if (window.MutationObserver) new MutationObserver(retheme).observe(doc, { attributes: true, attributeFilter: ["data-theme"] });
  var scheme = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)");
  if (scheme) {
    if (scheme.addEventListener) scheme.addEventListener("change", retheme);
    else if (scheme.addListener) scheme.addListener(retheme);
  }
})();
