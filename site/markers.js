import { escapeHtml, MAX_ZOOM } from "./common.js";
import { displayName } from "./record.js";

// Use world pixels so groups stay stable when the map is panned.
function groupsFor(map, sites, radius) {
  const groups = [];
  for (const site of sites) {
    if (site.lat === null || site.lon === null) continue;
    const point = map.project([site.lat, site.lon]);
    const near = groups.find((group) => group.point.distanceTo(point) < radius);
    if (!near) {
      groups.push({ point, sites: [site] });
    } else {
      near.sites.push(site);
      near.point = near.point.add(point.subtract(near.point).divideBy(near.sites.length));
    }
  }
  return groups;
}

export function siteMarkers(map, select) {
  const markers = L.layerGroup().addTo(map);
  const small = matchMedia("(max-width: 800px)");
  const markerBySite = new Map();
  let preview;
  function highlight(site) {
    preview?.classList.remove("preview");
    preview = markerBySite.get(site);
    preview?.classList.add("preview");
  }
  let visible = [];
  let selected;

  function draw() {
    markers.clearLayers();
    markerBySite.clear();
    const radius = small.matches ? 45 : 40;
    for (const group of groupsFor(map, visible, radius)) {
      const count = group.sites.length;
      const site = group.sites[0];
      const single = count === 1;
      const active = group.sites.some((s) => s === selected);
      const label = single ? displayName(site) : `${count} sites`;
      const size = small.matches ? 44 : single ? 25 : 38;
      const marker = L.marker(map.unproject(group.point), {
        icon: L.divIcon({
          className: `atlas-marker ${small.matches ? "touch-marker" : ""} ${active ? "active" : ""}`,
          html: single
            ? `<span class="pin ${site.coordinate_confidence}"></span>`
            : `<span class="cluster">${count}</span>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        }),
        riseOnHover: true,
        zIndexOffset: active ? 500 : 0,
      }).addTo(markers);
      const el = marker.getElement();
      for (const member of group.sites) markerBySite.set(member, el);
      el.setAttribute("aria-label", label);
      el.dataset.count = count;
      if (single) {
        el.dataset.siteId = site.id;
        marker.bindTooltip(escapeHtml(label), { direction: "top", offset: [0, -8] });
        marker.on("click", () => select(site));
      } else {
        marker.on("click", () => {
          if (map.getZoom() < MAX_ZOOM) {
            const bounds = L.latLngBounds(group.sites.map((s) => [s.lat, s.lon]));
            const zoom = Math.max(map.getZoom() + 1, map.getBoundsZoom(bounds, false, [90, 90]));
            map.setView(bounds.getCenter(), Math.min(MAX_ZOOM, zoom), { animate: false });
            return;
          }
          const list = document.createElement("div");
          list.className = "nearby";
          for (const item of group.sites) {
            const button = document.createElement("button");
            button.textContent = displayName(item);
            button.onclick = () => select(item);
            list.append(button);
          }
          L.popup().setLatLng(marker.getLatLng()).setContent(list).openOn(map);
        });
      }
    }
  }
  map.on("zoomend", draw);
  small.addEventListener("change", draw);
  function drawMarkers(sites, current) {
    visible = sites;
    selected = current;
    map.closePopup();
    draw();
  }
  return { drawMarkers, highlight };
}
