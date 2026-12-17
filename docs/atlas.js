import { makeMap } from "./map.js";

const root =
  "https://github.com/Gthejesraj/data-engineering-pipeline-project/blob/main/";
const stages = [
  [
    "A historical CSV supplied about 862,000 rows. The Socrata API supplied weekly additions from the same City dataset.",
    "View dataset",
    "https://data.sfgov.org/d/wg3w-h783",
  ],
  [
    "The weekly Airflow DAG reads the latest incident timestamp in Snowflake, queries Socrata and cleans incoming rows in Python.",
    "View Airflow DAG",
    root + "dags/API_ETL.py",
  ],
  [
    "The historical loader stages the cleaned CSV in Snowflake and uses COPY INTO to bulk-load the incidents table.",
    "View bulk loader",
    root + "dags/Historical_upload_ETL.py",
  ],
  [
    "SQL models group records by neighborhood, category and time. dbt checks required fields and accepted values before analysts use the outputs.",
    "View model tests",
    root + "dbt_group_project/models/input/schema.yml",
  ],
  [
    "The original Power BI dashboard brings the warehouse outputs together in a map, time trends and district totals.",
    "View dashboard",
    root + "Images/Dashboard.png",
  ],
];
const $ = (selector) => document.querySelector(selector);
$("#stages").addEventListener("click", (e) => {
  const button = e.target.closest("button");
  if (!button) return;
  $("#stages")
    .querySelectorAll("button")
    .forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
  const [copy, label, url] = stages[Number(button.dataset.stage)];
  $("#stage-text").textContent = copy;
  $("#stage-link").textContent = label;
  $("#stage-link").href = url;
});

const number = new Intl.NumberFormat("en-US");
const months = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
function options(select, first, items) {
  select.replaceChildren(new Option(first, -1));
  for (const [value, label] of items) select.add(new Option(label, value));
}
async function loadJSON(file) {
  const response = await fetch("./assets/" + file);
  if (!response.ok) throw Error(file + " failed to load");
  return response.json();
}
async function start() {
  const [geo, data] = await Promise.all([
    loadJSON("districts.json"),
    loadJSON("counts.json"),
  ]);
  const year = $("#year"),
    category = $("#category"),
    area = $("#area");
  options(
    year,
    "All years",
    Array.from({ length: data.lastYear - data.firstYear + 1 }, (_, i) => [
      data.lastYear - i,
      data.lastYear - i,
    ]),
  );
  options(
    category,
    "All categories",
    data.categories.map((name, i) => [i, name]),
  );
  options(
    area,
    "All neighborhoods",
    geo.names.map((name, i) => [i, name]),
  );
  const map = makeMap($("#map"), geo, (id) => {
    area.value = id;
    renderSelection();
  });
  let totals, series, leaders;
  function renderFilters() {
    const activeYear = Number(year.value),
      cat = Number(category.value);
    totals = geo.names.map(() => 0);
    series = geo.names.map(() => Array(12).fill(0));
    for (const [period, id, c, rows] of data.rows) {
      if (
        activeYear !== -1 &&
        data.firstYear + Math.floor(period / 12) !== activeYear
      )
        continue;
      if (cat !== -1 && c !== cat) continue;
      totals[id] += rows;
      series[id][period % 12] += rows;
    }
    leaders = totals
      .map((n, i) => [i, n])
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    $("#view-period").textContent =
      activeYear === -1
        ? data.firstYear + "–" + data.lastYear
        : String(activeYear);
    renderSelection();
  }
  function renderSelection() {
    const id = Number(area.value),
      total = id === -1 ? totals.reduce((a, b) => a + b, 0) : totals[id];
    const monthly =
      id === -1
        ? months.map((_, i) => series.reduce((n, s) => n + s[i], 0))
        : series[id];
    const largest = Math.max(1, ...monthly);
    $("#count").textContent = number.format(total);
    const bars = $("#trend");
    bars.replaceChildren();
    bars.setAttribute(
      "aria-label",
      months.map((m, i) => m + " " + number.format(monthly[i])).join(", "),
    );
    monthly.forEach((n, i) => {
      const bar = document.createElement("i");
      bar.style.height = (n / largest) * 100 + "%";
      bar.title = months[i] + " · " + number.format(n) + " rows";
      bars.append(bar);
    });
    const list = $("#ranking");
    list.replaceChildren();
    for (const [index, n] of leaders) {
      const button = document.createElement("button"),
        name = document.createElement("span"),
        count = document.createElement("b");
      name.textContent = geo.names[index];
      count.textContent = number.format(n);
      button.append(name, count);
      button.setAttribute("aria-pressed", String(index === id));
      button.onclick = () => {
        area.value = index;
        renderSelection();
      };
      list.append(button);
    }
    if (!leaders.length) list.textContent = "No mapped rows for these filters.";
    const quote = (s) => "'" + s.replaceAll("'", "''") + "'";
    const clauses = [
      year.value === "-1"
        ? "incident_year BETWEEN '" +
          data.firstYear +
          "' AND '" +
          data.lastYear +
          "'"
        : "incident_year = " + quote(year.value),
      id < 0
        ? "analysis_neighborhood IS NOT NULL"
        : "analysis_neighborhood = " + quote(geo.names[id]),
    ];
    if (category.value !== "-1") {
      const c = data.categories[Number(category.value)];
      clauses.push(
        c === "Unclassified"
          ? "(incident_category IS NULL OR incident_category = 'Unclassified')"
          : "incident_category = " + quote(c),
      );
    }
    $("#sql").textContent =
      "-- DataSF · wg3w-h783 (SoQL)\nSELECT count(*) AS report_rows\nWHERE " +
      clauses.join("\n  AND ");
    map.update(totals, id);
  }
  function setView(raised) {
    $("#flat").setAttribute("aria-pressed", String(!raised));
    $("#raised").setAttribute("aria-pressed", String(raised));
    $("#view-title").textContent = raised
      ? "Height = report rows"
      : "Neighborhood counts";
    map.setRaised(raised);
  }
  $("#flat").onclick = () => setView(false);
  $("#raised").onclick = () => setView(true);
  year.onchange = renderFilters;
  category.onchange = renderFilters;
  area.onchange = renderSelection;
  $("#snapshot-note").textContent =
    "DataSF snapshot retrieved " +
    data.retrieved +
    ". Across all years and categories, " +
    number.format(data.unmapped) +
    " rows have no assigned neighborhood and are excluded. The all-years chart sums each calendar month across the seven years.";
  renderFilters();
  $("#loading").hidden = true;
}
start().catch((error) => {
  $("#loading").textContent =
    "The atlas data could not load. Reload to try again.";
  console.error(error);
});
