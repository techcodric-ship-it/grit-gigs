import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {join} from "node:path";
const read=(p:string)=>readFileSync(join(process.cwd(),p),"utf8");

describe("brand-yellow-65 mobile Business access",()=>{
 it("shows Business in mobile bottom nav and keeps it active on create campaign",()=>{
  const js=read("public/pulse/pulse.js"),css=read("public/pulse/pulse.css"),html=read("public/pulse.html");
  expect(js).toContain('["business","Business","briefcase"],["profile","Profile","user"]');
  expect(js).toContain('n[0]==="business"&&state.view==="createcampaign"');
  expect(css).toContain("brand-yellow-65: mobile Business nav + profile menu");
  expect(css).toMatch(/\.bottomnav\{grid-template-columns:repeat\(6,minmax\(0,1fr\)\)!important/);
  expect(html).toContain("brand-yellow-65");
 });
 it("profile and settings menus expose every Business section",()=>{
  const js=read("public/pulse/pulse.js");
  expect(js).toContain("profileBusinessMenu()");
  expect(js).toContain('aria-label="Business menu"');
  for(const tab of ["dashboard","campaigns","submissions","reports","profile","team","billing"])
   expect(js).toContain(`["${tab}"`);
  expect(js).toContain("data-create-campaign>${icon(\"plus\")}<span>Create Campaign</span>");
  expect(js).toContain('<button data-go="business"><span class="set-ico">');
  expect(js).toContain('class="sortbar tabs-scroll biz-tabs" aria-label="Business sections"');
 });
});
