import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { validateBank, prepareQuiz, grade, normalizeAnswer } from "../src/quiz/quiz.js";
import { SinglyLinkedList, ListNode, LINKED_LIST_INFO } from "../src/structures/linked-list.js";
import { DoublyLinkedList, DNode, DOUBLY_LINKED_LIST_INFO } from "../src/structures/doubly-linked-list.js";
import { CircularLinkedList, CIRCULAR_LINKED_LIST_INFO } from "../src/structures/circular-linked-list.js";
import { countUpTo } from "../src/core/list-renderer.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const QUIZZES_DIR = path.join(ROOT, "content", "quizzes");

const G17_IDS = ["singly-linked-list", "doubly-linked-list", "circular-linked-list"];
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
    `Bank "${bank.id}" must verify every predict question in tests/quiz-banks-g17.test.js`
  );
}

function finalCounts(res) {
  return countUpTo(res.steps, res.steps.length - 1);
}

function assertSameSet(actual, expected, msg) {
  assert.deepEqual([...actual].sort(), [...expected].sort(), msg);
}

/* =========================================================================
   1. Structural & contract checks for all 3 G17 quiz banks
   ========================================================================= */

for (const id of G17_IDS) {
  test(`G17 quiz bank "${id}" meets schema, count, review, type, and difficulty contracts`, () => {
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
   2. singly-linked-list — recompute all 5 predict + 9 additional questions
   ========================================================================= */

test("G17 singly-linked-list: all 5 predict questions and 9 additional questions match SinglyLinkedList", () => {
  const bank = loadBank("singly-linked-list");
  const verifiedPredicts = [];

  // sll-001 (mcq): tail.next is NULL
  {
    const q = getQuestion(bank, "sll-001");
    const l = new SinglyLinkedList(5);
    l.append(10);
    l.append(20);
    assert.equal(l.tail.next, null);
    assert.equal(q.answer, "NULL");
  }

  // sll-002 (truefalse): append(x) does NOT walk from head (0 visits) -> false
  {
    const q = getQuestion(bank, "sll-002");
    const l = new SinglyLinkedList(8);
    for (const v of [10, 20, 30, 40, 50]) l.append(v);
    const res = l.append(60);
    const mustWalk = finalCounts(res).visits > 0;
    assert.equal(mustWalk, q.answer);
  }

  // sll-003 (predict, list): append 10, prepend 5, append 20, insertAt(2, 15), deleteHead -> "10, 15, 20"
  {
    const q = getQuestion(bank, "sll-003");
    const l = new SinglyLinkedList(6);
    assert.equal(l.append(10).ok, true);
    assert.equal(l.prepend(5).ok, true);
    assert.equal(l.append(20).ok, true);
    assert.equal(l.insertAt(2, 15).ok, true);
    assert.equal(l.deleteHead().ok, true);
    assert.equal(l.integrityError(), null);
    const computed = l.toArray().join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // sll-004 (complexity): prepend O(1)
  {
    const q = getQuestion(bank, "sll-004");
    const l = new SinglyLinkedList(8);
    for (const v of [10, 20, 30, 40, 50]) l.append(v);
    const res = l.prepend(1);
    assert.equal(finalCounts(res).visits, 0);
    assert.ok(LINKED_LIST_INFO.operations.insertAt.complexity.startsWith(`${q.answer} at head`));
  }

  // sll-005 (complexity): deleteTail O(n)
  {
    const q = getQuestion(bank, "sll-005");
    const l = new SinglyLinkedList(10);
    for (let i = 1; i <= 8; i++) l.append(i * 10);
    const res = l.deleteTail();
    assert.equal(finalCounts(res).visits, 7); // n - 1 walk from head
    assert.equal(LINKED_LIST_INFO.operations.deleteAt.complexity, "O(1) at head, O(i) elsewhere");
    assert.equal(q.answer, "O(n)");
  }

  // sll-006 (predict, text): append 10, 20, 30, deleteHead, append 40 -> "abc001"
  {
    const q = getQuestion(bank, "sll-006");
    const l = new SinglyLinkedList(6);
    l.append(10);
    l.append(20);
    l.append(30);
    l.deleteHead();
    const res = l.append(40);
    assert.equal(res.ok, true);
    const computed = res.value;
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // sll-007 (multi): which operations take O(1) (0 visits on 10-node list)
  {
    const q = getQuestion(bank, "sll-007");
    const makeTen = () => {
      const l = new SinglyLinkedList(12);
      for (let i = 1; i <= 10; i++) l.append(i * 10);
      return l;
    };
    const isO1ByChoice = {
      "prepend(x) (insert at head)": () => finalCounts(makeTen().prepend(1)).visits === 0,
      "append(x) (insert at tail)": () => finalCounts(makeTen().append(99)).visits === 0,
      "deleteHead() (delete at index 0)": () => finalCounts(makeTen().deleteHead()).visits === 0,
      "deleteTail() (delete at index size − 1)": () => finalCounts(makeTen().deleteTail()).visits === 0,
      "find(address) (search for an address)": () => finalCounts(makeTen().find("abc010")).visits === 0
    };
    const expected = q.choices.filter((c) => isO1ByChoice[c]());
    assertSameSet(expected, q.answer);
  }

  // sll-008 (mcq): Update Address (0 pointer writes, same node) vs Replace Address (new node + pointer writes)
  {
    const q = getQuestion(bank, "sll-008");
    const l = new SinglyLinkedList(5);
    l.append(10);
    l.append(20);
    l.append(30);
    const origNode = l.head.next;
    const upd = l.updateValue("abc002", 25);
    assert.equal(upd.ok, true);
    assert.equal(finalCounts(upd).writes, 0);
    assert.equal(l.head.next, origNode);
    const rep = l.replaceNode("abc002", 99, "xyz002");
    assert.equal(rep.ok, true);
    assert.ok(finalCounts(rep).writes > 0);
    assert.notEqual(l.head.next, origNode);
    assert.equal(l.head.next.address, "xyz002");
    assert.equal(
      q.answer,
      "Update edits the value inside the existing node (0 pointer writes), while Replace links a brand-new node with a new address into that position and unlinks the old node"
    );
  }

  // sll-009 (predict, text): 5-node [10..50] deleteTail() -> "4" visits
  {
    const q = getQuestion(bank, "sll-009");
    const l = new SinglyLinkedList(6);
    for (const v of [10, 20, 30, 40, 50]) l.append(v);
    const res = l.deleteTail();
    const computed = String(finalCounts(res).visits);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // sll-010 (truefalse): writing prev.next = node before node.next = prev.next creates a self-cycle and loses the tail
  {
    const q = getQuestion(bank, "sll-010");
    // Simulate the buggy assignment order on real ListNode objects
    const prev = new ListNode(10, "abc001");
    const after = new ListNode(30, "abc002");
    prev.next = after;
    const node = new ListNode(20, "abc003");
    prev.next = node;
    node.next = prev.next; // points to itself!
    const losesRestAndCycles = node.next === node && node.next !== after;
    // Meanwhile, SinglyLinkedList.insertAt writes node.next before prev.next and stays sound
    const l = new SinglyLinkedList(5);
    l.append(10);
    l.append(30);
    const res = l.insertAt(1, 20);
    const changes = res.steps.at(-1).changes;
    const nodeNextIdx = changes.findIndex((c) => c.address === "abc003" && c.field === "next");
    const prevNextIdx = changes.findIndex((c) => c.address === "abc001" && c.field === "next");
    assert.equal(losesRestAndCycles && nodeNextIdx >= 0 && nodeNextIdx < prevNextIdx && l.integrityError() === null, q.answer);
  }

  // sll-011 (predict, list): [10, 20, 30, 40] reverse() -> "abc004, abc003, abc002, abc001"
  {
    const q = getQuestion(bank, "sll-011");
    const l = new SinglyLinkedList(6);
    for (const v of [10, 20, 30, 40]) l.append(v);
    const res = l.reverse();
    assert.equal(res.ok, true);
    assert.equal(l.integrityError(), null);
    const computed = l.addresses().join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // sll-012 (multi): sort() properties on SinglyLinkedList
  {
    const q = getQuestion(bank, "sll-012");
    const checkByChoice = {
      "Each value keeps its original node and address; only next, head, and tail pointers change": () => {
        const l = new SinglyLinkedList(6);
        for (const v of [30, 10, 20]) l.append(v);
        const before = new Map([...l.nodes()].map((n) => [n.address, n.value]));
        l.sort();
        const after = new Map([...l.nodes()].map((n) => [n.address, n.value]));
        return before.size === after.size && [...before].every(([k, v]) => after.get(k) === v);
      },
      "It is stable: equal values keep their original relative order when duplicates are allowed": () => {
        const l = new SinglyLinkedList(6);
        for (const v of [30, 10, 30, 20]) l.append(v);
        l.sort();
        const addrs = l.addresses();
        return addrs.indexOf("abc001") < addrs.indexOf("abc003");
      },
      "A strictly reverse-sorted list takes n − 1 comparisons because each node is inserted at the front of the sorted chain": () => {
        const l = new SinglyLinkedList(6);
        for (const v of [40, 30, 20, 10]) l.append(v);
        return l.sort().value === 3;
      },
      "An already-sorted list takes only n − 1 comparisons because it walks backward from the sorted tail": () => {
        const l = new SinglyLinkedList(6);
        for (const v of [10, 20, 30, 40]) l.append(v);
        return l.sort().value === 3;
      }
    };
    const expected = q.choices.filter((c) => checkByChoice[c]());
    assertSameSet(expected, q.answer);
  }

  // sll-013 (predict, text): [10, 20, 30, 40] sort() comparisons -> "6"
  {
    const q = getQuestion(bank, "sll-013");
    const l = new SinglyLinkedList(6);
    for (const v of [10, 20, 30, 40]) l.append(v);
    const computed = String(l.sort().value);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // sll-014 (mcq): state after iteration 2 of reverse() on [10, 20, 30, 40]
  {
    const q = getQuestion(bank, "sll-014");
    const l = new SinglyLinkedList(6);
    for (const v of [10, 20, 30, 40]) l.append(v);
    const res = l.reverse();
    const snap = res.steps[1].snapshot;
    const prev = snap.reversed[0];
    const curr = snap.remaining[0];
    const n2Next = snap.nodes.find((n) => n.address === "abc002").next;
    assert.equal(prev, "abc002");
    assert.equal(curr, "abc003");
    assert.equal(n2Next, "abc001");
    assert.equal(q.answer, `prev = ${prev}, curr = ${curr}, and abc002.next = ${n2Next}`);
  }

  assertAllPredictsCovered(bank, verifiedPredicts);
});

/* =========================================================================
   3. doubly-linked-list — recompute all 5 predict + 9 additional questions
   ========================================================================= */

test("G17 doubly-linked-list: all 5 predict questions and 9 additional questions match DoublyLinkedList", () => {
  const bank = loadBank("doubly-linked-list");
  const verifiedPredicts = [];

  // dll-001 (mcq): head.prev === null && tail.next === null
  {
    const q = getQuestion(bank, "dll-001");
    const l = new DoublyLinkedList(5);
    l.append(10);
    l.append(20);
    assert.equal(l.head.prev, null);
    assert.equal(l.tail.next, null);
    assert.equal(l.integrityError(), null);
    assert.equal(q.answer, "Both head.prev and tail.next must be NULL");
  }

  // dll-002 (truefalse): every DNode stores both prev and next fields (2 pointers vs ListNode's 1)
  {
    const q = getQuestion(bank, "dll-002");
    const dNode = new DNode(10, "ABC001");
    const sNode = new ListNode(10, "abc001");
    const dllPtrs = ["prev", "next"].filter((f) => f in dNode).length;
    const sllPtrs = ["prev", "next"].filter((f) => f in sNode).length;
    assert.equal(dllPtrs === 2 && sllPtrs === 1 && dllPtrs === 2 * sllPtrs, q.answer);
  }

  // dll-003 (predict, list): append 10, prepend -5, append 20, insertAt(2, 0), deleteTail -> "-5, 10, 0"
  {
    const q = getQuestion(bank, "dll-003");
    const l = new DoublyLinkedList(6);
    assert.equal(l.append(10).ok, true);
    assert.equal(l.prepend(-5).ok, true);
    assert.equal(l.append(20).ok, true);
    assert.equal(l.insertAt(2, 0).ok, true);
    assert.equal(l.deleteTail().ok, true);
    assert.equal(l.integrityError(), null);
    const computed = l.toArray().join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // dll-004 (complexity): deleteTail O(1)
  {
    const q = getQuestion(bank, "dll-004");
    const l = new DoublyLinkedList(10);
    for (let i = 1; i <= 10; i++) l.append(i * 10);
    const res = l.deleteTail();
    assert.equal(finalCounts(res).visits, 0);
    assert.ok(DOUBLY_LINKED_LIST_INFO.operations.deleteAt.complexity.startsWith(`${q.answer} at either end`));
  }

  // dll-005 (complexity): insertAt/deleteAt middle O(min(i, n − i)) — tight clause match + runtime walk check
  {
    const q = getQuestion(bank, "dll-005");
    const l = new DoublyLinkedList(12);
    for (let i = 0; i < 10; i++) l.append(i * 10);
    const midRes = l.deleteAt(5); // visits from tail: indices 9, 8, 7, 6, 5 = 5 visits (not O(1))
    assert.equal(finalCounts(midRes).visits, 5);
    assert.ok(DOUBLY_LINKED_LIST_INFO.operations.insertAt.complexity.includes(`${q.answer} in the middle`));
    assert.ok(DOUBLY_LINKED_LIST_INFO.operations.deleteAt.complexity.includes(`${q.answer} in the middle`));
  }

  // dll-006 (predict, text): 6-node [10..60] deleteAt(4) -> "2" visits (from tail)
  {
    const q = getQuestion(bank, "dll-006");
    const l = new DoublyLinkedList(8);
    for (const v of [10, 20, 30, 40, 50, 60]) l.append(v);
    const res = l.deleteAt(4);
    assert.equal(res.ok, true);
    const computed = String(finalCounts(res).visits);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // dll-007 (multi): 4 pointer writes for middle insertion
  {
    const q = getQuestion(bank, "dll-007");
    const l = new DoublyLinkedList(5);
    l.append(10); // ABC001 (before)
    l.append(20); // ABC002 (after)
    const res = l.insertAt(1, 15); // ABC003 (N)
    const changes = res.steps.at(-1).changes;
    const hasWrite = (addr, field, to) =>
      changes.some((c) => c.address === addr && c.field === field && c.to === to);
    const checkByChoice = {
      "N.prev ← before": () => hasWrite("ABC003", "prev", "ABC001"),
      "N.next ← after": () => hasWrite("ABC003", "next", "ABC002"),
      "before.next ← N": () => hasWrite("ABC001", "next", "ABC003"),
      "after.prev ← N": () => hasWrite("ABC002", "prev", "ABC003"),
      "head ← N": () => hasWrite(null, "head", "ABC003"),
      "tail ← N": () => hasWrite(null, "tail", "ABC003")
    };
    const expected = q.choices.filter((c) => checkByChoice[c]());
    assertSameSet(expected, q.answer);
  }

  // dll-008 (mcq): reverse() swaps prev/next and advances via curr ← curr.prev (verified on real reverse() step)
  {
    const q = getQuestion(bank, "dll-008");
    const l = new DoublyLinkedList(5);
    l.append(10);
    l.append(20);
    l.append(30);
    const res = l.reverse();
    const s1 = res.steps[0];
    const n1AfterSwap = s1.snapshot.nodes.find((n) => n.address === "ABC001");
    assert.equal(n1AfterSwap.prev, "ABC002"); // original next moved into prev
    assert.equal(n1AfterSwap.next, null);
    assert.ok(DOUBLY_LINKED_LIST_INFO.pseudocode.reverse.some((line) => line.includes("curr ← curr.prev")));
    assert.equal(
      q.answer,
      "curr ← curr.prev, because the swap moved the original next pointer into curr.prev"
    );
  }

  // dll-009 (predict, text): 4-node reverse() total pointer writes -> "10"
  {
    const q = getQuestion(bank, "dll-009");
    const l = new DoublyLinkedList(6);
    for (const v of [10, 20, 30, 40]) l.append(v);
    const res = l.reverse();
    const computed = String(finalCounts(res).writes);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // dll-010 (truefalse): find(address) is O(n), NOT O(log n) -> false
  {
    const q = getQuestion(bank, "dll-010");
    const l = new DoublyLinkedList(6);
    for (const v of [10, 20, 30, 40, 50]) l.append(v);
    const res = l.find("ABC005");
    assert.equal(finalCounts(res).visits, 5);
    assert.equal(DOUBLY_LINKED_LIST_INFO.operations.find.complexity === "O(log n)", q.answer);
  }

  // dll-011 (predict, text): [10, 20, 30, 40, 50] sort() comparisons -> "4"
  {
    const q = getQuestion(bank, "dll-011");
    const l = new DoublyLinkedList(6);
    for (const v of [10, 20, 30, 40, 50]) l.append(v);
    const computed = String(l.sort().value);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // dll-012 (multi): real differences between DoublyLinkedList and SinglyLinkedList
  {
    const q = getQuestion(bank, "dll-012");
    const checkByChoice = {
      "deleteTail() is O(1) in the doubly linked list, whereas it is O(n) in the singly linked list": () => {
        const s = new SinglyLinkedList(8);
        const d = new DoublyLinkedList(8);
        for (const v of [1, 2, 3, 4, 5, 6]) { s.append(v); d.append(v); }
        return finalCounts(d.deleteTail()).visits === 0 && finalCounts(s.deleteTail()).visits === 5;
      },
      "Index operations in the middle walk from whichever end is closer in the doubly linked list, but always walk from head in the singly linked list": () => {
        const s = new SinglyLinkedList(8);
        const d = new DoublyLinkedList(8);
        const d2 = new DoublyLinkedList(8);
        for (const v of [10, 20, 30, 40, 50, 60]) { s.append(v); d.append(v); d2.append(v); }
        const dDel = d.deleteAt(4);
        const dIns = d2.insertAt(4, 45);
        return dDel.steps[0].message.includes("Start at tail ABC006") &&
          finalCounts(dDel).visits < finalCounts(s.deleteAt(4)).visits &&
          finalCounts(dIns).visits === 2;
      },
      "Insertion sort walks backward from sortedTail in the doubly linked list, so an already-sorted list takes n − 1 comparisons instead of n(n − 1) / 2": () => {
        const s = new SinglyLinkedList(6);
        const d = new DoublyLinkedList(6);
        for (const v of [10, 20, 30, 40]) { s.append(v); d.append(v); }
        return d.sort().value === 3 && s.sort().value === 6;
      },
      "append(x) is O(1) in the doubly linked list, whereas it is O(n) in the singly linked list": () => {
        const s = new SinglyLinkedList(8);
        const d = new DoublyLinkedList(8);
        for (const v of [1, 2, 3, 4, 5]) { s.append(v); d.append(v); }
        return finalCounts(d.append(6)).visits === 0 && finalCounts(s.append(6)).visits > 0;
      }
    };
    const expected = q.choices.filter((c) => checkByChoice[c]());
    assertSameSet(expected, q.answer);
  }

  // dll-013 (predict, list): [30, 10, 30, 20] sort() stable addresses -> "ABC002, ABC004, ABC001, ABC003"
  {
    const q = getQuestion(bank, "dll-013");
    const l = new DoublyLinkedList(6);
    for (const v of [30, 10, 30, 20]) assert.equal(l.append(v).ok, true);
    assert.equal(l.sort().ok, true);
    assert.equal(l.integrityError(), null);
    const computed = l.addresses().join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // dll-014 (mcq): replaceNode("ABC002", 25, "XYZ002") writes all 6 exact pointers
  {
    const q = getQuestion(bank, "dll-014");
    const l = new DoublyLinkedList(5);
    l.append(10);
    l.append(20);
    l.append(30);
    const res = l.replaceNode("ABC002", 25, "XYZ002");
    assert.equal(res.ok, true);
    assert.equal(finalCounts(res).writes, 6);
    const changes = res.steps.at(-1).changes;
    const hasWrite = (addr, field, to) =>
      changes.some((c) => c.address === addr && c.field === field && c.to === to);
    assert.equal(hasWrite("XYZ002", "prev", "ABC001"), true);
    assert.equal(hasWrite("XYZ002", "next", "ABC003"), true);
    assert.equal(hasWrite("ABC001", "next", "XYZ002"), true);
    assert.equal(hasWrite("ABC003", "prev", "XYZ002"), true);
    assert.equal(hasWrite("ABC002", "prev", null), true);
    assert.equal(hasWrite("ABC002", "next", null), true);
    assert.equal(l.head.address, "ABC001");
    assert.equal(l.tail.address, "ABC003");
    assert.equal(
      q.answer,
      "XYZ002.prev ← ABC001, XYZ002.next ← ABC003, ABC001.next ← XYZ002, ABC003.prev ← XYZ002, and ABC002.prev/next ← NULL (6 pointer writes)"
    );
  }

  assertAllPredictsCovered(bank, verifiedPredicts);
});

/* =========================================================================
   4. circular-linked-list — recompute all 5 predict + 9 additional questions
   ========================================================================= */

test("G17 circular-linked-list: all 5 predict questions and 9 additional questions match CircularLinkedList", () => {
  const bank = loadBank("circular-linked-list");
  const verifiedPredicts = [];

  // circular-linked-list-001 (mcq): single-node ring self-loop
  {
    const q = getQuestion(bank, "circular-linked-list-001");
    const l = new CircularLinkedList(5);
    const res = l.append(15);
    assert.equal(res.value, "abc_001");
    assert.equal(l.head.prev, l.head);
    assert.equal(l.head.next, l.head);
    assert.equal(l.integrityError(), null);
    assert.equal(q.answer, "Both prev and next point to abc_001 itself");
  }

  // circular-linked-list-002 (truefalse): only head stored, tail = head.prev in O(1)
  {
    const q = getQuestion(bank, "circular-linked-list-002");
    const l = new CircularLinkedList(5);
    l.append(10);
    l.append(20);
    l.append(30);
    const tailQ = l.query("tail");
    const matches = !Object.hasOwn(l, "tail") && l.tail === l.head.prev && tailQ.steps.length === 1 && tailQ.value.value === 30;
    assert.equal(matches, q.answer);
  }

  // circular-linked-list-003 (predict, list): append 10, 20, prepend 5, deleteHead, append 30 -> "10, 20, 30"
  {
    const q = getQuestion(bank, "circular-linked-list-003");
    const l = new CircularLinkedList(5);
    assert.equal(l.append(10).ok, true);
    assert.equal(l.append(20).ok, true);
    assert.equal(l.prepend(5).ok, true);
    assert.equal(l.deleteHead().ok, true);
    assert.equal(l.append(30).ok, true);
    assert.equal(l.integrityError(), null);
    const computed = l.toArray().join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // circular-linked-list-004 (complexity): deleteTail O(1)
  {
    const q = getQuestion(bank, "circular-linked-list-004");
    const l = new CircularLinkedList(6);
    for (const v of [1, 2, 3, 4]) l.append(v);
    const res = l.deleteTail();
    assert.equal(finalCounts(res).visits, 0);
    assert.ok(CIRCULAR_LINKED_LIST_INFO.operations.deleteAt.complexity.startsWith(`${q.answer} at head or tail`));
  }

  // circular-linked-list-005 (predict, text): 4-node ring find("abc_099") -> "4" visits
  {
    const q = getQuestion(bank, "circular-linked-list-005");
    const l = new CircularLinkedList(5);
    for (const v of [10, 20, 30, 40]) l.append(v);
    const res = l.find("abc_099");
    assert.equal(res.ok, false);
    const computed = String(finalCounts(res).visits);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // circular-linked-list-006 (predict, text): 3-node ring insertAt(0, 5) -> "5" pointer writes
  {
    const q = getQuestion(bank, "circular-linked-list-006");
    const l = new CircularLinkedList(5);
    for (const v of [10, 20, 30]) l.append(v);
    const res = l.insertAt(0, 5);
    assert.equal(res.ok, true);
    assert.equal(res.value, "abc_004");
    const computed = String(finalCounts(res).writes);
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // circular-linked-list-007 (multi): which operations run in O(1)
  {
    const q = getQuestion(bank, "circular-linked-list-007");
    const makeFive = () => {
      const l = new CircularLinkedList(10);
      for (const v of [10, 20, 30, 40, 50]) l.append(v);
      return l;
    };
    const isO1ByChoice = {
      "prepend (insertAt index 0)": () => finalCounts(makeFive().prepend(5)).visits === 0,
      "append (insertAt index size)": () => finalCounts(makeFive().append(60)).visits === 0,
      "deleteTail (deleteAt index size − 1)": () => finalCounts(makeFive().deleteTail()).visits === 0,
      "Querying tail via head.prev": () => makeFive().query("tail").steps.length === 1,
      "find by address": () => CIRCULAR_LINKED_LIST_INFO.operations.find.complexity === "O(1)",
      "reverse": () => CIRCULAR_LINKED_LIST_INFO.operations.reverse.complexity === "O(1)"
    };
    const expected = q.choices.filter((c) => isO1ByChoice[c]());
    assertSameSet(expected, q.answer);
  }

  // circular-linked-list-008 (mcq): non-empty circular list has no NULL next pointer
  {
    const q = getQuestion(bank, "circular-linked-list-008");
    const l = new CircularLinkedList(5);
    l.append(10);
    l.append(20);
    assert.equal(l.tail.next, l.head);
    assert.ok([...l.nodes()].every((n) => n.next !== null));
    assert.equal(q.answer, "The loop never terminates because tail.next wraps back to head instead of NULL");
  }

  // circular-linked-list-009 (truefalse): sort() preserves every (address -> value)
  {
    const q = getQuestion(bank, "circular-linked-list-009");
    const l = new CircularLinkedList(5);
    l.append(30);
    const a2 = l.append(10).value;
    l.append(20);
    const before = new Map([...l.nodes()].map((n) => [n.address, n.value]));
    l.sort();
    const after = new Map([...l.nodes()].map((n) => [n.address, n.value]));
    const preserved = before.size === after.size &&
      [...before].every(([k, v]) => after.get(k) === v) &&
      l.head.address === a2;
    assert.equal(preserved, q.answer);
  }

  // circular-linked-list-010 (predict, list): [30, 10, 20, 10] sort() -> "abc_002, abc_004, abc_003, abc_001"
  {
    const q = getQuestion(bank, "circular-linked-list-010");
    const l = new CircularLinkedList(6);
    for (const v of [30, 10, 20, 10]) l.append(v);
    assert.equal(l.sort().ok, true);
    assert.equal(l.integrityError(), null);
    assert.deepEqual(l.toArray(), [10, 10, 20, 30]);
    const computed = l.addresses().join(", ");
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // circular-linked-list-011 (predict, text): [10, 20, 30, 40] reverse() then deleteHead() -> tail.next is "abc_003"
  {
    const q = getQuestion(bank, "circular-linked-list-011");
    const l = new CircularLinkedList(5);
    for (const v of [10, 20, 30, 40]) assert.equal(l.append(v).ok, true);
    assert.equal(l.reverse().ok, true);
    assert.equal(l.deleteHead().ok, true);
    assert.equal(l.integrityError(), null);
    const computed = l.tail.next.address;
    assert.equal(normalizeAnswer(computed, q.format), normalizeAnswer(q.answer, q.format));
    assert.equal(grade(q, computed).correct, true);
    verifiedPredicts.push(q.id);
  }

  // circular-linked-list-012 (complexity): sort() worst case O(n²)
  {
    const q = getQuestion(bank, "circular-linked-list-012");
    const l = new CircularLinkedList(6);
    for (const v of [5, 4, 3, 2, 1]) l.append(v);
    assert.equal(l.sort().value, 10);
    assert.equal(CIRCULAR_LINKED_LIST_INFO.operations.sort.complexity, q.answer);
  }

  // circular-linked-list-013 (mcq): reverse() swaps prev/next and advances via curr ← curr.prev (verified on real reverse() step)
  {
    const q = getQuestion(bank, "circular-linked-list-013");
    const l = new CircularLinkedList(5);
    l.append(10);
    l.append(20);
    l.append(30);
    const res = l.reverse();
    const n1AfterSwap = res.steps[0].snapshot.nodes.find((n) => n.address === "abc_001");
    assert.equal(n1AfterSwap.prev, "abc_002"); // original next moved into prev
    assert.equal(n1AfterSwap.next, "abc_003"); // original prev moved into next
    assert.ok(CIRCULAR_LINKED_LIST_INFO.pseudocode.reverse.some((line) => line.includes("curr ← curr.prev")));
    assert.equal(
      q.answer,
      "Because the swap moved the original next neighbor into curr.prev, while curr.next now points back to the node already swapped"
    );
  }

  // circular-linked-list-014 (multi): sort() opens ring, stably relinks, closes ring, keeps addresses
  {
    const q = getQuestion(bank, "circular-linked-list-014");
    const runSort = () => {
      const l = new CircularLinkedList(6);
      for (const v of [30, 10, 20, 10]) l.append(v);
      const before = new Map([...l.nodes()].map((n) => [n.address, n.value]));
      const res = l.sort();
      return { l, before, res };
    };
    const checkByChoice = {
      "The ring is temporarily opened by setting tail.next and head.prev to NULL": () => {
        const { res } = runSort();
        return res.steps[0].type === "open" &&
          res.steps[0].changes.some((c) => c.field === "next" && c.to === null) &&
          res.steps[0].changes.some((c) => c.field === "prev" && c.to === null);
      },
      "Nodes are reordered by relinking prev and next pointers rather than copying values between nodes": () => {
        const { l, before } = runSort();
        return [...l.nodes()].every((n) => before.get(n.address) === n.value);
      },
      "Equal values keep their original relative order because the insertion sort is stable": () => {
        const { l } = runSort();
        const addrs = l.addresses();
        return addrs.indexOf("abc_002") < addrs.indexOf("abc_004");
      },
      "After sorting, the ring is closed again with sortedTail.next ← sortedHead and sortedHead.prev ← sortedTail": () => {
        const { l, res } = runSort();
        const last = res.steps.at(-1);
        return last.type === "done" &&
          last.changes.some((c) => c.field === "next" && c.from === null && c.to === l.head.address) &&
          last.changes.some((c) => c.field === "prev" && c.from === null && c.to === l.tail.address);
      },
      "Every node is assigned a brand-new address starting from abc_001": () => {
        const { l, before } = runSort();
        const sequential = JSON.stringify(l.addresses()) === JSON.stringify(["abc_001", "abc_002", "abc_003", "abc_004"]);
        const renumberedValues = [...l.nodes()].some((n) => before.get(n.address) !== n.value);
        return sequential && renumberedValues;
      },
      "The ring stays closed throughout the entire sort without ever using NULL": () => {
        const { res } = runSort();
        return !res.steps.some((s) => s.type === "open");
      }
    };
    const expected = q.choices.filter((c) => checkByChoice[c]());
    assertSameSet(expected, q.answer);
  }

  assertAllPredictsCovered(bank, verifiedPredicts);
});
