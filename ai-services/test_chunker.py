
from app.document_processing.chunker import chunk_text

sample_text = """
Aether is an AI-powered software engineering workspace.
Users must be able to register and login.
Passwords must be securely hashed.
The application must use MongoDB.
Authentication must use JWT.
"""

chunks = chunk_text(
    text=sample_text,
    chunk_size=20,
    overlap=5
)

print("Total Chunks:", len(chunks))

for index, chunk in enumerate(chunks, start=1):
    print(f"\n--- CHUNK {index} ---")
    print(chunk)
