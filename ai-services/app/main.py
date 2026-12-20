import os
import asyncio
import hmac
import json
import logging
import tempfile
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
import httpx
from pydantic import BaseModel, Field

from app.document_processing.parser import parse_document
from app.embeddings.embedding_service import generate_embeddings
from app.document_processing.chunker import chunk_text
from app.schemas import (
    DocumentIndexResponse,
    ClarificationRequest,
    ClarificationResponse,
    EchoRequest,
    EchoResponse,
    IndexedChunk,
    RagAskRequest,
    RagAskResponse,
    RequirementExtractionResponse,
)
from app.requirement_extraction import run_requirement_extraction
from app.requirement_extraction import generate_structured

load_dotenv()

logger = logging.getLogger("uvicorn.error")
service_name = os.getenv("AI_SERVICE_NAME", "Aether AI Service")
app = FastAPI(title=service_name)
service_port = int(os.getenv("AI_SERVICE_PORT", "8000"))


def require_internal_key(value: str | None) -> None:
    expected_key = os.getenv("AI_INTERNAL_API_KEY")
    if not expected_key:
        raise HTTPException(status_code=503, detail="AI service internal key is not configured")
    if not value or not hmac.compare_digest(value, expected_key):
        raise HTTPException(status_code=401, detail="Invalid internal service key")


@app.get("/health")
def health_check():
    return {"success": True, "service": service_name, "status": "running"}


@app.post("/echo", response_model=EchoResponse)
def echo_message(request: EchoRequest):
    """A small endpoint for checking the backend-to-AI-service connection."""
    return EchoResponse(message=request.message, service=service_name)


class ExtractionDocument(BaseModel):
    document_id: str = Field(alias="documentId", min_length=1)
    document_name: str = Field(alias="documentName", min_length=1)


@app.post("/requirements/extract", response_model=RequirementExtractionResponse)
async def extract_requirements(
    files: list[UploadFile] = File(...),
    documents_json: str = Form(...),
    x_ai_internal_key: str | None = Header(default=None),
):
    require_internal_key(x_ai_internal_key)
    if not files or len(files) > 10:
        raise HTTPException(status_code=400, detail="Select between 1 and 10 documents")
    try:
        documents = [ExtractionDocument.model_validate(item) for item in json.loads(documents_json)]
    except Exception as error:
        raise HTTPException(status_code=400, detail="Invalid document metadata") from error
    if len(documents) != len(files):
        raise HTTPException(status_code=400, detail="Each uploaded file needs matching document metadata")

    parsed_documents: list[dict] = []
    try:
        with tempfile.TemporaryDirectory(prefix="aether-requirements-") as temp_dir:
            for index, (upload, metadata) in enumerate(zip(files, documents)):
                extension = Path(upload.filename or "").suffix.lower()
                if extension not in {".pdf", ".docx", ".txt", ".md"}:
                    raise HTTPException(status_code=400, detail="Unsupported document file type")
                content = await upload.read(10 * 1024 * 1024 + 1)
                if not content or len(content) > 10 * 1024 * 1024:
                    raise HTTPException(status_code=400, detail="Each document must be between 1 byte and 10 MB")
                path = Path(temp_dir) / f"{index}{extension}"
                path.write_bytes(content)
                parsed_documents.append({
                    "document_id": metadata.document_id,
                    "document_name": metadata.document_name,
                    "parsed": parse_document(str(path)),
                })
        return await asyncio.to_thread(run_requirement_extraction, parsed_documents)
    except HTTPException:
        raise
    except (ValueError, OSError) as error:
        raise HTTPException(status_code=400, detail="One or more documents could not be parsed") from error
    except Exception as error:
        # Log only the error type and code. Provider messages may contain source text.
        logger.error(
            "Requirement extraction failed: type=%s code=%s",
            type(error).__name__,
            getattr(error, "code", None),
        )
        if getattr(error, "code", None) == 429:
            raise HTTPException(
                status_code=429,
                detail="Gemini rate limit or quota exceeded. Check AI Studio usage and retry later.",
            ) from error
        raise HTTPException(status_code=502, detail="Requirement extraction failed") from error
    finally:
        for upload in files:
            await upload.close()


@app.post("/requirements/clarify", response_model=ClarificationResponse)
async def clarify_project_requirements(
    request: ClarificationRequest,
    x_ai_internal_key: str | None = Header(default=None),
):
    require_internal_key(x_ai_internal_key)
    prompt = f"""Review this project context and identify only the most important missing information a software team would need before beginning implementation.
Ask no more than five clear questions. Do not ask for information already stated in the description, requirements, or prior answers. If the context is sufficient, return an empty questions list.
Questions must be specific to this project. Focus on missing user roles, expected outcomes, important workflows, boundaries, constraints, or success criteria only when the supplied evidence leaves them unclear. Do not invent project facts or turn every detail into a question.
Keep each question short. Explain why its answer matters. Use only requirement IDs included below when linking a question.

PROJECT NAME: {request.projectName}
PROJECT DESCRIPTION: {request.projectDescription or "No description provided"}
REQUIREMENTS:
{request.requirements}
PREVIOUS ANSWERS:
{request.existingClarifications}
"""
    try:
        return await asyncio.to_thread(generate_structured, prompt, ClarificationResponse)
    except Exception as error:
        raise HTTPException(status_code=502, detail="Project clarification could not be generated") from error


@app.post("/documents/chunk", response_model=DocumentIndexResponse)
async def chunk_document(
    file: UploadFile = File(...),
    document_id: str = Form(...),
    document_name: str = Form(...),
    x_ai_internal_key: str | None = Header(default=None),
):
    require_internal_key(x_ai_internal_key)
    extension = Path(file.filename or document_name).suffix.lower()
    if extension not in {".pdf", ".docx", ".txt", ".md"}:
        raise HTTPException(status_code=400, detail="Unsupported document file type")

    try:
        content = await file.read(10 * 1024 * 1024 + 1)
        if not content or len(content) > 10 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Document must be between 1 byte and 10 MB")
        with tempfile.TemporaryDirectory(prefix="aether-index-") as temp_dir:
            path = Path(temp_dir) / f"source{extension}"
            path.write_bytes(content)
            parsed = parse_document(str(path))

        texts = [chunk for page in parsed["pages"] for chunk in chunk_text(page["text"]) if chunk.strip()]
        if not texts:
            raise HTTPException(status_code=422, detail="No searchable text was found in this document")
        embeddings = await asyncio.to_thread(generate_embeddings, texts, "passage")
        chunks = [
            IndexedChunk(chunkIndex=index, text=text, embedding=embedding)
            for index, (text, embedding) in enumerate(zip(texts, embeddings))
        ]
        return DocumentIndexResponse(
            documentId=document_id,
            documentName=document_name,
            totalChunks=len(chunks),
            chunks=chunks,
        )
    except HTTPException:
        raise
    except (ValueError, OSError) as error:
        raise HTTPException(status_code=400, detail="The document could not be parsed") from error
    except Exception as error:
        raise HTTPException(status_code=502, detail="Document indexing failed") from error
    finally:
        await file.close()


@app.post("/rag/ask", response_model=RagAskResponse)
async def ask_project_documents(
    request: RagAskRequest,
    x_ai_internal_key: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
):
    require_internal_key(x_ai_internal_key)
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="User authentication is required")
    try:
        from app.rag.rag_service import run_rag_pipeline

        result = await run_rag_pipeline(
            question=request.question,
            project_id=request.projectId,
            token=authorization,
            top_k=request.topK,
        )
        return RagAskResponse.model_validate(result)
    except ValueError as error:
        raise HTTPException(status_code=400, detail="Enter a valid question") from error
    except httpx.HTTPStatusError as error:
        if error.response.status_code in {401, 403, 404}:
            raise HTTPException(status_code=error.response.status_code, detail="Project access could not be verified") from error
        raise HTTPException(status_code=502, detail="Project document search failed") from error
    except Exception as error:
        raise HTTPException(status_code=502, detail="RAG question answering failed") from error


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host="127.0.0.1",
        port=service_port,
        reload=os.getenv("AI_SERVICE_RELOAD", "0") == "1",
    )
