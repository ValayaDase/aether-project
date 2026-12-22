import mongoose, { Schema } from "mongoose";

const installationSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  installationId: { type: Number, required: true },
  accountLogin: { type: String, required: true },
  accountType: { type: String, required: true },
  installedAt: { type: Date, required: true },
  status: { type: String, enum: ["pending", "active"], default: "pending" },
  verifiedAt: Date
}, { timestamps: true });
installationSchema.index({ userId: 1, installationId: 1 }, { unique: true });
installationSchema.index({ installationId: 1 }, {
  unique: true, partialFilterExpression: { status: "active", verifiedAt: { $type: "date" } }
});

const connectionSchema = new Schema({
  projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true, unique: true },
  installationId: { type: Number, required: true },
  installationUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  repositoryId: { type: Number, required: true },
  owner: { type: String, required: true },
  repoName: { type: String, required: true },
  fullName: { type: String, required: true },
  visibility: { type: String, enum: ["public", "private", "internal"], required: true },
  defaultBranch: { type: String, required: true },
  selectedBranch: { type: String, required: true },
  htmlUrl: { type: String, required: true },
  connectedAt: { type: Date, required: true },
  syncStatus: { type: String, enum: ["not_started"], default: "not_started" },
  lastSyncedAt: { type: Date, default: null },
  analysis: { type: Schema.Types.Mixed, default: undefined }
}, { timestamps: true });

const stateSchema = new Schema({
  hash: { type: String, required: true, unique: true },
  browserHash: { type: String, required: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  projectId: { type: Schema.Types.ObjectId, ref: "Project", required: true },
  stage: { type: String, enum: ["install"], required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } }
});

export const GitHubInstallation = mongoose.model("GitHubInstallation", installationSchema);
export const GitHubConnection = mongoose.model("GitHubConnection", connectionSchema);
export const GitHubState = mongoose.model("GitHubState", stateSchema);

