// A deterministic replay of the two documented ingestion routes, independent of live credentials.
const $ = (selector) => document.querySelector(selector);
const root =
  "https://github.com/Gthejesraj/data-engineering-pipeline-project/blob/main/";
const source = "https://data.sfgov.org/d/wg3w-h783";
const routes = {
  bulk: ["csv", "bulk", "warehouse", "models", "bi"],
  weekly: ["api", "weekly", "warehouse", "models", "bi"],
};
const steps = {
  csv: [
    "Read the historical extract",
    "The team began with about 862,000 historical rows from San Francisco’s open-data portal. Cleaning reduced the source from 34 fields to 13.",
    "filtered_data.csv",
    "View dataset",
    source,
  ],
  api: [
    "Fetch the weekly increment",
    "The API DAG reads the latest incident timestamp in Snowflake, advances its watermark by one minute, and requests later rows from Socrata.",
    "incident_datetime > last_known_date",
    "View API DAG",
    root + "dags/API_ETL.py",
  ],
  bulk: [
    "Stage the CSV in Snowflake",
    "Airflow runs Snowflake’s PUT command to copy the cleaned historical file into the warehouse stage.",
    "PUT filtered_data.csv → @POLICE_STAGE",
    "View bulk loader",
    root + "dags/Historical_upload_ETL.py",
  ],
  weekly: [
    "Clean the incoming rows",
    "The Python task standardizes timestamps and drops rows missing the required ID, time, neighborhood, category or subcategory.",
    "fetch_and_preprocess_data()",
    "View Python task",
    root + "dags/API_ETL.py",
  ],
  warehouse: [
    "Load the incidents table",
    "The historical DAG bulk-loads the staged CSV. These rows become the shared source for the project’s dbt models.",
    "COPY INTO incidents",
    "View load SQL",
    root + "dags/Historical_upload_ETL.py",
  ],
  incremental: [
    "Append the cleaned rows",
    "The weekly DAG inserts cleaned API rows into the incidents table. An empty batch skips the write.",
    "insert_to_snowflake(data)",
    "View insert task",
    root + "dags/API_ETL.py",
  ],
  models: [
    "Build and test the models",
    "A separate Airflow DAG runs dbt models, tests them, then takes snapshots. The neighborhood model groups report rows by area and period.",
    "dbt run → dbt test → dbt snapshot",
    "View dbt DAG",
    root + "dags/automated_dbt.py",
  ],
  bi: [
    "Explore the warehouse output",
    "The team’s Power BI dashboard visualized geographic clusters and time trends. Explore the historical DataSF snapshot in the interactive map below.",
    "Neighborhood counts → map",
    "View original dashboard",
    root + "Images/Dashboard.png",
  ],
};
const graph = $("#stages"),
  wires = $("#wires");
let route = "bulk",
  step = 0,
  mode = "ready",
  timer;
const interval = 2300;
const ns = "http://www.w3.org/2000/svg";
function svg(tag, attrs) {
  const el = document.createElementNS(ns, tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}
function drawWires() {
  const box = graph.getBoundingClientRect();
  if (!box.width) return;
  const stacked = matchMedia("(max-width: 680px)").matches;
  wires.replaceChildren();
  wires.setAttribute("viewBox", "0 0 " + box.width + " " + box.height);
  const routeSteps = routes[route];
  const edges = [
    ["csv", "bulk"],
    ["api", "weekly"],
    ["bulk", "warehouse"],
    ["weekly", "warehouse"],
    ["warehouse", "models"],
    ["models", "bi"],
  ];
  edges.sort(
    ([a], [b]) =>
      Number(routeSteps.includes(a)) - Number(routeSteps.includes(b)),
  );
  for (const [from, to] of edges) {
    const a = $("#" + from).getBoundingClientRect(),
      b = $("#" + to).getBoundingClientRect();
    const down =
      stacked && (to === "bulk" || to === "weekly" || to === "warehouse");
    let d;
    if (down) {
      const x = a.left + a.width / 2 - box.left,
        y = a.bottom - box.top,
        xx = b.left + b.width / 2 - box.left,
        yy = b.top - box.top;
      d = "M" + x + " " + y + " V" + (y + yy) / 2 + " H" + xx + " V" + yy;
    } else {
      const x = a.right - box.left,
        y = a.top + a.height / 2 - box.top,
        xx = b.left - box.left,
        yy = b.top + b.height / 2 - box.top;
      d = "M" + x + " " + y + " H" + (x + xx) / 2 + " V" + yy + " H" + xx;
    }
    const index = routeSteps.indexOf(from);
    const chosen = index >= 0 && routeSteps[index + 1] === to;
    const lit = chosen && index < step;
    wires.append(
      svg("path", {
        d,
        fill: "none",
        stroke: lit ? "#ffad76" : chosen ? "#98bcb0" : "#456166",
        "stroke-width": lit ? 2.5 : 1.5,
        "stroke-linejoin": "round",
      }),
    );
    if (
      chosen &&
      index === step &&
      mode === "playing" &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      const pulse = svg("circle", { r: 3.6, fill: "#ffba84" });
      pulse.append(
        svg("animateMotion", {
          path: d,
          dur: interval / 1000 + "s",
          repeatCount: "indefinite",
        }),
      );
      wires.append(pulse);
    }
  }
}
function update() {
  const path = routes[route],
    id = path[step];
  const [title, description, code, label, href] =
    steps[id === "warehouse" && route === "weekly" ? "incremental" : id];
  document
    .querySelectorAll("[data-route]")
    .forEach((b) => b.setAttribute("aria-pressed", b.dataset.route === route));
  graph.querySelectorAll(".node").forEach((b) => {
    b.classList.toggle("on-route", path.includes(b.id));
    b.classList.toggle(
      "visited",
      path.includes(b.id) && path.indexOf(b.id) < step,
    );
    b.setAttribute("aria-pressed", b.id === id);
  });
  $("#trace-title").textContent = title;
  $("#stage-text").textContent = description;
  $("#trace-code").textContent = code;
  $("#stage-link").textContent = label;
  $("#stage-link").href = href;
  $("#trace-map").hidden = id !== "bi";
  $("#trace-status").textContent = {
    ready: "Trace simulation",
    playing: "Tracing the route",
    paused: "Trace paused",
    complete: "Trace complete",
  }[mode];
  $("#trace-counter").textContent =
    "Stage " + (step + 1) + " of " + path.length;
  $("#play-label").textContent = {
    ready: "Run trace",
    playing: "Pause",
    paused: "Resume",
    complete: "Replay",
  }[mode];
  $("#play-trace").firstElementChild.textContent =
    mode === "playing" ? "Ⅱ" : "▶";
  $("#step-trace").disabled = step === path.length - 1;
  drawWires();
}
function advance(playing) {
  if (step < routes[route].length - 1) step++;
  mode =
    step === routes[route].length - 1
      ? "complete"
      : playing
        ? "playing"
        : "paused";
  clearTimeout(timer);
  update();
  if (mode === "playing") timer = setTimeout(() => advance(true), interval);
}
$("#play-trace").onclick = () => {
  clearTimeout(timer);
  if (mode === "playing") {
    mode = "paused";
    update();
    return;
  }
  if (mode === "complete") step = 0;
  mode = "playing";
  update();
  timer = setTimeout(() => advance(true), interval);
};
$("#step-trace").onclick = () => advance(false);
document.querySelectorAll("[data-route]").forEach(
  (b) =>
    (b.onclick = () => {
      clearTimeout(timer);
      route = b.dataset.route;
      step = 0;
      mode = "ready";
      update();
    }),
);
graph.addEventListener("click", (event) => {
  const node = event.target.closest(".node");
  if (!node) return;
  clearTimeout(timer);
  if (!routes[route].includes(node.id))
    route = route === "bulk" ? "weekly" : "bulk";
  step = routes[route].indexOf(node.id);
  mode = step === 4 ? "complete" : step === 0 ? "ready" : "paused";
  update();
});
new ResizeObserver(drawWires).observe(graph);
document.fonts.ready.then(drawWires);
update();

$("#intro-trace").onclick = () => {
  if (mode !== "playing") $("#play-trace").click();
};
