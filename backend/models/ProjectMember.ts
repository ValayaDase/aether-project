
import mongoose, { Schema, Document } from "mongoose";

export interface IProjectMember extends Document {
  projectId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  role: "owner" | "admin" | "member";
}

const projectMemberSchema = new Schema<IProjectMember>(
  {
    projectId: {
      type: Schema.Types.ObjectId,
      ref: "Project",
      required: true
    },

    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    role: {
      type: String,
      enum: ["owner", "admin", "member"],
      default: "member"
    }
  },
  {
    timestamps: true
  }
);

// One user should have only one membership per project
projectMemberSchema.index(
  { projectId: 1, userId: 1 },
  { unique: true }
);

const ProjectMember = mongoose.model<IProjectMember>(
  "ProjectMember",
  projectMemberSchema
);

export default ProjectMember;
