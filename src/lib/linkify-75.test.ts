import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const js = readFileSync("public/pulse/pulse.js", "utf8");
const html = readFileSync("public/pulse.html", "utf8");

// Run the real frontend esc/normalizePublicLink/linkify code as-is.
const chunk = js.slice(js.indexOf("const esc="), js.indexOf("const num="));
const linkify = new Function(`${chunk}; return linkify;`)() as (s: string) => string;
const links = (s: string) => [...linkify(s).matchAll(/<a class="text-link" href="([^"]+)"/g)].map((m) => m[1]);

describe("brand-yellow-75 linkify only real links", () => {
  it("cache-busts brand-yellow-75", () => {
    expect(html).toContain("brand-yellow-75");
    expect(js).toContain("brand-yellow-75");
  });

  it("screenshot case: Next.js stays plain, GitHub link turns yellow", () => {
    const post =
      "Offer: single-page portfolio website (Home, About, Work, and Contact sections)—from UI layout " +
      "to full front-end development (HTML/CSS/React or Next.js). Need: 1 custom logo. " +
      "GitHub: https://github.com/abinaya-manokaran";
    expect(links(post)).toEqual(["https://github.com/abinaya-manokaran"]);
    expect(linkify(post)).toContain("Next.js");
    expect(linkify(post)).not.toContain(">Next.js</a>");
  });

  it("tech and file names never linkify", () => {
    for (const s of [
      "Node.js", "Vue.js", "Nuxt.js", "Express.js", "index.html", "style.css",
      "app.json", "main.py", "server.go", "lib.rs", "run.sh", "photo.jpg",
      "resume.pdf", "notes.md", "data.csv", "archive.tar.gz", "script.ts",
      "component.tsx", "e.g. this", "i.e. that", "version 1.2.3", "Rs.500",
      "mail me at user@example.com please",
    ]) expect(links(s), s).toEqual([]);
  });

  it("real links still linkify: https, http, www and bare real domains", () => {
    expect(links("see https://github.com/abinaya-manokaran ok"))
      .toEqual(["https://github.com/abinaya-manokaran"]);
    expect(links("see http://example.com/page")).toEqual(["https://example.com/page"]);
    expect(links("see www.example.com/product")).toEqual(["https://www.example.com/product"]);
    expect(links("join gritandgigs.in today")).toEqual(["https://gritandgigs.in/"]);
    expect(links("result at example.in/result")).toEqual(["https://example.in/result"]);
    expect(links("shop.example.co.in/item")).toEqual(["https://shop.example.co.in/item"]);
    expect(links("sub.example.dev/path")).toEqual(["https://sub.example.dev/path"]);
    expect(links("example.museum and example.xyz and example.app"))
      .toEqual(["https://example.museum/", "https://example.xyz/", "https://example.app/"]);
    expect(links("visit example.com.")).toEqual(["https://example.com/"]);
    expect(links("(example.com)")).toEqual(["https://example.com/"]);
  });
});
