import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { validateBank, prepareQuiz, grade, normalizeAnswer } from "../src/quiz/quiz.js";
import { Graph, GRAPH_INFO } from "../src/structures/graph.js";
import { bfs, dfsIterative, dfsRecursive } from "../src/algorithms/graph-traversal.js";
import {
  dijkstra,
  dijkstraEdges,
  bellmanFord,
  bellmanFordEdges,
  topologicalSort,
  SHORTEST_PATHS_INFO
} from "../src/algorithms/shortest-paths.js";
import { kruskal, prim, MST_INFO } from "../src/algorithms/mst.js";
import { DisjointSet, DSU_INFO } from "../src/structures/dsu.js";
import { FenwickTree, FENWICK_INFO, lowbit } from "../src/structures/fenwick.js";
import { SegmentTree, SEGMENT_TREE_INFO } from "../src/structures/segment-tree.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const QUIZZES_DIR = path.join(ROOT, "content", "quizzes");

const G18_IDS = ["graph", "dsu", "fenwick-tree", "segment-tree"];
const REQUIRED_TYPES = ["mcq", "multi", "truefalse", "predict", "complexity"];
const REQUIRED_DIFFS = ["easy", "medium", "hard"];

function loadBank(id) {
  const file = path.join(QUIZZES_DIR, `${id}.json`);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function getQuestion(bank, id) {
  const q = bank.questions.find((item) => item.id === id);
  assert.ok(q, `Expected question "${id}" in bank "${bank.id}"`);
  return q;
}

function assertAllPredictsCovered(bank, verifiedPredictIds) {
  const actual = bank.questions.filter((q) => q.type === "predict").map((q) => q.id).sort();
  const covered = [...verifiedPredictIds].sort();
  assert.deepEqual(
    covered,
    actual,
    `Bank "${bank.id}" must verify every predict question in tests/quiz-banks-g18.test.js`
  );
}

function assertSameSet(actual, expected, msg) {
  assert.deepEqual([...actual].sort(), [...expected].sort(), msg);
}

function dsuFindHops(dsu, x) {
  const res = dsu.find(x);
  assert.equal(res.ok, true);
  return {
    root: res.value,
    hops: res.steps.filter((s) => s.type === "visit" && s.edge !== null).length
  };
}

/* =========================================================================
   1. Structural & contract checks for all 4 G18 quiz banks
   ========================================================================= */

for (const id of G18_IDS) {
  test(`G18 quiz bank "${id}" meets schema, count, review, type, and difficulty contracts`, () => {
    const bank = loadBank(id);
    assert.equal(bank.id, id);
    assert.ok("reviewed" in bank, `${id}.json must include a reviewed field`);

    const v = validateBank(bank);
    assert.equal(v.ok, true, `${id}.json validation failed: ${v.errors.join("; ")}`);

    assert.ok(
      bank.questions.length >= 12 && bank.questions.length <= 16,
      `${id}.json must have 12–16 questions, got ${bank.questions.length}`
    );

    const types = new Set(bank.questions.map((q) => q.type));
    for (const t of REQUIRED_TYPES) {
      assert.ok(types.has(t), `${id}.json missing question type "${t}"`);
    }

    const diffs = new Set(bank.questions.map((q) => q.difficulty));
    for (const d of REQUIRED_DIFFS) {
      assert.ok(diffs.has(d), `${id}.json missing difficulty "${d}"`);
    }

    const quiz = prepareQuiz(bank, { count: bank.questions.length, shuffleChoices: false });
    for (const q of quiz.questions) {
      const submission =
        q.type === "multi" ? q.answerIndices
          : (q.type === "mcq" || q.type === "complexity") ? q.answerIndex
            : (q.type === "predict" && Array.isArray(q.answer)) ? q.answer[0]
              : q.answer;
      const g = grade(q, submission);
      assert.equal(g.correct, true, `${q.id} failed self-grade on its own answer`);
    }
  });
}

/* =========================================================================
   2. graph — recompute all 5 predict + 9 additional questions
   ========================================================================= */

test("G18 graph: all 5 predict questions and 9 additional questions match Graph + graph-traversal + shortest-paths", () => {
  const bank = loadBank("graph");
  const verifiedPredicts = [];

  // graph-001 (mcq): absent edge stored as null in weighted adjacency matrix
  {
    const q = getQuestion(bank, "graph-001");
    const g = Graph.from({ directed: false, weighted: true, vertices: [0, 1], edges: [] }).value;
    const cell = g.toAdjacencyMatrix().matrix[0][1];
    assert.equal(g.weight(0, 1), null);
    assert.equal(cell, null);
    assert.equal(q.answer, "As null (displayed as ·)");
  }

  // graph-002 (truefalse): removing a vertex removes both outgoing AND incoming edges -> false
  {
    const q = getQuestion(bank, "graph-002");
    const g = Graph.from({
      directed: true,
      weighted: false,
      vertices: [0, 1, 2],
      edges: [{ from: 0, to: 1 }, { from: 1, to: 2 }]
    }).value;
    assert.equal(g.removeVertex(1).ok, true);
    const leftIncomingIntact = g.edgeCount > 0 || g.hasEdge(0, 1) || g.neighbors(0).length > 0;
    assert.equal(g.integrityError(), null);
    assert.equal(leftIncomingIntact, q.answer);
  }

  // graph-003 (complexity): adjacency list space O(V + E)
  {
    const q = getQuestion(bank, "graph-003");
    const listSpace = GRAPH_INFO.complexity.space.split(" | ")[0];
    assert.equal(listSpace, `Adjacency List: ${q.answer}`);
  }

  // graph-004 (predict, list): BFS from 0 -> "0, 2, 4, 1, 5, 3"
  {
    const q = getQuestion(bank, "graph-004");
    const g = Graph.from({
      directed: false,
      weighted: false,
      vertices: [0, 1, 2, 3, 4, 5],
      edges: [
        { from: 0, to: 2 },
        { from: 0, to: 4 },
        { from: 2, to: 1 },
        { from: 2, to: 5 },
        { from: 4, to: 3 },
        { from: 1, to: 3 }
      ]
    }).value;
    const res = bfs(g, 0);
    assert.equal(res.ok, true);
    const computed = res.value.order.join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // graph-005 (predict, list): DFS (iterative & recursive) from 0 -> "0, 1, 2, 5, 4, 3"
  {
    const q = getQuestion(bank, "graph-005");
    const g = Graph.from({
      directed: false,
      weighted: false,
      vertices: [0, 1, 2, 3, 4, 5],
      edges: [
        { from: 0, to: 1 },
        { from: 0, to: 3 },
        { from: 1, to: 2 },
        { from: 1, to: 4 },
        { from: 2, to: 5 },
        { from: 3, to: 4 }
      ]
    }).value;
    const iter = dfsIterative(g, 0);
    const rec = dfsRecursive(g, 0);
    assert.equal(iter.ok, true);
    assert.equal(rec.ok, true);
    assert.deepEqual(iter.value.order, rec.value.order);
    const computed = iter.value.order.join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // graph-006 (mcq): in-degree, out-degree, total degree of vertex 2
  {
    const q = getQuestion(bank, "graph-006");
    const g = Graph.from({
      directed: true,
      weighted: false,
      vertices: [0, 1, 2],
      edges: [
        { from: 0, to: 1 },
        { from: 0, to: 2 },
        { from: 1, to: 2 },
        { from: 2, to: 0 }
      ]
    }).value;
    const computed = `in-degree ${g.inDegree(2)}, out-degree ${g.outDegree(2)}, total degree ${g.degree(2)}`;
    assert.equal(computed, q.answer);
  }

  // graph-007 (multi): adjacency matrix properties
  {
    const q = getQuestion(bank, "graph-007");
    const g = Graph.from({
      directed: false,
      weighted: true,
      vertices: [0, 1, 2],
      edges: [{ from: 0, to: 2, weight: 7 }]
    }).value;
    const { matrix } = g.toAdjacencyMatrix();
    const checkByChoice = {
      "Checking whether edge (u, v) exists takes O(1) time": () =>
        GRAPH_INFO.complexity.hasEdge.includes("Adjacency Matrix: O(1)"),
      "For an undirected graph, the matrix is symmetric across the main diagonal": () =>
        matrix[0][2] === 7 && matrix[2][0] === 7 && g.integrityError() === null,
      "Listing all neighbors of a vertex u takes O(V) time even if u has only one neighbor": () =>
        GRAPH_INFO.complexity.neighbors.includes("Adjacency Matrix: O(V)"),
      "It uses O(V + E) space, making it more memory-efficient than an adjacency list on sparse graphs": () =>
        GRAPH_INFO.complexity.space.includes("Adjacency Matrix: O(V + E)")
    };
    const expected = q.choices.filter((c) => checkByChoice[c]());
    assertSameSet(expected, q.answer);
  }

  // graph-008 (predict, list): Dijkstra from 0 -> "0, 3, 1, 4, 7"
  {
    const q = getQuestion(bank, "graph-008");
    const g = Graph.from({
      directed: true,
      weighted: true,
      vertices: [0, 1, 2, 3, 4],
      edges: [
        { from: 0, to: 1, weight: 4 },
        { from: 0, to: 2, weight: 1 },
        { from: 2, to: 1, weight: 2 },
        { from: 1, to: 3, weight: 1 },
        { from: 2, to: 3, weight: 5 },
        { from: 3, to: 4, weight: 3 }
      ]
    }).value;
    const dj = dijkstra(g, 0);
    const bf = bellmanFord(g, 0);
    assert.equal(dj.ok, true);
    assert.equal(bf.ok, true);
    assert.deepEqual(dj.value.dist, bf.value.dist);
    const computed = [0, 1, 2, 3, 4].map((v) => dj.value.dist[v]).join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // graph-009 (truefalse): Dijkstra fails / refuses negative weights -> false
  {
    const q = getQuestion(bank, "graph-009");
    const raw = {
      directed: true,
      vertices: [0, 1, 2],
      edges: [
        { from: 0, to: 1, weight: 4 },
        { from: 0, to: 2, weight: 5 },
        { from: 2, to: 1, weight: -3 }
      ]
    };
    const dj = dijkstraEdges(raw, 0);
    const bf = bellmanFordEdges(raw, 0);
    assert.equal(bf.ok, true);
    assert.equal(bf.value.dist[1], 2);
    assert.equal(dj.ok, q.answer);
  }

  // graph-010 (complexity): Bellman-Ford worst-case O(V · E)
  {
    const q = getQuestion(bank, "graph-010");
    assert.equal(SHORTEST_PATHS_INFO.bellmanFord.complexity.timeList, q.answer);
  }

  // graph-011 (predict, list): Kahn topological sort -> "4, 5, 0, 2, 3, 1"
  {
    const q = getQuestion(bank, "graph-011");
    const g = Graph.from({
      directed: true,
      weighted: false,
      vertices: [0, 1, 2, 3, 4, 5],
      edges: [
        { from: 5, to: 2 },
        { from: 5, to: 0 },
        { from: 4, to: 0 },
        { from: 4, to: 1 },
        { from: 2, to: 3 },
        { from: 3, to: 1 }
      ]
    }).value;
    const res = topologicalSort(g, "kahn");
    assert.equal(res.ok, true);
    const computed = res.value.order.join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // graph-012 (predict, list): Bellman-Ford with negative edge -> "0, 2, 5, 4"
  {
    const q = getQuestion(bank, "graph-012");
    const res = bellmanFordEdges({
      directed: true,
      vertices: [0, 1, 2, 3],
      edges: [
        { from: 0, to: 1, weight: 4 },
        { from: 0, to: 2, weight: 5 },
        { from: 2, to: 1, weight: -3 },
        { from: 1, to: 3, weight: 2 }
      ]
    }, 0);
    assert.equal(res.ok, true);
    assert.equal(res.value.negativeCycle, false);
    const computed = [0, 1, 2, 3].map((v) => res.value.dist[v]).join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // graph-013 (mcq): Bellman-Ford detects negative cycle via V-th check pass (not mere negative edge/dist)
  {
    const q = getQuestion(bank, "graph-013");
    const acyclicNeg = bellmanFordEdges({
      directed: true,
      vertices: [0, 1],
      edges: [{ from: 0, to: 1, weight: -5 }]
    }, 0);
    assert.equal(acyclicNeg.value.dist[1], -5);
    assert.equal(acyclicNeg.value.negativeCycle, false);
    const negCycle = bellmanFordEdges({
      directed: true,
      vertices: [0, 1, 2],
      edges: [
        { from: 0, to: 1, weight: 1 },
        { from: 1, to: 2, weight: -3 },
        { from: 2, to: 1, weight: 1 }
      ]
    }, 0);
    assert.equal(negCycle.value.negativeCycle, true);
    assert.ok(negCycle.steps.some((s) => s.type === "check-start"));
    assert.ok(negCycle.steps.some((s) => s.type === "negative-cycle"));
    assert.equal(
      q.answer,
      "It runs one extra check pass over all edges; if any reachable edge can still relax a distance, a negative cycle exists"
    );
  }

  // graph-014 (multi): graph algorithm properties
  {
    const q = getQuestion(bank, "graph-014");
    const checkByChoice = {
      "Iterative DFS pushes neighbors in descending order so the smallest neighbor pops first, matching recursive DFS visit order": () => {
        const g = Graph.from({
          directed: false,
          weighted: false,
          vertices: [0, 1, 2, 3, 4],
          edges: [{ from: 0, to: 1 }, { from: 0, to: 2 }, { from: 1, to: 3 }, { from: 2, to: 4 }]
        }).value;
        return JSON.stringify(dfsIterative(g, 0).value.order) === JSON.stringify(dfsRecursive(g, 0).value.order);
      },
      "Topological sort requires a directed acyclic graph (DAG) and reports a cycle if vertices remain with non-zero in-degree in Kahn's algorithm": () => {
        const cyc = Graph.from({
          directed: true,
          weighted: false,
          vertices: [0, 1],
          edges: [{ from: 0, to: 1 }, { from: 1, to: 0 }]
        }).value;
        const r = topologicalSort(cyc, "kahn");
        return !r.ok && typeof r.error === "string" && r.error.includes("cycle");
      },
      "BFS marks a vertex visited when it is enqueued so each vertex enters the queue at most once": () => {
        const diamond = Graph.from({
          directed: false,
          weighted: false,
          vertices: [0, 1, 2, 3],
          edges: [{ from: 0, to: 1 }, { from: 0, to: 2 }, { from: 1, to: 3 }, { from: 2, to: 3 }]
        }).value;
        const enq = bfs(diamond, 0).steps.filter((s) => s.type === "enqueue").map((s) => s.vertex);
        return new Set(enq).size === enq.length;
      },
      "Topological sort works on undirected graphs by treating each undirected edge as two opposite directed edges": () => {
        const und = Graph.from({
          directed: false,
          weighted: false,
          vertices: [0, 1],
          edges: [{ from: 0, to: 1 }]
        }).value;
        return topologicalSort(und, "kahn").ok;
      }
    };
    const expected = q.choices.filter((c) => checkByChoice[c]());
    assertSameSet(expected, q.answer);
  }

  // graph-015 (predict, text): weighted undirected sample graph MST total weight -> "24" (both Kruskal and Prim)
  {
    const q = getQuestion(bank, "graph-015");
    const g = Graph.from({
      directed: false,
      weighted: true,
      vertices: [0, 1, 2, 3, 4, 5],
      edges: [
        { from: 0, to: 1, weight: 4 },
        { from: 0, to: 2, weight: 2 },
        { from: 1, to: 2, weight: 5 },
        { from: 1, to: 3, weight: 10 },
        { from: 2, to: 4, weight: 3 },
        { from: 4, to: 3, weight: 4 },
        { from: 3, to: 5, weight: 11 }
      ]
    }).value;
    const kr = kruskal(g);
    const pr = prim(g, 0);
    assert.equal(kr.ok, true);
    assert.equal(pr.ok, true);
    assert.equal(kr.value.totalWeight, pr.value.totalWeight);
    const computed = String(kr.value.totalWeight);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // graph-016 (mcq): Kruskal builds spanning forest across disconnected components; Prim covers only start's component
  {
    const q = getQuestion(bank, "graph-016");
    const disc = Graph.from({
      directed: false,
      weighted: true,
      vertices: [0, 1, 2, 3],
      edges: [
        { from: 0, to: 1, weight: 3 },
        { from: 2, to: 3, weight: 5 }
      ]
    }).value;
    const kr = kruskal(disc);
    const pr = prim(disc, 0);
    assert.equal(kr.ok, true);
    assert.equal(pr.ok, true);
    assert.equal(kr.value.edgeCount, 2);
    assert.equal(kr.value.componentCount, 2);
    assert.equal(kr.value.isSpanningTree, false);
    assert.deepEqual(pr.value.covered, [0, 1]);
    assert.deepEqual(pr.value.uncovered, [2, 3]);
    assert.ok(MST_INFO.kruskal.summary.includes("minimum spanning forest"));
    assert.ok(MST_INFO.prim.summary.includes("start vertex's connected component"));
    assert.equal(
      q.answer,
      "Kruskal builds a minimum spanning forest covering every component, while Prim grows one tree covering only the start vertex's component"
    );
  }

  assertAllPredictsCovered(bank, verifiedPredicts);
});

/* =========================================================================
   3. dsu — recompute all 5 predict + 8 additional questions
   ========================================================================= */

test("G18 dsu: all 5 predict questions and 8 additional questions match DisjointSet", () => {
  const bank = loadBank("dsu");
  const verifiedPredicts = [];

  // dsu-001 (mcq): root x satisfies parent[x] === x
  {
    const q = getQuestion(bank, "dsu-001");
    const d = new DisjointSet(5);
    d.union(0, 1);
    const snap = d.snapshot();
    assert.ok(snap.roots.length > 0 && snap.roots.every((r) => snap.parent[r] === r));
    assert.equal(q.answer, "parent[x] equals x");
  }

  // dsu-002 (truefalse): union on same-set elements does NOT decrease setCount -> false
  {
    const q = getQuestion(bank, "dsu-002");
    const d = new DisjointSet(5);
    d.union(0, 1);
    d.union(1, 2);
    const before = d.setCount;
    const res = d.union(0, 2);
    assert.equal(res.value, false);
    assert.equal(d.setCount < before, q.answer);
  }

  // dsu-003 (complexity): both optimizations O(α(n))
  {
    const q = getQuestion(bank, "dsu-003");
    assert.equal(DSU_INFO.complexity.both.split(" ")[0], q.answer);
  }

  // dsu-004 (predict, text): 6 singletons, union(0,1),(2,3),(1,2),(0,3) -> "3" sets
  {
    const q = getQuestion(bank, "dsu-004");
    const d = new DisjointSet(6);
    assert.equal(d.union(0, 1).ok, true);
    assert.equal(d.union(2, 3).ok, true);
    assert.equal(d.union(1, 2).ok, true);
    assert.equal(d.union(0, 3).ok, true);
    assert.equal(d.integrityError(), null);
    const computed = String(d.setCount);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // dsu-005 (predict, list): byRank ON, compress OFF, union(3,1),(4,2),(0,3),(2,1) -> "1, 1, 1, 1, 2"
  {
    const q = getQuestion(bank, "dsu-005");
    const d = new DisjointSet(5, { byRank: true, compress: false });
    assert.equal(d.union(3, 1).ok, true);
    assert.equal(d.union(4, 2).ok, true);
    assert.equal(d.union(0, 3).ok, true);
    assert.equal(d.union(2, 1).ok, true);
    assert.equal(d.integrityError(), null);
    const computed = d.parentArray().join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // dsu-006 (predict, list): byRank ON, compress OFF, union(0,1),(2,3),(0,2),(0,4),(4,5) -> rank[] "2, 0, 1, 0, 0, 0"
  {
    const q = getQuestion(bank, "dsu-006");
    const d = new DisjointSet(6, { byRank: true, compress: false });
    for (const [a, b] of [[0, 1], [2, 3], [0, 2], [0, 4], [4, 5]]) {
      assert.equal(d.union(a, b).ok, true);
    }
    assert.equal(d.integrityError(), null);
    const computed = d.rankArray().join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // dsu-007 (complexity): rank only O(log n)
  {
    const q = getQuestion(bank, "dsu-007");
    assert.equal(DSU_INFO.complexity.rankOnly.split(" worst")[0], q.answer);
  }

  // dsu-008 (complexity): neither O(n)
  {
    const q = getQuestion(bank, "dsu-008");
    assert.equal(DSU_INFO.complexity.neither.split(" ")[0], q.answer);
  }

  // dsu-009 (truefalse): path compression does NOT decrease stored rank[] -> false
  {
    const q = getQuestion(bank, "dsu-009");
    const d = new DisjointSet(4, { byRank: true, compress: true });
    d.union(0, 1);
    d.union(2, 3);
    d.union(0, 2);
    const ranksBefore = d.rankArray();
    d.find(3);
    assert.equal(d.parentArray()[3], 0); // compressed!
    const ranksDecreased = d.rankArray().some((r, i) => r < ranksBefore[i]);
    assert.equal(ranksDecreased, q.answer);
  }

  // dsu-010 (predict, text): both OFF, chain 0->1->2->3->4 -> find(0) takes "4" hops
  {
    const q = getQuestion(bank, "dsu-010");
    const d = new DisjointSet(5, { byRank: false, compress: false });
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 4]]) {
      assert.equal(d.union(a, b).ok, true);
    }
    assert.deepEqual(d.parentArray(), [1, 2, 3, 4, 4]);
    const computed = String(dsuFindHops(d, 0).hops);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // dsu-011 (predict, list): byRank OFF, compress ON, chain then find(1) -> "1, 4, 4, 4, 4"
  {
    const q = getQuestion(bank, "dsu-011");
    const d = new DisjointSet(5, { byRank: false, compress: true });
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 4]]) {
      assert.equal(d.union(a, b).ok, true);
    }
    const first = dsuFindHops(d, 1);
    assert.equal(first.hops, 3);
    const computed = d.parentArray().join(", ");
    assert.equal(dsuFindHops(d, 1).hops, 1);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // dsu-012 (mcq): minimum elements for rank 3 is 2^3 = 8
  {
    const q = getQuestion(bank, "dsu-012");
    const d8 = new DisjointSet(8, { byRank: true, compress: false });
    for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [4, 6], [0, 4]]) d8.union(a, b);
    assert.equal(d8.rankArray()[0], 3);
    assert.equal(d8.integrityError(), null);
    // With 7 elements, max reachable rank is 2
    const d7 = new DisjointSet(7, { byRank: true, compress: false });
    for (const [a, b] of [[0, 1], [2, 3], [4, 5], [0, 2], [4, 6], [0, 4]]) d7.union(a, b);
    assert.ok(Math.max(...d7.rankArray()) < 3);
    assert.equal(String(2 ** 3), q.answer);
  }

  // dsu-014 (multi): DisjointSet implementation specifics
  {
    const q = getQuestion(bank, "dsu-014");
    const checkByChoice = {
      "Calling connected(a, b) runs find(a) and find(b), so it compresses traversed paths when Path Compression is ON": () => {
        const d = new DisjointSet(4, { byRank: true, compress: true });
        d.union(0, 1);
        d.union(2, 3);
        d.union(0, 2);
        assert.equal(d.parentArray()[3], 2);
        d.connected(3, 1);
        return d.parentArray()[3] === 0;
      },
      "With Path Compression ON and Union by Rank OFF, a single find can still take O(n) hops before compression flattens the chain": () => {
        const d = new DisjointSet(5, { byRank: false, compress: true });
        for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 4]]) d.union(a, b);
        return dsuFindHops(d, 0).hops === 4;
      },
      "With Union by Rank ON, merging two roots of equal rank makes the smaller root ID the new root and increments its rank by 1": () => {
        const d = new DisjointSet(4, { byRank: true, compress: false });
        d.union(3, 1);
        return d.parentArray()[3] === 1 && d.rankArray()[1] === 1;
      },
      "With Union by Rank OFF, union(a, b) always attaches the larger root ID under the smaller root ID": () => {
        const d = new DisjointSet(4, { byRank: false, compress: false });
        d.union(0, 3);
        return d.parentArray()[3] === 0;
      }
    };
    const expected = q.choices.filter((c) => checkByChoice[c]());
    assertSameSet(expected, q.answer);
  }

  assertAllPredictsCovered(bank, verifiedPredicts);
});

/* =========================================================================
   4. fenwick-tree — recompute all 6 predict + 7 additional questions
   ========================================================================= */

test("G18 fenwick-tree: all 6 predict questions and 7 additional questions match FenwickTree", () => {
  const bank = loadBank("fenwick-tree");
  const STARTER_FW = [3, 2, -1, 6, 5, 4, -3, 3];
  const verifiedPredicts = [];

  // fenwick-tree-001 (mcq): 1-based indexing because 0 & -0 === 0 (lowbit(0) throws RangeError, tree[0] === 0)
  {
    const q = getQuestion(bank, "fenwick-tree-001");
    assert.throws(() => lowbit(0), RangeError);
    assert.equal(0 & -0, 0);
    const ft = FenwickTree.from(STARTER_FW).value;
    assert.equal(ft.treeArray()[0], 0);
    assert.equal(q.answer, "Because 0 & −0 equals 0, so climbing via j += lowbit(j) from index 0 would loop forever");
  }

  // fenwick-tree-002 (truefalse): every odd j stores only a[j - 1]
  {
    const q = getQuestion(bank, "fenwick-tree-002");
    const ft = FenwickTree.from(STARTER_FW).value;
    const tree = ft.treeArray();
    const allOddSingle = [1, 3, 5, 7].every((j) => lowbit(j) === 1 && tree[j] === STARTER_FW[j - 1]);
    assert.equal(allOddSingle, q.answer);
  }

  // fenwick-tree-003 (predict, text): lowbit(12) -> "4"
  {
    const q = getQuestion(bank, "fenwick-tree-003");
    const computed = String(lowbit(12));
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // fenwick-tree-004 (complexity): prefixSum O(log n)
  {
    const q = getQuestion(bank, "fenwick-tree-004");
    assert.equal(FENWICK_INFO.complexity.prefixSum, q.answer);
  }

  // fenwick-tree-005 (predict, list): update(2, 5) on n=8 touches 1-based "3, 4, 8"
  {
    const q = getQuestion(bank, "fenwick-tree-005");
    const ft = FenwickTree.from(STARTER_FW).value;
    const res = ft.update(2, 5);
    assert.equal(res.ok, true);
    const computed = res.steps.filter((s) => s.type === "add").map((s) => s.index).join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // fenwick-tree-006 (predict, list): prefixSum(6) on n=8 visits 1-based "7, 6, 4"
  {
    const q = getQuestion(bank, "fenwick-tree-006");
    const ft = FenwickTree.from(STARTER_FW).value;
    const res = ft.prefixSum(6);
    assert.equal(res.ok, true);
    const computed = res.steps.filter((s) => s.type === "visit").map((s) => s.index).join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // fenwick-tree-007 (complexity): bottom-up build O(n)
  {
    const q = getQuestion(bank, "fenwick-tree-007");
    assert.equal(FENWICK_INFO.complexity.build, q.answer);
  }

  // fenwick-tree-008 (predict, text): build(STARTER_FW) -> tree[6] === "9"
  {
    const q = getQuestion(bank, "fenwick-tree-008");
    const ft = FenwickTree.from(STARTER_FW).value;
    assert.equal(ft.integrityError(), null);
    const computed = String(ft.treeArray()[6]);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // fenwick-tree-009 (multi): which operations run in O(log n)
  {
    const q = getQuestion(bank, "fenwick-tree-009");
    const keyByChoice = {
      "update(i, delta)": "update",
      "set(i, value)": "set",
      "prefixSum(i)": "prefixSum",
      "rangeSum(l, r)": "rangeSum",
      "build(values)": "build"
    };
    const expected = q.choices.filter((c) => FENWICK_INFO.complexity[keyByChoice[c]] === "O(log n)");
    assertSameSet(expected, q.answer);
  }

  // fenwick-tree-010 (complexity): space O(n)
  {
    const q = getQuestion(bank, "fenwick-tree-010");
    assert.equal(FENWICK_INFO.complexity.space, q.answer);
  }

  // fenwick-tree-012 (predict, text): set(3, 1) -> tree[4] === "5"
  {
    const q = getQuestion(bank, "fenwick-tree-012");
    const ft = FenwickTree.from(STARTER_FW).value;
    assert.equal(ft.set(3, 1).ok, true);
    assert.equal(ft.integrityError(), null);
    const computed = String(ft.treeArray()[4]);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // fenwick-tree-013 (predict, text): update(2, 5) then rangeSum(2, 6) -> "16"
  {
    const q = getQuestion(bank, "fenwick-tree-013");
    const ft = FenwickTree.from(STARTER_FW).value;
    assert.equal(ft.update(2, 5).ok, true);
    const res = ft.rangeSum(2, 6);
    assert.equal(res.ok, true);
    const computed = String(res.value);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // fenwick-tree-014 (truefalse): rangeSum(0, r) skips left-prefix walk -> false
  {
    const q = getQuestion(bank, "fenwick-tree-014");
    const ft = FenwickTree.from(STARTER_FW).value;
    const res = ft.rangeSum(0, 5);
    assert.equal(res.ok, true);
    const ranLeftWalk = res.steps.some((s) => s.type === "range-left");
    assert.equal(ranLeftWalk, q.answer);
  }

  assertAllPredictsCovered(bank, verifiedPredicts);
});

/* =========================================================================
   5. segment-tree — recompute all 5 predict + 8 additional questions
   ========================================================================= */

test("G18 segment-tree: all 5 predict questions and 8 additional questions match SegmentTree", () => {
  const bank = loadBank("segment-tree");
  const STARTER_ST = [2, 5, 1, 4, 9, 3, 6, 8];
  const verifiedPredicts = [];

  // segment-tree-001 (mcq): full overlap stops immediately without descending
  {
    const q = getQuestion(bank, "segment-tree-001");
    const st = new SegmentTree(STARTER_ST, { mode: "sum" });
    const res = st.query(0, 7);
    assert.equal(res.steps[0].type, "full");
    assert.equal(res.steps[0].node, 0);
    assert.equal(res.steps.length, 2); // full + done (no descent into children)
    assert.equal(q.answer, "Full overlap: return tree[node] immediately without descending into its children");
  }

  // segment-tree-002 (truefalse): returning 0 for disjoint in min mode fails on positive array -> false
  {
    const q = getQuestion(bank, "segment-tree-002");
    const st = new SegmentTree(STARTER_ST, { mode: "min" });
    const res = st.query(1, 5);
    const realMin = res.value; // 1 (positive)
    const wrongWithZeroIdentity = Math.min(realMin, 0); // 0 !== 1
    assert.equal(wrongWithZeroIdentity === realMin, q.answer);
  }

  // segment-tree-003 (predict, text): sum query(1, 5) on STARTER_ST -> "22"
  {
    const q = getQuestion(bank, "segment-tree-003");
    const st = new SegmentTree(STARTER_ST, { mode: "sum" });
    const res = st.query(1, 5);
    assert.equal(res.ok, true);
    const computed = String(res.value);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // segment-tree-004 (complexity): query O(log n)
  {
    const q = getQuestion(bank, "segment-tree-004");
    assert.equal(SEGMENT_TREE_INFO.complexity.query, q.answer);
  }

  // segment-tree-005 (predict, list): query(1, 5) full-overlap nodes -> "8, 4, 5"
  {
    const q = getQuestion(bank, "segment-tree-005");
    const st = new SegmentTree(STARTER_ST, { mode: "sum" });
    const res = st.query(1, 5);
    assert.equal(res.ok, true);
    const computed = res.steps.filter((s) => s.type === "full").map((s) => s.node).join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // segment-tree-006 (predict, list): update(2, 10) recompute ancestors -> "4, 1, 0"
  {
    const q = getQuestion(bank, "segment-tree-006");
    const st = new SegmentTree(STARTER_ST, { mode: "sum" });
    const res = st.update(2, 10);
    assert.equal(res.ok, true);
    assert.equal(res.steps.find((s) => s.type === "update-leaf").node, 9);
    const computed = res.steps.filter((s) => s.type === "recompute").map((s) => s.node).join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // segment-tree-007 (complexity): build & setMode O(n)
  {
    const q = getQuestion(bank, "segment-tree-007");
    assert.equal(SEGMENT_TREE_INFO.complexity.build, q.answer);
    assert.equal(SEGMENT_TREE_INFO.complexity.setMode, q.answer);
  }

  // segment-tree-008 (predict, text): min mode update(2, 10) then query(1, 5) -> "3"
  {
    const q = getQuestion(bank, "segment-tree-008");
    const st = new SegmentTree(STARTER_ST, { mode: "min" });
    assert.equal(st.update(2, 10).ok, true);
    const res = st.query(1, 5);
    assert.equal(res.ok, true);
    const computed = String(res.value);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // segment-tree-009 (multi): disjoint nodes during query(1, 5) on n = 8
  {
    const q = getQuestion(bank, "segment-tree-009");
    const st = new SegmentTree(STARTER_ST, { mode: "sum" });
    const res = st.query(1, 5);
    const disjointLabels = new Set(
      res.steps
        .filter((s) => s.type === "disjoint")
        .map((s) => `Node ${s.node} ([${s.range[0]}..${s.range[1]}])`)
    );
    const expected = q.choices.filter((c) => disjointLabels.has(c));
    assertSameSet(expected, q.answer);
  }

  // segment-tree-010 (complexity): space O(n)
  {
    const q = getQuestion(bank, "segment-tree-010");
    assert.equal(SEGMENT_TREE_INFO.complexity.space, q.answer);
  }

  // segment-tree-012 (predict, text): n = 5 leaf index for A[2] -> "4"
  {
    const q = getQuestion(bank, "segment-tree-012");
    const st = new SegmentTree([10, 20, 30, 40, 50], { mode: "sum" });
    assert.equal(st.integrityError(), null);
    const leaf = st.snapshot().nodes.find((n) => n.lo === 2 && n.hi === 2);
    const computed = String(leaf.index);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // segment-tree-013 (multi): which operations run in O(log n)
  {
    const q = getQuestion(bank, "segment-tree-013");
    const keyByChoice = {
      "query(l, r)": "query",
      "update(i, value)": "update",
      "build(values)": "build",
      "setMode(mode)": "setMode"
    };
    const expected = q.choices.filter((c) => SEGMENT_TREE_INFO.complexity[keyByChoice[c]] === "O(log n)");
    assertSameSet(expected, q.answer);
  }

  // segment-tree-014 (truefalse): n = 6 has 11 populated nodes and maxIndex 12 > 10 -> true
  {
    const q = getQuestion(bank, "segment-tree-014");
    const st = new SegmentTree([1, 2, 3, 4, 5, 6], { mode: "sum" });
    assert.equal(st.integrityError(), null);
    const holds = st.nodeCount === 11 && st.maxIndex === 12 && st.maxIndex > 2 * 6 - 2;
    assert.equal(holds, q.answer);
  }

  assertAllPredictsCovered(bank, verifiedPredicts);
});
