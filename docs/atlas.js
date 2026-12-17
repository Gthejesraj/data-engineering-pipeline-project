import { makeMap } from "./map.js";

import "./pipeline.js";
const $ = (selector) => document.querySelector(selector);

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
  const compare = $("#comparison-area");
  let comparing = false,
    totals,
    series,
    leaders;
  loadJSON("streets.json")
    .then((roads) => map.setStreets(roads))
    .catch(() => {
      const button = $("#street-layer");
      button.disabled = true;
      button.textContent = "Street grid unavailable";
    });
  function chooseComparison() {
    const primary = Number(area.value),
      old = compare.value === "" ? -1 : Number(compare.value);
    compare.replaceChildren(
      ...geo.names.flatMap((name, i) =>
        i === primary ? [] : [new Option(name, i)],
      ),
    );
    compare.value = String(
      old >= 0 && old !== primary
        ? old
        : (leaders.find(([i]) => i !== primary)?.[0] ??
            (primary === 0 ? 1 : 0)),
    );
  }
  $("#compare-toggle").onclick = () => {
    comparing = !comparing;
    if (comparing && area.value === "-1")
      area.value = String(leaders[0]?.[0] ?? 0);
    if (comparing) {
      compare.value = "";
      chooseComparison();
    }
    renderSelection();
  };
  compare.onchange = renderSelection;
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
    if (id === -1) comparing = false;
    if (
      comparing &&
      (compare.options.length !== geo.names.length - 1 ||
        Number(compare.value) === id ||
        [...compare.options].some((o) => Number(o.value) === id))
    )
      chooseComparison();
    const other = comparing ? Number(compare.value) : -1;
    const second = comparing ? series[other] : [];
    const largest = Math.max(1, ...monthly, ...second);
    $("#compare-toggle").setAttribute("aria-expanded", String(comparing));
    $("#compare-toggle").textContent = comparing
      ? "Close comparison"
      : "Compare neighborhoods";
    $("#compare-panel").hidden = !comparing;
    $("#chart-key").hidden = !comparing;
    if (comparing) {
      $("#compare-count").textContent = number.format(totals[other]);
      const diff = total - totals[other];
      $("#compare-gap").textContent =
        diff === 0
          ? "Equal counts for these filters."
          : geo.names[id] +
            " has " +
            number.format(Math.abs(diff)) +
            (diff > 0 ? " more" : " fewer") +
            " rows than " +
            geo.names[other] +
            ".";
      $("#chart-key").replaceChildren(
        ...[geo.names[id], geo.names[other]].map((n) => {
          const el = document.createElement("span");
          el.textContent = n;
          return el;
        }),
      );
    }
    $("#count").textContent = number.format(total);
    const bars = $("#trend");
    bars.replaceChildren();
    bars.setAttribute(
      "aria-label",
      months
        .map(
          (m, i) =>
            m +
            " " +
            number.format(monthly[i]) +
            (comparing ? " versus " + number.format(second[i]) : ""),
        )
        .join(", "),
    );
    monthly.forEach((n, i) => {
      const group = document.createElement("span");
      group.className = "bar-pair";
      (comparing ? [n, second[i]] : [n]).forEach((v, k) => {
        const bar = document.createElement("i");
        bar.style.height = (v / largest) * 100 + "%";
        bar.title =
          months[i] +
          " · " +
          (k ? geo.names[other] : (geo.names[id] ?? "All neighborhoods")) +
          " · " +
          number.format(v) +
          " rows";
        group.append(bar);
      });
      bars.append(group);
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
    map.update(totals, id, other);
  }
  function setView(raised) {
    $("#flat").setAttribute("aria-pressed", String(!raised));
    $("#raised").setAttribute("aria-pressed", String(raised));
    $("#view-title").textContent = raised
      ? "3D relief · drag to orbit"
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
