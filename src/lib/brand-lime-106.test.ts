import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
const read=(f:string)=>readFileSync(f,"utf8");
describe("brand-lime-106 PULSE SEO sitelinks",()=>{
 it("new PULSE landing pages are indexable with schema",()=>{
  for(const f of ["business","missions","how-it-works"]){
   const s=read(`public/${f}.html`);
   expect(s).toContain(`<link rel="canonical" href="https://www.gritandgigs.in/${f}"/>`);
   expect(s).toMatch(/name="robots" content="index, follow/);
   expect(s).not.toMatch(/skill barter/i);
   for(const b of s.matchAll(/application\/ld\+json">([\s\S]*?)<\/script>/g)) expect(()=>JSON.parse(b[1])).not.toThrow();
  }});
 it("homepage links descriptive PULSE sitelinks, no old barter schema",()=>{
  const s=read("public/pulse.html");
  for(const h of ["/business","/missions","/how-it-works"]) expect(s).toContain(`href="${h}"`);
  expect(s).toContain("SiteNavigationElement"); expect(s).toContain("FAQPage");
  expect(s.toLowerCase()).not.toContain("skill barter");
  expect(read("public/index.html")).not.toContain("Skill Barter India");
 });
 it("old routes redirect and sitemap leads with PULSE pages",()=>{
  const app=read("src/app.ts");
  expect(app).toContain('"/barter"'); expect(app).toContain('res.redirect(301, "/how-it-works")');
  const sm=read("public/sitemap.xml");
  expect(sm.indexOf("/business<")).toBeLessThan(sm.indexOf("/blog<"));
  expect(sm).toContain("<loc>https://www.gritandgigs.in/missions</loc>");
  expect(read("public/llms-full.txt")).not.toContain("skill barter and skill exchange platform");
 });
 it("sitelink page H1s are PULSE-specific",()=>{
  expect(read("public/faq.html")).toContain("<h1>Grit&Gigs PULSE FAQ</h1>");
  expect(read("public/careers.html")).toContain("<h1>Careers at Grit&Gigs PULSE</h1>");
  expect(read("public/contact.html")).toContain("<h1>Contact Grit&Gigs PULSE</h1>");
 });
});
