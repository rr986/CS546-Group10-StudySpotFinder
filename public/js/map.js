window.addEventListener("DOMContentLoaded", () => {
  const container = document.getElementById("study-map");
  if (!container) return;
  const status = document.getElementById("map-status");
  const items = [...document.querySelectorAll("#mapped-places li[data-latitude]")];
  const overlay = document.querySelector("[data-map-overlay]");
  const message = overlay.querySelector("[data-map-message]");
  const retry = overlay.querySelector("[data-map-retry]");
  const showState = (text, failed) => {
    overlay.hidden = false;
    overlay.classList.toggle("is-error", failed);
    message.textContent = text;
    status.textContent = text;
    retry.hidden = !failed;
  };
  let map;
  const fail = () => {
    try { map?.remove(); } catch { map = undefined; }
    for (const button of document.querySelectorAll("[data-show-on-map]")) button.hidden = true;
    showState("The map could not load. Use the list of places below, or try again.", true);
    const list = document.getElementById("mapped-places").closest("details");
    if (list) list.open = true;
  };
  retry.addEventListener("click", () => window.location.reload());
  showState("Loading map…", false);
  if (!window.maplibregl) return fail();
  try {
    map = new maplibregl.Map({ container, style: "https://tiles.openfreemap.org/styles/liberty",
      center: [-74.0258, 40.7445], zoom: 15 });
    map.addControl(new maplibregl.NavigationControl());
    const bounds = new maplibregl.LngLatBounds();
    const markers = new Map(), names = new Map();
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
      const marker = new maplibregl.Marker().setLngLat([longitude, latitude])
        .setPopup(new maplibregl.Popup().setDOMContent(popup)).addTo(map);
      if (item.dataset.placeId) {
        markers.set(item.dataset.placeId, marker);
        names.set(item.dataset.placeId, link.textContent.trim());
      }
      bounds.extend([longitude, latitude]);
      count++;
    }
    if (count) map.fitBounds(bounds, { padding: 45, maxZoom: 17 });
    let highlighted, selectedId;
    const highlight = (id) => {
      if (highlighted) highlighted.getElement().classList.remove("is-highlighted");
      highlighted = markers.get(id);
      if (highlighted) highlighted.getElement().classList.add("is-highlighted");
    };
    const select = (id) => {
      selectedId = id;
      highlight(id);
      for (const other of document.querySelectorAll(".place-card.is-map-selected"))
        other.classList.remove("is-map-selected");
      document.querySelector(`[data-place-card="${id}"]`)?.classList.add("is-map-selected");
      for (const [otherId, other] of markers)
        if (otherId !== id && other.getPopup().isOpen()) other.togglePopup();
      status.textContent = `Showing ${names.get(id)} on the map.`;
    };
    for (const [id, marker] of markers)
      marker.getElement().addEventListener("click", () => select(id));
    for (const card of document.querySelectorAll("[data-place-card]")) {
      const id = card.dataset.placeCard;
      const marker = markers.get(id);
      if (!marker) continue;
      card.addEventListener("mouseenter", () => highlight(id));
      card.addEventListener("focusin", () => highlight(id));
      card.addEventListener("mouseleave", () => highlight(selectedId));
      card.addEventListener("focusout", () => highlight(selectedId));
      const button = card.querySelector("[data-show-on-map]");
      if (!button) continue;
      button.addEventListener("click", () => {
        select(id);
        if (!marker.getPopup().isOpen()) marker.togglePopup();
        map.flyTo({ center: marker.getLngLat(), zoom: Math.max(map.getZoom(), 16) });
        container.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
    let state = "loading";
    const timer = setTimeout(() => {
      if (state === "loading") { state = "failed"; fail(); }
    }, 10000);
    map.on("error", (event) => {
      if (state === "loading" && !event.sourceId) {
        state = "failed";
        clearTimeout(timer);
        fail();
      } else if (state === "ready")
        status.textContent = "Some map tiles could not load. The list of places below is still available.";
    });
    map.on("load", () => {
      if (state !== "loading") return;
      state = "ready";
      clearTimeout(timer);
      overlay.hidden = true;
      for (const button of document.querySelectorAll("[data-show-on-map]"))
        button.hidden = !markers.has(button.dataset.showOnMap);
      status.textContent = `${count} mapped place${count === 1 ? "" : "s"}. Select a marker for details.`;
    });
  } catch {
    fail();
  }
});
