import { Schema, model } from "mongoose";

const requirementExtractionSchema = new Schema(
  {
    extractionId: { type: String, required: true, unique: true },
    projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    documentIds: [{ type: Schema.Types.ObjectId, ref: "Document", required: true }],
    documentNames: [{ type: String, required: true }],
    status: { type: String, enum: ["processing", "completed", "failed"], required: true },
    otherStatements: { type: [Schema.Types.Mixed], default: [] },
    chunksProcessed: { type: Number, default: 0 },
    requirementCount: { type: Number, default: 0 },
    errorMessage: { type: String, default: null }
  },
  { timestamps: true }
);

export default model("RequirementExtraction", requirementExtractionSchema);
