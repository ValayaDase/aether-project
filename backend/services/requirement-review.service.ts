import mongoose from "mongoose";
import Requirement from "../models/Requirement.js";
import Project from "../models/Project.js";
import { GitHubConnection } from "../models/GitHub.js";
import neo4jDriver from "../config/neo4j.js";
import { HttpError } from "../utils/http-error.js";
import { approvedGraph, createsDependencyCycle, suggestLinks, validateRequirements, type RequirementLink } from "./requirement-validation.js";

function checkId(id: string) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Invalid requirement ID");
}

function snapshot(item: Record<string, any>) {
  return {
    version: item.version || 1,
    description: item.description,
    requirementType: item.requirementType,
    primaryCategory: item.primaryCategory,
    priority: item.priority,
    tags: item.tags || [],
    status: item.status,
    links: item.links || [],
    quality: item.quality || null,
    issues: item.issues || [],
    suggestions: item.suggestions || [],
    analysisStale: item.analysisStale || false,
    changedBy: item.changedBy || null,
    changedAt: item.updatedAt || item.createdAt
  };
}

export async function updateReviewedRequirement(
  projectId: string, id: string, userId: string,
  changes: Record<string, unknown> & { links?: RequirementLink[] | undefined }
) {
  checkId(id);
  const current = await Requirement.findOne({ _id: id, projectId }).lean();
  if (!current) throw new HttpError(404, "Requirement not found");
  const contentChanged = Object.keys(changes).some((key) => key !== "status");
  if (contentChanged && changes.status === "accepted") {
    throw new HttpError(400, "Save changes before approving the requirement");
  }
  if (changes.status === "accepted") {
    const dependencies = (current.links || []).filter((link) => link.type === "depends_on");
    const approved = await Requirement.countDocuments({
      projectId, _id: { $in: dependencies.map((link) => link.targetId) }, status: "accepted"
    });
    if (approved !== dependencies.length) throw new HttpError(400, "Approve dependencies first");
  }
  if (current.status === "accepted" && (contentChanged || (changes.status && changes.status !== "accepted"))) {
    const dependent = await Requirement.exists({ projectId, status: "accepted", links: { $elemMatch: { targetId: id, type: "depends_on" } } });
    if (dependent) throw new HttpError(409, "Move approved dependents to pending review before changing this requirement");
  }
  if (changes.links) {
    const items = await Requirement.find({ projectId }).select("description status links").lean();
    const byId = new Map(items.map((item) => [String(item._id), item]));
    const seen = new Set<string>();
    for (const link of changes.links) {
      const key = `${link.type}:${link.targetId}`;
      if (link.targetId === id || seen.has(key) || !byId.has(link.targetId) || byId.get(link.targetId)?.status === "rejected") {
        throw new HttpError(400, "Links must point to distinct, non-rejected requirements in this project");
      }
      seen.add(key);
    }
    const targets = changes.links.filter((link) => link.type === "depends_on").map((link) => link.targetId);
    if (createsDependencyCycle(items, id, targets)) throw new HttpError(400, "Dependency would create a cycle");
  }
  const version = current.version || 1;
  const versionFilter = current.version ? { version: current.version } : { version: { $exists: false } };
  const updated = await Requirement.findOneAndUpdate(
    { _id: id, projectId, ...versionFilter },
    {
      $set: {
        ...changes,
        ...(contentChanged ? { status: "pending_review" } : {}),
        ...(changes.description && changes.description !== current.description ? { analysisStale: true } : {}),
        version: version + 1, changedBy: userId
      },
      $push: { history: snapshot(current) }
    },
    { returnDocument: "after", runValidators: true }
  ).lean();
  if (!updated) throw new HttpError(409, "Requirement changed. Reload and try again.");
  return updated;
}

export async function requirementHistory(projectId: string, id: string) {
  checkId(id);
  const item = await Requirement.findOne({ _id: id, projectId }).lean();
  if (!item) throw new HttpError(404, "Requirement not found");
  return [...(item.history || []), snapshot(item)].reverse();
}

export async function projectValidation(projectId: string) {
  const items = await Requirement.find({ projectId }).select("description status links primaryCategory requirementId extractionId issues analysisStale suggestedDependencies").lean();
  const active = items.filter((item) => item.status !== "rejected");
  const categories = new Set(active.map((item) => item.primaryCategory));
  const suggestedAreas = ["Functional Requirements", "Security Requirements", "Performance Requirements",
    "Data and Privacy Requirements", "Reliability and Availability Requirements"];
  const currentAnalysis = active.map((item) => ({
    ...item, issues: item.analysisStale ? [] : item.issues,
    suggestedDependencies: item.analysisStale ? [] : item.suggestedDependencies
  }));
  const suggestions = new Map(suggestLinks(currentAnalysis).map((item) => [item.id, item.suggestions]));
  return {
    requirements: validateRequirements(active).map((check) => {
      const item = active.find((record) => String(record._id) === check.id);
      const duplicateIds = new Set(check.duplicates);
      for (const issue of item?.analysisStale ? [] : item?.issues || []) {
        if (issue.issueType !== "Duplicate" || !Array.isArray(issue.relatedRequirementIds)) continue;
        for (const other of active) {
          if (other.extractionId === item?.extractionId && other.requirementId !== item?.requirementId &&
            issue.relatedRequirementIds.includes(other.requirementId)) duplicateIds.add(String(other._id));
        }
      }
      return { ...check, duplicates: [...duplicateIds], suggestedLinks: suggestions.get(check.id) || [] };
    }),
    areasToReview: suggestedAreas.filter((category) => !categories.has(category))
  };
}

export async function projectGraph(projectId: string) {
  const items = await Requirement.find({ projectId, status: "accepted" })
    .select("requirementId description requirementType primaryCategory priority status links version source").lean();
  const graph = approvedGraph(items);
  return {
    nodes: graph.nodes.map((item) => ({
      id: String(item._id), requirementId: item.requirementId, description: item.description,
      category: item.primaryCategory, priority: item.priority, version: item.version || 1
    })),
    edges: graph.edges
  };
}

// Neo4j is a disposable projection. MongoDB holds the reviewed records and history.
export async function syncProjectGraph(projectId: string) {
  const graph = await projectGraph(projectId);
  await Project.updateOne({ _id: projectId }, { $set: { graphProjectionRequested: true } });
  const session = neo4jDriver.session();
  try {
    await session.executeWrite(async (tx) => {
      await tx.run("MATCH (n:AetherRequirement {projectId: $projectId}) DETACH DELETE n", { projectId });
      await tx.run(
        "UNWIND $nodes AS node CREATE (n:AetherRequirement {projectId: $projectId, id: node.id}) SET n += node",
        { projectId, nodes: graph.nodes }
      );
      await tx.run(
        "UNWIND $edges AS edge MATCH (a:AetherRequirement {projectId: $projectId, id: edge.source}), (b:AetherRequirement {projectId: $projectId, id: edge.target}) CREATE (a)-[:AETHER_LINK {type: edge.type}]->(b)",
        { projectId, edges: graph.edges }
      );
    });
      await GitHubConnection.updateOne({ projectId, "analysis.traces": { $exists: true } }, { $set: { "analysis.traces": [] } });
    return { nodes: graph.nodes.length, edges: graph.edges.length };
  } catch {
    throw new HttpError(503, "Neo4j is unavailable. The approved graph remains available in Aether.");
  } finally {
    await session.close();
  }
}

export async function deleteProjectGraph(projectId: string) {
  const session = neo4jDriver.session();
  try {
    await session.executeWrite((tx) =>
      tx.run("MATCH (n:AetherRequirement {projectId: $projectId}) DETACH DELETE n", { projectId })
    );
  } catch {
    throw new HttpError(503, "Neo4j is unavailable. Retry project deletion when it is reachable.");
  } finally {
    await session.close();
  }
}
