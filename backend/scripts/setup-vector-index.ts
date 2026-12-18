import "dotenv/config";
import mongoose from "mongoose";
import DocumentChunk from "../models/DocumentChunk.js";

const indexName = "document_chunks_vector_index";
const indexDefinition = {
  fields: [
    { type: "vector", path: "embedding", numDimensions: 384, similarity: "cosine" },
    { type: "filter", path: "projectId" },
    { type: "filter", path: "generation" }
  ]
};

interface AtlasSearchIndex {
  name?: string;
  status?: string;
  queryable?: boolean;
}

function delay(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function setupVectorIndex() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is required in backend/.env");

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
  const collection = DocumentChunk.collection;
  const database = mongoose.connection.db;
  if (!database) throw new Error("MongoDB database connection is not available");
  await database.createCollection(collection.collectionName).catch((error: { code?: number }) => {
    if (error.code !== 48) throw error;
  });
  const existingIndexes = await collection.listSearchIndexes().toArray() as unknown as AtlasSearchIndex[];
  const existingIndex = existingIndexes.find((index) => index.name === indexName);

  if (!existingIndex) {
    await collection.createSearchIndex({
      name: indexName,
      type: "vectorSearch",
      definition: indexDefinition
    });
    console.log(`Created ${indexName}; waiting for Atlas to finish building it.`);
  } else {
    await collection.updateSearchIndex(indexName, indexDefinition);
    console.log(`Applied the required vector and project filters to ${indexName}.`);
  }

  const deadline = Date.now() + 5 * 60 * 1000;
  while (Date.now() < deadline) {
    const indexes = await collection.listSearchIndexes().toArray() as unknown as AtlasSearchIndex[];
    const index = indexes.find((item) => item.name === indexName);
    if (index?.status === "READY" && index.queryable === true) {
      console.log(`${indexName} is ready on ${collection.collectionName}.`);
      return;
    }
    if (index?.status === "FAILED") {
      throw new Error(`Atlas failed to build ${indexName}. Check the index status in Atlas.`);
    }
    await delay(3000);
  }
  throw new Error(`Timed out waiting for ${indexName}. Check its status in Atlas and rerun this command.`);
}

setupVectorIndex()
  .catch((error: unknown) => {
    if (error instanceof Error && error.message.startsWith("Atlas failed to build")) {
      console.error(error.message);
    } else {
      const code = typeof error === "object" && error !== null && "code" in error
        ? String(error.code)
        : "unknown";
      const name = error instanceof Error ? error.name : "UnknownError";
      console.error(`Vector index setup failed (${name}, ${code}). Check Atlas connectivity, MONGODB_URI, and vector-index permissions.`);
    }
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
