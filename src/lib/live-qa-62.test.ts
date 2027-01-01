import {describe,expect,it} from "vitest";import {readFileSync,readdirSync,statSync} from "node:fs";import {join} from "node:path";
const read=(p:string)=>readFileSync(join(process.cwd(),p),"utf8");
function walk(d:string):string[]{return readdirSync(d).flatMap(n=>{const p=join(d,n);return statSync(p).isDirectory()?walk(p):[p]})}
describe("brand-lime-103 live bugs + old design sweep",()=>{
 it("canonical wallet, hub bootstrap, dedupe, escrow",()=>{
  const api=read("src/routes/pulse.ts"),js=read("public/pulse/pulse.js"),css=read("public/pulse/pulse.css");
  expect(api).toContain("async function walletSummary");expect(api).toContain("status='COMPLETED'),0) total_withdrawn");
  expect(api).toContain("dedupePeopleRows");expect(api).toContain("AS joined");expect(api).toContain("escrowRemaining: escrowRemaining(c, approved)");
  expect(js).toContain("syncWalletSummary");expect(js).toContain('name?"nm:"+name:""');
  expect(js).toContain('hash="business-dashboard"');expect(js).toContain("Join h/");
  expect(css).toContain("brand-lime-103: live bug specificity lock");
  expect(css).toMatch(/html body #app \.comm-banner h2\{[^}]*color:#FFFFFF!important/);
  expect(css).toMatch(/html body #app \.stat \.stat-label[^}]*white-space:normal!important/);
 });
 it("all public pages PULSE black/lime Inter, no old design/emoji/community wording",()=>{
  const files=walk("public").filter(p=>/\.(html|css|js|svg|txt)$/.test(p));
  for(const f of files){const s=readFileSync(f,"utf8");
   expect(s,f).not.toMatch(/Syne|Bricolage Grotesque|Plus Jakarta Sans|DM Sans|Space Mono/i);
   expect(s,f).not.toMatch(/violet|#6C3FE8|#8B5CF6|#7C3AED/i);
   if(!f.endsWith("public/pulse/pulse.css"))expect(s,f).not.toMatch(/purple/i);
   expect(s,f).not.toMatch(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF]/u);
   if(f.endsWith(".html")){
    const text=s.replace(/<script[\s\S]*?<\/script>/gi,"").replace(/<style[\s\S]*?<\/style>/gi,"").replace(/<[^>]+>/g," ");
    expect(text,f).not.toMatch(/\bcommunit(?:y|ies)\b/i);
    expect(s,f).not.toContain('class="nav-logo-text"');
   }
  }
  expect(read("public/pulse.html")).toContain("brand-lime-103");
 });
});
