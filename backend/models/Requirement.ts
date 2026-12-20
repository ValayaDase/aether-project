import { Schema, model } from "mongoose";

const requirementSchema = new Schema(
  {
    projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    documentId: { type: Schema.Types.ObjectId, ref: "Document", default: null, index: true },
    extractionId: { type: String, required: true, index: true },
    requirementId: { type: String, required: true },
    description: { type: String, required: true },
    origin: { type: String, enum: ["extracted", "manual"], default: "extracted", index: true },
    requirementType: { type: String, enum: ["Functional", "Non-Functional", "Business"], required: true },
    primaryCategory: { type: String, required: true },
    tags: { type: [String], default: [] },
    priority: { type: String, enum: ["Critical", "High", "Medium", "Low", "Unknown"], required: true },
    source: {
      documentId: { type: String, required: true },
      documentName: { type: String, required: true },
      page: { type: Number, default: null },
      section: { type: String, default: null }
    },
    supportingText: { type: String, required: true },
    confidence: { type: Number, min: 0, max: 1, default: null },
    quality: { type: Schema.Types.Mixed, default: null },
    suggestions: { type: [String], default: [] },
    issues: { type: [Schema.Types.Mixed], default: [] },
    analysisStale: { type: Boolean, default: false },
    suggestedDependencies: { type: [String], default: [] },
    links: { type: [{ targetId: { type: Schema.Types.ObjectId, required: true }, type: { type: String, enum: ["depends_on", "related_to", "conflicts_with"], required: true }, _id: false }], default: [] },
    version: { type: Number, default: 1 },
    history: { type: [Schema.Types.Mixed], default: [] },
    changedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    status: { type: String, enum: ["pending_review", "accepted", "rejected"], default: "pending_review", index: true }
  },
  { timestamps: true }
);

requirementSchema.index({ projectId: 1, extractionId: 1, requirementId: 1 }, { unique: true });

export default model("Requirement", requirementSchema);
