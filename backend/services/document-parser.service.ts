import fs from "node:fs/promises";
import path from "node:path";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";

export async function extractDocumentText(filePath: string, fileType: string) {
  if (fileType === "txt" || fileType === "md") {
    return (await fs.readFile(filePath, "utf8")).trim();
  }

  if (fileType === "docx") {
    const result = await mammoth.extractRawText({ path: filePath });
    return result.value.trim();
  }

  if (fileType === "pdf") {
    const data = await fs.readFile(filePath);
    const parser = new PDFParse({ data });
    try {
      const result = await parser.getText();
      return result.text.trim();
    } finally {
      await parser.destroy();
    }
  }

  throw new Error(`Unsupported file extension: ${path.extname(filePath)}`);
}
