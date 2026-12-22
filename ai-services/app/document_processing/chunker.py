
import tiktoken
from app.document_processing.cleaner import clean_text


def chunk_text(
    text: str,
    chunk_size: int = 500,
    overlap: int = 50
) -> list[str]:
    if chunk_size <= 0 or overlap < 0 or overlap >= chunk_size:
        raise ValueError("Overlap must be smaller than the positive chunk size")

    # Step 1: Clean the text
    text = clean_text(text)

    # Step 2: Create tokenizer
    tokenizer = tiktoken.get_encoding("cl100k_base")

    # Step 3: Convert text into tokens
    tokens = tokenizer.encode(text)

    chunks = []
    start = 0

    # Step 4: Generate chunks
    while start < len(tokens):

        end = start + chunk_size

        chunk_tokens = tokens[start:end]

        chunk = tokenizer.decode(chunk_tokens)

        chunks.append(chunk)

        if end >= len(tokens):
            break
        start = end - overlap

    return chunks
