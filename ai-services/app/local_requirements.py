"""Local, conservative checks for clearly written requirements."""

import re

from app.schemas import (
    AssessedCandidateDraft, CandidateDependency, CandidateRelationship, RequirementQuality, RequirementPriority,
)

CATEGORIES = [
    ("Data and Privacy Requirements", r"\b(privacy|personal data|retention|consent|pii)\b"),
    ("Security Requirements", r"\b(authenticat\w*|authori[sz]\w*|password|permission|encrypt\w*|security|access control|login)\b"),
    ("Performance Requirements", r"\b(latency|response time|throughput|performance|milliseconds|seconds)\b"),
    ("Scalability Requirements", r"\b(scalab\w*|concurrent users|elasticity)\b"),
    ("Reliability and Availability Requirements", r"\b(availability|uptime|failover|recovery|reliab\w*)\b"),
    ("Usability and Accessibility Requirements", r"\b(accessibility|wcag|usability|screen reader)\b"),
    ("Compatibility Requirements", r"\b(compatib\w*|browser support|cross.platform)\b"),
    ("Compliance Requirements", r"\b(compliance|regulat\w*|gdpr|audit trail)\b"),
    ("Integration Requirements", r"\b(integrat\w*|webhook|external api|third.party)\b"),
]
MODAL = re.compile(r"\b(shall|must|should|is required to|are required to|needs? to)\b", re.I)
VAGUE = re.compile(r"\b(fast|easy|efficient|appropriate|user.friendly|secure|soon|as needed|etc)\b", re.I)
REFERENCE = re.compile(r"^(it|they|this|that|these|those|the above|the same|such)\b", re.I)
PRIORITY = re.compile(r"\b(?:priority\s*[:=-]\s*(critical|high|medium|low)|(critical|high|medium|low)\s+priority)\b", re.I)
LABEL = re.compile(r"^\s*(?:(?:FR|NFR|BR|REQ)[-_]?\d+)\s*[:.)-]?\s*", re.I)
BULLET = re.compile(r"^\s*(?:[-*•]|\d+[.)])\s+")
ACTION = re.compile(r"\b(create|view|update|delete|submit|send|receive|validate|verify|store|save|"
                    r"authenticate|display|generate|allow|deny|reject|approve|cancel|confirm|calculate|"
                    r"retrieve|record|track|export|import|notify|return|process|place|manage|access|"
                    r"encrypt|log|accept|prevent|provide|support|search|filter|pay|book|select|"
                    r"reset|register|retain|limit|respond|complete|handle|use)\w*\b", re.I)
OPPOSITES = re.compile(r"\b(not|never|no|deny|reject|prohibit|forbid|disable)\b", re.I)
DEPENDENCY = re.compile(r"\b(before|after|until|once|only when|depends on|requires|prerequisite)\b", re.I)
STOP = set("the a an system shall must should will can may to for of and or be is are in on with "
           "by from that this it user users required requirement".split())


def words(text: str) -> set[str]:
    return {word for word in re.findall(r"[a-z0-9]+", text.lower()) if word not in STOP}


def similarity(a: set[str], b: set[str]) -> float:
    return len(a & b) / len(a | b) if a and b else 0


def classify(text: str):
    category = next((name for name, pattern in CATEGORIES if re.search(pattern, text, re.I)),
                    "Functional Requirements")
    if re.search(r"\b(business rule|business policy|business objective)\b", text, re.I):
        return "Business", "Business Requirements"
    return ("Functional" if category == "Functional Requirements" else "Non-Functional"), category


def assess_quality(text: str) -> tuple[RequirementQuality, list[str]]:
    vague = bool(VAGUE.search(text))
    measurable = bool(re.search(r"\b\d+\s*(?:%|ms|seconds?|minutes?|hours?|days?|users?|requests?)\b", text, re.I))
    parts = re.split(r"\s+(?:and|or)\s+(?:also\s+)?", text, flags=re.I)
    compound = bool(";" in text or any(ACTION.match(part) or MODAL.match(part) for part in parts[1:]))
    observable = bool(ACTION.search(text))
    criteria = bool(re.search(r"\bacceptance criteria\s*:|\bgiven .+ when .+ then\b", text, re.I))
    quality = RequirementQuality(
        clarity="Partly Clear" if vague else "Clear",
        completeness="Partly Complete" if vague or not criteria else "Complete",
        ambiguity="Medium" if vague else "None",
        testability="Testable" if (observable or measurable) and not vague else "Partly Testable",
        atomicity="Not Atomic" if compound else "Atomic",
        consistency="Consistent",
        verifiability="Verifiable" if observable and not vague else "Partly Verifiable",
        acceptance_criteria="Present" if criteria else "Missing",
    )
    suggestions = []
    if vague:
        suggestions.append("Replace vague terms with observable conditions or measurable targets.")
    if not criteria:
        suggestions.append("Add observable acceptance criteria.")
    if compound:
        suggestions.append("Consider separating independent obligations.")
    return quality, suggestions


def extract_local(text: str, section: str | None = None):
    drafts, statements = [], []
    uncertain = False
    pending_priority = "Unknown"
    for raw in re.split(r"(?<=[.!?])\s+(?=[A-Z0-9])|[\r\n]+", text):
        raw = raw.strip()
        if not raw:
            continue
        if raw.startswith("#"):
            if not MODAL.search(raw):
                continue
            raw = raw.lstrip("#").strip()
        if "|" in raw:
            uncertain = True
            continue
        bullet = bool(BULLET.match(raw))
        sentence = BULLET.sub("", raw).strip()
        body = LABEL.sub("", sentence).strip()
        if not body:
            continue
        priority_label = PRIORITY.fullmatch(body.strip(" ."))
        if priority_label:
            value = next(group.title() for group in priority_label.groups() if group)
            if drafts:
                drafts[-1].priority = RequirementPriority(value)
            else:
                pending_priority = value
            continue
        statement = re.match(r"^(Assumption|Constraint|Business rule|Note|Informational)\s*:\s*(.+)", body, re.I)
        if statement:
            kind = {"assumption": "Assumption", "constraint": "Constraint", "business rule": "Business Rule",
                    "note": "Informational", "informational": "Informational"}[statement.group(1).lower()]
            statements.append((kind, statement.group(2), sentence))
            continue
        modal = MODAL.search(body)
        if not modal:
            if re.match(r"^(?:priority|status|version|author|date)\s*:", body, re.I):
                continue
            if bullet or LABEL.match(sentence) or len(body.split()) >= 3:
                uncertain = True
            continue
        subject = body[:modal.start()].strip(" :,-")
        action = body[modal.end():].strip()
        if (not subject or len(action.split()) < 2 or REFERENCE.search(subject)
                or len(MODAL.findall(body)) > 1 or not ACTION.search(action)):
            uncertain = True
            continue
        requirement_type, category = classify(body + " " + (section or ""))
        priority_match = PRIORITY.search(body)
        priority = next((group.title() for group in priority_match.groups() if group), pending_priority) if priority_match else pending_priority
        pending_priority = "Unknown"
        quality, suggestions = assess_quality(body)
        drafts.append(AssessedCandidateDraft(
            chunk_id=0, description=body, supporting_text=sentence,
            requirement_type=requirement_type, primary_category=category, tags=[],
            priority=priority, confidence=0.85, quality=quality, suggestions=suggestions,
        ))
    return drafts, statements, uncertain


def local_relationships(candidates, vectors=None):
    relationships, dependencies = [], []
    uncertain_ids = set()
    by_reference = {}
    for candidate in candidates:
        match = re.match(r"\s*((?:FR|NFR|BR|REQ)[-_]?\d+)\b", candidate.supporting_text, re.I)
        if match:
            by_reference.setdefault(match.group(1).upper(), []).append(candidate.candidate_id)
    for candidate in candidates:
        for ref in re.findall(r"\b(?:depends on|requires|after)\s+((?:FR|NFR|BR|REQ)[-_]?\d+)\b",
                              candidate.description, re.I):
            targets = by_reference.get(ref.upper(), [])
            if len(targets) == 1 and targets[0] != candidate.candidate_id:
                dependencies.append(CandidateDependency(source_id=candidate.candidate_id, target_id=targets[0]))

    token_sets = [words(candidate.description) for candidate in candidates]
    normalized = [
        re.sub(r"\b(shall|must|should)\b", "must", LABEL.sub("", candidate.description.lower())).strip()
        for candidate in candidates
    ]
    opposing = [bool(OPPOSITES.search(candidate.description)) for candidate in candidates]
    for i, candidate in enumerate(candidates):
        if not DEPENDENCY.search(candidate.description):
            continue
        if any(link.source_id == candidate.candidate_id for link in dependencies):
            continue
        matches = [other for j, other in enumerate(candidates) if j != i and token_sets[i] & token_sets[j]]
        if not matches:
            matches = [
                other for j, other in enumerate(candidates) if j != i
                and other.source.document_id == candidate.source.document_id
                and other.source.page is not None and candidate.source.page is not None
                and abs(other.source.page - candidate.source.page) <= 1
            ]
        if matches:
            uncertain_ids.add(candidate.candidate_id)
            uncertain_ids.update(other.candidate_id for other in matches[:10])

    for i, first in enumerate(candidates):
        a = token_sets[i]
        for j in range(i + 1, len(candidates)):
            second, b = candidates[j], token_sets[j]
            if not a or not b:
                continue
            if normalized[i] == normalized[j]:
                relationships.append(CandidateRelationship(
                    issue_type="Duplicate", candidate_ids=[first.candidate_id, second.candidate_id],
                    details="The requirements use the same normalized terms.",
                    suggestion="Review whether these requirements should be combined.",
                ))
            elif (len(a & b) >= 2 and similarity(a, b) >= 0.45
                  or vectors is not None and sum(x * y for x, y in zip(vectors[i], vectors[j])) >= 0.88):
                if opposing[i] != opposing[j] and similarity(a, b) >= 0.8:
                    relationships.append(CandidateRelationship(
                        issue_type="Potential Conflict", candidate_ids=[first.candidate_id, second.candidate_id],
                        details="Similar requirements contain opposing permission or negation wording.",
                        suggestion="Review the conditions and scope of both requirements.",
                    ))
                else:
                    uncertain_ids.update([first.candidate_id, second.candidate_id])
    return relationships, dependencies, uncertain_ids
