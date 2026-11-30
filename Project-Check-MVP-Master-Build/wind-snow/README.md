# wind-snow

Site wind and snow loads for the Stage 1 free report card (guidance only). Plain JavaScript, no build step; runs in the browser and in Node.

- `wind-snow.js` – calculation and lookups (`ProjectCheckWindSnow`). Port of the approved reference tool: qp at ze = h, town/country from ONS built-up areas (NI always country), vb,map from the NA Fig NA.1 contours at the exact point, snow zone at the exact point (highest within 5 km), sk = 0.1Z+0.2+(A-100)/525, roof snow = mu1 x sk. Missing or invalid input gives `UNKNOWN` with a reason; nothing is guessed.
- `card.js`, `card.css` – the "Wind and snow at your site" card and where it reads the building sizes and site pin from.
- `check.js` – quick offline check: `node wind-snow/check.js`.
- `data/` – bundled map and table data (JSON): wind contours, snow-zone raster (run-length encoded), ce NA.7, ceT NA.8, simplified GB coastline.
- `../api/site-height.js` – server function for site height (OpenTopoData EU-DEM 25 m, Open-Meteo as back-up).

Online lookups: postcodes.io (postcode to position, only when there is no map pin), ONS Built-up Areas 2022 (town), `/api/site-height` (height).

Credits: postcodes.io / OS data, OGL v3.0; ONS Built-up Areas 2022, OGL v3.0; OpenStreetMap contributors, ODbL 1.0 (coastline, simplified to 100 m); EU-DEM v1.1 / Copernicus (height) and Open-Meteo (CC BY 4.0).
