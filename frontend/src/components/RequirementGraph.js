"use client";

import { ReactFlow, Background, Controls, MiniMap, MarkerType } from "@xyflow/react";
import "@xyflow/react/dist/style.css";

function positions(nodes, edges) {
  const levels = new Map();
  function level(id, visiting = new Set()) {
    if (levels.has(id)) return levels.get(id);
    if (visiting.has(id)) return 0;
    const next = new Set(visiting).add(id);
    const dependencies = edges.filter((edge) => edge.source === id && edge.type === "depends_on");
    const value = dependencies.length ? 1 + Math.max(...dependencies.map((edge) => level(edge.target, next))) : 0;
    levels.set(id, value);
    return value;
  }
  const rows = new Map();
  return nodes.map((node) => {
    const column = level(node.id);
    const row = rows.get(column) || 0;
    rows.set(column, row + 1);
    return {
      id: node.id,
      position: { x: column * 340, y: row * 170 },
      data: { label: <div className="graph-node-label"><strong>{node.requirementId}</strong><span>{node.description}</span><small>{node.category}</small></div> },
      sourcePosition: "left",
      targetPosition: "right",
      style: { width: 250, border: "1px solid #77a79a", borderRadius: 12, background: "#f5fcf8", color: "#173c35" }
    };
  });
}

export default function RequirementGraph({ graph, onSelect }) {
  if (!graph.nodes.length) return <div className="empty-state"><h3>No approved requirements yet</h3><p>Approve requirements to add them to the graph.</p></div>;
  const nodes = positions(graph.nodes, graph.edges);
  const edges = graph.edges.map((edge) => ({
    id: `${edge.source}-${edge.type}-${edge.target}`,
    source: edge.source,
    target: edge.target,
    label: edge.type,
    type: "smoothstep",
    markerEnd: { type: MarkerType.ArrowClosed },
    style: { stroke: edge.type === "conflicts_with" ? "#b45345" : "#397a6b" }
  }));
  return <div className="requirement-flow"><ReactFlow nodes={nodes} edges={edges} fitView
    onNodeClick={(_, node) => onSelect(node.id)} nodesDraggable={false} nodesConnectable={false}>
    <Background /><Controls /><MiniMap />
  </ReactFlow></div>;
}
