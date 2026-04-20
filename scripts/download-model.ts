import fs from "node:fs/promises";
import path from "node:path";

const MODEL_ID = "Xenova/all-MiniLM-L6-v2";
const BASE_URL = `https://huggingface.co/${MODEL_ID}/resolve/main`;
const OUT_DIR = `./public/models/${MODEL_ID}`;

const FILES = [
  "config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "special_tokens_map.json",
  "onnx/model_quantized.onnx",
];

async function download(file: string) {
  const url = `${BASE_URL}/${file}`;
  const dest = path.join(OUT_DIR, file);
  await fs.mkdir(path.dirname(dest), { recursive: true });

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed ${file}: ${res.status}`);

  const buf = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(dest, buf);
  console.log(`  ✓ ${file} (${(buf.length / 1024).toFixed(0)} KB)`);
}

console.log(`Downloading ${MODEL_ID} → ${OUT_DIR}`);
for (const file of FILES) await download(file);
console.log("Done.");