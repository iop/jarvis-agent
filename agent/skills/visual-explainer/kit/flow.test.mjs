// node --test agent/skills/visual-explainer/kit/flow.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { expandFlow } from "./flow.mjs";

const el = (name, attrs = {}, children = []) => ({ name, attrs, children });
const node = (id, at) => el("ve-node", { id, at }, [{ text: id }]);
const draw = (edges) => {
  const warnings = [], errors = [];
  const flow = el("ve-flow", { label: "x" }, [node("a", "1 2"), node("mid", "2 2"), node("up", "1 1"), node("b", "2 1"), node("c", "1 3"), ...edges.map(([from, to]) => el("ve-edge", { from, to, label: "go" }))]);
  const svg = expandFlow(flow, { errors, warnings, where: (k) => `<${k.name}>`, ref: () => "" });
  return { svg, warnings, errors };
};

test("an arrow that would run under a box turns on its other side", () => {
  // mid (2 2) → c (1 3): side-first passes under a (1 2), so it leaves from the bottom
  const { svg, warnings, errors } = draw([["mid", "c"]]);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  assert.match(svg, /d="M\d+ \d+V\d+H\d+"/);
});

test("an arrow with no clear side is reported with the box it runs under", () => {
  // a (1 2) → b (2 1): side-first hits mid, top-first hits up
  const { warnings } = draw([["a", "b"]]);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /"go" from a to b runs under the box mid/);
});
