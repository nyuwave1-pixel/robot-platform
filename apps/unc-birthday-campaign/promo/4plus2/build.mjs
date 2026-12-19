// Builds build/*.html from src/*.src.html (inlines the official wordmark SVG unchanged, recoloured via currentColor).
import fs from "node:fs";
const svg = fs.readFileSync("assets/uniandcore_wordmark.svg", "utf8").replace(/<\?xml[^>]*>|<!--[\s\S]*?-->/g, "").replace(/<style[\s\S]*?<\/style>/, "").trim();
fs.mkdirSync("build", { recursive: true });
for (const f of fs.readdirSync("src").filter((f) => f.endsWith(".src.html"))) {
  const out = f.replace(".src", "");
  fs.writeFileSync(`build/${out}`, fs.readFileSync(`src/${f}`, "utf8").replaceAll("{{LOGO}}", svg));
  console.log("build/" + out);
}
