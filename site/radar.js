// Terrascope serves the 2021 WorldCover radar composite in Web Mercator.
// Reproject small tiles to the same Estonian grid as the other imagery.
export function radarLayer(map, spec) {
  const layer = L.gridLayer({
    minZoom: spec.minZoom,
    maxNativeZoom: 9, // 7.8 m/pixel, already finer than the 10 m source.
    zIndex: spec.z,
    opacity: spec.opacity,
    updateWhenIdle: true,
    attribution: '<a href="https://esa-worldcover.org/en/data-access">© ESA WorldCover 2021</a>',
  });
  layer.createTile = (coords, done) => {
    const canvas = document.createElement("canvas");
    const size = layer.getTileSize().x;
    canvas.width = canvas.height = size;
    const origin = coords.scaleBy(layer.getTileSize());
    const project = (x, y) => L.CRS.EPSG3857.project(map.unproject(origin.add([x, y]), coords.z));
    const corners = [project(0, 0), project(size, 0), project(0, size), project(size, size)];
    const { min, max } = L.bounds(corners);
    const step = Math.max(max.x - min.x, max.y - min.y) / (size - 4);
    // Include a two-pixel border for resampling along the rotated tile edges.
    const west = min.x - 2 * step;
    const north = max.y + 2 * step;
    const params = new URLSearchParams({
      SERVICE: "WMS",
      REQUEST: "GetMap",
      VERSION: "1.3.0",
      LAYERS: "esa-worldcover-s1vvvhratio-10m-2021-v2_vvvhratio",
      TIME: "2021-01-01",
      STYLES: "",
      CRS: "EPSG:3857",
      FORMAT: "image/png",
      WIDTH: size,
      HEIGHT: size,
      BBOX: [west, north - size * step, west + size * step, north].join(","),
    });

    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onerror = () => done(new Error("Radar tile unavailable"), canvas);
    image.onload = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return done(new Error("Canvas unavailable"), canvas);
      // At these zooms a local affine transform is accurate to a fraction
      // of a source pixel. Centre it on the tile to limit edge error.
      const [nw, ne, sw, se] = corners;
      const dx = ne
        .subtract(nw)
        .add(se.subtract(sw))
        .divideBy(2 * size * step);
      const dy = sw
        .subtract(nw)
        .add(se.subtract(ne))
        .divideBy(2 * size * step);
      const centre = project(size / 2, size / 2);
      const transform = new DOMMatrix([
        dx.x,
        -dx.y,
        dy.x,
        -dy.y,
        (centre.x - west) / step,
        (north - centre.y) / step,
      ]).translate(-size / 2, -size / 2);
      ctx.setTransform(transform.inverse());
      ctx.drawImage(image, 0, 0);
      done(null, canvas);
    };
    image.src = "https://titiler.terrascope.be/wms?" + params;
    return canvas;
  };
  return layer;
}
