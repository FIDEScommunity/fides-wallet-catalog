/**
 * Wallet overview, personal and business (design pilot, "cx" shell). The record page and the shared helpers are in cx-shell.js.
 *
 * The overview is a server-rendered GET form. This script only improves it:
 *  - 1024px and wider: a sidebar choice, a chip, Clear, the sort select, the view toggle or paging updates the results
 *    at once without a page load, keeping scroll position and focus; the result count is announced in a live region.
 *    Filters, sort, view and paging are applied in the browser from the embedded index and card templates (same rules
 *    as the server, see renderLocal); a new search term or linked wallets fetch the overview as HTML and swap the
 *    result regions. Without fetch it falls back to a normal GET.
 *  - Below 1024px: the sidebar is a modal filter panel with draft choices. "Show N results" applies them, Close and
 *    Escape restore the choices from before opening, "Clear all" clears every draft choice. N and the
 *    option counts are computed from the embedded index with the same rules as the server; only "Show N results"
 *    loads the new results.
 *  - The "Sort by" sheet (phone) and the logo fallback.
 * Catalog-agnostic apart from the "cx" class prefix and the "connector" return key.
 */
(function () {
  "use strict";

  // Shared helpers and the whole record page behaviour live in fides-community-tools-tiles/assets/cx-shell.js.
  function initRegistryFolds() {
    Array.prototype.forEach.call(document.querySelectorAll(".fides-cx-eudireg__fold"), function (fold) {
      var summary = fold.querySelector("summary");
      if (!summary) return;
      var sync = function () { summary.setAttribute("aria-expanded", fold.open ? "true" : "false"); };
      sync();
      fold.addEventListener("toggle", sync);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initRegistryFolds);
  else initRegistryFolds();

  /**
   * Information popups of the EUDI Registry section, one open at a time. From 768px a popover beside its button that
   * closes on Escape, the close button, an outside click or when focus leaves it; below that a modal bottom sheet.
   * Focus returns to the button.
   */
  function initRegistryPopups() {
    var section = document.querySelector(".fides-cx-eudireg");
    if (!section || !section.querySelector("[data-eudi-info]")) return;
    var sheetQuery = window.matchMedia("(max-width: 767px)");
    var dialog = null;
    var opener = null;

    function build() {
      dialog = document.createElement("dialog");
      dialog.className = "fides-cx-eudireg__pop";
      dialog.id = "fides-cx-eudireg-pop";
      dialog.setAttribute("aria-labelledby", "fides-cx-eudireg-pop-title");
      var head = document.createElement("div");
      head.className = "fides-cx-eudireg__pophead";
      var title = document.createElement("h3");
      title.id = "fides-cx-eudireg-pop-title";
      var close = document.createElement("button");
      close.type = "button";
      close.className = "fides-cx-eudireg__popclose";
      close.setAttribute("aria-label", "Close");
      close.innerHTML = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4 4L16 16M4 16L16 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
      head.appendChild(title);
      head.appendChild(close);
      var body = document.createElement("div");
      body.className = "fides-cx-eudireg__popbody";
      dialog.appendChild(head);
      dialog.appendChild(body);
      section.appendChild(dialog);
      close.addEventListener("click", function () { hide(true); });
      // Escape on a modal sheet.
      dialog.addEventListener("cancel", function (event) { event.preventDefault(); hide(true); });
      // A tap on the dimmed page reaches the dialog itself, outside its box.
      dialog.addEventListener("click", function (event) {
        if (event.target !== dialog || !dialog.classList.contains("is-sheet")) return;
        var box = dialog.getBoundingClientRect();
        if (event.clientY < box.top || event.clientX < box.left || event.clientX > box.right) hide(true);
      });
      dialog.addEventListener("focusout", function (event) {
        var next = event.relatedTarget;
        if (dialog.open && !dialog.classList.contains("is-sheet") && next && !dialog.contains(next) && next !== opener) hide(false);
      });
    }

    function mark(button, open) {
      button.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) button.setAttribute("aria-controls", "fides-cx-eudireg-pop");
      else button.removeAttribute("aria-controls");
      var row = button.closest("tr");
      if (row) row.classList.toggle("is-active", open);
    }

    function hide(restore) {
      if (!dialog || !opener) return;
      var button = opener;
      opener = null;
      if (dialog.classList.contains("is-sheet")) dialog.close();
      else dialog.removeAttribute("open");
      document.documentElement.classList.remove("fides-cx-eudireg-locked");
      mark(button, false);
      if (restore) button.focus({ preventScroll: true });
    }

    /* Below the button, or above it when there is no room; never outside the section. */
    function place() {
      if (!opener || dialog.classList.contains("is-sheet")) return;
      var button = opener.getBoundingClientRect();
      var area = section.getBoundingClientRect();
      var width = dialog.offsetWidth;
      var height = dialog.offsetHeight;
      var left = Math.max(8, Math.min(button.left - area.left - 8, area.width - width - 8));
      var below = button.bottom + 8;
      var top = below + height > window.innerHeight && button.top - 8 - height >= 0 ? button.top - 8 - height : below;
      // Fits neither below nor above: keep the whole popover on screen.
      top = Math.max(8, Math.min(top, window.innerHeight - height - 8));
      dialog.style.left = left + "px";
      dialog.style.top = (top - area.top - section.clientTop) + "px";
    }

    function show(button) {
      var template = document.getElementById(button.getAttribute("data-eudi-info"));
      if (!template || !template.content) return;
      if (!dialog) build();
      hide(false);
      opener = button;
      dialog.querySelector("h3").textContent = template.getAttribute("data-eudi-title");
      var body = dialog.querySelector(".fides-cx-eudireg__popbody");
      body.textContent = "";
      body.appendChild(template.content.cloneNode(true));
      var sheet = sheetQuery.matches && typeof dialog.showModal === "function";
      dialog.classList.toggle("is-sheet", sheet);
      dialog.removeAttribute("style");
      mark(button, true);
      if (sheet) {
        document.documentElement.classList.add("fides-cx-eudireg-locked");
        dialog.showModal();
      } else {
        // Not dialog.show(): that focuses the popover before it is placed, which scrolls the page away.
        dialog.setAttribute("open", "");
        place();
      }
      dialog.scrollTop = 0;
      dialog.querySelector(".fides-cx-eudireg__popclose").focus({ preventScroll: true });
    }

    section.addEventListener("click", function (event) {
      var button = event.target.closest("[data-eudi-info]");
      if (!button) return;
      if (button === opener) hide(true);
      else show(button);
    });
    document.addEventListener("click", function (event) {
      if (!opener || dialog.classList.contains("is-sheet") || dialog.contains(event.target) || event.target.closest("[data-eudi-info]")) return;
      // Keep the focus where the click put it when that is another control.
      hide(!event.target.closest("a[href], button, input, select, textarea, summary, [tabindex]"));
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && opener) {
        event.preventDefault();
        hide(true);
      }
    });
    Array.prototype.forEach.call(section.querySelectorAll("details"), function (fold) {
      fold.addEventListener("toggle", function () { if (!fold.open && opener && fold.contains(opener)) hide(false); });
    });
    window.addEventListener("resize", function () {
      if (!opener) return;
      if (dialog.classList.contains("is-sheet") !== sheetQuery.matches) hide(true);
      else place();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initRegistryPopups);
  else initRegistryPopups();

  var cx = window.FidesCx;
  if (!cx) return;
  var WIDE = cx.WIDE;
  var onReady = cx.onReady;
  var visible = cx.visible;
  var trapFocus = cx.trapFocus;
  var logoFallbacks = cx.logoFallbacks;

  /* ---------- Overview ---------- */

  function initOverview(root) {
    var form = root.querySelector("[data-cx-form]");
    if (!form) return;
    var panel = form.querySelector("[data-cx-filters]");
    var openBtn = form.querySelector("[data-cx-open]");
    var live = root.querySelector("[data-cx-live]");
    var indexEl = root.querySelector("[data-cx-index]");
    var index = { kinds: {}, items: [] };
    try {
      index = JSON.parse(indexEl ? indexEl.textContent : "{}") || index;
    } catch (e) { /* the server-side counts stay */ }
    var snapshot = null;
    var panelOpen = false;

    function checkboxes() {
      return Array.prototype.slice.call(form.querySelectorAll("input[data-cx-filter]"));
    }

    function selection() {
      var out = {};
      checkboxes().forEach(function (box) {
        var group = box.getAttribute("data-cx-filter");
        out[group] = out[group] || [];
        if (box.checked) out[group].push(box.value);
      });
      return out;
    }

    function matches(values, sel, skip) {
      for (var group in sel) {
        if (!sel[group].length || group === skip) continue;
        var own = values[group] || [];
        if (index.kinds[group] === "flags") {
          for (var i = 0; i < sel[group].length; i++) if (own.indexOf(sel[group][i]) === -1) return false;
        } else if (!sel[group].some(function (v) { return own.indexOf(v) !== -1; })) {
          return false;
        }
      }
      return true;
    }

    /** Draft count and option counts while the phone panel is open. */
    function updateDraft() {
      var sel = selection();
      var total = index.items.filter(function (values) { return matches(values, sel, ""); }).length;
      var countEl = form.querySelector("[data-cx-draft-count]");
      if (countEl) countEl.textContent = String(total);
      var one = form.querySelector("[data-cx-word-one]");
      var many = form.querySelector("[data-cx-word-many]");
      if (one && many) {
        one.hidden = total !== 1;
        many.hidden = total === 1;
      }
      checkboxes().forEach(function (box) {
        var group = box.getAttribute("data-cx-filter");
        var n = index.items.filter(function (values) {
          return matches(values, sel, group) && (values[group] || []).indexOf(box.value) !== -1;
        }).length;
        var label = box.closest(".fides-cx-option");
        var count = label && label.querySelector("[data-cx-option-count] span");
        if (count) count.textContent = String(n);
      });
      var active = 0;
      for (var g in sel) active += sel[g].length;
      var badge = form.querySelector("[data-cx-active-badge]");
      if (badge) {
        badge.hidden = active === 0;
        badge.querySelector("span").textContent = String(active);
      }
    }

    var basePath = form.getAttribute("action").split("?")[0];

    /** Clean URL for a state: default values left out, groups comma-joined (same model as url_for on the server). */
    function urlFor(st) {
      var params = new URLSearchParams();
      if (st.q) params.set("q", st.q);
      Object.keys(st.sel).forEach(function (group) {
        var values = st.sel[group];
        if (values.length) params.set(group, values.join(","));
      });
      if (st.ids) params.set("wallets", st.ids);
      if (st.sort !== "explore") params.set("sort", st.sort);
      if (st.view === "list") params.set("view", "list");
      if (st.page > 1) params.set("catalog_page", String(st.page));
      var query = params.toString().replace(/%2C/g, ",");
      return basePath + (query ? "?" + query : "");
    }

    function formState(page) {
      var data = new FormData(form);
      return {
        q: (data.get("q") || "").toString().trim(),
        sel: selection(),
        ids: (data.get("wallets") || "").toString(),
        sort: (data.get("sort") || "explore").toString(),
        view: data.get("view") === "list" ? "list" : "grid",
        page: Math.max(1, parseInt(page, 10) || 1)
      };
    }

    function targetUrl() {
      return urlFor(formState(1));
    }

    var seq = 0;
    var pending = null;

    /* An old link with a sort that is no longer offered renders the fallback sort; drop the stale value from the URL. */
    var sortParam = new URLSearchParams(location.search).get("sort");
    var sortField = form.querySelector("[data-cx-sort]");
    /* Same key as the listing script on main, so a returning visitor keeps the last sort. */
    var SORT_KEY = "fidesWalletCatalogSortByV1";

    function rememberSort(value) {
      try { window.localStorage.setItem(SORT_KEY, value); } catch (e) { /* private mode */ }
    }

    function savedSort() {
      try {
        var value = window.localStorage.getItem(SORT_KEY) || "";
        return sortField && value && sortField.querySelector('option[value="' + value.replace(/"/g, "") + '"]') ? value : "";
      } catch (e) {
        return "";
      }
    }
    if (sortParam !== null && sortField && sortParam !== sortField.value && window.history.replaceState) {
      var fixed = new URLSearchParams(location.search);
      if (sortField.value === "explore") fixed.delete("sort"); else fixed.set("sort", sortField.value);
      var rest = fixed.toString().replace(/%2C/g, ",");
      window.history.replaceState(window.history.state, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
    }

    function announce() {
      var count = root.querySelector("[data-cx-count]");
      var applied = root.querySelector("[data-cx-text-filters-applied]");
      if (!live || !count) return;
      live.textContent = "";
      window.setTimeout(function () {
        live.textContent = count.textContent.replace(/\s+/g, " ").trim() + ". " + (applied ? applied.textContent : "");
      }, 50);
    }

    /* Brings the form controls in line with a freshly rendered overview (chips, paging and history change state). */
    function syncControls(doc) {
      var fresh = {};
      Array.prototype.forEach.call(doc.querySelectorAll("input[data-cx-filter]"), function (box) {
        var label = box.closest(".fides-cx-option");
        var count = label && label.querySelector("[data-cx-option-count] span");
        fresh[box.getAttribute("data-cx-filter") + ":" + box.value] = { checked: box.checked, count: count ? count.textContent : null };
      });
      checkboxes().forEach(function (box) {
        var f = fresh[box.getAttribute("data-cx-filter") + ":" + box.value];
        if (!f) return;
        box.checked = f.checked;
        var label = box.closest(".fides-cx-option");
        var count = label && label.querySelector("[data-cx-option-count] span");
        if (count && f.count !== null) count.textContent = f.count;
      });
      Array.prototype.forEach.call(form.querySelectorAll("[data-cx-group]"), function (group) {
        var dot = group.querySelector(".fides-cx-group__dot");
        if (dot) dot.hidden = !group.querySelector("input[data-cx-filter]:checked");
      });
      var badge = form.querySelector("[data-cx-active-badge]");
      var freshBadge = doc.querySelector("[data-cx-active-badge]");
      if (badge && freshBadge) {
        badge.hidden = freshBadge.hidden;
        badge.innerHTML = freshBadge.innerHTML;
      }
      var clear = form.querySelector("[data-cx-clear]");
      var freshClear = doc.querySelector("[data-cx-clear]");
      if (clear && freshClear) {
        clear.hidden = freshClear.hidden;
        clear.setAttribute("href", freshClear.getAttribute("href"));
      }
      var search = form.querySelector("#fides-cx-search-input");
      var freshSearch = doc.querySelector("#fides-cx-search-input");
      if (search && freshSearch && document.activeElement !== search) search.value = freshSearch.value;
      var sort = form.querySelector("[data-cx-sort]");
      var freshSort = doc.querySelector("[data-cx-sort]");
      if (sort && freshSort) sort.value = freshSort.value;
      var view = form.querySelector("[data-cx-view-input]");
      var freshView = doc.querySelector("[data-cx-view-input]");
      if (view && freshView) {
        view.value = freshView.value;
        view.disabled = freshView.disabled;
      }
      Array.prototype.forEach.call(form.querySelectorAll("[data-cx-view]"), function (button) {
        var f = doc.querySelector('[data-cx-view="' + button.getAttribute("data-cx-view") + '"]');
        if (f) button.setAttribute("aria-pressed", f.getAttribute("aria-pressed"));
      });
      var ids = form.querySelector("[data-cx-ids]");
      if (ids && !doc.querySelector("[data-cx-ids]")) ids.remove();
    }

    function swapRegions(doc) {
      Array.prototype.forEach.call(root.querySelectorAll("[data-cx-swap]"), function (el) {
        var fresh = doc.querySelector('[data-cx-swap="' + el.getAttribute("data-cx-swap") + '"]');
        if (!fresh) return;
        el.innerHTML = fresh.innerHTML;
        el.hidden = fresh.hidden;
      });
      try {
        index = JSON.parse(indexEl ? indexEl.textContent : "{}") || index;
      } catch (e) { /* keep the previous index */ }
      logoFallbacks(root);
    }

    /*
     * Applies the current form state without a page load: the overview is fetched as HTML, the result regions are
     * replaced and the address is updated. Only the newest request may update the page (older ones are aborted
     * and their late answers ignored), so quick successive choices never fall back to an older state.
     * opts.page: page number to show; opts.focus: element to focus after the update when focus was lost;
     * opts.scrollToResults: bring the results into view (paging).
     */
    function update(opts) {
      opts = opts || {};
      var st = formState(opts.page);
      var url = urlFor(st);
      if (!window.history.pushState || (!window.fetch && !canRenderLocal(st))) {
        window.location.assign(url);
        return;
      }
      if (url !== location.pathname + location.search && url !== location.href) {
        if (opts.replace && window.history.replaceState) window.history.replaceState({ cx: 1 }, "", url);
        else window.history.pushState({ cx: 1 }, "", url);
      }
      if (canRenderLocal(st)) renderLocal(st, opts);
      else if (window.fetch && window.DOMParser) load(url, opts);
      else window.location.assign(url);
    }

    /* After an update: focus when the focused control went away, scroll for paging, announce the count. */
    function settle(opts, active) {
      if ((!active || active === document.body || !root.contains(active) || !visible(active)) && opts.focus) {
        var target = typeof opts.focus === "function" ? opts.focus() : opts.focus;
        if (target && visible(target)) target.focus({ preventScroll: true });
        else root.querySelector("[data-cx-count]").focus({ preventScroll: true });
      }
      if (opts.scrollToResults) {
        var top = root.querySelector(".fides-cx-results");
        var y = top ? top.getBoundingClientRect().top : 0;
        if (y < 0) window.scrollTo({ top: window.scrollY + y - 16, behavior: "instant" });
      }
      announce();
    }

    /* ---------- Results rendered in the browser (mirror of Fides_Wallet_Overview::render) ---------- */

    var cardsTpl = root.querySelector("[data-cx-cards]");
    var partsTpl = root.querySelector("[data-cx-parts]");

    function part(name) {
      return partsTpl && partsTpl.content ? partsTpl.content.querySelector('[data-cx-part="' + name + '"]') : null;
    }

    function esc(text) {
      return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    /* Only filters, sort, view and page change: search and linked ids stay as indexed by the server. */
    function canRenderLocal(st) {
      return !!(cardsTpl && cardsTpl.content && part("many") && index.items && index.pageSize)
        && typeof index.q === "string" && !index.ids && !st.ids && st.q === index.q;
    }

    function countOf(sel, skip, group, value) {
      return index.items.filter(function (values) {
        return matches(values, sel, skip) && (values[group] || []).indexOf(value) !== -1;
      }).length;
    }

    function pagination(st, page, pages) {
      if (pages < 2) return "";
      function link(target) {
        return esc(urlFor({ q: st.q, sel: st.sel, ids: "", sort: st.sort, view: st.view, page: target }));
      }
      var html = '<nav class="fides-cx-pagination" aria-label="' + esc(part("pages").textContent) + '"><ul>';
      if (page > 1) html += '<li><a class="fides-cx-pagination__edge" href="' + link(page - 1) + '" rel="prev">' + part("prev").innerHTML + "</a></li>";
      var numbers = [1, page - 1, page, page + 1, pages].filter(function (n, i, all) {
        return n >= 1 && n <= pages && all.indexOf(n) === i;
      }).sort(function (a, b) { return a - b; });
      var last = 0;
      numbers.forEach(function (n) {
        if (last && n > last + 1) html += '<li class="fides-cx-pagination__gap" aria-hidden="true">…</li>';
        html += n === page
          ? '<li><span class="fides-cx-pagination__page is-current" aria-current="page" data-no-translation>' + n + "</span></li>"
          : '<li><a class="fides-cx-pagination__page" href="' + link(n) + '" data-no-translation>' + n + "</a></li>";
        last = n;
      });
      if (page < pages) html += '<li><a class="fides-cx-pagination__edge" href="' + link(page + 1) + '" rel="next">' + part("next").innerHTML + "</a></li>";
      return html + "</ul></nav>";
    }

    function swap(name, html, hidden) {
      var el = root.querySelector('[data-cx-swap="' + name + '"]');
      if (!el) return;
      el.innerHTML = html;
      el.hidden = !!hidden;
    }

    function renderLocal(st, opts) {
      seq++;
      if (pending) pending.abort();
      pending = null;
      root.removeAttribute("aria-busy");
      var active = document.activeElement;
      var sel = st.sel;
      var activeCount = 0;
      Object.keys(sel).forEach(function (g) { activeCount += sel[g].length; });
      var defer = st.q === "" && activeCount === 0;
      var sort = st.sort;
      var rows = index.items.filter(function (values) { return matches(values, sel, ""); });
      rows.sort(function (a, b) {
        if (defer && sort === "explore") {
          var logo = (a._.logo ? 0 : 1) - (b._.logo ? 0 : 1);
          if (logo !== 0) return logo;
        }
        return a._.rank[sort] - b._.rank[sort];
      });
      var size = index.pageSize;
      var total = rows.length;
      var pages = Math.max(1, Math.ceil(total / size));
      var page = Math.min(st.page, pages);
      var shown = rows.slice((page - 1) * size, page * size);

      /* Results list, range and paging */
      var list = "";
      if (shown.length) {
        list += '<ul class="fides-cx-cards' + (st.view === "list" ? " fides-cx-cards--list" : "") + '" data-cx-results>';
        if (st.view === "list") {
          var head = part("head").cloneNode(true);
          head.removeAttribute("data-cx-part");
          list += head.outerHTML;
        }
        shown.forEach(function (values, pos) {
          var tpl = cardsTpl.content.querySelector('[data-cx-card="' + values._.id.replace(/"/g, "") + '"]');
          if (!tpl) return;
          var html = tpl.innerHTML;
          if (pos < 6) html = html.replace('loading="lazy"', 'loading="eager"');
          list += "<li>" + html + "</li>";
        });
        list += '</ul><div class="fides-cx-pager"><p class="fides-cx-range"><span>' + esc(part("showing").textContent) + '</span> <span data-no-translation>'
          + ((page - 1) * size + 1) + "–" + ((page - 1) * size + shown.length) + '</span> <span>' + esc(part("of").textContent) + '</span> <span data-no-translation>' + total + "</span></p>"
          + pagination(st, page, pages) + "</div>";
      } else {
        list += '<div class="fides-cx-state" role="status">' + part("empty").innerHTML;
        if (activeCount > 0 || st.q !== "") {
          var reset = { q: "", sel: {}, ids: "", sort: sort, view: st.view, page: 1 };
          Object.keys(sel).forEach(function (g) { reset.sel[g] = []; });
          list += '<p><a class="fides-cx-btn fides-cx-btn--outline" href="' + esc(urlFor(reset)) + '" data-cx-reset>' + esc(part("reset").textContent) + "</a></p>";
        }
        list += "</div>";
      }
      swap("list", list, false);

      /* Count and KPIs of the current results (same rules as Fides_Wallet_Design::metrics) */
      swap("count", '<span data-no-translation>' + total + '</span> <span>' + esc(part(total === 1 ? "one" : "many").textContent) + "</span>", false);
      var countries = {}, eudiCount = 0, addedCount = 0, updatedCount = 0;
      rows.forEach(function (values) {
        (values.country || []).forEach(function (c) { countries[c] = true; });
        if ((values.eudi || []).indexOf("national") !== -1) eudiCount++;
        if (values._ && values._.add) addedCount++;
        if (values._ && values._.upd) updatedCount++;
      });
      var kpiValues = { total: total, countries: Object.keys(countries).length, eudi: eudiCount, added: addedCount, updated: updatedCount };
      Array.prototype.forEach.call(root.querySelectorAll("[data-cx-kpi]"), function (el) {
        var key = el.getAttribute("data-cx-kpi");
        if (Object.prototype.hasOwnProperty.call(kpiValues, key)) el.textContent = String(kpiValues[key]);
      });
      Array.prototype.forEach.call(root.querySelectorAll("[data-cx-kpi-label]"), function (el) {
        var key = el.getAttribute("data-cx-kpi-label");
        if (!Object.prototype.hasOwnProperty.call(kpiValues, key)) return;
        el.textContent = kpiValues[key] === 1 ? (el.getAttribute("data-one") || el.textContent) : (el.getAttribute("data-many") || el.textContent);
      });

      /* Sidebar: option counts and visibility, group dots, badge, Clear */
      var badgeLabel = form.querySelector("[data-cx-active-badge] .fides-ds-visually-hidden");
      Array.prototype.forEach.call(form.querySelectorAll("[data-cx-group]"), function (groupEl) {
        var group = groupEl.getAttribute("data-cx-group");
        var any = false;
        Array.prototype.forEach.call(groupEl.querySelectorAll("input[data-cx-filter]"), function (box) {
          var n = countOf(sel, group, group, box.value);
          var label = box.closest(".fides-cx-option");
          var count = label.querySelector("[data-cx-option-count] span");
          if (count) count.textContent = String(n);
          label.hidden = n === 0 && !box.checked;
          if (!label.hidden) any = true;
        });
        groupEl.hidden = !any;
        var dot = groupEl.querySelector(".fides-cx-group__dot");
        if (dot) dot.hidden = !groupEl.querySelector("input[data-cx-filter]:checked");
      });
      var badge = form.querySelector("[data-cx-active-badge]");
      if (badge) {
        badge.hidden = activeCount === 0;
        badge.querySelector("span").textContent = String(activeCount);
      }
      var clear = form.querySelector("[data-cx-clear]");
      if (clear) {
        var cleared = { q: st.q, sel: {}, ids: "", sort: sort, view: st.view, page: 1 };
        Object.keys(sel).forEach(function (g) { cleared.sel[g] = []; });
        clear.hidden = activeCount === 0;
        clear.setAttribute("href", urlFor(cleared));
      }

      /* Chips */
      var chips = "";
      Object.keys(sel).forEach(function (group) {
        sel[group].forEach(function (value) {
          var box = form.querySelector('input[data-cx-filter="' + group + '"][value="' + value.replace(/"/g, "") + '"]');
          var label = box ? box.closest(".fides-cx-option").querySelector(".fides-cx-option__label").textContent : value;
          // Quick filters are not inside a fieldset; their chip shows the option label only, as the server renders it.
          var fieldset = box ? box.closest("fieldset") : null;
          var quick = !!(box && box.closest("[data-cx-quick]"));
          var legend = fieldset ? fieldset.querySelector("legend").textContent : group;
          var next = { q: st.q, sel: {}, ids: "", sort: sort, view: st.view, page: 1 };
          Object.keys(sel).forEach(function (g) {
            next.sel[g] = g === group ? sel[g].filter(function (v) { return v !== value; }) : sel[g];
          });
          chips += '<li><a class="fides-cx-chip" href="' + esc(urlFor(next)) + '" data-cx-chip="' + esc(group + ":" + value) + '"><span>'
            + (quick || group === "eudi" ? esc(label) : "<span>" + esc(legend) + "</span>: <span>" + esc(label) + "</span>")
            + '</span><span aria-hidden="true" class="fides-cx-chip__x">×</span><span class="fides-ds-visually-hidden">' + esc(part("remove").textContent) + "</span></a></li>";
        });
      });
      swap("chips", chips, chips === "");

      /* Phone bar and sort sheet */
      swap("mobile-active", activeCount > 0
        ? '<span aria-hidden="true">·</span> <span data-no-translation>' + activeCount + '</span><span class="fides-ds-visually-hidden">' + esc(badgeLabel ? badgeLabel.textContent : " active") + "</span>"
        : "", false);
      var sortOption = sortField && sortField.querySelector('option[value="' + sort + '"]');
      swap("mobile-sort", esc(sortOption ? sortOption.textContent : sort), false);
      var check = root.querySelector('[data-cx-swap="sheet"] svg');
      Array.prototype.forEach.call(root.querySelectorAll("[data-cx-sort-option]"), function (link) {
        var value = link.getAttribute("data-cx-sort-option");
        var current = value === sort;
        link.setAttribute("href", urlFor({ q: st.q, sel: sel, ids: "", sort: value, view: st.view, page: 1 }));
        link.classList.toggle("is-current", current);
        if (current) {
          link.setAttribute("aria-current", "true");
          if (check) link.appendChild(check);
        } else {
          link.removeAttribute("aria-current");
        }
      });
      logoFallbacks(root);
      settle(opts, active);
    }

    /* Brings the form in line with a URL; false when the URL needs the server (search, linked ids, unknown values). */
    function applyUrl(href) {
      var url = new URL(href, location.href);
      var params = url.searchParams;
      if (params.has("wallets") || (params.get("q") || "").trim() !== index.q) return null;
      var boxes = checkboxes();
      var known = {};
      boxes.forEach(function (box) { known[box.getAttribute("data-cx-filter") + ":" + box.value] = true; });
      var wanted = {};
      var ok = true;
      Object.keys(index.kinds || {}).forEach(function (group) {
        if (!params.has(group)) {
          wanted[group] = [];
          return;
        }
        wanted[group] = params.get(group).split(",").map(function (v) { return v.trim(); }).filter(function (v) { return v && v !== "none"; });
        wanted[group].forEach(function (v) { if (!known[group + ":" + v]) ok = false; });
      });
      var sort = params.get("sort") || "explore";
      if (!ok || !sortField || !sortField.querySelector('option[value="' + sort.replace(/"/g, "") + '"]')) return null;
      var page = parseInt(params.get("catalog_page") || "1", 10);
      var st = { q: index.q, sel: {}, ids: "", sort: sort, view: params.get("view") === "list" ? "list" : "grid", page: page > 0 ? page : 1 };
      boxes.forEach(function (box) {
        var group = box.getAttribute("data-cx-filter");
        st.sel[group] = st.sel[group] || [];
        if (wanted[group].indexOf(box.value) !== -1) st.sel[group].push(box.value);
      });
      /* Same address back (value order included), otherwise the server decides. */
      var canon = new URL(urlFor(st), location.href).searchParams.toString();
      if (canon !== new URLSearchParams(url.search.replace(/%2C/gi, ",")).toString()) return null;
      boxes.forEach(function (box) { box.checked = st.sel[box.getAttribute("data-cx-filter")].indexOf(box.value) !== -1; });
      sortField.value = sort;
      var view = form.querySelector("[data-cx-view-input]");
      if (view) {
        view.value = st.view;
        view.disabled = st.view !== "list";
      }
      Array.prototype.forEach.call(form.querySelectorAll("[data-cx-view]"), function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-cx-view") === st.view ? "true" : "false");
      });
      var search = form.querySelector("#fides-cx-search-input");
      if (search) search.value = st.q;
      return st;
    }

    function load(url, opts) {
      var mine = ++seq;
      if (pending) pending.abort();
      pending = "AbortController" in window ? new AbortController() : null;
      root.setAttribute("aria-busy", "true");
      fetch(url, { credentials: "same-origin", headers: { Accept: "text/html" }, signal: pending ? pending.signal : undefined })
        .then(function (response) {
          if (!response.ok) throw new Error("HTTP " + response.status);
          return response.text();
        })
        .then(function (html) {
          if (mine !== seq) return;
          var doc = new DOMParser().parseFromString(html, "text/html");
          if (!doc.querySelector("[data-cx-overview] [data-cx-swap=\"list\"]")) throw new Error("No overview in response");
          var active = document.activeElement;
          swapRegions(doc);
          syncControls(doc);
          root.removeAttribute("aria-busy");
          pending = null;
          settle(opts, active);
        })
        .catch(function (error) {
          if (mine !== seq || (error && error.name === "AbortError")) return;
          window.location.assign(url);
        });
    }

    window.addEventListener("popstate", function () {
      if (location.pathname !== basePath.replace(/^https?:\/\/[^/]+/, "")) return;
      var st = applyUrl(location.href);
      if (st && canRenderLocal(st)) renderLocal(st, {});
      else load(location.href, {});
    });

    function resetFilters(clearSearch) {
      checkboxes().forEach(function (box) {
        box.checked = false;
      });
      var ids = form.querySelector("[data-cx-ids]");
      if (ids) ids.remove();
      if (clearSearch) form.querySelector("#fides-cx-search-input").value = "";
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var submitter = event.submitter;
      if (submitter && submitter.hasAttribute("data-cx-apply")) {
        closePanel(false);
        update({ focus: openBtn });
      } else {
        update({});
      }
    });

    form.addEventListener("change", function (event) {
      var target = event.target;
      if (target.matches("input[data-cx-filter]")) {
        if (panelOpen) {
          updateDraft();
          return;
        }
        if (WIDE.matches) update({});
      } else if (target.matches("[data-cx-sort]")) {
        rememberSort(target.value);
        update({});
      }
    });

    /* No sort in the URL: use the sort this browser last chose, as the listing on main does. */
    if (sortParam === null && sortField) {
      var stored = savedSort();
      if (stored && stored !== sortField.value) {
        sortField.value = stored;
        update({ replace: true });
      }
    }

    Array.prototype.forEach.call(form.querySelectorAll("[data-cx-view]"), function (button) {
      button.addEventListener("click", function () {
        var input = form.querySelector("[data-cx-view-input]");
        input.disabled = button.getAttribute("data-cx-view") !== "list";
        input.value = button.getAttribute("data-cx-view");
        Array.prototype.forEach.call(form.querySelectorAll("[data-cx-view]"), function (b) {
          b.setAttribute("aria-pressed", b === button ? "true" : "false");
        });
        update({ page: new URLSearchParams(location.search).get("catalog_page") });
      });
    });

    /* Chips, Clear, paging and the sort sheet change the form state too, so they never use a stale link. */
    root.addEventListener("click", function (event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var el = event.target.closest && event.target.closest("[data-cx-chip], [data-cx-clear], [data-cx-reset], .fides-cx-pagination a, [data-cx-sort-option]");
      if (!el || !root.contains(el)) return;
      event.preventDefault();
      if (el.hasAttribute("data-cx-chip")) {
        var key = el.getAttribute("data-cx-chip");
        var items = Array.prototype.slice.call(root.querySelectorAll("[data-cx-chip]"));
        var pos = items.indexOf(el);
        var box = null;
        if (key === "wallets") {
          var ids = form.querySelector("[data-cx-ids]");
          if (ids) ids.remove();
        } else {
          var split = key.indexOf(":");
          box = form.querySelector('input[data-cx-filter="' + key.slice(0, split) + '"][value="' + key.slice(split + 1).replace(/"/g, "") + '"]');
          if (box) box.checked = false;
        }
        update({
          focus: function () {
            var left = root.querySelectorAll("[data-cx-chip]");
            if (left.length) return left[Math.min(pos, left.length - 1)];
            return box && visible(box) ? box : null;
          }
        });
      } else if (el.hasAttribute("data-cx-clear") || el.hasAttribute("data-cx-reset")) {
        resetFilters(el.hasAttribute("data-cx-reset"));
        update({ page: "1", focus: function () { return form.querySelector("input[data-cx-filter]"); } });
      } else if (el.hasAttribute("data-cx-sort-option")) {
        var chosen = el.getAttribute("data-cx-sort-option");
        form.querySelector("[data-cx-sort]").value = chosen;
        rememberSort(chosen);
        closeSheet();
        update({ focus: sortBtn });
      } else {
        var page = new URL(el.href, location.href).searchParams.get("catalog_page") || "1";
        var rel = el.getAttribute("rel");
        update({ page: page, scrollToResults: true, focus: function () { return (rel && root.querySelector('.fides-cx-pagination a[rel="' + rel + '"]')) || root.querySelector(".fides-cx-pagination a") || root.querySelector(".fides-cx-card__link"); } });
      }
    });

    /* Phone filter panel */
    function openPanel() {
      snapshot = checkboxes().map(function (box) { return box.checked; });
      panelOpen = true;
      panel.classList.add("is-open");
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-modal", "true");
      openBtn.setAttribute("aria-expanded", "true");
      document.documentElement.classList.add("fides-ds-scroll-locked");
      updateDraft();
      var close = panel.querySelector("[data-cx-close]");
      if (close) close.focus();
    }

    function closePanel(restore) {
      if (!panelOpen) return;
      if (restore && snapshot) {
        checkboxes().forEach(function (box, i) { box.checked = snapshot[i]; });
        updateDraft();
      }
      panelOpen = false;
      panel.classList.remove("is-open");
      panel.removeAttribute("role");
      panel.removeAttribute("aria-modal");
      openBtn.setAttribute("aria-expanded", "false");
      document.documentElement.classList.remove("fides-ds-scroll-locked");
      openBtn.focus();
    }

    if (openBtn && panel) {
      openBtn.addEventListener("click", openPanel);
      panel.querySelector("[data-cx-close]").addEventListener("click", function () { closePanel(true); });
      var clearDraft = panel.querySelector("[data-cx-clear-draft]");
      if (clearDraft) {
        clearDraft.addEventListener("click", function () {
          checkboxes().forEach(function (box) {
            box.checked = false;
          });
          updateDraft();
        });
      }
      panel.addEventListener("keydown", function (event) {
        if (!panelOpen) return;
        if (event.key === "Escape") {
          event.preventDefault();
          closePanel(true);
        } else {
          trapFocus(panel, event);
        }
      });
      WIDE.addEventListener("change", function () {
        if (WIDE.matches) closePanel(true);
      });
    }

    /* Sort sheet */
    var sheet = root.querySelector("[data-cx-sort-sheet]");
    var sortBtn = root.querySelector("[data-cx-sort-open]");
    function closeSheet() {
      if (!sheet || sheet.hidden) return;
      sheet.hidden = true;
      sortBtn.setAttribute("aria-expanded", "false");
      document.documentElement.classList.remove("fides-ds-scroll-locked");
      sortBtn.focus();
    }
    if (sheet && sortBtn) {
      sortBtn.addEventListener("click", function () {
        sheet.hidden = false;
        sortBtn.setAttribute("aria-expanded", "true");
        document.documentElement.classList.add("fides-ds-scroll-locked");
        var current = sheet.querySelector('[aria-current="true"]') || sheet.querySelector("a");
        if (current) current.focus();
      });
      sheet.querySelector("[data-cx-sort-close]").addEventListener("click", closeSheet);
      sheet.addEventListener("click", function (event) {
        if (event.target === sheet) closeSheet();
      });
      sheet.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
          event.preventDefault();
          closeSheet();
        } else {
          trapFocus(sheet, event);
        }
      });
    }

    /* Back from a record returns to this exact overview state */
    root.addEventListener("click", function (event) {
      var link = event.target.closest && event.target.closest(".fides-cx-card__link");
      var card = link && link.closest("[data-wallet-id]");
      if (card && window.FidesDS && window.FidesDS.rememberReturn) {
        window.FidesDS.rememberReturn("wallet", card.getAttribute("data-wallet-id"), window.location.href, event.detail === 0);
      }
    });
  }

  onReady(function () {
    Array.prototype.forEach.call(document.querySelectorAll(".fides-cx[data-cx-overview]"), initOverview);
  });
})();
