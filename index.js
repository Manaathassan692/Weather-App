/* ---------------- CONFIG ---------------- */
const API_KEY = "REPLACE_WITH_YOUR_OPENWEATHER_API_KEY";
/* ---------------------------------------- */

const searchBtn = document.getElementById('searchBtn');
const searchInput = document.getElementById('searchInput');
const suggestionsEl = document.getElementById('suggestions');
const toggleTheme = document.getElementById('toggleTheme');

const cityEl = document.getElementById('city');
const descEl = document.getElementById('desc');
const tempEl = document.getElementById('temp');
const iconEl = document.getElementById('icon');
const humidityEl = document.getElementById('humidity');
const windEl = document.getElementById('wind');
const feelsEl = document.getElementById('feels');
const forecastEl = document.getElementById('forecast');
const hero = document.getElementById('hero');
const extra = document.getElementById('extra');
const flagImg = document.getElementById('flag');
const favBtn = document.getElementById('favBtn');
const favListEl = document.getElementById('favList');

let countries = []; // from REST Countries
let favorites = JSON.parse(localStorage.getItem('pw_favs') || '[]');
let lastQuery = null;

/* ---------- Helpers ---------- */
function showSuggestions(list) {
  if (!list.length) { suggestionsEl.style.display='none'; return; }
  suggestionsEl.innerHTML = list.map(item => {
    const country = item.cca2 ? `${item.name.common} (${item.cca2})` : item.name;
    return `<li data-cca2="${item.cca2}" data-name="${item.name.common}">
      <strong>${item.name.common}</strong>
      <small>${item.region || ''} ${item.cca2?'- '+item.cca2:''}</small>
    </li>`;
  }).join('');
  suggestionsEl.style.display='block';
}

function hideSuggestions(){ suggestionsEl.style.display='none'; }

function chooseWeatherStyle(main, iconCode) {
  main = (main || '').toLowerCase();
  if (main.includes('cloud')) return { cls: 'cloudy', emoji: '☁️' };
  if (main.includes('rain') || main.includes('drizzle')) return { cls: 'rainy', emoji: '🌧️' };
  if (main.includes('snow')) return { cls: 'snowy', emoji: '❄️' };
  if (main.includes('clear')) {
    const isNight = iconCode && iconCode.endsWith('n');
    return { cls: isNight ? 'night' : 'sunny', emoji: isNight ? '🌙' : '☀️' };
  }
  return { cls: 'cloudy', emoji: '☁️' };
}

function saveFavorites(){ localStorage.setItem('pw_favs', JSON.stringify(favorites)); renderFavs(); }
function renderFavs(){
  favListEl.innerHTML = favorites.map(f => `<li>
    <span>${f}</span>
    <div>
      <button class="fav-open" data-q="${f}">Open</button>
      <button class="fav-remove" data-q="${f}">✖</button>
    </div>
  </li>`).join('') || '<li style="opacity:0.8">No favorites yet</li>';
  // attach events
  document.querySelectorAll('.fav-open').forEach(b => b.onclick = e => fetchWeather(e.target.dataset.q));
  document.querySelectorAll('.fav-remove').forEach(b => {
    b.onclick = e => {
      favorites = favorites.filter(x => x !== e.target.dataset.q);
      saveFavorites();
    }
  });
}

/* ---------- Countries (REST) ---------- */
async function loadCountries(){
  try {
    const resp = await fetch('https://restcountries.com/v3.1/all');
    const data = await resp.json();
    // sort by name
    countries = data.sort((a,b) => a.name.common.localeCompare(b.name.common));
  } catch (e) {
    console.warn('Could not load countries list', e);
  }
}

/* ---------- Autocomplete ---------- */
searchInput.addEventListener('input', (e) => {
  const q = e.target.value.trim().toLowerCase();
  if (!q) { hideSuggestions(); return; }
  const matches = countries.filter(c => 
    c.name.common.toLowerCase().includes(q) ||
    (c.cca2 && c.cca2.toLowerCase().includes(q)) ||
    (c.name.official && c.name.official.toLowerCase().includes(q))
  ).slice(0,8);
  if (matches.length) showSuggestions(matches);
  else hideSuggestions();
});

suggestionsEl.addEventListener('click', (e) => {
  const li = e.target.closest('li');
  if (!li) return;
  const name = li.dataset.name;
  searchInput.value = name;
  hideSuggestions();
});

/* Click outside suggestions to close */
document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-wrap')) hideSuggestions();
});

/* ---------- Search ---------- */
searchBtn.addEventListener('click', () => {
  const q = searchInput.value.trim();
  if (!q) return;
  fetchWeather(q);
});
searchInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') searchBtn.click(); });

/* ---------- Favorite button ---------- */
favBtn.addEventListener('click', () => {
  if (!lastQuery) return;
  if (!favorites.includes(lastQuery)) favorites.unshift(lastQuery);
  // keep max 8
  favorites = [...new Set(favorites)].slice(0,8);
  saveFavorites();
  favBtn.textContent = '♥';
  setTimeout(()=> favBtn.textContent = '♡', 800);
});

/* ---------- Theme ---------- */
toggleTheme.addEventListener('click', () => {
  document.documentElement.classList.toggle('dark');
  toggleTheme.textContent = document.documentElement.classList.contains('dark') ? 'Light' : 'Dark';
});

/* ---------- Fetch Weather ---------- */
/*
Behavior:
- If query includes comma: "city, country" -> try to map country to cca2 and use q=city,cca2
- If query matches a country name only -> use country's capital
- Else assume city name
*/
async function fetchWeather(query) {
  if (!API_KEY || API_KEY === 'REPLACE_WITH_YOUR_OPENWEATHER_API_KEY') {
    extra.innerHTML = '<strong style="color:#d97706">API key not set.</strong> Put your OpenWeather API key into <code>script.js</code>.';
    return;
  }

  lastQuery = query;
  extra.textContent = 'Loading…';
  cityEl.textContent = 'Loading…';
  descEl.textContent = '';
  tempEl.textContent = '--°C';
  iconEl.textContent = '⏳';
  forecastEl.innerHTML = '';

  // parse query
  let q = query;
  let countryCode = null;

  if (query.includes(',')) {
    // e.g. "Mogadishu, Somalia" or "Paris, FR"
    const parts = query.split(',').map(p => p.trim());
    const city = parts[0];
    const countryPart = (parts[1] || '').toLowerCase();
    // try match country code or name
    const match = countries.find(c => c.cca2 && c.cca2.toLowerCase() === countryPart.toLowerCase() 
      || c.name.common.toLowerCase() === countryPart.toLowerCase()
      || (c.name.official && c.name.official.toLowerCase() === countryPart.toLowerCase()));
    if (match) countryCode = match.cca2;
    q = countryCode ? `${city},${countryCode}` : city;
  } else {
    // check if user typed a country name exactly
    const match = countries.find(c => c.name.common.toLowerCase() === query.toLowerCase());
    if (match) {
      // use capital if available
      if (match.capital && match.capital.length) {
        q = `${match.capital[0]},${match.cca2}`;
      } else {
        q = match.name.common;
      }
    }
  }

  try {
    // current weather
    const cwResp = await fetch(`https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(q)}&units=metric&appid=${API_KEY}`);
    if (!cwResp.ok) throw new Error('City not found');
    const cw = await cwResp.json();

    // set fields
    const countryCodeResp = (cw.sys && cw.sys.country) || null;
    const countryInfo = countries.find(c => c.cca2 === countryCodeResp) || null;
    const cityName = `${cw.name}${countryCodeResp ? ', ' + countryCodeResp : ''}`;
    const desc = cw.weather && cw.weather[0] ? cw.weather[0].description : '';
    const main = cw.weather && cw.weather[0] ? cw.weather[0].main : '';
    const iconCode = cw.weather && cw.weather[0] ? cw.weather[0].icon : '';

    cityEl.textContent = cityName;
    descEl.textContent = desc.replace(/\b\w/g, l => l.toUpperCase());
    tempEl.textContent = `${Math.round(cw.main.temp)}°C`;
    humidityEl.textContent = cw.main.humidity;
    windEl.textContent = cw.wind.speed;
    feelsEl.textContent = Math.round(cw.main.feels_like);
    iconEl.textContent = chooseWeatherStyle(main, iconCode).emoji;

    // flag
    if (countryInfo && countryInfo.flags && countryInfo.flags.svg) {
      flagImg.src = countryInfo.flags.svg;
      flagImg.alt = countryInfo.name.common + ' flag';
      flagImg.style.display = 'block';
    } else {
      flagImg.style.display = 'none';
    }

    // hero class
    const style = chooseWeatherStyle(main, iconCode);
    hero.className = 'hero ' + style.cls;

    // forecast (5-day) -> use forecast endpoint
    const fcResp = await fetch(`https://api.openweathermap.org/data/2.5/forecast?q=${encodeURIComponent(q)}&units=metric&appid=${API_KEY}`);
    if (fcResp.ok) {
      const fc = await fcResp.json();
      // group by date and pick noon or middle
      const byDate = {};
      fc.list.forEach(item => {
        const d = item.dt_txt.split(' ')[0];
        if (!byDate[d]) byDate[d] = [];
        byDate[d].push(item);
      });
      const dates = Object.keys(byDate).slice(0,6); // today + next 5
      const days = dates.map(d => {
        const choices = byDate[d];
        let chosen = choices.find(x => x.dt_txt.includes('12:00:00')) || choices[Math.floor(choices.length/2)];
        return chosen;
      });

      // render cards
      let html = '';
      days.forEach(item => {
        const dt = new Date(item.dt_txt);
        const opts = { weekday: 'short', month: 'short', day: 'numeric' };
        const label = dt.toLocaleDateString(undefined, opts);
        const t = Math.round(item.main.temp);
        const wmain = item.weather[0].main;
        const icon = chooseWeatherStyle(wmain, item.weather[0].icon).emoji;
        html += `
          <div class="day">
            <div class="ddate">${label}</div>
            <div class="dicon">${icon}</div>
            <div class="dtemp">${t}°C</div>
            <div class="dinfo">${item.weather[0].description}</div>
          </div>
        `;
      });
      forecastEl.innerHTML = html;
    } else {
      forecastEl.innerHTML = `<div class="day"><div class="ddate">No forecast</div></div>`;
    }

    extra.textContent = `Last updated: ${new Date().toLocaleString()}`;
  } catch (err) {
    cityEl.textContent = 'Error';
    descEl.textContent = err.message || 'Could not fetch weather';
    tempEl.textContent = '--°C';
    iconEl.textContent = '⚠️';
    forecastEl.innerHTML = '';
    extra.textContent = '';
  }
}

/* ---------- On load ---------- */
window.addEventListener('load', async () => {
  renderFavs();
  await loadCountries();

  // try load user's location weather (if key present)
  if (navigator.geolocation && API_KEY && API_KEY !== 'REPLACE_WITH_YOUR_OPENWEATHER_API_KEY') {
    navigator.geolocation.getCurrentPosition(async pos => {
      const { latitude, longitude } = pos.coords;
      try {
        const resp = await fetch(`https://api.openweathermap.org/data/2.5/weather?lat=${latitude}&lon=${longitude}&units=metric&appid=${API_KEY}`);
        if (!resp.ok) return;
        const data = await resp.json();
        const q = `${data.name},${data.sys.country}`;
        fetchWeather(q);
      } catch (e) { /* ignore */ }
    }, ()=>{});
  }
});
