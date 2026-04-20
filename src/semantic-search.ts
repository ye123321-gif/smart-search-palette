import { env, pipeline } from "@huggingface/transformers";
import type { Item } from "./types";

type FeatureExtractor = (
    text: string | string[],
    options?: Record<string, unknown>,
) => Promise<{
    data: Float32Array | number[];
}>;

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

const MODEL_ID = "Xenova/all-MiniLM-L6-v2";

let extractorPromise: Promise<FeatureExtractor> | null = null;
let embeddingMap = new Map<string, number[]>();

function getExtractor(): Promise<FeatureExtractor> {
    if (!extractorPromise) {
        env.allowRemoteModels = false;
        env.allowLocalModels = true;
        env.localModelPath = "/models/";

        extractorPromise = pipeline(
            "feature-extraction",
            MODEL_ID,
            {
                dtype: "q8"
            }
        ) as Promise<FeatureExtractor>;
    }

    return extractorPromise;
}

function cosineSimilarity(a: number[], b: number[]): number {
    let dot = 0;
    let normA = 0;
    let normB = 0;

    const len = Math.min(a.length, b.length);

    for (let i = 0; i < len; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }

    if (normA === 0 || normB === 0) return 0;
    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

async function embedQuery(query: string): Promise<number[]> {
    const extractor = await getExtractor();
    const output = await extractor(query, {
        pooling: "mean",
        normalize: true,
    });

    return Array.from(output.data);
}

export async function loadPrecomputedEmbeddings(): Promise<void> {
    const res = await fetch("item-embeddings.json");
    const index: EmbeddingIndex = await res.json();

    if (index.model !== MODEL_ID) {
        throw new Error(
            `Embedding model mismatch: got ${index.model}, expected ${MODEL_ID}. Rebuild embeddings.`,
        );
    }
    embeddingMap = new Map(index.items.map((row) => [row.id, row.vector]));
}

export async function searchSemantic(
    query: string,
    items: Item[],
    limit?: number, // optional, for future control if you want to limit and be precise
    minScore?: number // optional reasonable score
): Promise<Item[]> {
    if (!query.trim()) return [];

    const queryVector = await embedQuery(query);

    const scored = items
        .map((item) => ({
            item,
            score: cosineSimilarity(queryVector, embeddingMap.get(item.id) ?? []),
        }))
        .sort((a, b) => {
            if (a.score < b.score) return 1;
            if (a.score > b.score) return -1;
            return 0;
        });


    let final = scored;
    if (minScore !== undefined) {
        final = final.filter((x) => x.score >= minScore);
    }
    if (limit !== undefined) {
        final = final.slice(0, limit);
    }
    console.log(
        final.map((x) => ({
            title: x.item.title,
            id: x.item.id,
            score: x.score,
        }))
    );
    return final.map((x) => x.item);
}