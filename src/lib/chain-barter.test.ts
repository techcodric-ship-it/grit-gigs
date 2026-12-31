import { describe, expect, it } from "vitest";
import { findChains, isDirectMatch, isValidChain, computeLevel, isSimilarClientWork, skillMatches, withdrawalCommission, type ChainRequest } from "./chain-barter";
import { calcWithdrawFee } from "./withdrawals";
import { buildBarterDrafts } from "../gritscore/barter-evidence";

const r = (id: string, userId: string, skillOffered: string, skillNeeded: string): ChainRequest => ({ id, userId, skillOffered, skillNeeded });

describe("chain matching", () => {
  const a = r("1", "u1", "Logo design", "Landing page");
  const b = r("2", "u2", "Landing page", "Video editing");
  const c = r("3", "u3", "Video editing", "Logo design");
  const d = r("4", "u4", "SEO audit", "Copywriting");
  it("finds a 3-person chain when no direct match", () => {
    expect(isDirectMatch(a, b)).toBe(false);
    const chains = findChains([a, b, c, d], "1");
    expect(chains).toHaveLength(1);
    expect(chains[0].members.map((m) => m.id)).toEqual(["1", "3", "2"]);
    expect(isValidChain(chains[0].members)).toBe(true);
  });
  it("finds a 4-person chain", () => {
    const x = r("5", "u5", "SEO audit", "Logo design");
    const y = r("6", "u6", "Video editing", "SEO audit");
    const z = r("7", "u7", "Landing page", "Video editing");
    const chains = findChains([a, x, y, z], "1");
    expect(chains.some((ch) => ch.size === 4)).toBe(true);
  });
  it("never repeats a user and rejects invalid cycles", () => {
    expect(isValidChain([a, b, r("9", "u1", "Video editing", "Logo design")])).toBe(false);
    expect(isValidChain([a, b, d])).toBe(false);
    expect(isValidChain([a, b])).toBe(false);
  });
  it("skill matching is token/category based", () => {
    expect(skillMatches("Logo design", "logo")).toBe(true);
    expect(skillMatches("React development", "Cooking")).toBe(false);
    expect(skillMatches("X", "Y", "Design", "design")).toBe(true);
  });
});

describe("levels", () => {
  it("Level 1 complete barter, Level 2 proof, Level 3 client unlock", () => {
    expect(computeLevel({ completedBarters: 0, hasGritScoreCard: false, hasBarterProof: false }).level).toBe(0);
    expect(computeLevel({ completedBarters: 1, hasGritScoreCard: false, hasBarterProof: false }).level).toBe(1);
    const l3 = computeLevel({ completedBarters: 1, hasGritScoreCard: true, hasBarterProof: true });
    expect(l3.level).toBe(3);
    expect(l3.clientUnlocked).toBe(true);
  });
  it("client work only when similar to completed skill", () => {
    expect(isSimilarClientWork("Logo design for cafe", ["Logo design"])).toBe(true);
    expect(isSimilarClientWork("Tax filing", ["Logo design"])).toBe(false);
  });
});

describe("money", () => {
  it("no withdrawal fee, full amount paid", () => {
    expect(withdrawalCommission(10000)).toEqual({ commission: 0, netAmount: 10000 });
    expect(calcWithdrawFee(10000)).toEqual({ feePct: 0, commission: 0, netAmount: 10000 });
  });
});

describe("chain proof", () => {
  it("completed chain becomes GritScore barter proof", () => {
    const drafts = buildBarterDrafts({
      userId: "u1", matches: [], requests: [], deliveries: [], reviews: [],
      chainCompletions: [{ chainId: "c1", givesSkill: "Logo design", receivesSkill: "Landing page", deliveryLink: null, completedAt: new Date(), createdAt: new Date() }],
    });
    expect(drafts).toHaveLength(1);
    expect(drafts[0].evidenceType).toBe("barter_completion");
    expect(drafts[0].sourceRef).toBe("barter:chain:c1");
  });
});
