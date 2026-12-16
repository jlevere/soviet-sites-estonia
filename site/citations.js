import { sourceNotes } from "./source-notes.js";

function pageKey(link) {
  const url = new URL(link.href);
  if (url.hostname === "www.digar.ee" && url.pathname.endsWith("/116553")) return "raukas-cover";
  if (url.pathname.endsWith("/Valge-Raamat.pdf")) return "white-book";
  return url.pathname.split("/").pop().replace(/\.pdf$/, "") + url.hash.replace("#page=", "-");
}

// Popovers are in the top layer, including when the reference is inside a dialog.
function place(preview, trigger) {
  const rect = trigger.getBoundingClientRect();
  const edge = 10;
  const gap = 6;
  const { width, height } = preview.getBoundingClientRect();
  const left = rect.left + (rect.width - width) / 2;
  const above = rect.top - height - gap;
  const below = rect.bottom + gap;
  const top = below + height + edge > innerHeight && rect.top > innerHeight - rect.bottom
    ? above : below;
  preview.style.left = Math.max(edge, Math.min(left, innerWidth - width - edge)) + "px";
  preview.style.top = Math.max(edge, Math.min(top, innerHeight - height - edge)) + "px";
}

function attachPreview(link, key, index) {
  const [title, english, excerpt] = sourceNotes[key];
  const preview = document.createElement("span");
  preview.id = "page-preview-" + index;
  preview.className = "page-preview";
  preview.popover = "auto";
  preview.setAttribute("role", "note");
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "page-citation";
  trigger.append(...link.childNodes);
  trigger.popoverTargetElement = preview;
  trigger.popoverTargetAction = "show";
  trigger.setAttribute("aria-describedby", preview.id + "-text");
  link.replaceWith(trigger, preview);

  // Keep the original link as the only action inside the preview.
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = "Open original PDF ↗";
  const text = document.createElement("span");
  const heading = document.createElement("strong");
  heading.textContent = title;
  const note = document.createElement("span");
  note.id = preview.id + "-text";
  note.textContent = english;
  text.append(heading, note);
  if (excerpt) {
    const original = document.createElement("i");
    original.lang = "et";
    original.textContent = excerpt;
    text.append(original);
  }
  text.append(link);
  preview.append(text);

  const scroller = trigger.closest("dialog, #about");
  let openAt;
  function onScroll() {
    // A scroll that brought the citation into view can fire after focus or hover.
    if (scroller.scrollTop !== openAt) preview.hidePopover();
  }
  let dismiss;
  let pinned = false;
  function leave() {
    // Allow the pointer to cross the small gap between the citation and its page.
    dismiss = setTimeout(() => {
      if (!pinned && !trigger.matches(":focus-visible") && !preview.matches(":hover, :focus-within"))
        preview.hidePopover();
    }, 180);
  }
  function show() {
    clearTimeout(dismiss);
    if (!preview.matches(":popover-open")) preview.showPopover({ source: trigger });
  }
  trigger.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") show();
  });
  trigger.addEventListener("focus", (event) => {
    // Escape returns focus from the PDF link while the popover is still closing.
    if (!preview.contains(event.relatedTarget) && trigger.matches(":focus-visible")) show();
  });
  trigger.addEventListener("click", () => { pinned = true; });
  trigger.addEventListener("pointerleave", leave);
  preview.addEventListener("pointerleave", leave);
  preview.addEventListener("pointerenter", () => clearTimeout(dismiss));
  for (const element of [trigger, preview]) {
    element.addEventListener("focusout", (event) => {
      if (event.relatedTarget !== trigger && !preview.contains(event.relatedTarget))
        preview.hidePopover();
    });
  }
  preview.addEventListener("beforetoggle", (event) => {
    if (event.newState === "closed") {
      clearTimeout(dismiss);
      scroller.removeEventListener("scroll", onScroll);
      pinned = false;
      return;
    }
    if (!preview.querySelector("img")) {
      const image = document.createElement("img");
      image.alt = "";
      image.src = "sources/previews/" + key + ".jpg";
      preview.prepend(image);
    }
    openAt = scroller.scrollTop;
    scroller.addEventListener("scroll", onScroll);
    requestAnimationFrame(() => place(preview, trigger));
  });
}

export function setupCitations(article) {
  if (!("showPopover" in HTMLElement.prototype)) return;
  article.querySelectorAll("a[href]").forEach((link, index) => {
    const key = pageKey(link);
    if (Object.hasOwn(sourceNotes, key)) attachPreview(link, key, index);
  });
  const dismiss = () => article.querySelector(".page-preview:popover-open")?.hidePopover();
  article.addEventListener("close", dismiss, true);
  window.addEventListener("resize", dismiss);
  window.addEventListener("hashchange", dismiss);
}
