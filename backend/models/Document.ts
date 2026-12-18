import mongoose, { Schema } from "mongoose";

const documentSchema = new Schema(
  {
    projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    originalName: { type: String, required: true },
    storageName: { type: String, required: true, unique: true },
    fileType: { type: String, enum: ["pdf", "docx", "txt", "md"], required: true },
    mimeType: { type: String, required: true },
    fileSize: { type: Number, required: true },
    extractedText: { type: String, default: "" },
    activeChunkGeneration: { type: String, default: null },
    sourceMetadata: {
      extension: { type: String, required: true },
      charactersExtracted: { type: Number, default: 0 },
      extractedAt: { type: Date, required: true }
    }
  },
  { timestamps: true }
);

const DocumentModel = mongoose.model("Document", documentSchema);
export default DocumentModel;
