"use strict";
const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString("en-IN");
const money = (n) => "₹" + fmt(n);
const text = (id, s) => ($(id).textContent = s);
const unique = (a) => Array.from(new Set(a));
const controls = ["brand", "model", "year", "fuel", "gear"];
let meta,
  display,
  paint = "#ff6029",
  ticket = 0,
  current,
  example = true;
const storage = "autoworth.india.v3";
let saved = [];
try {
  const a = JSON.parse(localStorage.getItem(storage));
  if (Array.isArray(a))
    saved = a
      .filter((x) => x?.data?.model && Number.isFinite(x.price))
      .slice(0, 4);
} catch {}
function choices(id, arr, pref = $(id).value) {
  const el = $(id);
  el.replaceChildren(
    ...arr.map(
      (item) =>
        new Option(
          id === "model" ? item.slice($("brand").value.length + 1) : item,
          item,
        ),
    ),
  );
  if (arr.map(String).includes(String(pref))) el.value = pref;
}
function update(index, preset = {}) {
  if (index < 0)
    choices("brand", unique(Object.values(meta.brands)).sort(), preset.brand);
  if (index < 1)
    choices(
      "model",
      Object.keys(meta.catalog).filter(
        (m) => meta.brands[m] === $("brand").value,
      ),
      preset.model,
    );
  let rows = meta.catalog[$("model").value];
  for (let i = 0; i < 3; i++) {
    const id = controls[i + 2];
    const available = unique(rows.map((r) => r[i]));
    if (i === 0) available.sort((a, b) => b - a);
    if (index < i + 2) choices(id, available, preset[id]);
    rows = rows.filter((r) => String(r[i]) === $(id).value);
  }
  renderPreview();
}
function data() {
  return {
    model: $("model").value,
    year: +$("year").value,
    fuel: $("fuel").value,
    gear: $("gear").value,
    city: $("city").value,
    km: +$("km").value,
    owners: +$("owners").value,
    asking_price: $("ask").value ? Number($("ask").value) : null,
  };
}
function renderPreview() {
  const c = data();
  text("title", c.model);
  text(
    "spec",
    [
      c.year,
      c.fuel,
      c.gear,
      fmt(c.km) + " km",
      c.city === "Other" ? "Other city" : c.city,
      c.owners + " owner" + (c.owners === 1 ? "" : "s"),
    ].join(" · "),
  );
  const shape =
    /Swift Dzire|Dzire|Amaze|City|Verna|Ciaz|A4|A6|Series|Octavia|Slavia|Rapid|Vento|Virtus|Corolla|Tigor|Indigo|Zest|Xcent|Aura|Sunny|Sail|Etios$|Class|CLA|Fiesta|Aspire|SX4|Elantra|Superb/.test(
      c.model,
    )
      ? "sedan"
      : /Alto|Swift|Wagon|Baleno|i10|i20|Beat|Micra|Figo|Polo|Tiago|Nano|Ignis|Celerio|Santro|KWID|Glanza|Jazz|Ritz|Indica|Brio|Altroz|800|A-Star|EON|Estilo|Datsun/.test(
            c.model,
          )
        ? "hatch"
        : "suv";
  display?.(shape, paint);
}
function invalidate() {
  ticket++;
  current = null;
  example = false;
  $("result").hidden = $("detail").hidden = $("message").hidden = true;
  $("submit").disabled = false;
  text("status", "Vehicle preview");
  renderPreview();
}
function row(parent, tag, ...values) {
  const r = document.createElement(tag);
  for (let s of values) {
    const cell = document.createElement(tag === "tr" ? "td" : "span");
    cell.textContent = s;
    r.append(cell);
  }
  parent.append(r);
  return r;
}
function render(c, r) {
  current = { data: c, price: r.price, low: r.low, high: r.high };
  text("status", example ? "Example valuation" : "Your valuation");
  for (const k of ["price", "low", "high"]) text(k, money(r[k]));
  document
    .querySelector(".meter")
    .style.setProperty(
      "--pin",
      (100 * (r.price - r.low)) / (r.high - r.low) + "%",
    );
  text("count", r.count + " matches · " + r.local + " in selected city");
  text(
    "explain",
    "About 8 in 10 supported test listings fell inside this range. Trim, condition and actual sale prices may differ.",
  );
  text("flags", r.notes.join(" "));
  $("verdict").hidden = !r.verdict;
  if (r.verdict) {
    const d = r.verdict.difference;
    text(
      "verdict",
      money(c.asking_price) +
        " · " +
        r.verdict.label +
        " — " +
        (d
          ? money(Math.abs(d)) + (d > 0 ? " above" : " below") + " estimate"
          : "matches estimate"),
    );
  }
  text("med", "Median " + money(r.median));
  $("matches").replaceChildren();
  for (const l of r.matches)
    row(
      $("matches"),
      "tr",
      l.city,
      fmt(l.km) + " km",
      l.owners,
      money(l.price),
    );
  $("scenarios").replaceChildren();
  for (const s of r.scenarios) {
    const item = row($("scenarios"), "div", fmt(s.km) + " km", money(s.price));
    if (s.km === c.km) item.className = "active";
  }
  text("save", "＋ Save");
  $("save").disabled = false;
  $("result").hidden = $("detail").hidden = false;
  $("message").hidden = true;
}
async function request(url, opts = {}) {
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(35000) });
  if (!r.ok)
    throw Error(
      r.status === 422
        ? "Please check your car details and select a supported combination."
        : "Service unavailable. Please try again.",
    );
  return r.json();
}
async function estimate() {
  const id = ++ticket,
    c = data();
  $("submit").disabled = true;
  $("message").hidden = false;
  text("message", "Calculating estimate…");
  try {
    const r = await request("/api/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(c),
    });
    if (id !== ticket) return;
    render(c, r);
    if (!example && matchMedia("(max-width:820px)").matches)
      $("result").scrollIntoView({ block: "center" });
  } catch (e) {
    if (id === ticket)
      text(
        "message",
        e.name === "TimeoutError"
          ? "The server took too long. Try again."
          : e.message,
      );
  } finally {
    if (id === ticket) $("submit").disabled = false;
  }
}
function load(c, isExample = false) {
  invalidate();
  example = isExample;
  update(-1, { ...c, brand: meta.brands[c.model] });
  for (const id of ["city", "km", "owners"]) $(id).value = c[id];
  $("ask").value = c.asking_price ?? "";
  renderPreview();
  estimate();
}
function reset() {
  load(
    {
      model: "Maruti Swift",
      year: 2020,
      fuel: "Petrol",
      gear: "Manual",
      city: "Hyderabad",
      km: 45000,
      owners: 1,
    },
    true,
  );
}
function persist() {
  text("total", saved.length);
  try {
    localStorage.setItem(storage, JSON.stringify(saved));
  } catch {
    document.querySelector("#garage p").textContent =
      "Storage unavailable. These valuations last until you reload.";
  }
}
function list() {
  const area = $("list");
  area.replaceChildren();
  if (!saved.length) text("list", "Save an estimate to compare cars here.");
  saved.forEach((v, i) => {
    const c = v.data;
    const tile = document.createElement("article");
    row(tile, "div", c.year + " " + c.model, money(v.price));
    row(
      tile,
      "p",
      [c.city, c.fuel, c.gear, fmt(c.km) + " km", c.owners + " owner(s)"].join(
        " · ",
      ),
    );
    row(
      tile,
      "p",
      money(v.low) +
        " – " +
        money(v.high) +
        (c.asking_price ? " · Asked " + money(c.asking_price) : ""),
    );
    const open = document.createElement("button"),
      remove = document.createElement("button");
    open.textContent = "Load car";
    remove.textContent = "Remove";
    open.onclick = () => {
      $("garage").close();
      load(c);
    };
    remove.onclick = () => {
      saved.splice(i, 1);
      persist();
      list();
    };
    tile.append(open, remove);
    area.append(tile);
  });
}
$("compare").disabled = true;
$("compare").onclick = () => {
  list();
  $("garage").showModal();
};
$("close").onclick = () => $("garage").close();
$("save").onclick = () => {
  if (!current) return;
  if (
    saved.some((v) => JSON.stringify(v.data) === JSON.stringify(current.data))
  ) {
    text("save", "Already saved");
    return;
  }
  if (saved.length === 4) {
    $("compare").click();
    return;
  }
  saved.push(current);
  persist();
  text("save", "✓ Saved");
};
$("print").onclick = () => window.print();
$("reset").onclick = reset;
$("inputs").onsubmit = (e) => {
  e.preventDefault();
  example = false;
  estimate();
};
$("inputs").oninput = (e) => {
  if (controls.includes(e.target.id)) update(controls.indexOf(e.target.id));
  invalidate();
};
$("spin").disabled = true;
text("total", saved.length);
async function boot() {
  try {
    meta = await request("/api/meta");
    $("compare").disabled = false;
    choices("city", ["Other", ...meta.cities]);
    const m = meta.metrics;
    text(
      "coverage",
      Object.keys(meta.catalog).length +
        " models  /  " +
        meta.cities.length +
        " cities",
    );
    text(
      "audit",
      "We cleaned " +
        fmt(meta.raw) +
        " Indian listings to " +
        fmt(meta.clean) +
        " records. CatBoost learned from " +
        fmt(meta.training) +
        " listings. We used a separate set of " +
        fmt(meta.calibration) +
        " to set the price ranges. Similar vehicle groups stayed together when we split the data.",
    );
    text(
      "scores",
      "We could price " +
        fmt(m.rows) +
        " of " +
        fmt(meta.held_out) +
        " held-out listings. Among those, median absolute percentage error was " +
        m.median_pct +
        "%, mean absolute error was " +
        money(m.mae) +
        " and " +
        m.within20 +
        "% were within 20% of the asking price. The ranges covered " +
        m.coverage +
        "% of those listings.",
    );
    $("layout").hidden = false;
    $("loading").hidden = true;
    reset();
  } catch (e) {
    text("loading", "Could not load the vehicle catalogue. ");
    const b = document.createElement("button");
    b.textContent = "Retry";
    b.onclick = boot;
    $("loading").append(b);
    return;
  }
  try {
    const car = await import("./car.js?v=3");
    display = car.mount();
    renderPreview();
    $("spin").disabled = false;
    $("spin").onclick = () => {
      const on = $("spin").getAttribute("aria-pressed") !== "true";
      car.rotate(on);
      $("spin").setAttribute("aria-pressed", String(on));
      text("spin", on ? "Pause" : "Rotate 360°");
    };
    for (const [label, color] of Object.entries({
      Copper: "#ff6029",
      Pearl: "#f2f5f8",
      Ocean: "#508cff",
      Mint: "#42b998",
      Graphite: "#464a57",
    })) {
      const b = document.createElement("button");
      b.title = label;
      b.setAttribute("aria-label", label + " preview");
      b.style.background = color;
      b.setAttribute("aria-pressed", String(color === paint));
      b.onclick = () => {
        paint = color;
        document
          .querySelectorAll(".colors button")
          .forEach((el) => el.setAttribute("aria-pressed", String(el === b)));
        renderPreview();
      };
      document.querySelector(".colors").append(b);
    }
  } catch (e) {
    console.warn(e);
    text("styleChip", "Preview unavailable");
    $("spin").hidden = true;
  }
}
boot();
