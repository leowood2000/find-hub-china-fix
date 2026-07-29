(() => {
  "use strict";

  const FLAG = "__findHubChinaCoordinateFixV3";
  if (window[FLAG]) return;
  window[FLAG] = true;
  const MAPS_HOOK_FLAG = "__findHubChinaCoordinateFixMapsHookV1";
  const CIRCLE_CLASS_FLAG = "__findHubChinaCoordinateFixCircleClassV1";
  const CIRCLE_PROTOTYPE_FLAG =
    "__findHubChinaCoordinateFixCirclePrototypeV1";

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

  function readLatLng(value) {
    if (!value) return null;
    const lat =
      typeof value.lat === "function" ? Number(value.lat()) : Number(value.lat);
    const lng =
      typeof value.lng === "function" ? Number(value.lng()) : Number(value.lng);
    return isFiniteCoordinate(lat) && isFiniteCoordinate(lng)
      ? { lat, lng }
      : null;
  }

  function convertLatLng(value) {
    const source = readLatLng(value);
    if (!source || isOutsideChina(source.lat, source.lng)) {
      return { source, corrected: value };
    }
    return {
      source,
      corrected: wgs84ToGcj02(source.lat, source.lng)
    };
  }

  // Find Hub draws the accuracy area with google.maps.Circle on a canvas
  // overlay. Moving only <gmp-advanced-marker> therefore leaves the circle at
  // the WGS-84 coordinate. Hook the Maps library before Find Hub constructs the
  // circle and convert both its initial center and later center updates.
  const correctedCircles = new WeakMap();

  function correctCircleCenter(circle, value) {
    const current = readLatLng(value);
    const previous = correctedCircles.get(circle);
    if (
      current &&
      previous &&
      almostEqual(current.lat, previous.corrected.lat) &&
      almostEqual(current.lng, previous.corrected.lng)
    ) {
      return value;
    }

    const converted = convertLatLng(value);
    if (converted.source && converted.corrected !== value) {
      correctedCircles.set(circle, {
        source: converted.source,
        corrected: converted.corrected
      });
    } else {
      correctedCircles.delete(circle);
    }
    return converted.corrected;
  }

  function correctCircleOptions(circle, options) {
    if (!options || typeof options !== "object" || !("center" in options)) {
      return options;
    }
    return {
      ...options,
      center: correctCircleCenter(circle, options.center)
    };
  }

  function patchCirclePrototype(CircleClass) {
    const prototype = CircleClass?.prototype;
    if (!prototype || prototype[CIRCLE_PROTOTYPE_FLAG]) return;

    const originalSetCenter = prototype.setCenter;
    if (typeof originalSetCenter === "function") {
      prototype.setCenter = function (center) {
        return originalSetCenter.call(
          this,
          correctCircleCenter(this, center)
        );
      };
    }

    const originalSetOptions = prototype.setOptions;
    if (typeof originalSetOptions === "function") {
      prototype.setOptions = function (options) {
        return originalSetOptions.call(
          this,
          correctCircleOptions(this, options)
        );
      };
    }

    Object.defineProperty(prototype, CIRCLE_PROTOTYPE_FLAG, {
      value: true
    });
  }

  function wrapCircleClass(CircleClass) {
    if (
      typeof CircleClass !== "function" ||
      CircleClass[CIRCLE_CLASS_FLAG]
    ) {
      return CircleClass;
    }

    patchCirclePrototype(CircleClass);
    const WrappedCircle = new Proxy(CircleClass, {
      construct(target, args, newTarget) {
        const originalOptions = args[0];
        const converted = convertLatLng(originalOptions?.center);
        const options =
          converted.source && converted.corrected !== originalOptions.center
            ? { ...originalOptions, center: converted.corrected }
            : originalOptions;
        const instance = Reflect.construct(
          target,
          [options, ...args.slice(1)],
          newTarget === WrappedCircle ? target : newTarget
        );
        if (converted.source && converted.corrected !== originalOptions.center) {
          correctedCircles.set(instance, {
            source: converted.source,
            corrected: converted.corrected
          });
        }
        return instance;
      }
    });
    Object.defineProperty(WrappedCircle, CIRCLE_CLASS_FLAG, { value: true });
    return WrappedCircle;
  }

  function patchMapsLibrary(library) {
    const CircleClass = library?.Circle;
    if (typeof CircleClass !== "function" || CircleClass[CIRCLE_CLASS_FLAG]) {
      return library;
    }

    const WrappedCircle = wrapCircleClass(CircleClass);
    try {
      library.Circle = WrappedCircle;
    } catch {
      // Some Maps library namespace objects are read-only. importLibrary is
      // wrapped below so callers still receive the corrected constructor.
    }
    if (library.Circle === WrappedCircle) return library;

    // A Proxy cannot legally replace a frozen, non-configurable property on
    // its target. Use a separate facade so module namespace invariants remain
    // intact while all other exports still resolve to the original library.
    const facade = Object.create(Object.getPrototypeOf(library));
    for (const property of Reflect.ownKeys(library)) {
      Object.defineProperty(facade, property, {
        configurable: true,
        enumerable: Object.prototype.propertyIsEnumerable.call(
          library,
          property
        ),
        get() {
          return property === "Circle"
            ? WrappedCircle
            : Reflect.get(library, property);
        }
      });
    }
    return facade;
  }

  function installMapsHook() {
    const maps = window.google?.maps;
    if (!maps) return false;

    if (
      typeof maps.importLibrary === "function" &&
      !maps.importLibrary[MAPS_HOOK_FLAG]
    ) {
      const originalImportLibrary = maps.importLibrary;
      const wrappedImportLibrary = function (...args) {
        return originalImportLibrary.apply(this, args).then((library) => {
          if (args[0] !== "maps") return library;
          const patchedLibrary = patchMapsLibrary(library);
          patchMapsLibrary(window.google?.maps);
          return patchedLibrary;
        });
      };
      Object.defineProperty(wrappedImportLibrary, MAPS_HOOK_FLAG, {
        value: true
      });
      try {
        maps.importLibrary = wrappedImportLibrary;
      } catch {
        return false;
      }
    }

    patchMapsLibrary(maps);
    return Boolean(maps.importLibrary?.[MAPS_HOOK_FLAG]);
  }

  // The inline Maps loader installs importLibrary before it downloads the API.
  // A short-lived poll catches that stub early enough to wrap the promise used
  // by Find Hub without keeping a permanent timer on the page.
  let mapsHookAttempts = 0;
  const mapsHookTimer = setInterval(() => {
    mapsHookAttempts += 1;
    if (installMapsHook() || mapsHookAttempts >= 1000) {
      clearInterval(mapsHookTimer);
    }
  }, 1);

  // Find Hub currently renders every device as <gmp-advanced-marker>.
  // Observe only those marker nodes; the Maps hook above is limited to Circle
  // and leaves the loader, map, marker implementation, and basemap unchanged.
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
