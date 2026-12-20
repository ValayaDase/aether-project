
import mongoose, { Schema, Document } from "mongoose";

export interface IProject extends Document {
  name: string;
  description?: string;
  ownerId: mongoose.Types.ObjectId;
  status: "draft" | "active" | "archived";
  clarifications: Array<{ question: string; answer: string }>;
  graphProjectionRequested?: boolean;
}

const projectSchema = new Schema<IProject>(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },

    description: {
      type: String,
      trim: true
    },

    ownerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    status: {
      type: String,
      enum: ["draft", "active", "archived"],
      default: "active"
    },
    clarifications: {
      type: [{ question: { type: String, required: true }, answer: { type: String, default: "" } }],
      default: []
    },
    graphProjectionRequested: { type: Boolean, default: false }
  },
  {
    timestamps: true
  }
);

const Project = mongoose.model<IProject>(
  "Project",
  projectSchema
);

export default Project;
