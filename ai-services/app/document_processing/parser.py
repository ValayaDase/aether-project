
from pathlib import Path
from typing import TypedDict
from pypdf import PdfReader
from docx import Document


class PageData(TypedDict):
    page_number: int | None
    text: str


def parse_document(file_path: str) -> dict:
    """
    Extract text from PDF, DOCX, TXT and Markdown files.
    """

    path = Path(file_path)

    if not path.exists():
        raise FileNotFoundError(f"File not found: {file_path}")

    file_extension = path.suffix.lower()  #suffix like .pdf, .docx, .md., .txt deta hai

    # made list to store page data
    pages: list[PageData] = [] 

    #agar file pdf hai tho ye pdfreader use karo
    if file_extension == ".pdf":

        reader = PdfReader(str(path))

        for page_number, page in enumerate(reader.pages, start=1):

            text = page.extract_text() or ""

            pages.append({
                "page_number": page_number,
                "text": text.strip()
            })

    elif file_extension == ".docx":
#agar file docx hai tho document wala use karo method
        document = Document(str(path))

        text = "\n".join(
            paragraph.text
            for paragraph in document.paragraphs
            if paragraph.text.strip()
        )

        pages.append({
            "page_number": None,
            "text": text.strip()
        })

    elif file_extension in [".txt", ".md"]:

        text = path.read_text(encoding="utf-8")

        pages.append({
            "page_number": None,
            "text": text.strip()
        })

    else:
        raise ValueError("Unsupported file format")

    return {
        "file_name": path.name,
        "file_type": file_extension,
        "pages": pages
    }
