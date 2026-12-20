import unittest
from unittest.mock import patch

from app.requirement_extraction import RequirementCandidate, run_requirement_extraction
from app.schemas import CandidateDependency, CandidateClassification, CandidateQualityReview, RequirementQuality, RequirementSource


class DependencyTests(unittest.TestCase):
    def test_extraction_returns_only_valid_suggested_dependencies(self):
        source = RequirementSource(document_id="doc", document_name="spec")
        candidates = [
            RequirementCandidate("a", "Users can sign in", "Users can sign in", source),
            RequirementCandidate("b", "Users can register", "Users can register", source),
        ]
        classification = CandidateClassification(
            candidate_id="a", requirement_type="Functional", primary_category="Functional Requirements",
            tags=[], priority="Medium", confidence=0.9,
        )
        quality = RequirementQuality(
            clarity="Clear", completeness="Complete", ambiguity="None", testability="Testable",
            atomicity="Atomic", consistency="Consistent", verifiability="Verifiable", acceptance_criteria="Present",
        )
        review = CandidateQualityReview(candidate_id="a", quality=quality, suggestions=[])
        dependencies = [
            CandidateDependency(source_id="a", target_id="b"),
            CandidateDependency(source_id="a", target_id="missing"),
            CandidateDependency(source_id="a", target_id="a"),
        ]
        with (
            patch("app.requirement_extraction._make_source_chunks", return_value=[]),
            patch("app.requirement_extraction._extract_candidates", return_value=(candidates, [])),
            patch("app.requirement_extraction._classify_candidates", return_value={"a": classification, "b": classification}),
            patch("app.requirement_extraction._analyze_quality", return_value=({"a": review, "b": review}, [], dependencies)),
        ):
            result = run_requirement_extraction([])
        self.assertEqual(result.requirements[0].suggested_dependencies, ["REQ-002"])
        self.assertEqual(result.requirements[1].suggested_dependencies, [])
        self.assertEqual(result.model_dump(by_alias=True)["requirements"][0]["suggestedDependencies"], ["REQ-002"])


if __name__ == "__main__":
    unittest.main()
