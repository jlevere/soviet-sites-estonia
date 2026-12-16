import { $, icon, loadData, MAX_ZOOM, preference, save } from "./common.js";
import { radarLayer } from "./radar.js";
import { setFilterOptions } from "./filters.js";

const STORAGE_KEY = "estonia.layers";
let map;
let stack;
const layers = new Map();
const initial = new Map();

function loadLayerPrefs() {
  try {
    return JSON.parse(preference(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function saveLayerPrefs() {
  const state = {};
  for (const spec of stack) {
    state[spec.id] = { on: spec.on, opacity: spec.opacity };
  }
  save(STORAGE_KEY, JSON.stringify(state));
}

function makeLayer(spec) {
  if (spec.kind === "radar") return radarLayer(map, spec);
  if (spec.kind === "tms") {
    return L.tileLayer(
      `https://tiles.maaamet.ee/tm/tms/1.0.0/${spec.name}/{z}/{x}/{y}.${spec.ext}`,
      {
        tms: true,
        className: `raster-${spec.id}`,
        minZoom: 0,
        maxZoom: 13,
        zIndex: spec.z,
        opacity: spec.opacity,
        attribution: "Maa- ja Ruumiamet",
      },
    );
  }
  return L.tileLayer.wms("https://kaart.maaamet.ee/wms/ajalooline", {
    layers: `nltopo_${spec.series}_10T`,
    format: "image/png",
    transparent: true,
    crossOrigin: "anonymous",
    version: "1.1.1",
    zIndex: spec.z,
    opacity: spec.opacity,
    minZoom: spec.minZoom ?? 0,
    attribution: "Soviet topographic sheets: Maa- ja Ruumiamet",
  });
}

function layerPanel() {
  const control = L.control({ position: "topright" });
  control.onAdd = () => {
    const root = L.DomUtil.create("div", "layer-control");
    L.DomEvent.disableClickPropagation(root);
    L.DomEvent.disableScrollPropagation(root);
    const button = L.DomUtil.create("button", "layer-control-button", root);
    button.type = "button";
    button.innerHTML = icon("layers") + "Layers";
    button.setAttribute("aria-controls", "layer-panel");
    button.setAttribute("aria-expanded", "false");

    // Keep the panel outside Leaflet so native sliders own their keyboard and touch events.
    const panel = $("#layer-panel");
    button.popoverTargetElement = panel;
    panel.addEventListener("beforetoggle", (event) => {
      const open = event.newState === "open";
      if (open) setFilterOptions(false);
      button.setAttribute("aria-expanded", String(open));
    });
    panel.querySelector(".layer-panel-close").onclick = () => {
      closeLayerPanel();
      button.focus({ preventScroll: true });
    };
    $("#zones").onchange = toggleZones;
    $("#pins").onchange = updatePins;
    $("#reset-map").onclick = resetLayers;

    // The topmost image comes first, as in the map itself.
    for (const spec of [...stack].reverse()) {
      const row = L.DomUtil.create("div", "layer-row", $("#imagery"));
      row.dataset.layerRow = spec.id;
      if (spec.id === "relief")
        row.before(Object.assign(document.createElement("h3"), { textContent: "Modern imagery" }));
      row.innerHTML = `
        <label class="layer-toggle">
          <input type="checkbox" data-layer="${spec.id}">${spec.label}
        </label>
        <span class="layer-hint"></span>
        <label class="opacity-control">
          <input class="layer-opacity" type="range" min="1" max="100" data-opacity="${spec.id}"
                 aria-label="${spec.label} opacity">
          <span></span>
        </label>`;
      if (spec.kind === "radar") row.append($("#sar-credit"));
      if (spec.minZoom) {
        const zoom = L.DomUtil.create("button", "layer-zoom", row);
        zoom.textContent = "Zoom in";
        zoom.setAttribute("aria-label", `Zoom in to show ${spec.label}`);
        zoom.onclick = () => {
          setEnabled(spec, true);
          map.setZoom(spec.minZoom, { animate: false });
          row.querySelector("input").focus({ preventScroll: true });
        };
      }
      row.querySelector("[data-layer]").onchange = (event) =>
        setEnabled(spec, event.target.checked);
      row.querySelector("input[type=range]").oninput = (event) => {
        spec.opacity = Number(event.target.value) / 100;
        layers.get(spec.id).setOpacity(spec.opacity);
        updateLayerAvailability();
        saveLayerPrefs();
      };
    }
    return root;
  };
  return control;
}

function setEnabled(spec, enabled) {
  if (spec.series && enabled) {
    for (const other of stack) {
      if (other.series && other !== spec && other.on) {
        other.on = false;
        layers.get(other.id).remove();
      }
    }
  }
  spec.on = enabled;
  const layer = layers.get(spec.id);
  if (enabled) layer.addTo(map);
  else layer.remove();
  updateLayerAvailability();
  saveLayerPrefs();
}

function updatePins() {
  map.closePopup();
  map.getContainer().classList.toggle("hide-pins", !$("#pins").checked);
}

function resetLayers() {
  for (const spec of stack) {
    const defaults = initial.get(spec.id);
    const layer = layers.get(spec.id);
    spec.opacity = defaults.opacity;
    spec.on = defaults.on;
    layer.setOpacity(spec.opacity);
    if (spec.on) layer.addTo(map);
    else layer.remove();
  }
  $("#pins").checked = true;
  updatePins();
  $("#zones").checked = false;
  $(".zone-help").hidden = true;
  boundaries?.remove();
  $(".zone-status").hidden = true;
  updateLayerAvailability();
  saveLayerPrefs();
}

export function closeLayerPanel() {
  $("#layer-panel").hidePopover();
}

export function createMap() {
  const crs3301 = new L.Proj.CRS(
    "EPSG:3301",
    "+proj=lcc +lat_0=57.5175539305556 +lon_0=24 +lat_1=59.3333333333333 " +
      "+lat_2=58 +x_0=500000 +y_0=6375000 +ellps=GRS80 +units=m +no_defs",
    {
      origin: [40500, 5993000],
      resolutions: [
        4000, 2000, 1000, 500, 250, 125, 62.5, 31.25, 15.625, 7.8125, 3.90625, 1.953125, 0.9765625,
        0.48828125,
      ],
      // Without bounds Leaflet cannot work out the grid height and its TMS y-flip
      // emits negative tile rows, so every tile 404s.
      bounds: L.bounds([40500, 5993000], [40500 + 4000 * 256, 5993000 + 4000 * 256]),
    },
  );
  map = L.map("map", {
    crs: crs3301,
    minZoom: 1,
    maxZoom: MAX_ZOOM,
    zoomSnap: 0.25,
    zoomControl: false,
  });
  map.attributionControl.setPrefix(false);
  L.control.scale({ imperial: false }).addTo(map);
  L.control.zoom({ position: "bottomright" }).addTo(map);

  return map;
}

export async function setupLayers() {
  stack = await loadData("layers");

  const saved = loadLayerPrefs();
  let activeSeries;
  for (const spec of stack) {
    initial.set(spec.id, { on: spec.on, opacity: spec.opacity });
    if (typeof saved[spec.id]?.on === "boolean" && Number.isFinite(saved[spec.id].opacity)) {
      spec.on = Boolean(saved[spec.id].on);
      spec.opacity = Math.min(1, Math.max(0.01, saved[spec.id].opacity));
    }
    if (spec.series && spec.on) {
      if (activeSeries) spec.on = false;
      else activeSeries = spec;
    }
    const layer = makeLayer(spec);
    if (spec.series) trackSheet(spec, layer);
    // Report actual tile failures, including a fully unavailable basemap.
    layer.on("loading", () => {
      spec.failed = 0;
      spec.loaded = 0;
    });
    layer.on("tileload", () => {
      spec.loaded++;
    });
    layer.on("tileerror", () => {
      spec.failed++;
    });
    layer.on("load", updateLayerAvailability);
    layers.set(spec.id, layer);
    if (spec.on) layer.addTo(map);
  }
  layerPanel().addTo(map);
  if (!stack.some((s) => s.on && !s.minZoom))
    setEnabled(
      stack.find((s) => s.id === "ortho"),
      true,
    );
  map.on("zoomend moveend", updateLayerAvailability);
  updateLayerAvailability();
}

// The WMS returns HTTP 200 even for empty sheets. Inspect only the tile
// underneath the map centre, including after pans over already cached tiles.
function trackSheet(spec, layer) {
  const tiles = new Map();
  const key = ({ x, y, z }) => `${z}/${x}/${y}`;
  layer.on("tileload", ({ coords, tile }) => tiles.set(key(coords), tile));
  layer.on("tileerror", ({ coords }) => tiles.set(key(coords), null));
  layer.on("tileunload", ({ coords }) => tiles.delete(key(coords)));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 16;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  spec.sheetStatus = () => {
    const z = Math.round(map.getZoom());
    const point = map.project(map.getCenter(), z);
    const origin = point.divideBy(256).floor();
    const tile = tiles.get(key({ x: origin.x, y: origin.y, z }));
    if (tile === null) return "Map request failed";
    if (!tile) return layer.isLoading() ? "Loading…" : "No sheet here";
    if (!ctx) return "";
    const offset = point.subtract(origin.multiplyBy(256));
    // Ignore the service's credit line along the bottom of otherwise clear PNGs.
    const x = Math.min(240, Math.max(0, Math.floor(offset.x) - 8));
    const y = Math.min(220, Math.max(0, Math.floor(offset.y) - 8));
    ctx.clearRect(0, 0, 16, 16);
    ctx.drawImage(tile, x, y, 16, 16, 0, 0, 16, 16);
    const pixels = ctx.getImageData(0, 0, 16, 16).data;
    return pixels.some((value, i) => i % 4 === 3 && value > 0) ? "" : "No sheet here";
  };
}

function updateLayerAvailability() {
  const zoom = map.getZoom();
  let opaque = false;
  let sheetNotice = "";
  for (const spec of [...stack].reverse()) {
    const row = $(`.layer-row[data-layer-row="${spec.id}"]`);
    if (!row) continue;
    const usable = Math.round(zoom) >= (spec.minZoom ?? 0);
    const hint = row.querySelector(".layer-hint");
    const opacity = row.querySelector(".opacity-control");
    const toggle = row.querySelector("[data-layer]");
    const scaleButton = row.querySelector(".layer-zoom");
    toggle.checked = spec.on;
    toggle.disabled = !usable && !spec.on;
    if (scaleButton) scaleButton.hidden = usable;
    opacity.hidden = !spec.on || !usable;
    const percent = Math.round(spec.opacity * 100);
    opacity.querySelector("input").value = percent;
    opacity.querySelector("span").textContent = percent + "%";
    const visible = spec.on && usable;
    hint.textContent = visible && spec.failed ? "Tile error" : visible && opaque ? "Covered" : "";
    if (spec.minZoom && spec.on) {
      const message = usable ? spec.sheetStatus?.() : "Paused";
      if (message) {
        hint.textContent = message;
        sheetNotice =
          message === "No sheet here"
            ? `No ${spec.label} sheet at the map centre. Move the map or switch series.`
            : message === "Paused"
              ? `${spec.label} paused. Zoom in to see local detail.`
              : `${spec.label} · ${message}`;
      }
    }
    hint.hidden = !hint.textContent;
    if (visible && spec.opacity === 1 && (spec.ext === "jpg" || spec.kind === "radar"))
      opaque = true;
  }
  const visible = stack.filter((s) => s.on && Math.round(zoom) >= (s.minZoom ?? 0));
  const status = $("#map-status");
  status.textContent =
    sheetNotice ||
    (!visible.length
      ? "No visible imagery. Choose a layer."
      : visible.every((s) => s.failed && !s.loaded)
        ? "Map imagery unavailable. Choose another layer."
        : "");
  status.hidden = !status.textContent;
  $("#layer-notice").textContent = status.textContent;
  $("#layer-notice").hidden = status.hidden || !!sheetNotice;
}

let boundaries;
async function toggleZones(event) {
  const input = event.currentTarget;
  const status = $(".zone-status");
  $(".zone-help").hidden = !input.checked;
  if (!input.checked) {
    boundaries.remove();
    return;
  }
  input.disabled = true;
  status.hidden = false;
  status.textContent = "Loading boundaries…";
  try {
    if (!boundaries) {
      const zones = await loadData("defence-zones");
      if (!zones.features?.length) throw new Error("No boundaries");
      boundaries = L.geoJSON(zones, {
        style: { color: "#bf6ed9", weight: 2, fillOpacity: 0.15 },
        interactive: false,
      });
    }
    if (input.checked) boundaries.addTo(map);
    status.hidden = true;
  } catch {
    if (!input.checked) return;
    status.textContent = "Boundary overlay unavailable.";
    $(".zone-help").hidden = true;
    input.checked = false;
  } finally {
    input.disabled = false;
  }
}
