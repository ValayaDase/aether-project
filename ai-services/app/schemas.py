from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field


class EchoRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)


class EchoResponse(BaseModel):
    message: str
    service: str


class IndexedChunk(BaseModel):
    chunkIndex: int = Field(ge=0)
    text: str = Field(min_length=1)
    embedding: list[float] = Field(min_length=384, max_length=384)


class DocumentIndexResponse(BaseModel):
    documentId: str
    documentName: str
    totalChunks: int = Field(ge=0)
    chunks: list[IndexedChunk]


class RagAskRequest(BaseModel):
    projectId: str = Field(min_length=1)
    question: str = Field(min_length=1, max_length=4000)
    topK: int = Field(default=5, ge=1, le=10)


class RagSource(BaseModel):
    sourceNumber: int
    documentId: str
    chunkIndex: int
    similarity: float
    text: str


class RagAskResponse(BaseModel):
    answer: str
    sources: list[RagSource]


class ClarificationRequest(BaseModel):
    projectName: str = Field(min_length=1, max_length=100)
    projectDescription: str = Field(default="", max_length=2000)
    requirements: list[dict[str, str]] = Field(default_factory=list, max_length=100)
    existingClarifications: list[dict[str, str]] = Field(default_factory=list, max_length=10)


class ClarificationQuestion(BaseModel):
    question: str = Field(min_length=1, max_length=500)
    rationale: str = Field(min_length=1, max_length=500)
    relatedRequirementIds: list[str] = Field(default_factory=list)


class ClarificationResponse(BaseModel):
    questions: list[ClarificationQuestion] = Field(default_factory=list, max_length=5)


class RequirementType(str, Enum):
    FUNCTIONAL = "Functional"
    NON_FUNCTIONAL = "Non-Functional"
    BUSINESS = "Business"


class RequirementCategory(str, Enum):
    FUNCTIONAL = "Functional Requirements"
    NON_FUNCTIONAL = "Non-Functional Requirements"
    SECURITY = "Security Requirements"
    PERFORMANCE = "Performance Requirements"
    SCALABILITY = "Scalability Requirements"
    RELIABILITY = "Reliability and Availability Requirements"
    USABILITY = "Usability and Accessibility Requirements"
    COMPATIBILITY = "Compatibility Requirements"
    DATA_PRIVACY = "Data and Privacy Requirements"
    COMPLIANCE = "Compliance Requirements"
    INTEGRATION = "Integration Requirements"
    BUSINESS = "Business Requirements"


class RequirementPriority(str, Enum):
    CRITICAL = "Critical"
    HIGH = "High"
    MEDIUM = "Medium"
    LOW = "Low"
    UNKNOWN = "Unknown"


class RequirementSource(BaseModel):
    document_id: str = Field(alias="documentId")
    document_name: str = Field(alias="documentName")
    page: int | None = None
    section: str | None = None


class RequirementQuality(BaseModel):
    clarity: Literal["Clear", "Partly Clear", "Unclear"]
    completeness: Literal["Complete", "Partly Complete", "Incomplete"]
    ambiguity: Literal["None", "Low", "Medium", "High"]
    testability: Literal["Testable", "Partly Testable", "Not Testable"]
    atomicity: Literal["Atomic", "Not Atomic"]
    consistency: Literal["Consistent", "Potential Conflict"]
    verifiability: Literal["Verifiable", "Partly Verifiable", "Not Verifiable"]
    acceptance_criteria: Literal["Present", "Missing", "Unclear"] = Field(alias="acceptanceCriteria")


class RequirementIssue(BaseModel):
    issue_type: Literal["Duplicate", "Potential Conflict", "Ambiguous", "Missing Acceptance Criteria"] = Field(alias="issueType")
    related_requirement_ids: list[str] = Field(alias="relatedRequirementIds")
    details: str
    suggestion: str = ""


class ExtractedRequirement(BaseModel):
    requirement_id: str = Field(alias="requirementId")
    description: str
    requirement_type: RequirementType = Field(alias="requirementType")
    primary_category: RequirementCategory = Field(alias="primaryCategory")
    tags: list[str]
    priority: RequirementPriority
    source: RequirementSource
    supporting_text: str = Field(alias="supportingText")
    confidence: float = Field(ge=0, le=1)
    quality: RequirementQuality
    suggestions: list[str]
    issues: list[RequirementIssue] = Field(default_factory=list)
    status: Literal["pending_review"] = "pending_review"


class OtherStatement(BaseModel):
    statement_type: Literal["Assumption", "Constraint", "Business Rule", "Informational"] = Field(alias="statementType")
    text: str
    supporting_text: str = Field(alias="supportingText")
    source: RequirementSource


class RequirementExtractionResponse(BaseModel):
    requirements: list[ExtractedRequirement]
    other_statements: list[OtherStatement] = Field(alias="otherStatements")
    chunks_processed: int = Field(alias="chunksProcessed")


# Gemini schemas used by the separate extraction, classification, and quality stages.
class RequirementCandidateDraft(BaseModel):
    description: str
    supporting_text: str = Field(alias="supportingText")


class OtherStatementDraft(BaseModel):
    statement_type: Literal["Assumption", "Constraint", "Business Rule", "Informational"] = Field(alias="statementType")
    text: str
    supporting_text: str = Field(alias="supportingText")


class CandidateExtractionResponse(BaseModel):
    candidates: list[RequirementCandidateDraft]
    other_statements: list[OtherStatementDraft] = Field(alias="otherStatements")


class CandidateClassification(BaseModel):
    candidate_id: str = Field(alias="candidateId")
    requirement_type: RequirementType = Field(alias="requirementType")
    primary_category: RequirementCategory = Field(alias="primaryCategory")
    tags: list[str]
    priority: RequirementPriority
    confidence: float = Field(ge=0, le=1)


class ClassificationResponse(BaseModel):
    classifications: list[CandidateClassification]


class CandidateQualityReview(BaseModel):
    candidate_id: str = Field(alias="candidateId")
    quality: RequirementQuality
    suggestions: list[str]


class CandidateRelationship(BaseModel):
    issue_type: Literal["Duplicate", "Potential Conflict"] = Field(alias="issueType")
    candidate_ids: list[str] = Field(alias="candidateIds", min_length=2)
    details: str
    suggestion: str = ""


class QualityAnalysisResponse(BaseModel):
    reviews: list[CandidateQualityReview]
    relationships: list[CandidateRelationship]


class RelationshipAnalysisResponse(BaseModel):
    relationships: list[CandidateRelationship]
