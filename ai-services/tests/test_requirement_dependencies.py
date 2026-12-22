import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import httpx

from app.document_processing.chunker import chunk_text
from app.requirement_extraction import (
    SourceChunk, RequirementCandidate, StructuredOutputError, OllamaUnavailableError,
    _extract_assessed, _make_source_chunks, _analyze_relationships,
    generate_structured, run_requirement_extraction, usage,
)
from app.schemas import (
    AssessedExtractionResponse, CandidateDependency, CandidateClassification,
    CandidateQualityReview, RequirementQuality, RequirementSource,
)


class ExtractionTests(unittest.TestCase):
    def test_context_stays_inside_document(self):
        documents = [
            {"document_id": "a", "document_name": "A", "parsed": {"pages": [
                {"page_number": 1, "text": "# Orders\nCustomer submits an order."},
                {"page_number": 2, "text": "The above process must finish quickly."},
            ]}},
            {"document_id": "b", "document_name": "B", "parsed": {"pages": [
                {"page_number": 1, "text": "A separate document."},
            ]}},
        ]
        with patch("app.requirement_extraction.chunk_text", side_effect=lambda text: [text]):
            chunks = _make_source_chunks(documents)
        self.assertIn("Customer submits", chunks[1].before)
        self.assertEqual(chunks[1].after, "")
        self.assertEqual(chunks[2].before, "")

    def test_relationships_receive_all_source_evidence(self):
        source = RequirementSource(document_id="doc", document_name="Spec", page=7, section="Payments")
        candidates = [RequirementCandidate("a", "Confirm order", "Confirm the order", source),
                      RequirementCandidate("b", "Verify payment", "Verify payment first", source)]
        result = SimpleNamespace(relationships=[], dependencies=[])
        with patch("app.requirement_extraction.generate_structured", return_value=result) as call:
            self.assertEqual(_analyze_relationships(candidates), ([], []))
        self.assertIn("Verify payment first", call.call_args.args[0])
        self.assertIn('"page": 7', call.call_args.args[0])

    def test_chunker_avoids_redundant_tail(self):
        encoding = SimpleNamespace(encode=lambda text: list(text), decode=lambda tokens: "".join(tokens))
        with patch("app.document_processing.chunker.tiktoken.get_encoding", return_value=encoding):
            self.assertEqual(chunk_text("abcdefghij", chunk_size=6, overlap=2), ["abcdef", "efghij"])
            with self.assertRaises(ValueError):
                chunk_text("abc", chunk_size=2, overlap=2)

    def test_ollama_structured_request_and_usage(self):
        data = {"message": {"content": json.dumps({"processedChunkIds": [0], "candidates": [], "otherStatements": []})},
                "prompt_eval_count": 10, "eval_count": 5}
        response = httpx.Response(200, json=data, request=httpx.Request("POST", "http://localhost/api/chat"))
        counters = {"calls": 0, "input_tokens": 0, "output_tokens": 0}
        token = usage.set(counters)
        try:
            with patch("app.requirement_extraction.httpx.post", return_value=response) as call:
                result = generate_structured("Extract", AssessedExtractionResponse)
        finally:
            usage.reset(token)
        self.assertEqual(result.processed_chunk_ids, [0])
        self.assertTrue(call.call_args.args[0].endswith("/api/chat"))
        self.assertIn("properties", call.call_args.kwargs["json"]["format"])
        self.assertEqual(counters, {"calls": 1, "input_tokens": 10, "output_tokens": 5})

    def test_ollama_unavailable_does_not_call_gemini(self):
        with patch("app.requirement_extraction.httpx.post", side_effect=httpx.ConnectError("offline")):
            with self.assertRaises(OllamaUnavailableError):
                generate_structured("Extract", AssessedExtractionResponse)

    def test_batches_and_verifies_source_evidence(self):
        chunks = [SourceChunk(f"Users must access item {i}.", "doc", "spec", i, None) for i in range(4)]
        quality = RequirementQuality(
            clarity="Clear", completeness="Complete", ambiguity="None", testability="Testable",
            atomicity="Atomic", consistency="Consistent", verifiability="Verifiable", acceptance_criteria="Present",
        )
        def generate(prompt, schema):
            sources = json.loads(prompt.split("SOURCE CHUNKS:\n", 1)[1])
            return AssessedExtractionResponse.model_validate({
                "processedChunkIds": [s["chunkId"] for s in sources],
                "candidates": [{
                    "chunkId": s["chunkId"], "description": s["text"], "supportingText": s["text"],
                    "requirementType": "Functional", "primaryCategory": "Functional Requirements",
                    "tags": [], "priority": "Unknown", "confidence": 0.9, "quality": quality, "suggestions": [],
                } for s in sources], "otherStatements": [],
            })
        with patch("app.requirement_extraction.generate_structured", side_effect=generate) as call:
            candidates, statements, classifications, reviews = _extract_assessed(chunks)
        self.assertEqual(call.call_count, 2)
        self.assertEqual(len(candidates), 4)
        self.assertEqual([c.source.page for c in candidates], list(range(4)))
        self.assertEqual(set(classifications), set(reviews))
        self.assertEqual(statements, [])

    def test_invalid_batch_splits_but_provider_errors_propagate(self):
        chunks = [SourceChunk("Users must log in.", "doc", "spec", None, None) for _ in range(2)]
        def assess(batch):
            if len(batch) > 1:
                raise StructuredOutputError("Incomplete")
            return [], []
        with patch("app.requirement_extraction._assess_batch", side_effect=assess) as call:
            self.assertEqual(_extract_assessed(chunks), ([], [], {}, {}))
            self.assertEqual(call.call_count, 3)
        with patch("app.requirement_extraction._assess_batch", side_effect=OllamaUnavailableError("offline")):
            with self.assertRaises(OllamaUnavailableError):
                _extract_assessed(chunks)

    def test_dependencies_remain_pending_for_review(self):
        source = RequirementSource(document_id="doc", document_name="spec")
        candidates = [RequirementCandidate("a", "Users can sign in", "Users can sign in", source),
                      RequirementCandidate("b", "Users can register", "Users can register", source)]
        classification = CandidateClassification(candidate_id="a", requirement_type="Functional",
            primary_category="Functional Requirements", tags=[], priority="Medium", confidence=0.9)
        quality = RequirementQuality(clarity="Clear", completeness="Complete", ambiguity="None",
            testability="Testable", atomicity="Atomic", consistency="Consistent",
            verifiability="Verifiable", acceptance_criteria="Present")
        review = CandidateQualityReview(candidate_id="a", quality=quality, suggestions=[])
        with (
            patch("app.requirement_extraction._make_source_chunks", return_value=[]),
            patch("app.requirement_extraction._extract_assessed", return_value=(
                candidates, [], {"a": classification, "b": classification}, {"a": review, "b": review})),
            patch("app.requirement_extraction._analyze_relationships", return_value=(
                [], [CandidateDependency(source_id="a", target_id="b")])),
        ):
            result = run_requirement_extraction([])
        self.assertEqual(result.requirements[0].suggested_dependencies, ["REQ-002"])
        self.assertEqual(result.requirements[0].status, "pending_review")


if __name__ == "__main__":
    unittest.main()
