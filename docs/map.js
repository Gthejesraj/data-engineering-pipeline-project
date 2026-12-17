// Orthographic projection of neighborhood polygons. Both views share geometry and counts.
const colors = [
  [113, 141, 130],
  [197, 201, 165],
  [248, 193, 139],
  [237, 134, 76],
  [189, 69, 43],
];
const number = new Intl.NumberFormat("en-US");
const north = 37.7707,
  west = -122.43596;
const toLocal = ([lon, lat]) => [(lon - west) * 87.95, (north - lat) * 111.13];

function colorAt(fraction, shade = 1) {
  const stop = Math.max(0, Math.min(1, fraction)) * (colors.length - 1);
  const index = Math.min(colors.length - 2, Math.floor(stop));
  const rgb = colors[index].map((start, i) =>
    Math.round(
      (start + (stop - index) * (colors[index + 1][i] - start)) * shade,
    ),
  );
  return "rgb(" + rgb.join(",") + ")";
}

const landmarks = [
  ["Golden Gate Park", -122.4827, 37.7693],
  ["Mission", -122.4155, 37.756],
  ["Bayview Hunters Point", -122.383, 37.7311],
  ["Sunset/Parkside", -122.491, 37.7477],
  ["Presidio", -122.4647, 37.7996],
  ["Treasure Island", -122.3705, 37.8238],
  ["South of Market", -122.408, 37.7778],
];

export function makeMap(canvas, geography, onPick) {
  const ctx = canvas.getContext("2d");
  const picker = document.createElement("canvas");
  const hit = picker.getContext("2d", { willReadFrequently: true });
  const tip = document.querySelector("#map-tip");
  const frame = canvas.parentElement;
  const regions = geography.polygons.map((polygons) =>
    polygons.map((poly) => poly.map((ring) => ring.map(toLocal))),
  );
  let counts = regions.map(() => 0),
    selected = -1,
    raised = false;
  let zoom = 1,
    panX = 0,
    panY = 0,
    drag,
    pending = false;
  let width = 0,
    height = 0,
    displayRatio = 1,
    max = 0;

  function draw() {
    pending = false;
    if (!width || !height) return;
    const angle = raised ? -0.36 : 0;
    const squash = raised ? 0.64 : 1;
    const scale =
      Math.min(
        width / (raised ? 17.5 : 16.1),
        height / (raised ? 14.35 : 15.6),
      ) * zoom;
    const maxHeight = raised ? Math.min(width, height) * 0.195 * zoom : 0;
    function project([x, y]) {
      return [
        width * 0.51 +
          panX +
          scale * (x * Math.cos(angle) - y * Math.sin(angle)),
        height * (raised ? 0.56 : 0.51) +
          panY +
          scale * squash * (x * Math.sin(angle) + y * Math.cos(angle)),
      ];
    }
    ctx.setTransform(displayRatio, 0, 0, displayRatio, 0, 0);
    hit.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#172d33";
    ctx.fillRect(0, 0, width, height);
    hit.clearRect(0, 0, width, height);
    // Geographic graticule is rendered in the same camera as the land.
    function gridLine(a, b) {
      const start = project(toLocal(a)),
        end = project(toLocal(b));
      ctx.moveTo(...start);
      ctx.lineTo(...end);
    }
    ctx.beginPath();
    for (let i = -16; i <= 16; i++) {
      const lon = -122.44 + i * 0.01,
        lat = 37.77 + i * 0.01;
      gridLine([lon, 37.5], [lon, 38.04]);
      gridLine([-122.77, lat], [-122.1, lat]);
    }
    ctx.strokeStyle = "#30474b";
    ctx.lineWidth = 0.65;
    ctx.stroke();
    ctx.font = "italic 12px Georgia,serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#9aacac";
    for (const [name, lon, lat] of [
      ["Pacific Ocean", -122.523, 37.766],
      ["San Francisco Bay", -122.369, 37.784],
    ]) {
      const [x, y] = project(toLocal([lon, lat]));
      if (x > 46 && x < width - 46) ctx.fillText(name, x, y);
    }

    // Draw the solid slices in increasing elevation. Upper slices correctly occlude lower ones.
    const shapes = regions.map((polygons, i) => {
      const path = new Path2D();
      for (const poly of polygons)
        for (const ring of poly) {
          ring.forEach((point, k) => {
            const [x, y] = project(point);
            if (k === 0) path.moveTo(x, y);
            else path.lineTo(x, y);
          });
          path.closePath();
        }
      const t = max ? counts[i] / max : 0;
      return {
        path,
        i,
        top: raised ? Math.round(t * maxHeight) : 0,
        fill: colorAt(t),
        side: colorAt(t, 0.58),
        hitColor: "rgb(" + (i + 1) + ",0,0)",
      };
    });
    function paint(s, offset, cap) {
      ctx.setTransform(
        displayRatio,
        0,
        0,
        displayRatio,
        0,
        -offset * displayRatio,
      );
      hit.setTransform(1, 0, 0, 1, 0, -offset);
      ctx.fillStyle = cap ? s.fill : s.side;
      ctx.fill(s.path, "evenodd");
      hit.fillStyle = s.hitColor;
      hit.fill(s.path, "evenodd");
      if (cap) {
        ctx.strokeStyle = "#334d49";
        ctx.lineWidth = 0.9;
        ctx.stroke(s.path);
      }
    }
    for (let z = 0; z <= Math.ceil(maxHeight); z++) {
      for (const s of shapes) if (s.top >= z) paint(s, z, s.top === z);
    }
    if (selected >= 0) {
      const s = shapes[selected];
      ctx.setTransform(
        displayRatio,
        0,
        0,
        displayRatio,
        0,
        -s.top * displayRatio,
      );
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = "#fff9e0";
      ctx.stroke(s.path);
    }
    ctx.setTransform(displayRatio, 0, 0, displayRatio, 0, 0);
    hit.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = (width < 460 ? "10" : "12") + "px Manrope,Arial,sans-serif";
    ctx.textAlign = "center";
    const occupied = [];
    for (const [name, lon, lat] of landmarks) {
      const index = geography.names.indexOf(name);
      const [x, base] = project(toLocal([lon, lat]));
      const y = base - shapes[index].top;
      if (pick(x, y) !== index) continue;
      const half = ctx.measureText(name).width / 2 + 4;
      if (x < half + 3 || x > width - half - 3 || y < 20 || y > height - 10)
        continue;
      if (
        occupied.some(
          ([cx, cy, cw]) =>
            Math.abs(cx - x) < cw + half && Math.abs(cy - y) < 18,
        )
      )
        continue;
      occupied.push([x, y, half]);
      ctx.lineWidth = 3;
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#1a3234dd";
      ctx.strokeText(name, x, y);
      ctx.fillStyle = "#fff9e3";
      ctx.fillText(name, x, y);
    }
    document.querySelector(".compass svg").style.transform =
      "rotate(" +
      Math.atan2(Math.sin(angle), Math.cos(angle) * squash) +
      "rad)";
    document.querySelector("#legend-max").textContent = number.format(max);
    document.querySelector("#zoom-in").disabled = zoom >= 3;
    document.querySelector("#zoom-out").disabled = zoom <= 0.8;
  }
  function schedule() {
    if (!pending) {
      pending = true;
      requestAnimationFrame(draw);
    }
  }
  function size() {
    width = frame.clientWidth;
    height = frame.clientHeight;
    displayRatio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * displayRatio);
    canvas.height = Math.round(height * displayRatio);
    picker.width = width;
    picker.height = height;
    schedule();
  }
  function point(event) {
    const r = canvas.getBoundingClientRect();
    return [event.clientX - r.left, event.clientY - r.top];
  }
  function pick(x, y) {
    if (x < 0 || x >= width || y < 0 || y >= height) return -1;
    const pixel = hit.getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
    return pixel[3] > 245 && pixel[0] > 0 && pixel[0] <= regions.length
      ? pixel[0] - 1
      : -1;
  }
  function hideTip() {
    tip.hidden = true;
  }
  function clampPan() {
    panX = Math.max(-width * 0.7, Math.min(width * 0.7, panX));
    panY = Math.max(-height * 0.7, Math.min(height * 0.7, panY));
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const [x, y] = point(e);
    drag = { x, y, px: panX, py: panY, moved: false };
    canvas.setPointerCapture(e.pointerId);
    hideTip();
  });
  canvas.addEventListener("pointermove", (e) => {
    const [x, y] = point(e);
    if (drag) {
      const dx = x - drag.x,
        dy = y - drag.y;
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      if (drag.moved) {
        panX = drag.px + dx;
        panY = drag.py + dy;
        clampPan();
        schedule();
      }
      return;
    }
    const id = pick(x, y);
    if (id < 0 || e.pointerType === "touch") {
      hideTip();
      return;
    }
    tip.textContent =
      geography.names[id] +
      " · " +
      counts[id].toLocaleString("en-US") +
      " rows";
    tip.hidden = false;
    tip.style.left =
      Math.max(4, Math.min(x + 12, width - tip.offsetWidth - 4)) + "px";
    tip.style.top = Math.max(4, y - 32) + "px";
  });
  canvas.addEventListener("pointerup", (e) => {
    if (drag && !drag.moved) {
      const id = pick(...point(e));
      if (id >= 0) onPick(id);
    }
    drag = null;
    hideTip();
  });
  canvas.addEventListener("pointercancel", () => {
    drag = null;
    hideTip();
  });
  canvas.addEventListener("pointerleave", hideTip);
  function setZoom(value) {
    zoom = Math.max(0.8, Math.min(3, value));
    clampPan();
    hideTip();
    schedule();
  }
  document.querySelector("#zoom-in").onclick = () => setZoom(zoom * 1.25);
  document.querySelector("#zoom-out").onclick = () => setZoom(zoom / 1.25);
  document.querySelector("#recenter").onclick = () => {
    panX = 0;
    panY = 0;
    setZoom(1);
  };
  new ResizeObserver(size).observe(frame);
  size();
  return {
    update(values, area) {
      counts = values;
      max = Math.max(...counts);
      selected = area;
      hideTip();
      schedule();
    },
    setRaised(value) {
      raised = value;
      hideTip();
      schedule();
    },
  };
}
