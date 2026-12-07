import { mkdir, readFile, writeFile } from "node:fs/promises";

const assets = {};
for (const file of ["index.html", "style.css", "app.js", "trade.js", "api/pets.json"]) {
  assets["/" + file] = await readFile(new URL("./dist/" + file, import.meta.url), "utf8");
}
for (const file of ["garden-corner.png", "garden-pattern.png", "sakura.png", "strawberry.png", "sakura-branch.png"]) {
  assets["/" + file] = (await readFile(new URL("./dist/" + file, import.meta.url))).toString("base64");
}
const worker = await readFile(new URL("./worker.js", import.meta.url), "utf8");
const directory = new URL("./dist/server/", import.meta.url);
await mkdir(directory, { recursive: true });
await writeFile(new URL("index.js", directory), "const assets = " + JSON.stringify(assets) + ";\n" + worker);
