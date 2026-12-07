"use strict";

const byId = id => document.getElementById(id);
const query = byId("query");
const category = byId("category");
const potion = byId("potion");
const rarity = byId("rarity");
const demand = byId("demand");
const formButtons = Array.from(document.querySelectorAll("[data-form]"));
const sortHeaders = document.querySelectorAll("[data-sort]");
const labels = ["Unrated", "Low", "Medium", "High"];
const pageSize = 12;
const format = new Intl.NumberFormat("en", { maximumFractionDigits: 4 });
let pets = [];
let items = [];
let form = "regular";
let page = 0;
let sort = "value";
let ascending = false;
let catalogRevision;
let historyRequest;
const categories = window.tradeCalculator.categories;
category.replaceChildren(...Object.entries(categories).map(([id, label]) => new Option(label, id)));

function activeEntries() {
  return category.value === "pets" ? pets : items.filter(item => item.category === category.value);
}

function selectedVariant(entry) {
  return entry.variants ? entry.variants[form][potion.value] : entry;
}

function create(tag, className, content) {
  const element = document.createElement(tag);
  element.className = className;
  if (content !== undefined) element.textContent = content;
  return element;
}

function image(pet) {
  const icon = create("img", "");
  icon.src = pet.image;
  icon.alt = "";
  icon.loading = "lazy";
  if (pet.fallbackImage) icon.addEventListener("error", () => { icon.src = pet.fallbackImage; }, { once: true });
  return icon;
}

function rowFor(pet) {
  const row = create("tr", "");
  const name = create("td", "");
  const identity = create("div", "pet");
  const nameLabel = pet.variants ? create("button", "history-link", pet.name) : create("span", "", pet.name);
  if (pet.variants) {
    nameLabel.type = "button";
    nameLabel.title = "View value history";
    nameLabel.addEventListener("click", () => showHistory(pet));
  }
  identity.append(image(pet), nameLabel);
  name.append(identity);
  const { value, demand: rating, demandScope } = selectedVariant(pet);
  const ratingCell = create("td", "");
  const badge = create("span", "rating " + (rating ? labels[rating].toLowerCase() : "missing"));
  if (rating) {
    const stars = create("strong", "", "★".repeat(rating));
    stars.setAttribute("aria-label", rating + " out of 3 stars");
    badge.append(stars, create("span", "", labels[rating] + (demandScope === "form" ? " · form" : "")));
  } else {
    badge.textContent = labels[0];
  }
  ratingCell.append(badge);
  row.append(name, create("td", "rarity", pet.rarity), create("td", "value", value === null ? "—" : format.format(value)), ratingCell);
  return row;
}

async function showHistory(pet) {
  historyRequest?.abort();
  const request = new AbortController();
  historyRequest = request;
  const dialog = byId("history-dialog");
  const content = byId("history-content");
  byId("history-title").textContent = pet.name;
  byId("history-variant").textContent = form + " · " + potion.selectedOptions[0].textContent;
  content.textContent = "Loading history…";
  dialog.showModal();
  const params = new URLSearchParams({ pet: pet.name, form, potion: potion.value });
  try {
    const response = await fetch("./api/history?" + params, { signal: request.signal });
    if (!response.ok) throw new Error("History unavailable");
    const events = await response.json();
    if (request.signal.aborted) return;
    if (!events.length) {
      content.textContent = "No recorded changes for this variant yet.";
      return;
    }
    const table = create("table", "");
    const header = table.createTHead().insertRow();
    for (const label of ["Recorded", "Value", "Demand"]) header.append(create("th", "", label));
    const body = table.createTBody();
    for (const event of events.slice().reverse()) {
      const row = body.insertRow();
      row.append(create("td", "", new Date(event.at).toLocaleString()),
        create("td", "", event.value == null ? "—" : format.format(event.value)),
        create("td", "", event.demand ? "★".repeat(event.demand) + (event.demandScope === "form" ? " · form" : "") : "Unrated"));
    }
    content.replaceChildren(table);
  } catch {
    if (!request.signal.aborted) content.textContent = "History is available on the hosted Pet Market.";
  }
}

function compare(first, second) {
  const direction = ascending ? 1 : -1;
  if (sort === "name") return direction * first.name.localeCompare(second.name);
  const field = sort === "value" ? "value" : "demand";
  const a = selectedVariant(first)[field];
  const b = selectedVariant(second)[field];
  if (a === null || b === null) return Number(a === null) - Number(b === null) || first.name.localeCompare(second.name);
  return direction * (a - b) || first.name.localeCompare(second.name);
}

function render() {
  const search = query.value.trim().toLowerCase();
  const list = activeEntries().filter(pet => pet.name.toLowerCase().includes(search)
    && (!rarity.value || rarity.value === pet.rarity)
    && (!demand.value || Number(demand.value) === (selectedVariant(pet).demand ?? 0))).sort(compare);
  const start = page * pageSize;
  byId("pets").replaceChildren(...list.slice(start, start + pageSize).map(rowFor));
  byId("empty").hidden = list.length > 0;
  byId("results").textContent = list.length ? `${start + 1}–${Math.min(start + pageSize, list.length)} of ${list.length}` : "0 results";
  byId("prev").disabled = page === 0;
  byId("next").disabled = start + pageSize >= list.length;
  for (const header of sortHeaders) {
    const active = header.dataset.sort === sort;
    header.setAttribute("aria-sort", active ? (ascending ? "ascending" : "descending") : "none");
    header.querySelector("span").textContent = active ? (ascending ? "↑" : "↓") : "";
  }
}

function resetPage() {
  page = 0;
  render();
}

function updateCategory() {
  const isPet = category.value === "pets";
  byId("market-forms").hidden = !isPet;
  potion.hidden = !isPet;
  query.placeholder = isPet ? "Search pets…" : "Search " + categories[category.value].toLowerCase() + "…";
  const chosenRarity = rarity.value;
  const names = [...new Set(activeEntries().map(entry => entry.rarity).filter(Boolean))].sort();
  rarity.replaceChildren(new Option("All rarities", ""), ...names.map(name => new Option(name.replace(/\b\w/g, char => char.toUpperCase()), name)));
  rarity.value = names.includes(chosenRarity) ? chosenRarity : "";
  resetPage();
}

async function loadCatalog() {
  const response = await fetch("./api/pets.json");
  if (!response.ok) throw new Error("Could not load catalog");
  const catalog = await response.json();
  const revision = String(catalog.version) + "/" + (catalog.checkedAt ?? catalog.sources.values.updatedAt);
  if (revision === catalogRevision) return;
  const firstLoad = catalogRevision === undefined;
  catalogRevision = revision;
  pets = catalog.pets;
  items = catalog.items ?? [];
  const valueDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" })
    .format(new Date(catalog.sources.values.updatedAt));
  const count = pets.length + " pets" + (items.length ? " · " + items.length + " items" : "");
  byId("snapshot").textContent = catalog.checkedAt
    ? count + " · checked " + new Date(catalog.checkedAt).toLocaleString()
    : count + " · saved snapshot " + valueDate;
  window.tradeCalculator.setCatalog([...pets, ...items]);

  for (const name of firstLoad ? ["Bat Dragon", "Frost Dragon", "Giraffe"] : []) {
    const pet = pets.find(candidate => candidate.name === name);
    if (!pet) continue;
    const card = create("button", "feature");
    card.type = "button";
    card.append(image(pet), create("span", "", pet.name));
    card.addEventListener("click", () => {
      category.value = "pets";
      query.value = pet.name;
      rarity.value = "";
      demand.value = "";
      updateCategory();
      query.focus();
    });
    byId("featured").append(card);
  }
  updateCategory();
}
for (const button of formButtons) {
  button.addEventListener("click", () => {
    form = button.dataset.form;
    for (const candidate of formButtons) candidate.setAttribute("aria-pressed", String(candidate === button));
    resetPage();
  });
}
for (const header of sortHeaders) {
  header.querySelector("button").addEventListener("click", () => {
    ascending = sort === header.dataset.sort ? !ascending : header.dataset.sort === "name";
    sort = header.dataset.sort;
    resetPage();
  });
}
query.addEventListener("input", resetPage);
category.addEventListener("change", () => {
  query.value = "";
  updateCategory();
});
rarity.addEventListener("change", resetPage);
potion.addEventListener("change", resetPage);
demand.addEventListener("change", resetPage);
byId("reset").addEventListener("click", () => {
  query.value = "";
  rarity.value = "";
  demand.value = "";
  resetPage();
  query.focus();
});
byId("prev").addEventListener("click", () => { page -= 1; render(); });
byId("next").addEventListener("click", () => { page += 1; render(); });
loadCatalog().catch(() => {
  byId("snapshot").textContent = "Pet catalog unavailable. Reload to try again.";
});
byId("history-dialog").addEventListener("close", () => historyRequest?.abort());
if (!["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
  setInterval(() => loadCatalog().catch(() => {}), 60_000);
}
