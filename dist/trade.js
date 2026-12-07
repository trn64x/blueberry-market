"use strict";

window.tradeCalculator = (() => {
  const get = id => document.getElementById(id);
  const input = get("trade-pet");
  const sides = { you: [], them: [] };
  const formNames = { regular: "Regular", neon: "Neon", mega: "Mega" };
  const potionNames = { nopotion: "No potion", ride: "Ride", fly: "Fly", fly_ride: "Fly Ride" };
  const number = new Intl.NumberFormat("en", { maximumFractionDigits: 4 });
  let pets = new Map();

  function renderSide(side) {
    let total = 0;
    let missing = false;
    const items = sides[side].map((item, index) => {
      const variant = pets.get(item.name)?.variants[item.form][item.potion];
      const value = variant?.value;
      if (value == null) missing = true;
      else total += value;
      const row = document.createElement("li");
      const identity = document.createElement("div");
      identity.textContent = item.name;
      const detail = document.createElement("small");
      const stars = variant?.demand ? " · " + "★".repeat(variant.demand) : "";
      detail.textContent = formNames[item.form] + " · " + potionNames[item.potion] + " · " + (value == null ? "Unpriced" : number.format(value)) + stars;
      identity.append(detail);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "market-button";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", "Remove " + item.name);
      remove.addEventListener("click", () => { sides[side].splice(index, 1); render(); });
      row.append(identity, remove);
      return row;
    });
    get(side + "-items").replaceChildren(...items);
    get(side + "-total").textContent = number.format(total) + (missing ? " + unpriced" : "");
    return { total, missing };
  }

  function render() {
    const you = renderSide("you");
    const them = renderSide("them");
    let result = "Add pets to both sides to compare Elvebredd values.";
    if (you.missing || them.missing) result = "A verdict needs values for every pet in the trade.";
    else if (sides.you.length && sides.them.length) {
      const difference = them.total - you.total;
      result = Math.abs(difference) < 0.00005 ? "Fair · equal value"
        : (difference > 0 ? "Win · you receive " : "Lose · you give ") + number.format(Math.abs(difference)) + " more value";
    }
    get("trade-result").textContent = result;
  }

  input.addEventListener("input", () => input.setCustomValidity(""));
  get("trade-form").addEventListener("submit", event => {
    event.preventDefault();
    const name = input.value.trim().toLowerCase();
    const pet = pets.get(name);
    if (!pet) {
      input.setCustomValidity("Choose a pet from the catalog.");
      input.reportValidity();
      return;
    }
    sides[get("trade-side").value].push({ name, form: get("trade-form-type").value, potion: get("trade-potion").value });
    input.value = "";
    input.focus();
    render();
  });
  get("clear-trade").addEventListener("click", () => {
    sides.you.length = 0;
    sides.them.length = 0;
    input.setCustomValidity("");
    render();
  });

  return {
    setPets(catalog) {
      pets = new Map(catalog.map(pet => [pet.name.toLowerCase(), pet]));
      get("trade-pets").replaceChildren(...catalog.map(pet => new Option(pet.name, pet.name)));
      render();
    }
  };
})();
