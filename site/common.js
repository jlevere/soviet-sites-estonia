export const $ = (selector) => document.querySelector(selector);
export const icon = (name) => `<svg aria-hidden="true"><use href="#icon-${name}"/></svg>`;

export const escapeHtml = (value) =>
  String(value ?? "").replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );

export async function loadData(dataset) {
  const response = await fetch(`data/${dataset}.json`);
  if (!response.ok) throw new Error(`${dataset} returned ${response.status}`);
  return response.json();
}

// Storage can be blocked in embedded and private browsing contexts.
const session = new Map();
export function preference(key) {
  if (session.has(key)) return session.get(key);
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function save(key, value) {
  session.set(key, value);
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // The in-memory value still applies for this visit.
  }
}

export const MAX_ZOOM = 13;
export const LOCATE_ZOOM = 12;
export function distanceKm([lat1, lon1], [lat2, lon2]) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const q =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(q), Math.sqrt(1 - q));
}
