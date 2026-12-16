import { escapeHtml, icon, preference } from "./common.js";

export const periods = {
  soviet: "Soviet",
  tsarist: "Tsarist",
  "estonian-republic": "Estonian Republic",
  german: "German",
};

export const LANGUAGE_KEY = "estonia.language";

// Pin the gallery to the photo import so later edits cannot change historical references.
const PHOTO_ROOT = "https://raw.githubusercontent.com/jlevere/soviet-sites-estonia/c619969ff5f6bbc57cbfdef36de80708d60a81a5/";

export function prepareGallery(site) {
  const photos = [];
  for (const report of Object.values(site.reports)) {
    const groups = new Map();
    for (const { id, section, page, file } of report.photos) {
      const key = Object.hasOwn(photoLabels, section) ? section : "unknown";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({
        id, page, section: key,
        source_url: report.source_url,
        asset_url: file.startsWith("about/") ? file : PHOTO_ROOT + file,
      });
    }
    report.groups = [];
    for (const section of Object.keys(photoLabels)) {
      const images = groups.get(section);
      if (!images) continue;
      report.groups.push([section, images]);
      photos.push(...images);
    }
  }
  site.photos = photos;
}

export function coverPhoto(site) {
  return site.photos.find((p) => p.asset_url && p.section === "current-photo");
}

function coverHtml(site) {
  const photo = coverPhoto(site);
  if (!photo) return "";
  return `<a class="cover" data-image="${escapeHtml(photo.id)}" href="${escapeHtml(photo.asset_url)}">
    <img src="${escapeHtml(photo.asset_url)}" alt="Survey photograph of ${escapeHtml(displayName(site))}">
    <span>${icon("camera")} View gallery</span></a>`;
}

function mapLinks(site) {
  if (site.lat === null) return "";
  const { lat, lon } = site;
  return [
    [
      `https://www.google.com/maps/@?api=1&map_action=map&center=${lat},${lon}&zoom=18&basemap=satellite`,
      "Google satellite",
    ],
    [`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lon}`, "Street View"],
    [`https://xgis.maaamet.ee/xgis2/page/app/maainfo?lat=${lat}&lon=${lon}`, "Maa-amet map"],
    ...(site.access_status === "closed-active-military"
      ? []
      : [
          [
            `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking`,
            site.coordinate_confidence === "exact"
              ? "Walking directions"
              : "Directions to approximate centre",
          ],
        ]),
  ]
    .map(([href, label]) => `<a target="_blank" rel="noreferrer" href="${href}">${label}</a>`)
    .join("");
}

function observationsHtml(site) {
  return site.observations
    .map(
      (o) => `<div class="field-note">
        <b>${escapeHtml(o.date)} · ${escapeHtml(o.condition_observed)}</b><br>
        ${escapeHtml(o.detail)}<br><small>${escapeHtml(o.observer)} · ${escapeHtml(o.source)}</small>
      </div>`,
    )
    .join("");
}

export function selectedLanguage() {
  const language = preference(LANGUAGE_KEY);
  return ["et", "en", "both"].includes(language) ? language : "en";
}

export function displayName(site) {
  return selectedLanguage() === "et" ? site.name : site.name_en || site.name;
}

export function labelValue(original, english) {
  if (!english || selectedLanguage() === "et") return original;
  if (selectedLanguage() === "both" && original !== english) return `${english} (${original})`;
  return english;
}

function recordText(original, translation) {
  const language = selectedLanguage();
  const sourceLanguage = translation?.lang === "mixed" ? "" : translation?.lang || "et";
  const source = `<span class="record-original" lang="${escapeHtml(sourceLanguage)}">${escapeHtml(original)}</span>`;
  if (language === "et" || (translation?.lang === "en" && translation.english === original)) {
    return source;
  }
  if (!translation?.english) {
    return `${source}<small class="translation-missing">English translation unavailable</small>`;
  }
  const caveat =
    translation.confidence === "low" || translation.notes
      ? `<small class="translation-caveat">${escapeHtml(translation.notes || "Low-confidence translation.")}</small>`
      : "";
  return `<span class="english" lang="en">${escapeHtml(translation.english)}</span>${caveat}${language === "both" ? source : ""}`;
}

const passageLabels = {
  history: "History",
  "condition assessment (2016)": "Condition at the time of the survey",
  "register notes": "2018 survey notes",
  surroundings: "Surroundings",
  "current function": "Use at the time of the survey",
};

function proseHtml(site) {
  const entries = Object.entries(site.prose);
  if (!entries.length) return '<p class="muted">No description in this record.</p>';
  const order = Object.keys(passageLabels);
  entries.sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
  const sections = entries.map(([label, value], index) => {
    const passages = [value, ...value.alternates].map((passage) => {
      const archive = archivedSources.get(passage.source_url);
      const report = passage.source_url
        ? `<a href="${escapeHtml(archive?.url ?? passage.source_url)}" target="_blank" rel="noreferrer">${escapeHtml(archive?.label ?? "Survey report")}</a>`
        : "";
      const credit = selectedLanguage() !== "et" && passage.translation?.english
        ? "Machine-assisted translation"
        : "";
      const footer = [credit, report].filter(Boolean).join(" · ");
      return `<div class="passage">
        ${recordText(passage.original, passage.translation)}
        ${footer ? `<small class="passage-source">${footer}</small>` : ""}
      </div>`;
    });
    return `<details class="record-section translation-passage"${index === 0 ? " open" : ""}>
      <summary>${passageLabels[label] || escapeHtml(label)}</summary>
      ${passages.join("")}
    </details>`;
  });
  return `<section class="translations" aria-label="Survey excerpts">${sections.join("")}</section>`;
}

const photoLabels = {
  "current-photo": "Survey photographs",
  "older-image": "Historical images",
  diagram: "Location diagrams",
  unknown: "Other report images",
};

export function photoSource(photo, page = photo.page) {
  const url = `${photo.source_url}#page=${page}`;
  return archivedSources.get(url) ?? { url, label: `Report page ${page}` };
}

function photosHtml(site) {
  if (!site.photos.length) return "";
  const reports = Object.values(site.reports);
  return `<section class="photos"><h3>Photographs and diagrams</h3>
    ${reports
      .map(
        ({ credit, groups }, reportIndex) => `
      ${reports.length > 1 ? `<h4>Survey report ${reportIndex + 1}</h4>` : ""}
      ${groups
        .map(([section, images]) => {
          const pages = [...new Set(images.map((photo) => photo.page))].sort((a, b) => a - b);
          const links = pages
            .map(
              (page) =>
                `<a class="photo-source" href="${escapeHtml(photoSource(images[0], page).url)}" aria-label="Open report page ${page}" target="_blank" rel="noreferrer">${page}</a>`,
            )
            .join("");
          return `<details class="record-section photo-group" data-photo-section="${section}"${site.photos.length <= 3 ? " open" : ""}>
          <summary>${photoLabels[section]} <span class="section-count">${images.length}</span></summary>
          <details class="report-references"><summary>Report pages (${pages.length})</summary><div class="report-pages">${links}</div></details>
          <div class="photo-grid">${images
            .map(
              (photo, index) =>
                `<a data-image="${escapeHtml(photo.id)}" href="${escapeHtml(photo.asset_url)}" target="_blank" rel="noreferrer"><img loading="lazy" decoding="async" src="${escapeHtml(photo.asset_url)}" alt="${photoLabels[section]}, image ${index + 1} (report page ${photo.page})"></a>`,
            )
            .join("")}</div>
        </details>`;
        })
        .join("")}
      <p class="photo-credit muted">Survey compiled by ${escapeHtml(credit)}.</p>
    `,
      )
      .join("")}
  </section>`;
}

function formationsHtml(site) {
  if (!site.formations.length) return "";
  return `<details class="record-section formations"><summary>Military formations <span class="section-count">${site.formations.length}</span></summary>${site.formations
    .map(
      (formation) =>
        `<article class="formation"><b>${escapeHtml(labelValue(formation.designation_et, formation.designation_en))}</b>
      <p>${escapeHtml(formation.relationship)}${formation.unit_numbers ? ` · ${escapeHtml(formation.unit_numbers.split("|").join(", "))}` : ""}
      ${formation.callsign ? ` · Callsign ${escapeHtml(formation.callsign)}` : ""}</p>
      ${formation.other_sites.length ? `<p class="muted">Other linked sites: ${escapeHtml(formation.other_sites.join("; "))}</p>` : ""}
      ${formation.source_links.map((link) => `<a class="passage-source" href="${escapeHtml(link.url)}" target="_blank" rel="noreferrer">${escapeHtml(link.label)}</a>`).join(" ")}</article>`,
    )
    .join("")}</details>`;
}

// Keep the catalogue URLs in the data, but open the archived documents here.
const archivedSources = new Map([
  [
    "https://www.mil.hiiumaa.ee/xx/Harju-Kuusalu-Kupu-raketibaas.pdf",
    { label: "Kupu survey, 2018 · p. 2", url: "sources/kupu-2.pdf" },
  ],
  [
    "https://www.mil.hiiumaa.ee/xx/Harju-Kuusalu-Kupu-raketibaas.pdf#page=103",
    { label: "Mart Mõniste, 5 April 2017 · p. 103", url: "sources/kupu-103.pdf" },
  ],
  [
    "http://kupu.ee/raketibaas/",
    { label: "Kupu (Kahala) survey, 2018 (PDF)", url: "sources/kupu-2.pdf" },
  ],
  [
    "https://register.muinas.ee/public.php?menuID=militaryheritage",
    { label: "2018 survey (XLSX)", url: "sources/survey-2018.xlsx" },
  ],
  [
    "https://register.muinas.ee/file/militaryheritagegeneral/44.pdf",
    { label: "Heritage proposals (PDF)", url: "sources/heritage-proposals.pdf" },
  ],
  [
    "http://www.forgottenairfields.com/estonia/tartu/raadi-closed-s285.html",
    { label: "Raadi airfield, 1999 (PDF)", url: "sources/raukas-21.pdf" },
  ],
]);

export function recordBody(site) {
  const units = site.unit_records
    .map(
      (u) =>
        `${escapeHtml(u.number)} — ${escapeHtml(u.designation)} ` +
        `(${escapeHtml(u.parent || "parent not recorded")})`,
    )
    .join("<br>");

  const reports = site.technical_reports.length
    ? `<details class="record-section"><summary>Technical reports for this area</summary>
      <ul class="report-list">${site.technical_reports
        .map(
          (report) => `<li>
        ${recordText(report.title, report.translation)} <small>${escapeHtml(report.source_ref)}</small>
      </li>`,
        )
        .join("")}</ul></details>`
    : "";
  const place = [site.county, site.municipality, site.settlement].filter(Boolean).join(" · ");
  const aliases = site.aliases.filter((name) => !site.name.includes(name));
  const precision = {
    exact: "Coordinates from the 2018 survey",
    approximate: "Approximate location from the 2018 survey",
    settlement: "Settlement reference point",
    unknown: "Location unrecorded",
  };
  const screening = {
    "closed-active-military": "Inside a mapped restriction area",
    "no-hit-in-defence-zone-snapshot": "Outside mapped restriction areas",
    "unknown-no-coordinates": "No recorded coordinates",
  };
  const originalName =
    selectedLanguage() !== "et" && site.name_en && site.name_en !== site.name
      ? `<p class="source-name" lang="et">${escapeHtml(site.name)}</p>`
      : "";
  const condition = labelValue(site.condition, site.glossary.condition?.english) || "Unrecorded";
  const occupancy = labelValue(site.in_use, site.glossary.occupancy?.english) || "Unrecorded";
  const archiveTypes = site.raukas_object_types
    .split("; ")
    .filter(Boolean)
    .map((value) => {
      const gloss = site.glossary_terms.find((term) => term.original === value);
      return labelValue(value, gloss?.english);
    })
    .join(" · ");
  const mapActions = mapLinks(site);
  return `
    <div class="record-heading">
      ${coverHtml(site)}
      <p class="record-place">${escapeHtml(place)}</p>
      <h2 tabindex="-1">${escapeHtml(displayName(site))}</h2>
      ${originalName}
      ${aliases.length ? `<p class="muted">1999 register · ${escapeHtml(aliases.join(" · "))}</p>` : ""}
      <p class="muted">${precision[site.coordinate_confidence]} <b class="distance-from-me" hidden></b></p>
    </div>
    ${proseHtml(site)}
    <dl class="detail-grid">
      <div class="datum"><dt>Site period</dt><dd>${periods[site.era] || "Unrecorded"}</dd></div>
      <div class="datum"><dt>Condition (2018)</dt><dd>${escapeHtml(condition)}</dd></div>
      <div class="datum"><dt>In use (2018)</dt><dd>${escapeHtml(occupancy)}</dd></div>
      <div class="datum"><dt>Survey counts</dt><dd>${
        site.structure_total
          ? `${site.building_count} building${site.building_count === 1 ? "" : "s"} · ${site.earthwork_count} earthwork${site.earthwork_count === 1 ? "" : "s"}`
          : "Unrecorded"
      }</dd></div>
    </dl>
    ${
      site.lat === null
        ? ""
        : `<details class="record-section restrictions">
      <summary>${escapeHtml(screening[site.access_status] || "Restrictions unknown")}</summary>
      ${site.defence_zone ? `<p>${escapeHtml(site.defence_zone)}</p>` : ""}
      <p class="muted">The site’s map point was checked against Estonia’s August 2026 land restrictions for defence facilities, borders and war graves. The shaded areas can extend beyond a property. This check cannot establish public access.</p>
    </details>`
    }
    ${mapActions ? `<details class="record-section external-maps"><summary>Open in another map</summary><div class="links map-links">${mapActions}</div></details>` : ""}
    ${photosHtml(site)}
    ${formationsHtml(site)}
    <details class="record-section"><summary>Register and source references</summary>
      ${site.raukas_codes ? `<p><b>1999 register codes</b> ${escapeHtml(site.raukas_codes)}</p>` : ""}
      ${archiveTypes ? `<p><b>Object types</b> ${escapeHtml(archiveTypes)}</p>` : ""}
      ${site.raukas_area_ha ? `<p><b>Recorded area (ha)</b> ${escapeHtml(site.raukas_area_ha)}</p>` : ""}
      ${site.raukas_units ? `<p><b>Parent unit numbers</b> ${escapeHtml(site.raukas_units)}</p>` : ""}
      ${site.raukas_units_sub ? `<p><b>Subordinate unit numbers</b> ${escapeHtml(site.raukas_units_sub)}</p>` : ""}
      ${units ? `<p>${units}</p>` : ""}
      ${site.notable_structures ? `<p><b>Structures noted</b> ${escapeHtml(site.notable_structures)}</p>` : ""}
      <ul class="reference-list">${site.source_links
        .map((link) => archivedSources.get(link.url) ?? link)
        .map(
          (link) =>
            `<li><a target="_blank" rel="noreferrer" href="${escapeHtml(link.url)}">${escapeHtml(link.label)}</a></li>`,
        )
        .join("")}</ul>
    </details>
    ${reports}
    ${
      site.observations.length
        ? `<details class="record-section">
      <summary>Observations <span class="section-count">${site.observations.length}</span></summary>
      ${observationsHtml(site)}
    </details>`
        : ""
    }`;
}
