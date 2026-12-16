import { $, escapeHtml, loadData } from "./common.js";
import { searchText } from "./filters.js";
import { displayName, labelValue } from "./record.js";

const source = "https://www.digar.ee/arhiiv/et/download/116553";

function entryHtml(row, site) {
  // The glossary has partial translations for some composite descriptions.
  // Keep the printed text on those rows and still index the English terms.
  const type = row.description.includes(" ")
    ? row.description
    : labelValue(row.description, row.english);
  const place = row.place || row.municipality || row.county;
  const subtitle = [type, row.county !== place && row.county, row.code && `Code ${row.code}`];
  const fields = [
    ["Register code", row.code],
    ["Municipality in 1999", row.municipality],
    ["Site type (Estonian)", row.description],
    ["Unit number", row.unit],
    ["Other unit number", row.alternate],
    ["Area (ha)", row.area],
  ].filter(([, value]) => value);
  return `<details class="record-section register-row">
    <summary><span>${escapeHtml(place)}<small class="muted">${escapeHtml(subtitle.filter(Boolean).join(" · "))}</small></span></summary>
    <dl class="detail-grid">${fields
      .map(
        ([name, value]) => `<div class="datum"><dt>${name}</dt><dd>${escapeHtml(value)}</dd></div>`,
      )
      .join("")}</dl>
    ${row.notes ? `<p class="muted">${escapeHtml(row.notes)}</p>` : ""}
    ${
      site
        ? `<a class="survey-link" href="#site=${encodeURIComponent(site.id)}">View survey record · ${escapeHtml(displayName(site))}</a>`
        : "<p>No confirmed link to a 2018 survey site. A place name alone cannot locate the site on the map.</p>"
    }
    <a target="_blank" rel="noreferrer" href="sources/raukas-${row.page}.pdf">Raukas, 1999 · Annex 2, page ${row.page} (PDF)</a>
  </details>`;
}

export function setupRegister(sites) {
  const dialog = $("#archive");
  const list = $("#register-list");
  const query = $("#lead-query");
  const filter = $("#register-filter");
  const byId = new Map(sites.map((site) => [site.id, site]));
  let entries;
  let results;
  const more = document.createElement("button");
  more.className = "more-rows";
  more.onclick = appendRows;

  function appendRows() {
    more.remove();
    const offset = list.childElementCount;
    const batch = results.slice(offset, offset + 40);
    list.insertAdjacentHTML(
      "beforeend",
      batch.map(({ row }) => entryHtml(row, byId.get(row.site_id))).join(""),
    );
    const remaining = results.length - list.childElementCount;
    if (remaining) {
      more.textContent = `Show ${Math.min(remaining, 40)} more rows`;
      list.append(more);
    }
  }

  function render() {
    const terms = searchText(query.value.trim()).split(/\s+/);
    if (!entries) return;
    results = entries.filter(
      ({ row, text }) =>
        (filter.value === "all" || Boolean(row.site_id) === (filter.value === "linked")) &&
        terms.every((term) => text.includes(term)),
    );
    $("#archive-count").textContent = `${results.length} of ${entries.length} rows`;
    list.replaceChildren();
    if (results.length) appendRows();
    else list.textContent = "No rows found. Try a place name or a different filter.";
    list.scrollTop = 0;
  }

  query.oninput = filter.onchange = render;
  // Escape in a prefilled search field otherwise just clears the example.
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    dialog.close();
  });
  list.onclick = (event) => {
    if (event.target.closest(".survey-link") && !event.metaKey && !event.ctrlKey) dialog.close();
  };
  async function openRegister() {
    dialog.showModal();
    if (!entries) {
      $("#archive-count").textContent = "Loading…";
      try {
        const rows = await loadData("register");
        entries = rows.map((row) => ({ row, text: searchText(Object.values(row).join(" ")) }));
      } catch {
        $("#archive-count").textContent = "Register unavailable";
        list.innerHTML = `<a href="${source}#page=133" target="_blank" rel="noreferrer">Open the original register (PDF)</a>`;
        return;
      }
    }
    render();
  }
  $("#archive-open").onclick = openRegister;
  for (const button of document.querySelectorAll("[data-register-code]")) {
    button.onclick = () => openExample(button.dataset.registerCode);
  }

  function openExample(code) {
    const previous = { query: query.value, filter: filter.value };
    dialog.addEventListener(
      "close",
      () => {
        query.value = previous.query;
        filter.value = previous.filter;
      },
      { once: true },
    );
    query.value = code;
    filter.value = code ? "all" : "unlinked";
    openRegister();
  }
}
