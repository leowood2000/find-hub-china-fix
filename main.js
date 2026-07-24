(() => {
  "use strict";

  const FLAG = "__findHubChinaCoordinateFixV2";
  if (window[FLAG]) return;
  window[FLAG] = true;

  const PI = Math.PI;
  const A = 6378245.0;
  const EE = 0.006693421622965943;

  function isFiniteCoordinate(value) {
    return Number.isFinite(value) && Math.abs(value) <= 180;
  }

  // Commonly used fast boundary check for the region where GCJ-02 applies.
  function isOutsideChina(latitude, longitude) {
    return (
      longitude < 72.004 ||
      longitude > 137.8347 ||
      latitude < 0.8293 ||
      latitude > 55.8271
    );
  }

  function transformLatitude(x, y) {
    let value =
      -100.0 +
      2.0 * x +
      3.0 * y +
      0.2 * y * y +
      0.1 * x * y +
      0.2 * Math.sqrt(Math.abs(x));
    value +=
      ((20.0 * Math.sin(6.0 * x * PI) +
        20.0 * Math.sin(2.0 * x * PI)) *
        2.0) /
      3.0;
    value +=
      ((20.0 * Math.sin(y * PI) +
        40.0 * Math.sin((y / 3.0) * PI)) *
        2.0) /
      3.0;
    value +=
      ((160.0 * Math.sin((y / 12.0) * PI) +
        320 * Math.sin((y * PI) / 30.0)) *
        2.0) /
      3.0;
    return value;
  }

  function transformLongitude(x, y) {
    let value =
      300.0 +
      x +
      2.0 * y +
      0.1 * x * x +
      0.1 * x * y +
      0.1 * Math.sqrt(Math.abs(x));
    value +=
      ((20.0 * Math.sin(6.0 * x * PI) +
        20.0 * Math.sin(2.0 * x * PI)) *
        2.0) /
      3.0;
    value +=
      ((20.0 * Math.sin(x * PI) +
        40.0 * Math.sin((x / 3.0) * PI)) *
        2.0) /
      3.0;
    value +=
      ((150.0 * Math.sin((x / 12.0) * PI) +
        300.0 * Math.sin((x / 30.0) * PI)) *
        2.0) /
      3.0;
    return value;
  }

  function wgs84ToGcj02(latitude, longitude) {
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (
      !isFiniteCoordinate(lat) ||
      !isFiniteCoordinate(lng) ||
      isOutsideChina(lat, lng)
    ) {
      return { lat, lng };
    }

    let deltaLat = transformLatitude(lng - 105.0, lat - 35.0);
    let deltaLng = transformLongitude(lng - 105.0, lat - 35.0);
    const radLat = (lat / 180.0) * PI;
    let magic = Math.sin(radLat);
    magic = 1 - EE * magic * magic;
    const sqrtMagic = Math.sqrt(magic);
    deltaLat =
      (deltaLat * 180.0) /
      (((A * (1 - EE)) / (magic * sqrtMagic)) * PI);
    deltaLng =
      (deltaLng * 180.0) /
      ((A / sqrtMagic) * Math.cos(radLat) * PI);

    return { lat: lat + deltaLat, lng: lng + deltaLng };
  }

  // Find Hub currently renders every device as <gmp-advanced-marker>.
  // Observe only those marker nodes. Deliberately do not touch window.google or
  // the Maps loader: doing so can prevent Google Maps from initializing.
  const correctedMarkers = new WeakMap();

  function parsePositionAttribute(value) {
    const parts = String(value || "").split(",");
    if (parts.length !== 2) return null;
    const lat = Number(parts[0].trim());
    const lng = Number(parts[1].trim());
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }

  function almostEqual(a, b) {
    return Math.abs(a - b) < 1e-8;
  }

  function correctMarkerElement(target) {
    if (!(target instanceof Element)) return;
    const marker = target.matches("gmp-advanced-marker")
      ? target
      : target.closest("gmp-advanced-marker");
    if (!marker) return;

    const current = parsePositionAttribute(marker.getAttribute("position"));
    if (!current) return;

    const deviceNode = marker.querySelector(
      "[data-location-lat][data-location-lng]"
    );
    const deviceLat = Number(deviceNode?.getAttribute("data-location-lat"));
    const deviceLng = Number(deviceNode?.getAttribute("data-location-lng"));
    const source =
      Number.isFinite(deviceLat) && Number.isFinite(deviceLng)
        ? { lat: deviceLat, lng: deviceLng }
        : current;

    if (isOutsideChina(source.lat, source.lng)) return;
    const corrected = wgs84ToGcj02(source.lat, source.lng);
    const previous = correctedMarkers.get(marker);

    if (
      previous &&
      almostEqual(current.lat, previous.corrected.lat) &&
      almostEqual(current.lng, previous.corrected.lng) &&
      almostEqual(source.lat, previous.source.lat) &&
      almostEqual(source.lng, previous.source.lng)
    ) {
      return;
    }

    correctedMarkers.set(marker, { source, corrected });
    if (
      !almostEqual(current.lat, corrected.lat) ||
      !almostEqual(current.lng, corrected.lng)
    ) {
      marker.setAttribute("position", `${corrected.lat},${corrected.lng}`);
    }
  }

  function scan(root) {
    if (!(root instanceof Element || root instanceof Document)) return;
    if (root instanceof Element && root.matches("gmp-advanced-marker")) {
      correctMarkerElement(root);
    }
    for (const marker of root.querySelectorAll("gmp-advanced-marker")) {
      correctMarkerElement(marker);
    }
  }

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") {
        correctMarkerElement(record.target);
        continue;
      }
      for (const node of record.addedNodes) scan(node);
    }
  });

  observer.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["position", "data-location-lat", "data-location-lng"]
  });
  scan(document);
})();
