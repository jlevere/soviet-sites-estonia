import { $ } from "./common.js";
import { photoSource } from "./record.js";

const viewer = $("#viewer");
const image = viewer.querySelector("img");
const error = viewer.querySelector("p");
let photos = [];
let index = 0;

function show(offset) {
  index = (index + offset + photos.length) % photos.length;
  const photo = photos[index];
  image.hidden = false;
  error.hidden = true;
  image.alt = `Survey image ${index + 1} of ${photos.length}`;
  image.src = photo.asset_url;
  viewer.querySelector("span").textContent = `${index + 1} / ${photos.length}`;
  const source = viewer.querySelector("a");
  const { url, label } = photoSource(photo);
  source.href = url;
  source.textContent = label;
  $("#previous").disabled = $("#next").disabled = photos.length < 2;
}

export function setupGallery(getSite) {
  $("#detail").addEventListener("click", (event) => {
    const link = event.target.closest("[data-image]");
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const site = getSite();
    photos = site.photos;
    index = photos.findIndex((p) => p.id === link.dataset.image);
    if (index < 0) return;
    event.preventDefault();
    show(0);
    viewer.showModal();
  });
  $("#previous").onclick = () => show(-1);
  $("#next").onclick = () => show(1);
  viewer.onkeydown = (event) => {
    if (event.key === "ArrowRight") show(1);
    if (event.key === "ArrowLeft") show(-1);
  };
  let start;
  image.ontouchstart = (event) => {
    start = event.touches.length === 1 ? event.touches[0] : null;
  };
  image.ontouchend = (event) => {
    if (!start || event.touches.length) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - start.clientX;
    const dy = end.clientY - start.clientY;
    start = null;
    if (Math.abs(dx) > Math.max(50, Math.abs(dy))) show(dx < 0 ? 1 : -1);
  };
  image.onerror = () => {
    image.hidden = true;
    error.hidden = false;
  };
  viewer.onclose = () => {
    image.removeAttribute("src");
    photos = [];
  };
  $("#detail").addEventListener(
    "error",
    (event) => {
      const link = event.target.closest("[data-image]");
      if (!link) return;
      const photo = getSite()?.photos.find((p) => p.id === link.dataset.image);
      if (!photo) return;
      link.removeAttribute("data-image");
      link.href = photoSource(photo).url;
      link.target = "_blank";
      link.rel = "noreferrer";
      link.textContent = `Open report page ${photo.page}`;
      link.classList.add("missing");
    },
    true,
  );
}

// Capture the printed captions before citations add their own page previews.
export function setupIllustrations(article) {
  const reader = $("#illustration");
  const enlarged = reader.querySelector("img");
  const caption = reader.querySelector("figcaption");
  reader.addEventListener("click", () => reader.close());
  for (const figure of article.querySelectorAll("figure")) {
    const credit = figure.querySelector("figcaption").textContent.trim();
    for (const link of figure.querySelectorAll('a[href^="about/"]')) {
      const picture = [...figure.querySelectorAll("img")].find((img) => img.src === link.href);
      if (!picture) continue;
      link.setAttribute("aria-haspopup", "dialog");
      function open(event) {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        enlarged.classList.toggle("quayside", figure.classList.contains("quayside"));
        enlarged.alt = picture.alt;
        enlarged.src = picture.src;
        caption.textContent = picture.dataset.caption || credit;
        reader.showModal();
      }
      link.addEventListener("click", open);
      // Each half of a comparison has its keyboard-accessible link in the caption.
      if (!link.contains(picture)) picture.addEventListener("click", open);
    }
  }
}
