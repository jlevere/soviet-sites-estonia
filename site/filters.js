import { $, distanceKm } from "./common.js";

export const DEFAULT_ERA = "soviet";
const TALLINN = [59.437, 24.7536];

export function setFilterOptions(open) {
  $("#filter-options").hidden = !open;
  $("#advanced-toggle").setAttribute("aria-expanded", String(open));
}

export function searchText(value) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export function currentFilters() {
  return {
    term: searchText($("#search").value.trim()),
    county: $("#county").value,
    era: $("#era").value,
    condition: $("#condition").value,
    occupancy: $("#occupancy").value,
    defence: $("#defence").value,
    minBuildings: Number($("#buildings").value || 0),
    maxKm: $("#distance").value ? Number($("#distance").value) : null,
    observedOnly: $("#observed").checked,
    hasText: $("#excerpts").checked,
    hasImages: $("#photographed").checked,
    multiSource: $("#sources").checked,
  };
}

export function activeFilterCount(filters) {
  return [
    filters.term,
    filters.county,
    filters.era !== DEFAULT_ERA,
    filters.condition,
    filters.occupancy,
    filters.defence,
    filters.minBuildings > 0,
    filters.maxKm !== null,
    filters.observedOnly,
    filters.hasText,
    filters.hasImages,
    filters.multiSource,
  ].filter(Boolean).length;
}

export function indexText(site) {
  return searchText(
    [
      site.id,
      site.county,
      site.municipality,
      site.name,
      site.name_en,
      site.settlement,
      ...site.aliases,
      site.raukas_codes,
      site.raukas_units,
      site.raukas_units_sub,
      ...site.unit_records.flatMap((u) => [u.number, u.designation, u.parent]),
      ...site.formations.flatMap((formation) => [
        formation.designation_et,
        formation.designation_en,
        formation.unit_numbers,
        formation.callsign,
      ]),
    ].join(" "),
  );
}

export function matches(site, f) {
  if (f.term && !f.term.split(/\s+/).every((token) => site.search.includes(token))) return false;
  if (f.era && f.era !== site.era) return false;
  if (f.county && site.county !== f.county) return false;
  if (f.condition && site.condition !== f.condition) return false;
  if (f.occupancy && site.in_use !== f.occupancy) return false;
  if (
    f.observedOnly &&
    !site.observations.some((observation) =>
      observation.source.toLowerCase().includes("first-hand site visit"),
    )
  )
    return false;
  if (f.hasText && !Object.keys(site.prose).length) return false;
  if (f.hasImages && !site.photos.length) return false;
  if (f.multiSource && site.source_count < 2) return false;
  if (site.building_count < f.minBuildings) return false;
  if (f.defence === "inside" && site.access_status !== "closed-active-military") return false;
  if (f.defence === "clear" && site.access_status !== "no-hit-in-defence-zone-snapshot")
    return false;
  if (f.maxKm !== null) {
    if (site.lat === null) return false;
    if (distanceKm(TALLINN, [site.lat, site.lon]) > f.maxKm) return false;
  }
  return true;
}
