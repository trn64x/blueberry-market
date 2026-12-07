"use strict";

window.tradeCalculator = (() => {
  const get = id => document.getElementById(id);
  const input = get("trade-pet");
  const picker = get("trade-picker");
  const formSelect = get("trade-form-type");
  const potionSelect = get("trade-potion");
  const sides = { you: [], them: [] };
  const formNames = { regular: "Regular", neon: "Neon", mega: "Mega" };
  const potionNames = { nopotion: "No potion", ride: "Ride", fly: "Fly", fly_ride: "Fly Ride" };
  const number = new Intl.NumberFormat("en", { maximumFractionDigits: 4 });
  let pets = new Map();
  let sideInPicker;

  function icon(pet) {
    const image = document.createElement("img");
    image.alt = "";
    if (pet) {
      image.loading = "lazy";
      image.addEventListener("error", () => { image.src = pet.fallbackImage; }, { once: true });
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
    const matches = [...pets.values()].filter(pet => pet.name.toLowerCase().includes(query));
    const form = formSelect.value;
    const potion = potionSelect.value;
    const shown = matches.slice(0, 40);
    get("trade-picker-status").textContent = matches.length > shown.length ? "Showing " + shown.length + " of " + matches.length + " pets"
      : matches.length ? matches.length + (matches.length === 1 ? " pet" : " pets") : "No matching pets";
    get("trade-options").replaceChildren(...shown.map(pet => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "trade-option";
      const name = document.createElement("span");
      name.textContent = pet.name;
      const cost = document.createElement("strong");
      const value = pet.variants[form][potion].value;
      cost.textContent = value == null ? "Unpriced" : number.format(value);
      option.append(icon(pet), name, cost);
      option.addEventListener("click", () => {
        sides[sideInPicker].push({ name: pet.name.toLowerCase(), form, potion });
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
    const items = sides[side].map((item, index) => {
      const pet = pets.get(item.name);
      const variant = pet?.variants[item.form][item.potion];
      const value = variant?.value;
      if (value == null) missing = true;
      else total += value;
      const row = document.createElement("li");
      row.className = "pet-slot";
      const identity = document.createElement("strong");
      identity.textContent = pet?.name ?? item.name;
      const detail = document.createElement("small");
      detail.textContent = formNames[item.form] + " · " + potionNames[item.potion];
      const cost = document.createElement("span");
      cost.className = "slot-value";
      cost.textContent = (value == null ? "Unpriced" : number.format(value)) + (variant?.demand ? " · " + "★".repeat(variant.demand) : "");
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
      row.append(icon(pet), identity, detail, cost, remove);
      return row;
    });
    const addRow = document.createElement("li");
    addRow.className = "pet-slot open-slot";
    const add = document.createElement("button");
    add.type = "button";
    add.className = "add-slot";
    add.setAttribute("aria-label", side === "you" ? "Add pet to your offer" : "Add pet to their offer");
    const plus = document.createElement("strong");
    plus.textContent = "+";
    const label = document.createElement("span");
    label.textContent = "Add pet";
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
    let result = "Add pets to both offers to compare.";
    let verdict = "";
    if (you.missing || them.missing) result = "A verdict needs values for every pet in the trade.";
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
  get("clear-trade").addEventListener("click", () => {
    sides.you.length = 0;
    sides.them.length = 0;
    render();
  });

  return {
    setPets(catalog) {
      const ordered = catalog.slice().sort((first, second) => first.name.localeCompare(second.name));
      pets = new Map(ordered.map(pet => [pet.name.toLowerCase(), pet]));
      render();
      if (picker.open) renderPicker();
    }
  };
})();
