import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const csvPath = path.join(root, "public/data/data_center_hybrid.csv");
const geonamesPath = path.join(root, "data/geonames/cities500.txt");
const outputPath = path.join(root, "public/data/city_coordinates.json");

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n") { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; }
    else field += char;
  }
  if (field || row.length) { row.push(field.replace(/\r$/, "")); rows.push(row); }
  return rows;
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function normalize(value) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/['’`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

const displayNames = new Intl.DisplayNames(["en"], { type: "region" });
const countryCodes = new Map();
for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
  const code = String.fromCharCode(a, b), name = displayNames.of(code);
  if (name && name !== code) countryCodes.set(normalize(name), code);
}
for (const [name, code] of Object.entries({
  "united states": "US", "united kingdom": "GB", "south korea": "KR",
  "russia": "RU", "taiwan": "TW", "hong kong": "HK", "czech republic": "CZ",
  "turkey": "TR", "vietnam": "VN", "iran": "IR", "tanzania": "TZ",
  "bolivia": "BO", "venezuela": "VE", "brunei": "BN", "laos": "LA",
  "moldova": "MD", "syria": "SY", "palestine": "PS", "cote divoire": "CI",
  "puerto rico": "PR"
})) countryCodes.set(normalize(name), code);

const table = parseCsv(await fs.readFile(csvPath, "utf8"));
const headers = table[0];
const cityIndex = headers.indexOf("City"), countryIndex = headers.indexOf("Country");
if (cityIndex < 0 || countryIndex < 0) throw new Error("CSV needs City and Country columns");

const locations = new Map();
for (const row of table.slice(1)) {
  const city = row[cityIndex].trim(), country = row[countryIndex].trim();
  const countryCode = countryCodes.get(normalize(country));
  if (!countryCode) continue;
  locations.set(`${normalize(city)}|${countryCode}`, { city, country, countryCode });
}

const matches = new Map();
const geonames = await fs.readFile(geonamesPath, "utf8");
for (const line of geonames.split("\n")) {
  if (!line) continue;
  const columns = line.split("\t");
  const countryCode = columns[8], population = Number(columns[14]) || 0;
  const names = new Set([columns[1], columns[2], ...columns[3].split(",")]);
  for (const name of names) {
    const matchKey = `${normalize(name)}|${countryCode}`;
    if (!locations.has(matchKey)) continue;
    const previous = matches.get(matchKey);
    if (!previous || population > previous.population) {
      matches.set(matchKey, { latitude: Number(columns[4]), longitude: Number(columns[5]), population, geonameId: columns[0] });
    }
  }
}

const output = {};
for (const [matchKey, location] of locations) {
  const match = matches.get(matchKey);
  output[`${location.city}|${location.country}`] = match
    ? { latitude: match.latitude, longitude: match.longitude, geonameId: match.geonameId }
    : null;
}
await fs.writeFile(outputPath, JSON.stringify(output, null, 2) + "\n");

let latitudeIndex = headers.indexOf("Latitude"), longitudeIndex = headers.indexOf("Longitude");
if (latitudeIndex < 0) { latitudeIndex = headers.length; headers.push("Latitude"); }
if (longitudeIndex < 0) { longitudeIndex = headers.length; headers.push("Longitude"); }
let matchedRows = 0;
for (const row of table.slice(1)) {
  const countryCode = countryCodes.get(normalize(row[countryIndex]));
  const match = matches.get(`${normalize(row[cityIndex])}|${countryCode}`);
  row[latitudeIndex] = match?.latitude ?? "";
  row[longitudeIndex] = match?.longitude ?? "";
  if (match) matchedRows++;
}

try { await fs.access(`${csvPath}.bak`); } catch { await fs.copyFile(csvPath, `${csvPath}.bak`); }
await fs.writeFile(csvPath, table.map(row => row.map(csvCell).join(",")).join("\n") + "\n");
console.log(`Matched ${matches.size}/${locations.size} unique cities (${(matches.size / locations.size * 100).toFixed(1)}%).`);
console.log(`Added coordinates to ${matchedRows}/${table.length - 1} rows. Original preserved as ${csvPath}.bak`);
