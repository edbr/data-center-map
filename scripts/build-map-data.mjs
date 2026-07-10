import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const input = path.join(root, "public/data/data_center_hybrid.csv");
const output = path.join(root, "public/data/data_centers_latest.json");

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

const table = parseCsv(await fs.readFile(input, "utf8"));
const headers = table[0];
const fields = [
  "Year", "Facility_ID", "Facility_Name", "Owner_Company", "City", "Country",
  "Facility_Type", "Estimated_Capacity_MW", "PUE", "Cooling_System_Type",
  "Surrounding_Water_Stress_Tier", "Latitude", "Longitude"
];
const indexes = Object.fromEntries(fields.map(field => [field, headers.indexOf(field)]));
const latest = new Map();
for (const values of table.slice(1)) {
  const row = Object.fromEntries(fields.map(field => [field, values[indexes[field]] ?? ""]));
  const previous = latest.get(row.Facility_ID);
  if (!previous || Number(row.Year) > Number(previous.Year)) latest.set(row.Facility_ID, row);
}
await fs.writeFile(output, JSON.stringify([...latest.values()]));
console.log(`Wrote ${latest.size} latest facility records to ${output}`);
