// Copies the production build into a vault for manual testing: PLUGIN_VAULT=/path/to/vault npm run install-vault
import { copyFileSync, mkdirSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const vault = process.env.PLUGIN_VAULT;
if (!vault) {
  console.error("PLUGIN_VAULT is not set");
  process.exit(1);
}
const FILES = ["main.js", "manifest.json", "styles.css"];
for (const f of FILES) {
  if (!existsSync(f)) {
    console.error(`${f} is missing, run npm run build first`);
    process.exit(1);
  }
}
if (readFileSync("main.js", "utf8").includes("sourceMappingURL")) {
  console.error("main.js is a development build, run npm run build first");
  process.exit(1);
}
const { id } = JSON.parse(readFileSync("manifest.json", "utf8"));
const target = join(vault, ".obsidian", "plugins", id);
mkdirSync(target, { recursive: true });
for (const f of FILES) {
  copyFileSync(f, join(target, f));
  console.log(`copied: ${f}`);
}
