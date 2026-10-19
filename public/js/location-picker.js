window.addEventListener("DOMContentLoaded", () => {
  const container = document.getElementById("location-picker");
  const status = document.getElementById("picker-status");
  const latitude = document.getElementById("latitude"), longitude = document.getElementById("longitude");
  if (!container) return;
  if (!window.maplibregl) {
    status.textContent = "The map could not load. Enter both coordinates below.";
    return;
  }
  try {
    const existing = latitude.value.trim() && longitude.value.trim();
    const center = existing ? [Number(longitude.value), Number(latitude.value)] : [-74.0258, 40.7445];
    const map = new maplibregl.Map({ container, style: "https://tiles.openfreemap.org/styles/liberty", center, zoom: 16 });
    map.addControl(new maplibregl.NavigationControl());
    let marker;
    const setPin = point => {
      latitude.value = point.lat.toFixed(6);
      longitude.value = point.lng.toFixed(6);
      if (marker) marker.setLngLat([point.lng, point.lat]);
      else {
        marker = new maplibregl.Marker({ draggable: true }).setLngLat([point.lng, point.lat]).addTo(map);
        marker.on("dragend", () => setPin(marker.getLngLat()));
      }
      status.textContent = "Location selected. Move the marker or click another point to change it.";
    };
    if (existing) setPin({ lat: center[1], lng: center[0] });
    else status.textContent = "Click the building location to select a point.";
    map.on("click", event => setPin(event.lngLat));
    for (const field of [latitude, longitude]) field.addEventListener("change", () => {
      const lat = Number(latitude.value), lng = Number(longitude.value);
      if (latitude.value && longitude.value && Number.isFinite(lat) && Number.isFinite(lng) &&
          lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) setPin({ lat, lng });
    });
    map.on("error", () => { status.textContent = "Map tiles could not load. Enter both coordinates below."; });
  } catch { status.textContent = "The map could not start. Enter both coordinates below."; }
});
