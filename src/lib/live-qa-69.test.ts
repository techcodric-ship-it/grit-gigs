import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { dedupePeopleRows } from "./pulse-core";
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("brand-yellow-72 hub/team/dedupe/reload/sidebar", () => {
  const js = read("public/pulse/pulse.js");
  const css = read("public/pulse/pulse.css");
  const api = read("src/routes/pulse.ts");

  it("cache-busts brand-yellow-72", () => {
    expect(read("public/pulse.html")).toContain("brand-yellow-72");
    expect(js).toContain("brand-yellow-72");
  });

  it("hub post visible: Following sort never filters a hub feed", () => {
    expect(js).toContain('["following","unanswered"].includes(state.sort)');
    expect(js).toContain('if(["following","unanswered"].includes(state.sort))state.sort="hot"');
    expect(api).toContain('sort === "following" && !community');
    expect(js).toContain('class="hub-actions"');
    expect(css).toContain("brand-yellow-72: hub buttons, sidebar submenu, reload flash");
    expect(css).toContain(".comm-banner .hub-actions{display:flex!important;flex-direction:row!important;flex-wrap:wrap!important");
  });

  it("team count excludes owner, Free can invite 1 teammate", () => {
    expect(js).toContain("const used=members+invites.length");
    expect(js).toContain("Owner is not counted");
    expect(js).toContain("1 invited teammate (owner not counted)");
    expect(api).toContain("memberRows = r.rows.filter((m: any) => m.user_id !== memberOf.owner_user_id)");
    expect(api).toContain("seatsUsed: memberRows.length + invites.length");
    expect(api).toContain("AND user_id<>$2");
    expect(api).toContain("invited teammate");
  });

  it("duplicate Ajith collapses in backend data everywhere", () => {
    const rows = dedupePeopleRows([
      { id: "1", name: "Ajith Kumar", city: "Chennai" },
      { id: "2", name: "Ajith Kumar — Approved", city: null },
      { id: "3", name: "Ajith Kumar", city: "Madurai" },
      { id: "4", name: "Srii May", city: "Chennai" },
    ]);
    expect(rows.map((r) => r.id)).toEqual(["1", "4"]);
    expect(api).toContain("const users = dedupePeopleRows(r.rows)");
    expect(js).toContain("dedupePeople(users).map(u=>msgPersonRow(");
  });

  it("reload flash: boot loader until bootstrap, avatar stays visible", () => {
    expect(js).toContain("booted:false");
    expect(js).toContain("if(!state.booted){renderChrome();return}");
    expect(js).toContain("state.booted=true;authPending=false;");
    expect(css).toContain("body.auth-pending .topactions #topAvatar,body.auth-pending .topactions #topChev{visibility:visible!important}");
  });

  it("sidebar submenu readable and Settings not clipped", () => {
    expect(css).toContain(".sidebar .biz-sub{display:grid!important;grid-template-columns:1fr 1fr!important");
    expect(css).toContain(".sidebar .biz-subitem{display:flex!important");
    expect(css).toContain("color:#111111!important;font-size:12.5px!important");
    expect(css).toContain(".sidebar .navitem{flex:none!important;min-height:40px!important");
    expect(css).toContain("#sideProfile{position:static!important");
  });
});
