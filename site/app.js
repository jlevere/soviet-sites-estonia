import { $, escapeHtml, icon, loadData, LOCATE_ZOOM, MAX_ZOOM, save } from "./common.js";
import {
  activeFilterCount,
  currentFilters,
  DEFAULT_ERA,
  indexText,
  matches,
  setFilterOptions,
} from "./filters.js";
import { setupCitations } from "./citations.js";
import { setupGallery, setupIllustrations } from "./gallery.js";
import { closeLayerPanel, createMap, setupLayers } from "./layers.js";
import { siteMarkers } from "./markers.js";
import { setPositionTarget, setupPosition } from "./position.js";
import {
  coverPhoto,
  prepareGallery,
  displayName,
  labelValue,
  LANGUAGE_KEY,
  periods,
  recordBody,
  selectedLanguage,
} from "./record.js";
import { setupRegister } from "./register.js";

const title = document.title;
const map = createMap();
const detail = $("#detail");
const mobile = matchMedia("(max-width: 800px)");
const { drawMarkers, highlight } = siteMarkers(map, showDetail);
const overview = [
  [57.5, 21.6],
  [59.85, 28.3],
];
let sites = [];
let visible = [];
let selected = null;
let previousView;
let fitted = false;
map.on("movestart", () => {
  fitted = false;
});
map.on("resize", ({ oldSize, newSize }) => {
  // Opening a bottom sheet changes height. Keep the inspected location and scale.
  if (oldSize.x === newSize.x) return;
  if (fitted && !selected && !$("#inventory-panel").classList.contains("filters-open")) fitSites();
});

function fitSites() {
  const points = visible.filter((s) => s.lat !== null).map((s) => [s.lat, s.lon]);
  if (points.length === 1) {
    map.setView(points[0], LOCATE_ZOOM, { animate: false });
    fitted = true;
    return;
  }
  map.fitBounds(points.length ? points : overview, {
    paddingTopLeft: [20, 48],
    paddingBottomRight: [20, mobile.matches ? 104 : 48],
    maxZoom: LOCATE_ZOOM,
    animate: false,
  });
  fitted = true;
}

function addFitControl() {
  const control = L.control({ position: "topleft" });
  control.onAdd = () => {
    const button = L.DomUtil.create("button", "fit-sites");
    button.innerHTML = icon("fit") + "Fit sites";
    button.title = "Fit all matching sites on the map";
    L.DomEvent.disableClickPropagation(button);
    button.onclick = () => {
      closeLayerPanel();
      if (selected) closeDetail(false, false);
      fitSites();
    };
    return button;
  };
  control.addTo(map);
}

// Limit full-size survey downloads to covers in the visible list.
const covers = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || !target.isConnected) continue;
      covers.unobserve(target);
      target.src = target.dataset.src;
    }
  },
  { root: $(".inventory-list") },
);

function rowFor(site) {
  const row = $("#site-template").content.firstElementChild.cloneNode(true);
  row.querySelector(".site-name").textContent = displayName(site);
  const meta = row.querySelector(".site-meta");
  const place = site.county ? site.county + " County" : site.municipality;
  row.querySelector(".site-number").textContent = site.id.replace(/^koond-/, "");
  meta.textContent = [
    place,
    !$("#era").value && periods[site.era],
    site.photos.length && `${site.photos.length} image${site.photos.length === 1 ? "" : "s"}`,
    site.lat === null && "No coordinates",
  ]
    .filter(Boolean)
    .join(" · ");
  const cover = $("#sort").value === "photos" && coverPhoto(site);
  if (cover) {
    const frame = row.querySelector(".thumbnail");
    frame.hidden = false;
    const img = new Image();
    img.alt = "";
    img.dataset.src = cover.asset_url;
    img.decoding = "async";
    img.onerror = () => {
      frame.hidden = true;
    };
    frame.append(img);
    covers.observe(img);
  }
  const button = row.querySelector("button");
  button.dataset.siteId = site.id;
  if (selected === site) button.setAttribute("aria-current", "true");
  button.onmouseenter = button.onfocus = () => highlight(site);
  button.onmouseleave = button.onblur = () => highlight(null);
  button.onclick = () => showDetail(site);
  return row;
}

function renderList() {
  const byName = (a, b) => displayName(a).localeCompare(displayName(b), "et");
  const order = {
    name: byName,
    photos: (a, b) => b.photos.length - a.photos.length || byName(a, b),
    county: (a, b) => a.county.localeCompare(b.county, "et") || byName(a, b),
  }[$("#sort").value];
  const sorted = order ? [...visible].sort(order) : visible;
  const holder = $("#results");
  highlight(null);
  covers.disconnect();
  holder.replaceChildren(...sorted.map(rowFor));
  if (!visible.length) {
    holder.innerHTML = `<div class="empty-results">No matching sites.
      <button class="clear-filters" type="button">Reset filters</button></div>`;
    holder.querySelector("button").onclick = () => {
      clearFilters();
      (mobile.matches ? $("#filters-toggle") : $("#search")).focus();
    };
  }
}

function render() {
  const f = currentFilters();
  visible = sites.filter((s) => matches(s, f));
  const period = f.era ? `${periods[f.era]} ` : "";
  $("#count").textContent = `${visible.length} ${period}site${visible.length === 1 ? "" : "s"}`;
  $("#period-toggle").hidden = false;
  $("#period-toggle").textContent = f.era ? "Show all periods" : "Soviet only";
  const mapped = visible.filter((site) => site.lat !== null).length;
  $("#mapped-count").hidden = mapped === visible.length;
  $("#mapped-count").textContent = `${mapped} on map`;
  $("#mobile-result-count").textContent = visible.length;
  const count = activeFilterCount(f);
  const advanced = count - Number(!!f.term);
  $("#advanced-count").textContent = advanced || "";
  $("#show-filtered").disabled = !visible.length;
  $("#show-filtered").textContent = !visible.length
    ? "No matching sites"
    : visible.length === 1
      ? "Show 1 site"
      : `Show ${visible.length} sites`;
  $("#mobile-filter-count").textContent = count;
  $("#mobile-filter-count").hidden = $("#clear-filters").hidden = count === 0;
  $(".fit-sites").disabled = !mapped;
  drawMarkers(visible, selected);
  renderList();
}

function syncMobileFocus() {
  const inventory = $("#inventory-panel");
  inventory.inert = mobile.matches && !!selected;
  $(".map-column").inert =
    mobile.matches &&
    (inventory.classList.contains("filters-open") ||
      (!!selected && !detail.classList.contains("collapsed")));
}

function collapse(collapsed) {
  detail.classList.toggle("collapsed", collapsed);
  syncMobileFocus();
  const button = $(".drawer-collapse");
  if (collapsed) button.focus({ preventScroll: true });
  button.title = collapsed ? "Expand" : "Collapse";
  button.setAttribute("aria-label", button.title);
  button.setAttribute("aria-expanded", String(!collapsed));
}

function closeDetail(restore = true, focus = true) {
  const current = $("#results [aria-current]");
  current?.removeAttribute("aria-current");
  selected = null;
  if (mobile.matches && restore && previousView?.listOpen) setMobilePanel("results");
  setPositionTarget(null);
  detail.classList.remove("collapsed", "open");
  detail.replaceChildren();
  syncMobileFocus();
  if (location.hash.startsWith("#site="))
    history.replaceState(null, "", location.pathname + location.search);
  document.title = title;
  if (restore && previousView) {
    if (previousView.fitted) fitSites();
    else map.setView(previousView.center, previousView.zoom, { animate: false });
  }
  drawMarkers(visible, null);
  if (focus) {
    const target = current?.getClientRects().length
      ? current
      : mobile.matches
        ? $("#results-toggle")
        : $("#search");
    target.focus({ preventScroll: true });
  }
}

function renderDetail() {
  const name = escapeHtml(displayName(selected));
  detail.innerHTML = `<div class="detail-bar">
    <button class="drawer-close" aria-label="Close record">${icon("arrow")} Back</button>
    <button id="copy-link" title="Copy link">${icon("link")} Copy link</button>
    <button class="drawer-collapse" aria-controls="detail-body"><span class="detail-bar-title">${name}</span>${icon("arrow")}</button>
    </div><div class="detail-body" id="detail-body">${recordBody(selected)}</div>`;
  $(".drawer-collapse").onclick = () => collapse(!detail.classList.contains("collapsed"));
  $(".drawer-close").onclick = () => closeDetail();
  $("#copy-link").onclick = async (event) => {
    const button = event.currentTarget;
    try {
      await navigator.clipboard.writeText(location.href);
      button.textContent = "Copied";
    } catch {
      window.prompt("Copy this site link", location.href);
    }
  };
  setPositionTarget(selected);
  document.title = displayName(selected) + " — " + title;
}

function showDetail(site, writeHistory = true) {
  if (!selected) {
    previousView = {
      fitted,
      center: map.getCenter(),
      zoom: map.getZoom(),
      listOpen: $("#inventory-panel").classList.contains("results-open"),
    };
  }
  selected = site;
  $("#results [aria-current]")?.removeAttribute("aria-current");
  $(`#results [data-site-id="${CSS.escape(site.id)}"]`)?.setAttribute("aria-current", "true");
  setFilterOptions(false);
  setMobilePanel(null);
  if (writeHistory && location.hash !== "#site=" + site.id) {
    history.pushState(null, "", "#site=" + encodeURIComponent(site.id));
  }
  renderDetail();
  detail.classList.add("open");
  collapse(false);
  if (site.lat !== null) {
    const zoom = site.coordinate_confidence === "exact" ? MAX_ZOOM : LOCATE_ZOOM;
    map.setView([site.lat, site.lon], zoom, { animate: false });
  }
  drawMarkers(visible, selected);
  $("#detail h2").focus({ preventScroll: true });
}

// The article scrolls inside a fixed panel, independently of the window.
// Store the position on this visit so a new #about link still starts at the top.
function rememberArticle() {
  if (location.hash !== "#about") return;
  history.replaceState({ ...history.state, aboutScroll: $("#about").scrollTop }, "");
}

function restoreArticle() {
  const article = $("#about");
  const top = history.state?.aboutScroll ?? 0;
  if (!top) {
    article.scrollTop = 0;
    $("#about-title").focus({ preventScroll: true });
    return;
  }

  // Let the fonts settle before scrolling, unless the reader already moved on.
  const initial = article.scrollTop;
  document.fonts.ready.then(() => {
    if (!article.hidden && article.scrollTop === initial) article.scrollTop = top;
  });
}

function readLocation() {
  for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
  closeLayerPanel();
  const about = location.hash === "#about";
  const returning = !$("#about").hidden && !about;
  $("#about").hidden = !about;
  $("#atlas").inert = about;
  for (const link of document.querySelectorAll("nav a")) link.removeAttribute("aria-current");
  $(about ? "#about-link" : "#map-link").setAttribute("aria-current", "page");
  if (about) {
    const back = selected ? "#site=" + encodeURIComponent(selected.id) : "#map";
    $("#map-link").hash = $(".return-map").hash = back;
    document.title = "About — " + title;
    restoreArticle();
    return;
  }
  $("#map-link").hash = "#map";
  document.title = selected ? displayName(selected) + " — " + title : title;
  if (returning) $("#map-link").focus({ preventScroll: true });
  const params = new URLSearchParams(location.hash.slice(1));
  const site = sites.find((s) => s.id === params.get("site")) ?? null;
  if (site === selected) return;
  if (site) {
    if (!visible.includes(site)) {
      // A link from the register or About can point outside the current period.
      $("#filters").reset();
      if (site.era !== DEFAULT_ERA) $("#era").value = "";
      render();
    }
    showDetail(site, false);
  } else if (selected) closeDetail();
}

function populateSelect(id, options, initial) {
  const select = $("#" + id);
  const current = initial ?? select.value;
  select.options.length = 1;
  for (const [value, text] of options) select.add(new Option(text, value, value === initial));
  select.value = current;
}

function setLanguage(language) {
  $("#language").value = language;
  const conditions = new Map(
    sites
      .filter((s) => s.condition)
      .map((s) => [s.condition, labelValue(s.condition, s.glossary.condition?.english)]),
  );
  populateSelect(
    "condition",
    [...conditions].sort((a, b) => a[1].localeCompare(b[1])),
  );
  render();
  if (!selected) return;
  const body = $("#detail-body");
  const scrollTop = body.scrollTop;
  const open = [...body.querySelectorAll("details")].map((section) => section.open);
  renderDetail();
  $("#detail-body")
    .querySelectorAll("details")
    .forEach((section, i) => {
      section.open = open[i];
    });
  $("#detail-body").scrollTop = scrollTop;
  collapse(detail.classList.contains("collapsed"));
}

function setMobilePanel(panel) {
  const inventory = $("#inventory-panel");
  for (const name of ["results", "filters"]) {
    inventory.classList.toggle(name + "-open", panel === name);
    $("#" + name + "-toggle").setAttribute("aria-expanded", String(panel === name));
  }
  $("#results-toggle span").textContent = panel === "results" ? "Full map" : "Sites";
  $("#mobile-result-count").hidden = panel === "results";
  $("#filters-toggle span").textContent = panel === "filters" ? "Close" : "Search & filter";
  if (mobile.matches) setFilterOptions(panel === "filters");
  if (panel === "filters") $("#filters").scrollTop = 0;
  closeLayerPanel();
  syncMobileFocus();
  map.invalidateSize({ animate: false });
}

function applyFilters() {
  if (selected) closeDetail(true, false);
  fitted = false;
  $(".inventory-list").scrollTop = 0;
  render();
}

function clearFilters() {
  $("#filters").reset();
  applyFilters();
}

function bindControls() {
  const panel = $("#inventory-panel");
  let beforeFilters;
  $("#results-toggle").onclick = () =>
    setMobilePanel(panel.classList.contains("results-open") ? null : "results");
  $("#filters-toggle").onclick = () => {
    if (panel.classList.contains("filters-open")) {
      setMobilePanel(beforeFilters);
      return;
    }
    beforeFilters = panel.classList.contains("results-open") ? "results" : null;
    setMobilePanel("filters");
  };
  $("#language").onchange = (event) => {
    save(LANGUAGE_KEY, event.target.value);
    setLanguage(event.target.value);
  };
  $("#sort").onchange = () => {
    $(".inventory-list").scrollTop = 0;
    renderList();
  };
  $("#clear-filters").onclick = clearFilters;
  $("#period-toggle").onclick = () => {
    const era = $("#era");
    era.value = era.value ? "" : DEFAULT_ERA;
    applyFilters();
  };
  $("#filters").onsubmit = (event) => {
    event.preventDefault();
    if (!visible.length) return;
    if (mobile.matches) {
      setMobilePanel("results");
      $("#results-toggle").focus();
    } else {
      setFilterOptions(false);
      $("#advanced-toggle").focus();
    }
    if (visible.some((site) => site.lat !== null)) fitSites();
  };
  $("#filters").oninput = applyFilters;
  $(".map-column").addEventListener("pointerdown", () => {
    if (!mobile.matches) setFilterOptions(false);
  });
  $("#filters").onkeydown = (event) => {
    if (event.target.id === "search" && event.key === "Enter") {
      event.preventDefault();
      if (visible.length === 1) showDetail(visible[0]);
      else $("#filters").requestSubmit();
    }
  };
  $("#advanced-toggle").onclick = () => {
    const open = $("#filter-options").hidden;
    if (open) {
      closeLayerPanel();
      if (selected) closeDetail(true, false);
    }
    setFilterOptions(open);
  };
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || $("dialog[open]") || !$("#about").hidden) return;
    if (event.target === $("#search") && event.target.value) return;
    if ($("#layer-panel").matches(":popover-open")) {
      event.preventDefault();
      closeLayerPanel();
      $(".layer-control-button").focus();
    } else if (mobile.matches && $("#inventory-panel").classList.contains("filters-open")) {
      setMobilePanel(beforeFilters);
      $("#filters-toggle").focus();
    } else if (!$("#filter-options").hidden) {
      setFilterOptions(false);
      $("#advanced-toggle").focus();
    } else if (selected && !detail.classList.contains("collapsed")) collapse(true);
    else if (selected) closeDetail();
    else setMobilePanel(null);
  });
  mobile.addEventListener("change", () => {
    const results = mobile.matches && !selected && innerHeight > 620 ? "results" : null;
    beforeFilters = results;
    setMobilePanel(mobile.matches && !$("#filter-options").hidden ? "filters" : results);
  });
  setupGallery(() => selected);
}

async function setup() {
  window.addEventListener("hashchange", readLocation);
  window.addEventListener("pagehide", rememberArticle);
  document.addEventListener("click", (event) => {
    if (!event.defaultPrevented && event.target.closest("#about a[href], #map-link")) {
      rememberArticle();
    }
  });
  setupIllustrations($("#about"));
  setupCitations($("#about"));
  for (const button of document.querySelectorAll(".citation button[aria-controls]")) {
    const source = document.getElementById(button.getAttribute("aria-controls"));
    button.addEventListener("click", () => {
      source.showModal();
      source.scrollTop = 0;
    });
  }
  for (const divider of document.querySelectorAll("#about .comparison input")) {
    const updateSplit = () => divider.parentElement.style.setProperty("--split", divider.value + "%");
    divider.addEventListener("input", updateSplit);
    updateSplit();
  }
  if (location.hash === "#about") readLocation();
  if (mobile.matches && innerHeight > 620) setMobilePanel("results");
  fitSites();
  addFitControl();
  setupPosition(map);
  setupLayers().catch(() => {
    $("#map-status").hidden = false;
    $("#map-status").textContent = "Map layers unavailable.";
  });

  new ResizeObserver(() => map.invalidateSize()).observe($("#map"));
  sites = await loadData("sites");
  for (const site of sites) {
    prepareGallery(site);
    site.search = indexText(site);
  }
  const counties = [...new Set(sites.map((s) => s.county).filter(Boolean))].sort();
  populateSelect("era", Object.entries(periods), DEFAULT_ERA);
  populateSelect(
    "county",
    counties.map((county) => [county, county]),
  );
  bindControls();
  setupRegister(sites);
  setLanguage(selectedLanguage());
  if (location.hash !== "#about") readLocation();
}

setup().catch((error) => {
  $("#count").textContent = "Could not load the site inventory.";
  $("#inventory-status").textContent = "Site inventory unavailable. Reload the page to try again.";
  $("#inventory-status").hidden = false;
  console.error(error);
});
