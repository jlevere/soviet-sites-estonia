import { $, distanceKm, LOCATE_ZOOM, MAX_ZOOM, preference, save } from "./common.js";

const MAPPED_AREA = { south: 57.3, north: 59.9, west: 21.4, east: 28.4 };

const FOLLOW_KEY = "estonia.follow";

const position = {
  state: "off",
  latlng: null,
  accuracy: null,
  marker: null,
  halo: null,
  button: null,
  selfMove: false,
};

function geolocationBlocker() {
  if (!window.isSecureContext) {
    return "This page is not on https, so the browser will not share your location. Open the site over https or on localhost.";
  }
  if (!("geolocation" in navigator)) return "This browser has no Geolocation API.";
  return null;
}

const LOCATE_ERRORS = {
  1: "Location permission was refused. Allow it for this site in your browser settings.",
  2: "Your device could not get a fix. Outdoors with a clear sky helps.",
  3: "Timed out waiting for a fix.",
};

function locateNote(text) {
  const note = $("#locate-note");
  note.textContent = text || "";
  note.hidden = !text;
}

function insideMappedArea({ lat, lng }) {
  return (
    lat >= MAPPED_AREA.south &&
    lat <= MAPPED_AREA.north &&
    lng >= MAPPED_AREA.west &&
    lng <= MAPPED_AREA.east
  );
}

function moveMap(latlng, zoom) {
  position.selfMove = true;
  map.setView(latlng, zoom ?? map.getZoom(), { animate: false });
  position.selfMove = false;
}

function setPositionState(state) {
  position.state = state;
  const button = position.button;
  if (!button) return;
  button.dataset.state = state;
  button.setAttribute("aria-pressed", String(state === "following"));
  button.classList.toggle("locating", state === "locating");
  button.title = {
    off: "Show my location",
    locating: "Waiting for a fix",
    on:
      position.latlng && insideMappedArea(position.latlng)
        ? "Recentre on my location"
        : "Stop locating",
    following: "Following your location — tap to stop",
  }[state];
  button.setAttribute("aria-label", button.title);
}

function drawPosition() {
  const { latlng, accuracy } = position;
  if (!latlng) return;
  if (!position.marker) {
    position.marker = L.marker(latlng, {
      icon: L.divIcon({
        className: "position-icon",
        html: '<div class="position-dot"></div>',
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      }),
      interactive: false,
      keyboard: false,
      zIndexOffset: 1000,
    }).addTo(map);
    // Leaflet circles take the accuracy radius in metres.
    position.halo = L.circle(latlng, {
      radius: accuracy,
      className: "position-halo",
      interactive: false,
      color: "#1c6fd0",
      weight: 1,
      fillOpacity: 0.12,
    }).addTo(map);
  } else {
    position.marker.setLatLng(latlng);
    position.halo.setLatLng(latlng).setRadius(accuracy);
  }
  position.marker.getElement()?.setAttribute("data-accuracy", Math.round(accuracy));
}

function clearPosition() {
  position.marker?.remove();
  position.halo?.remove();
  position.marker = null;
  position.halo = null;
  position.latlng = null;
  position.accuracy = null;
}

function onLocationFound(event) {
  if (position.state === "off") return;
  position.latlng = event.latlng;
  position.accuracy = Number.isFinite(event.accuracy) ? event.accuracy : 0;
  const first = position.state === "locating";
  drawPosition();

  if (!insideMappedArea(event.latlng)) {
    locateNote(
      "You are outside Estonia, so there is no imagery under your position. The marker is placed but the map has not moved.",
    );
    setPositionState("on");
    updateDistanceReadout();
    return;
  }

  locateNote(
    `Located to about ${Math.round(position.accuracy)} m.` +
      (position.accuracy > 100 ? " Accuracy is low." : ""),
  );
  if (first) {
    setPositionState("following");
    moveMap(event.latlng, Math.min(Math.max(map.getZoom(), LOCATE_ZOOM), MAX_ZOOM));
  } else if (position.state === "following") {
    moveMap(event.latlng);
  } else {
    setPositionState("on");
  }
  updateDistanceReadout();
}

function onLocationError(event) {
  // Losing a fix mid-walk is normal under tree cover; only report it if we never
  // had one, otherwise the last known position stays on screen and is still useful.
  if (position.state === "off") return;
  if (position.latlng && event.code !== 1) {
    locateNote("Lost the fix. Showing your last known position.");
    setPositionState("on");
    return;
  }
  stopLocating();
  locateNote(LOCATE_ERRORS[event.code] || event.message || "Could not get your location.");
}

function startLocating() {
  const blocker = geolocationBlocker();
  if (blocker) {
    locateNote(blocker);
    return;
  }
  locateNote("Getting a fix…");
  setPositionState("locating");
  save(FOLLOW_KEY, "1");
  map.locate({
    watch: true,
    enableHighAccuracy: true,
    timeout: 20_000,
    maximumAge: 5_000,
    setView: false,
  });
}

function stopLocating() {
  map.stopLocate();
  clearPosition();
  setPositionState("off");
  locateNote("");
  save(FOLLOW_KEY, null);
  updateDistanceReadout();
}

function togglePosition() {
  if (position.state === "off") startLocating();
  else if (position.state === "on") {
    if (!position.latlng || !insideMappedArea(position.latlng)) return stopLocating();
    setPositionState("following");
    moveMap(position.latlng, Math.min(Math.max(map.getZoom(), LOCATE_ZOOM), MAX_ZOOM));
  } else stopLocating();
}

function releaseFollow() {
  if (position.selfMove) return;
  if (position.state === "following") setPositionState("on");
}

function positionControl() {
  const control = L.control({ position: "bottomright" });
  control.onAdd = () => {
    const root = L.DomUtil.create("div", "position-control");
    L.DomEvent.disableClickPropagation(root);
    const button = L.DomUtil.create("button", "position-button", root);
    button.type = "button";
    button.innerHTML = '<span class="position-glyph" aria-hidden="true"></span>';
    button.setAttribute("aria-label", "Show my location");
    position.button = button;
    setPositionState("off");
    button.addEventListener("click", togglePosition);
    return root;
  };
  return control;
}

let map;
let openSite;

export function setPositionTarget(site) {
  openSite = site;
  if (site && position.state === "locating") setPositionState("on");
  if (site) releaseFollow();
  updateDistanceReadout();
}

export function setupPosition(atlas) {
  map = atlas;
  positionControl().addTo(map);
  map.on("locationfound", onLocationFound);
  map.on("locationerror", onLocationError);
  map.on("dragstart zoomstart", releaseFollow);

  const blocker = geolocationBlocker();
  if (blocker) {
    position.button.disabled = true;
    position.button.title = blocker;
    return;
  }
  // Never trigger a permission prompt on page load.
  if (preference(FOLLOW_KEY) !== "1" || !navigator.permissions) return;
  navigator.permissions
    .query({ name: "geolocation" })
    .then((status) => {
      if (status.state === "granted" && !openSite && position.state === "off") startLocating();
      else save(FOLLOW_KEY, null);
    })
    .catch(() => {});
}

function updateDistanceReadout() {
  const slot = $("#detail")?.querySelector(".distance-from-me");
  if (!slot) return;
  if (!position.latlng || !openSite || openSite.lat === null) {
    slot.hidden = true;
    return;
  }
  const km = distanceKm([position.latlng.lat, position.latlng.lng], [openSite.lat, openSite.lon]);
  slot.hidden = false;
  const distance = km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(km < 10 ? 1 : 0)} km`;
  slot.textContent =
    openSite.coordinate_confidence === "exact"
      ? `${distance} from you`
      : `${distance} from you to the approximate centre`;
}
