import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const js = readFileSync(join(ROOT, "public/pulse/pulse.js"), "utf8");

describe("flicker / form-erase guard (brand-yellow-75)", () => {
  it("defers background renders while typing, modal open, or form dirty", () => {
    expect(js).toContain("function userBusy()");
    expect(js).toContain('document.querySelector("#modalRoot .modal-back")');
    expect(js).toContain("if(opts.background&&userBusy()){pendingBgRender=true;renderChrome();return}");
    expect(js).toContain("function flushPendingRender()");
  });

  it("polling and background loaders render in background mode only", () => {
    expect(js).toContain("render({background:true})");
    expect(js).not.toContain('const typing=document.activeElement?.matches?.(".msg-composer textarea")');
    // Unread poll never full-rerenders the view directly.
    const poll = js.slice(js.indexOf("async function pollUnread"), js.indexOf("function startUnreadPoll"));
    expect(poll).not.toContain("render()");
    expect(poll).toContain("render({background:true})");
  });

  it("autosaves drafts (never passwords/files) and restores them", () => {
    expect(js).toContain('const DRAFT_KEY="pulse_drafts_v1"');
    expect(js).toContain('el.type==="password"||el.type==="file"');
    expect(js).toContain('document.addEventListener("input",e=>saveDraft(e.target),true)');
    expect(js).toContain("restoreDrafts(app);restoreSnapshot(app,snap);");
    expect(js).toContain('restoreDrafts($("#modalRoot"))');
    expect(js).toContain("clearDraftsFor(f);");
  });

  it("explicit renders preserve field values, focus, selection and scroll", () => {
    expect(js).toContain("const app=$(\"#app\"),snap=snapshotFields(app),scrollY=window.scrollY;");
    expect(js).toContain("el.focus({preventScroll:true})");
    expect(js).toContain("el.setSelectionRange(selStart,selEnd)");
  });
});
