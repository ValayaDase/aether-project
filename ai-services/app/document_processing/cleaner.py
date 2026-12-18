
import re


def clean_text(text: str) -> str:

    # Replace tabs with spaces
    text = text.replace("\t", " ")

    # Remove extra spaces between words
    text = re.sub(r"[ ]+", " ", text)

    # Remove extra blank lines
    text = re.sub(r"\n\s*\n+", "\n\n", text)

    # Remove spaces at the beginning and end
    text = text.strip()

    return text
