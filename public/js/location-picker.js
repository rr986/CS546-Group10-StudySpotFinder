window.addEventListener("DOMContentLoaded", () => {
  const container = document.getElementById("location-picker");
  const status = document.getElementById("picker-status");
  const latitude = document.getElementById("latitude"), longitude = document.getElementById("longitude");
  if (!container) return;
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
  let map, marker;
  const fail = () => {
    try { map?.remove(); } catch { map = undefined; }
    map = undefined;
    showState("The map could not load. Enter both coordinates below, or try again.", true);
  };
  const setPin = (point, updateFields = true) => {
    if (updateFields) {
      latitude.value = point.lat.toFixed(6);
      longitude.value = point.lng.toFixed(6);
    }
    if (marker) marker.setLngLat([point.lng, point.lat]);
    else {
      marker = new maplibregl.Marker({ draggable: true }).setLngLat([point.lng, point.lat]).addTo(map);
      marker.on("dragend", () => setPin(marker.getLngLat()));
    }
    status.textContent = "Location selected. Move the marker or click another point to change it.";
  };
  const updatePin = () => {
    if (!map || !latitude.value || !longitude.value) return;
    if (!latitude.validity.valid || !longitude.validity.valid) return;
    setPin({ lat: latitude.valueAsNumber, lng: longitude.valueAsNumber }, false);
  };
  for (const field of [latitude, longitude]) field.addEventListener("change", updatePin);
  const start = () => {
    marker = undefined;
    showState("Loading location picker…", false);
    if (!window.maplibregl) {
      showState("The map could not load. Enter both coordinates below.", true);
      retry.hidden = true;
      return;
    }
    let state = "loading";
    try {
      const existing = latitude.value.trim() && longitude.value.trim();
      const center = existing ? [Number(longitude.value), Number(latitude.value)] : [-74.0258, 40.7445];
      map = new maplibregl.Map({ container, style: "https://tiles.openfreemap.org/styles/liberty", center, zoom: 16 });
      map.addControl(new maplibregl.NavigationControl());
      const timer = setTimeout(() => {
        if (state === "loading") { state = "failed"; fail(); }
      }, 10000);
      map.on("error", (event) => {
        if (state === "loading" && !event.sourceId) {
          state = "failed";
          clearTimeout(timer);
          fail();
        } else if (state === "ready")
          status.textContent = "Some map tiles could not load. You can still enter coordinates below.";
      });
      map.on("load", () => {
        if (state !== "loading") return;
        state = "ready";
        clearTimeout(timer);
        overlay.hidden = true;
        status.textContent = "Click the building location to select a point.";
        updatePin();
      });
      map.on("click", event => setPin(event.lngLat));
    } catch {
      fail();
    }
  };
  retry.addEventListener("click", start);
  start();
});
