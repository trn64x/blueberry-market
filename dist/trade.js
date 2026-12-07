"use strict";

window.tradeCalculator = (() => {
  const get = id => document.getElementById(id);
  const input = get("trade-pet");
  const picker = get("trade-picker");
  const formSelect = get("trade-form-type");
  const potionSelect = get("trade-potion");
  const categorySelect = get("trade-category");
  const categories = {
    pets: "Pets", "pet-wear": "Pet Wear", food: "Food", toys: "Toys", eggs: "Eggs",
    strollers: "Strollers", stickers: "Stickers", gifts: "Gifts", vehicles: "Vehicles"
  };
  categorySelect.replaceChildren(...Object.entries(categories).map(([id, label]) => new Option(label, id)));
  const sides = { you: [], them: [] };
  const formNames = { regular: "Regular", neon: "Neon", mega: "Mega" };
  const potionNames = { nopotion: "No potion", ride: "Ride", fly: "Fly", fly_ride: "Fly Ride" };
  const number = new Intl.NumberFormat("en", { maximumFractionDigits: 4 });
  let entries = new Map();
  let sideInPicker;

  function key(entry) {
    return entry.id ?? "pets/" + entry.name.toLowerCase();
  }

  function getVariant(entry, form, potion) {
    return entry?.variants ? entry.variants[form][potion] : entry;
  }

  function compareDescendingValue(a, b) {
    if (a == null || b == null) return Number(a == null) - Number(b == null);
    return b - a;
  }

  function demandLabel(demand, scope) {
    return demand ? "★".repeat(demand) + (scope === "form" ? " · form" : "") : "Unrated";
  }

  function icon(pet) {
    const image = document.createElement("img");
    image.alt = "";
    if (pet) {
      image.loading = "lazy";
      if (pet.fallbackImage) image.addEventListener("error", () => { image.src = pet.fallbackImage; }, { once: true });
      image.src = pet.image;
    }
    return image;
  }

  function openPicker(side) {
    sideInPicker = side;
    input.value = "";
    get("trade-picker-title").textContent = side === "you" ? "Add to your offer" : "Add to their offer";
    renderPicker();
    picker.showModal();
    input.focus();
  }

  function renderPicker() {
    const query = input.value.trim().toLowerCase();
    const form = formSelect.value;
    const potion = potionSelect.value;
    const category = categorySelect.value;
    const isPet = category === "pets";
    formSelect.hidden = !isPet;
    potionSelect.hidden = !isPet;
    input.placeholder = isPet ? "Search pets…" : "Search " + categories[category].toLowerCase() + "…";
    const matches = [...entries.values()].filter(entry => (entry.category ?? "pets") === category && entry.name.toLowerCase().includes(query))
      .sort((a, b) => compareDescendingValue(getVariant(a, form, potion).value, getVariant(b, form, potion).value) || a.name.localeCompare(b.name));
    const shown = matches.slice(0, 40);
    const noun = isPet ? "pet" : "item";
    get("trade-picker-status").textContent = matches.length > shown.length ? "Showing " + shown.length + " of " + matches.length + " " + noun + "s"
      : matches.length ? matches.length + " " + noun + (matches.length === 1 ? "" : "s") : "No matches";
    get("trade-options").replaceChildren(...shown.map(entry => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "trade-option";
      const description = document.createElement("span");
      const name = document.createElement("span");
      name.textContent = entry.name;
      const cost = document.createElement("strong");
      const { value, demand, demandScope } = getVariant(entry, form, potion);
      const rating = document.createElement("small");
      rating.className = "offer-demand";
      rating.textContent = demandLabel(demand, demandScope);
      rating.setAttribute("aria-label", demand ? (demandScope === "form" ? "AMVGG form demand " : "AMVGG demand ") + demand + " out of 3" : "AMVGG demand unrated");
      cost.textContent = value == null ? "Unpriced" : number.format(value);
      description.append(name, rating);
      option.append(icon(entry), description, cost);
      option.addEventListener("click", () => {
        sides[sideInPicker].push({ id: key(entry), name: entry.name, form, potion });
        picker.close();
        render();
        get(sideInPicker + "-items").querySelector(".add-slot")?.focus();
      });
      return option;
    }));
  }

  function renderSide(side, slots) {
    let total = 0;
    let missing = false;
    const slotsByValue = sides[side].map((item, index) => {
      const entry = entries.get(item.id);
      return { item, index, entry, variant: getVariant(entry, item.form, item.potion) };
    }).sort((a, b) => compareDescendingValue(a.variant?.value, b.variant?.value) || a.item.name.localeCompare(b.item.name));
    const items = slotsByValue.map(({ item, index, entry, variant }) => {
      const value = variant?.value;
      if (value == null) missing = true;
      else total += value;
      const row = document.createElement("li");
      row.className = "pet-slot";
      const identity = document.createElement("strong");
      identity.textContent = entry?.name ?? item.name;
      const detail = document.createElement("small");
      detail.textContent = entry?.category ? categories[entry.category] : formNames[item.form] + " · " + potionNames[item.potion];
      const cost = document.createElement("span");
      cost.className = "slot-value";
      cost.textContent = value == null ? "Unpriced" : number.format(value);
      const rating = document.createElement("small");
      rating.className = "offer-demand";
      rating.textContent = demandLabel(variant?.demand, variant?.demandScope);
      rating.setAttribute("aria-label", variant?.demand ? (variant.demandScope === "form" ? "AMVGG form demand " : "AMVGG demand ") + variant.demand + " out of 3" : "AMVGG demand unrated");
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove-slot";
      remove.textContent = "×";
      remove.setAttribute("aria-label", "Remove " + identity.textContent);
      remove.addEventListener("click", () => {
        sides[side].splice(index, 1);
        render();
        get(side + "-items").querySelector(".add-slot")?.focus();
      });
      row.title = identity.textContent + " · " + detail.textContent;
      row.append(icon(entry), identity, detail, cost, rating, remove);
      return row;
    });
    const addRow = document.createElement("li");
    addRow.className = "pet-slot open-slot";
    const add = document.createElement("button");
    add.type = "button";
    add.className = "add-slot";
    add.setAttribute("aria-label", side === "you" ? "Add to your offer" : "Add to their offer");
    const plus = document.createElement("strong");
    plus.textContent = "+";
    const label = document.createElement("span");
    label.textContent = "Add";
    add.append(plus, label);
    add.addEventListener("click", () => openPicker(side));
    addRow.append(add);
    items.push(addRow);
    while (items.length < slots) {
      const empty = document.createElement("li");
      empty.className = "pet-slot empty-slot";
      empty.setAttribute("aria-hidden", "true");
      items.push(empty);
    }
    get(side + "-items").replaceChildren(...items);
    get(side + "-total").textContent = number.format(total) + (missing ? " + unpriced" : "");
    return { total, missing };
  }

  function render() {
    const slots = Math.max(9, Math.ceil((Math.max(sides.you.length, sides.them.length) + 1) / 3) * 3);
    const you = renderSide("you", slots);
    const them = renderSide("them", slots);
    let result = "Add something to both offers to compare.";
    let verdict = "";
    if (you.missing || them.missing) result = "A verdict needs values for everything in the trade.";
    else if (sides.you.length && sides.them.length) {
      const difference = them.total - you.total;
      verdict = Math.abs(difference) < 0.00005 ? "fair" : difference > 0 ? "win" : "lose";
      result = verdict === "fair" ? "Fair · equal value"
        : (difference > 0 ? "Win · you receive " : "Lose · you give ") + number.format(Math.abs(difference)) + " more value";
    }
    get("trade-result").textContent = result;
    get("trade-indicator").dataset.active = verdict;
  }

  input.addEventListener("input", renderPicker);
  formSelect.addEventListener("change", renderPicker);
  potionSelect.addEventListener("change", renderPicker);
  categorySelect.addEventListener("change", () => {
    input.value = "";
    renderPicker();
  });
  get("clear-trade").addEventListener("click", () => {
    sides.you.length = 0;
    sides.them.length = 0;
    render();
  });

  return {
    categories,
    setCatalog(catalog) {
      entries = new Map(catalog.map(entry => [key(entry), entry]));
      render();
      if (picker.open) renderPicker();
    }
  };
})();
