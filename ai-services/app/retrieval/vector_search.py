
import os
import asyncio
import httpx

from app.embeddings.embedding_service import generate_embedding


BACKEND_URL = os.getenv(
    "BACKEND_URL",
    "http://localhost:5000"
)


async def search_similar_chunks(
    question: str,
    project_id: str,
    token: str,
    top_k: int = 5
) -> list[dict]:

    if not question.strip():
        raise ValueError("Question cannot be empty")

    if not project_id:
        raise ValueError("Project ID is required")

    if not token:
        raise ValueError("Authentication token is required")

    if top_k <= 0:
        raise ValueError("top_k must be greater than zero")

    # Step 1: Generate question embedding
    query_embedding = await asyncio.to_thread(generate_embedding, question, "query")

    # Step 2: Prepare request for Node.js backend
    payload = {
        "projectId": project_id,
        "queryEmbedding": query_embedding,
        "topK": top_k
    }

    headers = {
        "Authorization": token if token.startswith("Bearer ") else f"Bearer {token}",
        "Content-Type": "application/json"
    }

    # Step 3: Send embedding to Node.js
    async with httpx.AsyncClient(timeout=30.0) as client:

        response = await client.post(
            f"{BACKEND_URL}/api/document-chunks/search",
            json=payload,
            headers=headers
        )

        response.raise_for_status()

        data = response.json()

    # Step 4: Return retrieved chunks
    return data.get("results", [])
