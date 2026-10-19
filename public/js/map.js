window.addEventListener("DOMContentLoaded", () => {
  const container = document.getElementById("study-map");
  if (!container) return;
  const status = document.getElementById("map-status");
  const items = [...document.querySelectorAll("#mapped-places li[data-latitude]")];
  if (!window.maplibregl) {
    status.textContent = "The map could not load. Use the place links and directory below.";
    return;
  }
  try {
    const map = new maplibregl.Map({ container, style: "https://tiles.openfreemap.org/styles/liberty",
      center: [-74.0258, 40.7445], zoom: 15 });
    map.addControl(new maplibregl.NavigationControl());
    const bounds = new maplibregl.LngLatBounds();
    let count = 0;
    for (const item of items) {
      if (!item.dataset.latitude.trim() || !item.dataset.longitude.trim()) continue;
      const latitude = Number(item.dataset.latitude), longitude = Number(item.dataset.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
      const popup = document.createElement("div");
      const link = item.querySelector("a");
      popup.append(link.cloneNode(true));
      const summary = document.createElement("p");
      summary.textContent = item.querySelector(".map-summary")?.textContent || "Not yet rated";
      popup.append(summary);
      new maplibregl.Marker().setLngLat([longitude, latitude])
        .setPopup(new maplibregl.Popup().setDOMContent(popup)).addTo(map);
      bounds.extend([longitude, latitude]);
      count++;
    }
    if (count) map.fitBounds(bounds, { padding: 45, maxZoom: 17 });
    status.textContent = `${count} mapped place${count === 1 ? "" : "s"}. Select a marker for details.`;
    map.on("error", () => { status.textContent = "Map tiles could not load. Use the place links and directory below."; });
  } catch {
    status.textContent = "The map could not start. Use the place links and directory below.";
  }
});
