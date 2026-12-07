"use strict";

const { pets, updated } = window.marketCatalog;
const byId = id => document.getElementById(id);
const query = byId("query");
const rarity = byId("rarity");
const demand = byId("demand");
const formButtons = Array.from(document.querySelectorAll("[data-form]"));
const sortHeaders = document.querySelectorAll("[data-sort]");
const labels = ["Unrated", "Low", "Medium", "High"];
const pageSize = 12;
const format = new Intl.NumberFormat("en", { maximumFractionDigits: 4 });
let form = 0;
let page = 0;
let sort = "value";
let ascending = false;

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
  return icon;
}

function rowFor(pet) {
  const row = create("tr", "");
  const name = create("td", "");
  const identity = create("div", "pet");
  identity.append(image(pet), create("span", "", pet.name));
  name.append(identity);
  const value = pet.values[form];
  const rating = pet.ratings[form];
  const ratingCell = create("td", "");
  const badge = create("span", "rating " + (rating ? labels[rating].toLowerCase() : "missing"));
  if (rating) {
    const stars = create("strong", "", "★".repeat(rating) + "☆".repeat(3 - rating));
    stars.setAttribute("aria-label", rating + " out of 3 stars");
    badge.append(stars, create("span", "", labels[rating]));
  } else {
    badge.textContent = labels[0];
  }
  ratingCell.append(badge);
  row.append(name, create("td", "rarity", pet.rarity), create("td", "value", value === null ? "—" : format.format(value)), ratingCell);
  return row;
}

function compare(first, second) {
  const direction = ascending ? 1 : -1;
  if (sort === "name") return direction * first.name.localeCompare(second.name);
  const a = sort === "value" ? first.values[form] : first.ratings[form] || null;
  const b = sort === "value" ? second.values[form] : second.ratings[form] || null;
  if (a === null || b === null) return Number(a === null) - Number(b === null) || first.name.localeCompare(second.name);
  return direction * (a - b) || first.name.localeCompare(second.name);
}

function render() {
  const search = query.value.trim().toLowerCase();
  const list = pets.filter(pet => pet.name.toLowerCase().includes(search)
    && (!rarity.value || rarity.value === pet.rarity)
    && (!demand.value || Number(demand.value) === pet.ratings[form])).sort(compare);
  const start = page * pageSize;
  byId("pets").replaceChildren(...list.slice(start, start + pageSize).map(rowFor));
  byId("empty").hidden = list.length > 0;
  byId("results").textContent = list.length ? `${start + 1}–${Math.min(start + pageSize, list.length)} of ${list.length} pets` : "0 pets";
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

byId("snapshot").textContent = updated ? "Snapshot · " + updated : "Market snapshot";
for (const name of [...new Set(pets.map(pet => pet.rarity))].sort()) {
  rarity.add(new Option(name.replace(/\b\w/g, char => char.toUpperCase()), name));
}
for (const name of ["Bat Dragon", "Frost Dragon", "Giraffe"]) {
  const pet = pets.find(candidate => candidate.name === name);
  if (!pet) continue;
  const card = create("button", "feature");
  card.type = "button";
  card.append(image(pet), create("span", "", pet.name));
  card.addEventListener("click", () => {
    query.value = pet.name;
    rarity.value = "";
    demand.value = "";
    resetPage();
    query.focus();
  });
  byId("featured").append(card);
}
for (const button of formButtons) {
  button.addEventListener("click", () => {
    form = Number(button.dataset.form);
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
rarity.addEventListener("change", resetPage);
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
render();
