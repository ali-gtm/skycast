(function () {
  "use strict";

  var LOCATIONS_KEY = "skycast-locations";
  var ACTIVE_KEY = "skycast-active-location";
  var UNIT_KEY = "skycast-unit";
  var CACHE_PREFIX = "skycast-cache-";
  var INSTALL_DISMISS_KEY = "skycast-install-dismissed";
  var FORECAST_BASE = "https://api.open-meteo.com/v1/forecast";
  var GEOCODE_BASE = "https://geocoding-api.open-meteo.com/v1/search";
  var REVERSE_GEOCODE_BASE = "https://api.bigdatacloud.net/data/reverse-geocode-client";

  var WEATHER_CODES = {
    0: { label: "Clear sky", icon: "☀️", theme: "clear" },
    1: { label: "Mainly clear", icon: "🌤️", theme: "clear" },
    2: { label: "Partly cloudy", icon: "⛅", theme: "cloudy" },
    3: { label: "Overcast", icon: "☁️", theme: "cloudy" },
    45: { label: "Fog", icon: "🌫️", theme: "fog" },
    48: { label: "Rime fog", icon: "🌫️", theme: "fog" },
    51: { label: "Light drizzle", icon: "🌦️", theme: "rain" },
    53: { label: "Drizzle", icon: "🌦️", theme: "rain" },
    55: { label: "Dense drizzle", icon: "🌧️", theme: "rain" },
    56: { label: "Freezing drizzle", icon: "🌧️", theme: "rain" },
    57: { label: "Freezing drizzle", icon: "🌧️", theme: "rain" },
    61: { label: "Slight rain", icon: "🌧️", theme: "rain" },
    63: { label: "Rain", icon: "🌧️", theme: "rain" },
    65: { label: "Heavy rain", icon: "🌧️", theme: "rain" },
    66: { label: "Freezing rain", icon: "🌨️", theme: "rain" },
    67: { label: "Heavy freezing rain", icon: "🌨️", theme: "rain" },
    71: { label: "Slight snow", icon: "🌨️", theme: "snow" },
    73: { label: "Snow", icon: "❄️", theme: "snow" },
    75: { label: "Heavy snow", icon: "❄️", theme: "snow" },
    77: { label: "Snow grains", icon: "🌨️", theme: "snow" },
    80: { label: "Rain showers", icon: "🌦️", theme: "rain" },
    81: { label: "Rain showers", icon: "🌧️", theme: "rain" },
    82: { label: "Violent showers", icon: "⛈️", theme: "rain" },
    85: { label: "Snow showers", icon: "🌨️", theme: "snow" },
    86: { label: "Heavy snow showers", icon: "❄️", theme: "snow" },
    95: { label: "Thunderstorm", icon: "⛈️", theme: "storm" },
    96: { label: "Thunderstorm + hail", icon: "⛈️", theme: "storm" },
    99: { label: "Severe thunderstorm", icon: "⛈️", theme: "storm" }
  };

  var els = {
    skyBg: document.getElementById("skyBg"),
    decorLayer: document.getElementById("decorLayer"),
    searchBtn: document.getElementById("searchBtn"),
    unitBtn: document.getElementById("unitBtn"),
    locationChips: document.getElementById("locationChips"),
    loadingState: document.getElementById("loadingState"),
    permissionState: document.getElementById("permissionState"),
    errorState: document.getElementById("errorState"),
    errorText: document.getElementById("errorText"),
    errorSearchBtn: document.getElementById("errorSearchBtn"),
    useLocationBtn: document.getElementById("useLocationBtn"),
    searchInsteadBtn: document.getElementById("searchInsteadBtn"),
    weatherView: document.getElementById("weatherView"),
    heroLocation: document.getElementById("heroLocation"),
    heroStale: document.getElementById("heroStale"),
    heroIcon: document.getElementById("heroIcon"),
    heroTemp: document.getElementById("heroTemp"),
    heroCondition: document.getElementById("heroCondition"),
    heroFeelsLike: document.getElementById("heroFeelsLike"),
    statHumidity: document.getElementById("statHumidity"),
    statWind: document.getElementById("statWind"),
    statUv: document.getElementById("statUv"),
    hourlyRow: document.getElementById("hourlyRow"),
    dailyList: document.getElementById("dailyList"),
    searchModal: document.getElementById("searchModal"),
    citySearchInput: document.getElementById("citySearchInput"),
    searchResults: document.getElementById("searchResults"),
    searchHint: document.getElementById("searchHint"),
    installToast: document.getElementById("installToast"),
    installBtn: document.getElementById("installBtn"),
    dismissInstallBtn: document.getElementById("dismissInstallBtn")
  };

  var state = {
    locations: loadLocations(),
    activeId: loadActiveId(),
    unit: loadUnit(),
    rawData: {},
    requestToken: 0
  };

  // ---------- storage ----------

  function loadLocations() {
    try {
      var raw = localStorage.getItem(LOCATIONS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) { return []; }
  }

  function persistLocations() {
    try { localStorage.setItem(LOCATIONS_KEY, JSON.stringify(state.locations)); } catch (e) {}
  }

  function loadActiveId() {
    try { return localStorage.getItem(ACTIVE_KEY) || ""; } catch (e) { return ""; }
  }

  function persistActiveId() {
    try { localStorage.setItem(ACTIVE_KEY, state.activeId); } catch (e) {}
  }

  function loadUnit() {
    try { return localStorage.getItem(UNIT_KEY) === "fahrenheit" ? "fahrenheit" : "celsius"; } catch (e) { return "celsius"; }
  }

  function persistUnit() {
    try { localStorage.setItem(UNIT_KEY, state.unit); } catch (e) {}
  }

  function loadCache(id) {
    try {
      var raw = localStorage.getItem(CACHE_PREFIX + id);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function saveCache(id, data) {
    try {
      localStorage.setItem(CACHE_PREFIX + id, JSON.stringify({ fetchedAt: Date.now(), data: data }));
    } catch (e) {}
  }

  // ---------- unit helpers ----------

  function cToF(c) { return c * 9 / 5 + 32; }
  function kmhToMph(kmh) { return kmh * 0.621371; }

  function formatTemp(celsius) {
    var v = state.unit === "fahrenheit" ? cToF(celsius) : celsius;
    return Math.round(v) + "°";
  }

  function formatWind(kmh) {
    if (state.unit === "fahrenheit") return Math.round(kmhToMph(kmh)) + " mph";
    return Math.round(kmh) + " km/h";
  }

  // ---------- geocoding ----------

  function searchCities(query) {
    var url = GEOCODE_BASE + "?name=" + encodeURIComponent(query) + "&count=8&language=en&format=json";
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error("geocode failed");
      return res.json();
    }).then(function (json) { return json.results || []; });
  }

  function reverseGeocode(lat, lon) {
    var url = REVERSE_GEOCODE_BASE + "?latitude=" + lat + "&longitude=" + lon + "&localityLanguage=en";
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error("reverse geocode failed");
      return res.json();
    }).then(function (json) {
      return json.city || json.locality || json.principalSubdivision || "My Location";
    }).catch(function () { return "My Location"; });
  }

  // ---------- weather fetch ----------

  function fetchWeather(lat, lon) {
    var url = FORECAST_BASE +
      "?latitude=" + lat + "&longitude=" + lon +
      "&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m" +
      "&hourly=temperature_2m,weather_code,precipitation_probability" +
      "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max" +
      "&timezone=auto&forecast_days=7";
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error("forecast failed: " + res.status);
      return res.json();
    });
  }

  // ---------- location management ----------

  function locationId(lat, lon) {
    return lat.toFixed(2) + "_" + lon.toFixed(2);
  }

  function addLocation(loc) {
    var existing = state.locations.filter(function (l) { return l.id === loc.id; })[0];
    if (!existing) {
      state.locations.push(loc);
      persistLocations();
    }
    setActiveLocation(loc.id, true);
  }

  function removeLocation(id) {
    if (!window.confirm("Remove this location?")) return;
    state.locations = state.locations.filter(function (l) { return l.id !== id; });
    persistLocations();
    try { localStorage.removeItem(CACHE_PREFIX + id); } catch (e) {}
    if (state.activeId === id) {
      if (state.locations.length > 0) {
        setActiveLocation(state.locations[0].id, true);
      } else {
        state.activeId = "";
        persistActiveId();
        renderLocationChips();
        showState("permission");
      }
    } else {
      renderLocationChips();
    }
  }

  function setActiveLocation(id, forceFetch) {
    state.activeId = id;
    persistActiveId();
    renderLocationChips();
    var loc = state.locations.filter(function (l) { return l.id === id; })[0];
    if (!loc) return;
    loadWeatherFor(loc, forceFetch);
  }

  // ---------- decor ----------

  function skyClassFor(theme, isDay) {
    if (theme === "clear" || theme === "cloudy" || theme === "rain") {
      return "sky-" + theme + "-" + (isDay ? "day" : "night");
    }
    return "sky-" + theme;
  }

  function renderDecor(theme, isDay) {
    var layer = els.decorLayer;
    layer.innerHTML = "";
    var frag = document.createDocumentFragment();

    if (theme === "clear" && !isDay) {
      for (var i = 0; i < 40; i++) {
        var star = document.createElement("div");
        star.className = "decor-star";
        star.style.left = Math.random() * 100 + "%";
        star.style.top = Math.random() * 65 + "%";
        star.style.animationDuration = (2 + Math.random() * 3) + "s";
        star.style.animationDelay = (Math.random() * 3) + "s";
        frag.appendChild(star);
      }
    }

    if (theme === "cloudy" || theme === "fog") {
      var count = theme === "fog" ? 5 : 4;
      for (var c = 0; c < count; c++) {
        var cloud = document.createElement("div");
        cloud.className = "decor-cloud";
        var size = 80 + Math.random() * 120;
        cloud.style.width = size + "px";
        cloud.style.height = (size * 0.5) + "px";
        cloud.style.top = (Math.random() * 50) + "%";
        cloud.style.animationDuration = (40 + Math.random() * 40) + "s";
        cloud.style.animationDelay = "-" + (Math.random() * 40) + "s";
        cloud.style.opacity = theme === "fog" ? "0.35" : "0.55";
        frag.appendChild(cloud);
      }
    }

    if (theme === "rain" || theme === "storm") {
      if (theme === "storm") {
        for (var sc = 0; sc < 3; sc++) {
          var scloud = document.createElement("div");
          scloud.className = "decor-cloud";
          var ssize = 140 + Math.random() * 100;
          scloud.style.width = ssize + "px";
          scloud.style.height = (ssize * 0.5) + "px";
          scloud.style.top = (Math.random() * 25) + "%";
          scloud.style.animationDuration = (50 + Math.random() * 30) + "s";
          scloud.style.opacity = "0.4";
          frag.appendChild(scloud);
        }
      }
      for (var r = 0; r < 26; r++) {
        var drop = document.createElement("div");
        drop.className = "decor-drop";
        drop.style.left = Math.random() * 100 + "%";
        drop.style.animationDuration = (0.6 + Math.random() * 0.5) + "s";
        drop.style.animationDelay = (Math.random() * 1) + "s";
        frag.appendChild(drop);
      }
    }

    if (theme === "snow") {
      for (var f = 0; f < 26; f++) {
        var flake = document.createElement("div");
        flake.className = "decor-flake";
        var s = 3 + Math.random() * 4;
        flake.style.width = s + "px";
        flake.style.height = s + "px";
        flake.style.left = Math.random() * 100 + "%";
        flake.style.animationDuration = (6 + Math.random() * 6) + "s";
        flake.style.animationDelay = (Math.random() * 6) + "s";
        frag.appendChild(flake);
      }
    }

    layer.appendChild(frag);
  }

  // ---------- rendering ----------

  function showState(name) {
    els.loadingState.classList.toggle("hidden", name !== "loading");
    els.permissionState.classList.toggle("hidden", name !== "permission");
    els.errorState.classList.toggle("hidden", name !== "error");
    els.weatherView.classList.toggle("hidden", name !== "weather");
  }

  function renderLocationChips() {
    els.locationChips.innerHTML = "";
    var frag = document.createDocumentFragment();
    state.locations.forEach(function (loc) {
      var chip = document.createElement("div");
      chip.className = "loc-chip" + (loc.id === state.activeId ? " active" : "");
      var labelSpan = document.createElement("span");
      labelSpan.textContent = loc.label;
      chip.appendChild(labelSpan);
      if (state.locations.length > 1) {
        var del = document.createElement("span");
        del.textContent = " ×";
        del.style.marginLeft = "6px";
        del.style.opacity = "0.6";
        del.addEventListener("click", function (e) {
          e.stopPropagation();
          removeLocation(loc.id);
        });
        chip.appendChild(del);
      }
      chip.addEventListener("click", function () { setActiveLocation(loc.id); });
      frag.appendChild(chip);
    });
    var addChip = document.createElement("div");
    addChip.className = "loc-chip add-chip";
    addChip.textContent = "+";
    addChip.addEventListener("click", openSearch);
    frag.appendChild(addChip);
    els.locationChips.appendChild(frag);
  }

  function formatHour(isoStr, isFirst) {
    if (isFirst) return "Now";
    var hour = parseInt(isoStr.slice(11, 13), 10);
    var suffix = hour >= 12 ? "PM" : "AM";
    var h12 = hour % 12;
    if (h12 === 0) h12 = 12;
    return h12 + " " + suffix;
  }

  function formatDayName(dateStr, index) {
    if (index === 0) return "Today";
    var d = new Date(dateStr + "T00:00:00");
    return d.toLocaleDateString(undefined, { weekday: "short" });
  }

  function renderWeather(loc, data, isStale) {
    var current = data.current;
    var meta = WEATHER_CODES[current.weather_code] || WEATHER_CODES[0];
    var isDay = current.is_day === 1;

    var skyClass = skyClassFor(meta.theme, isDay);
    if (!els.skyBg.classList.contains(skyClass)) {
      els.skyBg.className = "sky-bg " + skyClass;
      renderDecor(meta.theme, isDay);
    }

    els.heroLocation.textContent = loc.label;
    els.heroStale.classList.toggle("hidden", !isStale);
    els.heroIcon.textContent = meta.icon;
    els.heroTemp.textContent = formatTemp(current.temperature_2m);
    els.heroCondition.textContent = meta.label;
    els.heroFeelsLike.textContent = "Feels like " + formatTemp(current.apparent_temperature);
    els.statHumidity.textContent = Math.round(current.relative_humidity_2m) + "%";
    els.statWind.textContent = formatWind(current.wind_speed_10m);
    els.statUv.textContent = data.daily && data.daily.uv_index_max ? Math.round(data.daily.uv_index_max[0]) : "--";

    renderHourly(data.hourly);
    renderDaily(data.daily);

    showState("weather");
  }

  function renderHourly(hourly) {
    els.hourlyRow.innerHTML = "";
    if (!hourly || !hourly.time) return;
    var nowIso = new Date().toISOString().slice(0, 13);
    var startIdx = 0;
    for (var i = 0; i < hourly.time.length; i++) {
      if (hourly.time[i].slice(0, 13) >= nowIso) { startIdx = i; break; }
    }
    var frag = document.createDocumentFragment();
    for (var h = startIdx; h < Math.min(startIdx + 24, hourly.time.length); h++) {
      var meta = WEATHER_CODES[hourly.weather_code[h]] || WEATHER_CODES[0];
      var card = document.createElement("div");
      card.className = "hour-card glass";
      card.innerHTML =
        '<p class="hour-time">' + formatHour(hourly.time[h], h === startIdx) + '</p>' +
        '<p class="hour-icon">' + meta.icon + '</p>' +
        '<p class="hour-temp">' + formatTemp(hourly.temperature_2m[h]) + '</p>';
      frag.appendChild(card);
    }
    els.hourlyRow.appendChild(frag);
  }

  function renderDaily(daily) {
    els.dailyList.innerHTML = "";
    if (!daily || !daily.time) return;
    var mins = daily.temperature_2m_min, maxs = daily.temperature_2m_max;
    var weekMin = Math.min.apply(null, mins);
    var weekMax = Math.max.apply(null, maxs);
    var range = Math.max(weekMax - weekMin, 1);

    var frag = document.createDocumentFragment();
    for (var i = 0; i < daily.time.length; i++) {
      var meta = WEATHER_CODES[daily.weather_code[i]] || WEATHER_CODES[0];
      var leftPct = ((mins[i] - weekMin) / range) * 100;
      var widthPct = ((maxs[i] - mins[i]) / range) * 100;
      widthPct = Math.max(widthPct, 8);

      var row = document.createElement("div");
      row.className = "day-row glass";
      row.innerHTML =
        '<span class="day-name">' + formatDayName(daily.time[i], i) + '</span>' +
        '<span class="day-icon">' + meta.icon + '</span>' +
        '<span class="day-rain">' + (daily.precipitation_probability_max ? Math.round(daily.precipitation_probability_max[i]) + "%" : "") + '</span>' +
        '<span class="day-range">' +
          '<span class="day-low">' + formatTemp(mins[i]) + '</span>' +
          '<span class="day-bar-track"><span class="day-bar-fill" style="left:' + leftPct + '%;width:' + widthPct + '%"></span></span>' +
          '<span class="day-high">' + formatTemp(maxs[i]) + '</span>' +
        '</span>';
      frag.appendChild(row);
    }
    els.dailyList.appendChild(frag);
  }

  // ---------- load weather (cache-first, then network) ----------

  function loadWeatherFor(loc, forceFetch) {
    var token = ++state.requestToken;
    var cached = loadCache(loc.id);

    if (cached) {
      renderWeather(loc, cached.data, true);
    } else {
      showState("loading");
    }

    fetchWeather(loc.lat, loc.lon).then(function (data) {
      if (token !== state.requestToken) return;
      saveCache(loc.id, data);
      renderWeather(loc, data, false);
    }).catch(function () {
      if (token !== state.requestToken) return;
      if (cached) {
        renderWeather(loc, cached.data, true);
      } else {
        els.errorText.textContent = "Couldn't load weather. Check your connection and try again.";
        showState("error");
      }
    });
  }

  // ---------- geolocation ----------

  function attemptAutoLocate() {
    if (!navigator.geolocation) {
      showState("permission");
      return;
    }
    showState("loading");
    navigator.geolocation.getCurrentPosition(function (pos) {
      var lat = pos.coords.latitude, lon = pos.coords.longitude;
      reverseGeocode(lat, lon).then(function (label) {
        addLocation({ id: "current", label: label, lat: lat, lon: lon, isCurrent: true });
      });
    }, function () {
      showState("permission");
    }, { timeout: 10000 });
  }

  els.useLocationBtn.addEventListener("click", attemptAutoLocate);
  els.searchInsteadBtn.addEventListener("click", openSearch);
  els.errorSearchBtn.addEventListener("click", openSearch);

  // ---------- search modal ----------

  function openSearch() {
    els.citySearchInput.value = "";
    els.searchResults.innerHTML = "";
    els.searchHint.classList.remove("hidden");
    els.searchModal.classList.remove("hidden");
    setTimeout(function () { els.citySearchInput.focus(); }, 100);
  }

  function closeSearch() {
    els.searchModal.classList.add("hidden");
  }

  els.searchBtn.addEventListener("click", openSearch);

  var searchDebounce = null;
  els.citySearchInput.addEventListener("input", function () {
    var q = els.citySearchInput.value.trim();
    clearTimeout(searchDebounce);
    if (q.length < 2) {
      els.searchResults.innerHTML = "";
      els.searchHint.classList.remove("hidden");
      return;
    }
    els.searchHint.classList.add("hidden");
    searchDebounce = setTimeout(function () {
      searchCities(q).then(function (results) {
        renderSearchResults(results);
      }).catch(function () {
        els.searchResults.innerHTML = "";
        els.searchHint.textContent = "Search failed. Check your connection.";
        els.searchHint.classList.remove("hidden");
      });
    }, 350);
  });

  function renderSearchResults(results) {
    els.searchResults.innerHTML = "";
    if (results.length === 0) {
      els.searchHint.textContent = "No cities found.";
      els.searchHint.classList.remove("hidden");
      return;
    }
    var frag = document.createDocumentFragment();
    results.forEach(function (r) {
      var row = document.createElement("div");
      row.className = "search-result-row";
      var sub = [r.admin1, r.country].filter(Boolean).join(", ");
      row.innerHTML =
        '<span class="search-result-name">' + r.name + '</span>' +
        '<span class="search-result-sub">' + sub + '</span>';
      row.addEventListener("click", function () {
        addLocation({ id: locationId(r.latitude, r.longitude), label: r.name, lat: r.latitude, lon: r.longitude, isCurrent: false });
        closeSearch();
      });
      frag.appendChild(row);
    });
    els.searchResults.appendChild(frag);
  }

  Array.prototype.forEach.call(document.querySelectorAll("[data-close]"), function (el) {
    el.addEventListener("click", closeSearch);
  });

  // ---------- unit toggle ----------

  function renderUnitBtn() {
    els.unitBtn.textContent = state.unit === "fahrenheit" ? "°F" : "°C";
  }

  els.unitBtn.addEventListener("click", function () {
    state.unit = state.unit === "fahrenheit" ? "celsius" : "fahrenheit";
    persistUnit();
    renderUnitBtn();
    var loc = state.locations.filter(function (l) { return l.id === state.activeId; })[0];
    var cached = loc ? loadCache(loc.id) : null;
    if (loc && cached) renderWeather(loc, cached.data, false);
  });

  // ---------- install prompt ----------

  var deferredInstallPrompt = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredInstallPrompt = e;
    var dismissed = false;
    try { dismissed = localStorage.getItem(INSTALL_DISMISS_KEY) === "1"; } catch (err) {}
    if (!dismissed) els.installToast.classList.remove("hidden");
  });

  els.installBtn.addEventListener("click", function () {
    els.installToast.classList.add("hidden");
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      deferredInstallPrompt = null;
    }
  });

  els.dismissInstallBtn.addEventListener("click", function () {
    els.installToast.classList.add("hidden");
    try { localStorage.setItem(INSTALL_DISMISS_KEY, "1"); } catch (e) {}
  });

  // ---------- service worker ----------

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./service-worker.js").catch(function () {});
    });
  }

  // ---------- init ----------

  renderUnitBtn();
  renderLocationChips();

  if (state.locations.length === 0) {
    attemptAutoLocate();
  } else {
    var active = state.locations.filter(function (l) { return l.id === state.activeId; })[0] || state.locations[0];
    state.activeId = active.id;
    persistActiveId();
    renderLocationChips();
    loadWeatherFor(active);
  }
})();
