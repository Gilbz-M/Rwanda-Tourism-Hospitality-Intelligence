import test from "node:test";
import assert from "node:assert/strict";
import { rankSpecialists } from "../lib/ai/specialist-selection.mjs";
import {
  canMarkCollaborationCompleted,
  failedCollaborationSummary,
} from "../lib/ai/collaboration-outcome.mjs";

const agents = [
  {
    id: "hotel",
    name: "Hospitality Analyst",
    department: "hospitality",
    description: "Hotel operations and occupancy analysis",
    instructions: "Assess accommodation capacity and service quality.",
  },
  {
    id: "air",
    name: "Aviation Specialist",
    department: "aviation",
    description: "Air connectivity and airline capacity",
    instructions: "Assess routes, seats, and airport access.",
  },
  {
    id: "investment",
    name: "Tourism Investment Analyst",
    department: "investment",
    description: "Tourism investment and hospitality finance",
    instructions: "Assess tourism investment projects and capital risks.",
  },
];

test("ranks specialists whose role matches the objective ahead of unrelated roles", () => {
  const ranked = rankSpecialists(agents, "Rwanda tourism investment and hospitality outlook", 3);
  assert.equal(ranked[0].id, "investment");
  assert.ok(ranked.some((agent) => agent.id === "hotel"));
  assert.ok(!ranked.some((agent) => agent.id === "air"));
});

test("limits automatic delegation and returns no arbitrary fallback for unmatched objectives", () => {
  const ranked = rankSpecialists(agents, "Rwanda tourism investment opportunities", 1);
  assert.deepEqual(ranked.map((agent) => agent.id), ["investment"]);
  assert.deepEqual(rankSpecialists(agents, "write about gardening", 3), []);
});

test("handles Unicode and caps a requested limit at six agents", () => {
  const many = Array.from({ length: 8 }, (_, index) => ({
    id: String(index),
    name: `Tourism Specialist ${index}`,
    department: "tourism",
  }));
  assert.equal(rankSpecialists(many, "tourism in Rwanda", 8).length, 6);
  const francophone = [{ id: "eco", name: "Économie du tourisme", department: "Économie" }];
  assert.equal(rankSpecialists(francophone, "analyse de l’économie du tourisme", 1).length, 1);
});

test("requires completed specialist work and Zeus synthesis before full completion", () => {
  assert.equal(canMarkCollaborationCompleted({ completedTurns: 0, synthesisCompleted: true }), false);
  assert.equal(canMarkCollaborationCompleted({ completedTurns: 2, synthesisCompleted: false }), false);
  assert.equal(canMarkCollaborationCompleted({ completedTurns: 2, synthesisCompleted: true }), true);
});

test("records honest partial or unconfirmed results after worker failure", () => {
  assert.equal(failedCollaborationSummary({ specialistContributions: 0, synthesisSaved: false }), null);
  assert.match(failedCollaborationSummary({ specialistContributions: 2, synthesisSaved: false }), /PARTIAL RESULT/);
  assert.match(failedCollaborationSummary({ specialistContributions: 2, synthesisSaved: true }), /final status update failed/);
});
