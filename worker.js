const valueUrl = "https://elvebredd.net/api/items.json";
const demandUrl = "https://amvgg.com/calculator";
const bucketKey = "pet-market-live-v1.json";
const seed = JSON.parse(assets["/api/pets.json"]);
const forms = ["regular", "neon", "mega"];
const potions = ["nopotion", "ride", "fly", "fly_ride"];
const itemCategories = {
  eggs: "eggs", petWear: "pet-wear", foods: "food", toys: "toys",
  strollers: "strollers", stickers: "stickers", gifts: "gifts", vehicles: "vehicles"
};
const trackedCategories = new Set(Object.values(itemCategories));
const ratingFields = [
  ["npRegularDemand", "rDemand", "fDemand", "regularDemand"],
  ["npNeonDemand", "nrDemand", "nfDemand", "neonDemand"],
  ["npMegaDemand", "mrDemand", "mfDemand", "megaDemand"]
];
const ratings = { Low: 1, Medium: 2, High: 3 };
const refreshInterval = 15 * 60 * 1000;
const catalogVersion = 2;

function petKey(name) {
  return name.normalize("NFD").toLowerCase().replace(/^the /, "").replace(/[^a-z0-9]/g, "");
}

function readDemand(html) {
  const pets = new Map();
  const items = new Map();
  const payload = [];
  for (const match of html.matchAll(/<script>self\.__next_f\.push\(([\s\S]*?)\)<\/script>/g)) {
    const [, chunk] = JSON.parse(match[1]);
    if (typeof chunk === "string") payload.push(chunk);
  }
  const stream = payload.join("");
  for (const record of stream.matchAll(/\{"id":"[^"]+","name":"(?:[^"\\]|\\.)*"[^{}]*"regularDemand":[^{}]+\}/g)) {
    const pet = JSON.parse(record[0]);
    pets.set(petKey(pet.name), pet);
  }
  for (const group of stream.matchAll(/"(eggs|petWear|foods|toys|strollers|stickers|gifts|vehicles)":(\[(?:\{[^{}]*\},?)*\])/g)) {
    for (const item of JSON.parse(group[2])) {
      items.set(itemCategories[group[1]] + "/" + petKey(item.name), ratings[item.demand] ?? null);
    }
  }
  if (pets.size < 500) throw new Error("AMVGG returned an incomplete feed");
  return { pets, items };
}

async function fetchSource(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(new URL(url).hostname + " returned HTTP " + response.status);
  return response;
}

async function readState(bucket) {
  const object = await bucket.get(bucketKey);
  return { object, state: object ? await object.json() : { catalog: seed, history: {} } };
}

let refreshPromise;
function refresh(bucket) {
  if (!refreshPromise) {
    refreshPromise = updateCatalog(bucket).finally(() => { refreshPromise = undefined; });
  }
  return refreshPromise;
}

async function updateCatalog(bucket) {
  const { object, state } = await readState(bucket);
  const previous = state.catalog;
  if (previous.version === catalogVersion && Date.now() - Date.parse(previous.checkedAt) < refreshInterval) return previous.summary;
  const [valuesResult, demandResult] = await Promise.allSettled([
    fetchSource(valueUrl).then(response => response.json()),
    fetchSource(demandUrl).then(response => response.text()).then(readDemand)
  ]);
  if (valuesResult.status === "rejected") throw valuesResult.reason;
  const feed = valuesResult.value;
  const rows = feed.items.filter(row => feed.cats[row[3]]?.[0] === "pets");
  if (rows.length < 500 || !rows.every(row => row[6]?.length === 12)) {
    throw new Error("Value API returned an incomplete pet catalog");
  }
  const demand = demandResult.status === "fulfilled" ? demandResult.value : null;
  const checkedAt = new Date().toISOString();
  const history = state.history;
  const pets = new Map(previous.pets.map(pet => [petKey(pet.name), pet]));
  const liveRows = new Map(rows.map(row => [petKey(row[1]), row]));
  const summary = { checkedAt, pets: 0, items: 0, added: 0, changed: 0, demandRefreshed: Boolean(demand) };
  for (const key of new Set([...liveRows.keys(), ...pets.keys()])) {
    const old = pets.get(key);
    const live = liveRows.get(key);
    const matchingDemand = demand?.pets.get(key);
    const variants = {};
    for (const [i, form] of forms.entries()) {
      variants[form] = {};
      for (const [j, potion] of potions.entries()) {
        const oldVariant = old?.variants[form][potion];
        const sourceValue = live?.[6][i * 4 + j];
        const value = Number.isFinite(sourceValue) && sourceValue > 0 ? sourceValue : oldVariant?.value ?? null;
        const fields = ratingFields[i];
        const exact = ratings[matchingDemand?.[fields[j]]];
        const formRating = ratings[matchingDemand?.[fields[3]]];
        const stars = matchingDemand ? exact ?? formRating ?? null : oldVariant?.demand ?? null;
        const demandScope = matchingDemand ? (exact ? "variant" : formRating ? "form" : null) : oldVariant?.demandScope ?? null;
        const variant = { value, demand: stars, demandScope };
        variants[form][potion] = variant;
        if (oldVariant?.value === value && oldVariant?.demand === stars) continue;
        const variantKey = form + "/" + potion;
        const petHistory = history[key] ??= {};
        const events = petHistory[variantKey] ??= [];
        if (oldVariant && events.length === 0) events.push({ at: previous.checkedAt ?? previous.sources.values.updatedAt, ...oldVariant });
        events.push({ at: checkedAt, ...variant });
        petHistory[variantKey] = events.slice(-24);
        summary.changed += Number(Boolean(old));
      }
    }
    if (!old) summary.added++;
    const metadata = live ? {
      name: live[1], rarity: feed.rar[live[4]],
      image: "https://img.elvebredd.net/t/400/" + live[2],
      fallbackImage: old?.fallbackImage ?? "https://data.amverse.co/v/128/images/pets/" + encodeURIComponent(live[1]) + ".webp",
      valueSource: "https://elvebredd.net/values/" + live[0] + "/"
    } : old;
    pets.set(key, { ...metadata, variants });
  }
  summary.pets = pets.size;
  const oldItems = new Map((previous.items ?? []).map(item => [item.id, item]));
  const items = feed.items.flatMap(([slug, name, filename, categoryIndex, rarity, , values]) => {
    const category = feed.cats[categoryIndex]?.[0];
    if (!trackedCategories.has(category)) return [];
    const id = category + "/" + slug;
    const old = oldItems.get(id);
    return [{
      id, name, category, rarity: feed.rar[rarity],
      image: "https://img.elvebredd.net/t/400/" + filename,
      value: Number.isFinite(values?.[0]) && values[0] > 0 ? values[0] : null,
      demand: demand?.items.get(category + "/" + petKey(name)) ?? old?.demand ?? null
    }];
  });
  if (items.length < 500 || new Set(items.map(item => item.category)).size !== trackedCategories.size) {
    throw new Error("Value API returned an incomplete item catalog");
  }
  summary.items = items.length;
  const catalog = {
    version: catalogVersion, checkedAt, summary,
    sources: {
      values: { url: valueUrl, updatedAt: checkedAt },
      demand: { url: demandUrl, retrievedAt: demand ? checkedAt : previous.sources.demand.retrievedAt }
    },
    pets: [...pets.values()],
    items
  };
  const onlyIf = new Headers(object ? { "if-match": object.httpEtag } : { "if-none-match": "*" });
  const written = await bucket.put(bucketKey, JSON.stringify({ catalog, history }), { onlyIf });
  if (!written) return (await readState(bucket)).state.catalog.summary;
  return summary;
}

const mcpTools = [
  { name: "refresh_catalog", description: "Fetch pet variants and demand, add new pets and persist observed changes.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "catalog_status", description: "Read the persisted catalog refresh status and pet count.", inputSchema: { type: "object", properties: {}, additionalProperties: false } }
];

async function handleMcp(request, bucket) {
  const { id, method, params } = await request.json();
  const reply = result => Response.json({ jsonrpc: "2.0", id, result });
  if (id === undefined) return new Response(null, { status: 204 });
  if (method === "server/discover") return reply({ supportedVersions: ["2026-07-28"], capabilities: { tools: {} } });
  if (method === "initialize") return reply({ protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "Pet Market", version: "1.0.0" } });
  if (method === "tools/list") return reply({ tools: mcpTools });
  if (method === "tools/call") {
    try {
      let data;
      if (params.name === "refresh_catalog") data = await refresh(bucket);
      else if (params.name === "catalog_status") {
        const { state } = await readState(bucket);
        data = state.catalog.summary ?? { pets: state.catalog.pets.length, checkedAt: null };
      } else throw new Error("Unknown catalog tool");
      return reply({ content: [{ type: "text", text: JSON.stringify(data) }] });
    } catch (error) {
      return reply({ isError: true, content: [{ type: "text", text: error.message }] });
    }
  }
  return Response.json({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/mcp" && request.method === "POST") return handleMcp(request, env.BUCKET);
    if (url.pathname === "/api/pets.json") {
      const { state } = await readState(env.BUCKET);
      if (state.catalog.version !== catalogVersion) {
        try {
          await refresh(env.BUCKET);
          const updated = await readState(env.BUCKET);
          return Response.json(updated.state.catalog, { headers: { "cache-control": "no-store" } });
        } catch (error) {
          console.error("Initial item import:", error.message);
          return Response.json(seed, { headers: { "cache-control": "no-store" } });
        }
      }
      if (!state.catalog.checkedAt || Date.now() - Date.parse(state.catalog.checkedAt) >= refreshInterval) {
        ctx.waitUntil(refresh(env.BUCKET).catch(error => console.error("Catalog refresh:", error.message)));
      }
      return Response.json(state.catalog, { headers: { "cache-control": "no-store" } });
    }
    if (url.pathname === "/api/history") {
      const { state } = await readState(env.BUCKET);
      const name = petKey(url.searchParams.get("pet") ?? "");
      const variant = url.searchParams.get("form") + "/" + url.searchParams.get("potion");
      return Response.json(state.history[name]?.[variant] ?? [], { headers: { "cache-control": "no-store" } });
    }
    const path = url.pathname === "/" ? "/index.html" : url.pathname;
    if (!Object.hasOwn(assets, path)) return new Response("Not found", { status: 404 });
    if (path.endsWith(".png")) {
      return new Response(Uint8Array.from(atob(assets[path]), char => char.charCodeAt(0)), {
        headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" }
      });
    }
    const type = path.endsWith(".css") ? "text/css" : path.endsWith(".js") ? "text/javascript" : "text/html";
    return new Response(assets[path], { headers: { "content-type": type + "; charset=utf-8", "cache-control": "no-cache" } });
  }
};
