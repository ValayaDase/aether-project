export type LinkType = "depends_on" | "related_to" | "conflicts_with";
export type RequirementLink = { targetId: string; type: LinkType };
export type ValidationItem = {
  _id: unknown;
  description: string;
  status: string;
  links?: Array<{ targetId: unknown; type: string }>;
};
type ExtractedItem = ValidationItem & {
  requirementId: string;
  extractionId: string;
  issues?: Array<{ issueType?: string; relatedRequirementIds?: string[] }>;
  suggestedDependencies?: string[];
};

function words(text: string) {
  return new Set(text.toLowerCase().match(/[a-z0-9]+/g) || []);
}

export function similarity(first: string, second: string) {
  const a = words(first);
  const b = words(second);
  const intersection = [...a].filter((word) => b.has(word)).length;
  return a.size && b.size ? intersection / new Set([...a, ...b]).size : 0;
}

export function validateRequirements(items: ValidationItem[]) {
  return items.map((item) => {
    const duplicates = items.filter((other) =>
      String(other._id) !== String(item._id) && other.status !== "rejected" &&
      similarity(item.description, other.description) >= 0.8
    ).map((other) => String(other._id));
    const findings: string[] = [];
    if (item.description.trim().split(/\s+/).length < 5) findings.push("Add enough detail to verify the requirement.");
    if (/\b(fast|easy|efficient|user.friendly|appropriate|etc|as needed|sometimes|soon|secure)\b/i.test(item.description)) {
      findings.push("Replace vague terms with measurable conditions.");
    }
    if (/\b(it|they|this|that)\b/i.test(item.description)) findings.push("Check that pronouns have a clear reference.");
    if (/\b(and\/or|and|or)\b/i.test(item.description)) findings.push("Check whether this contains multiple conditions.");
    return { id: String(item._id), duplicates, findings };
  });
}

export function createsDependencyCycle(items: ValidationItem[], sourceId: string, targets: string[]) {
  const byId = new Map(items.map((item) => [String(item._id), item]));
  function reachesSource(id: string, seen: Set<string>): boolean {
    if (id === sourceId) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return (byId.get(id)?.links || []).some((link) =>
      link.type === "depends_on" && reachesSource(String(link.targetId), seen)
    );
  }
  return targets.some((id) => reachesSource(id, new Set()));
}

export function suggestLinks(items: ExtractedItem[]) {
  return items.map((item) => {
    const suggestions: RequirementLink[] = [];
    for (const other of items) {
      if (String(item._id) === String(other._id)) continue;
      const sameExtraction = item.extractionId === other.extractionId;
      const reference = other.requirementId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const dependency = sameExtraction && (item.suggestedDependencies?.includes(other.requirementId) ||
        new RegExp(`\\b(?:depends on|requires|after)\\s+${reference}\\b`, "i").test(item.description));
      const conflict = sameExtraction && item.issues?.some((issue) =>
        issue.issueType === "Potential Conflict" && issue.relatedRequirementIds?.includes(other.requirementId)
      );
      if (dependency || conflict) suggestions.push({ targetId: String(other._id), type: dependency ? "depends_on" : "conflicts_with" });
    }
    return { id: String(item._id), suggestions };
  });
}

export function approvedGraph<T extends ValidationItem>(items: T[]) {
  const accepted = items.filter((item) => item.status === "accepted");
  const ids = new Set(accepted.map((item) => String(item._id)));
  return {
    nodes: accepted,
    edges: accepted.flatMap((item) => (item.links || [])
      .filter((link) => ids.has(String(link.targetId)))
      .map((link) => ({
        source: String(item._id),
        target: String(link.targetId),
        type: link.type
      })))
  };
}
