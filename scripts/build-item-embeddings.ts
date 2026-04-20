import fs from "node:fs/promises";
import path from "node:path";
import { env, pipeline } from "@huggingface/transformers";

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = path.resolve("public/models");

const MODEL_ID = "Xenova/all-MiniLM-L6-v2";

// Shape of items in data.json
type Item = {
    id: string;
    title: string;
    url: string;
    type: string;
    description: string;
    grade_min: number | null;
    grade_max: number | null;
    age_min?: number;
    age_max?: number;
    city: string;
    location: string;
    tags: string[];
};

type EmbeddedItem = {
    id: string;
    vector: number[];
};

type EmbeddingIndex = {
    model: string;
    dimensions: number;
    generatedAt: string;
    items: EmbeddedItem[];
};

function buildItemText(item: Item): string {
    return [
        `Title: ${item.title}`,
        `Type: ${item.type}`,
        `Description: ${item.description}`,
        `Tags: ${(item.tags ?? []).join(", ")}`,
    ]
        .filter(Boolean)
        .join(". ");
}

async function main() {
    console.log(`Loading model: ${MODEL_ID}`);
    const extractor = await pipeline("feature-extraction", MODEL_ID, {
        dtype: "q8",
    });

    const raw = await fs.readFile("public/data.json", "utf8");
    const items: Item[] = JSON.parse(raw);
    console.log(`Embedding ${items.length} items...`);

    // Batch all items in one call
    const texts = items.map(buildItemText);
    const output = await extractor(texts, {
        pooling: "mean",
        normalize: true,
    });

    // output.data is a flat Float32Array of shape [items.length * dims].
    // output.dims tells us the shape, e.g. [33, 384].
    const [count, dims] = output.dims as [number, number];
    const flat = output.data as Float32Array;

    const embedded: EmbeddedItem[] = items.map((item, i) => ({
        id: item.id,
        vector: Array.from(flat.slice(i * dims, (i + 1) * dims)),
    }));

    const index: EmbeddingIndex = {
        model: MODEL_ID,
        dimensions: dims,
        generatedAt: new Date().toISOString(),
        items: embedded,
    };

    await fs.writeFile(
        "public/item-embeddings.json",
        JSON.stringify(index),
        "utf8",
    );

    console.log(`Wrote public/item-embeddings.json (${count} items x ${dims} dims)`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});