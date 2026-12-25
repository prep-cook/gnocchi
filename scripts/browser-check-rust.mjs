// Disposable Rust backend only. No OAuth, refresh, quota, or provider requests.
// Usage: node scripts/browser-check-rust.mjs [page-url] [capture-dir]
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const url = process.argv[2] || "http://127.0.0.1:8317/management.html";
const output = resolve(process.argv[3] || join(tmpdir(), "cooker-browser-check"));
const session = "manage-ui";
mkdirSync(output, { recursive: true });
const browser = (...args) =>
  execFileSync("agent-browser", ["--session", session, ...args], { encoding: "utf8", timeout: 45000 }).trim();
const evaluate = (js) => JSON.parse(browser("eval", js));
const settled = () => {
  browser("wait", "--fn", "!document.querySelector('main [aria-busy=true]')");
  browser("eval", "document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))");
};
const results = [];
try {
  browser("open", url);
  browser("set", "viewport", "1440", "1000", "2");
  browser(
    "eval",
    `(()=>{window.__calls=[];const original=window.fetch;window.fetch=async(...args)=>{const response=await original(...args);window.__calls.push({path:new URL(args[0],location.href).pathname,method:args[1]?.method||'GET',status:response.status});return response};return true})()`,
  );
  browser("find", "label", "Management key", "fill", "orb-dashboard-test-only");
  browser("find", "role", "button", "click", "--name", "Sign in", "--exact");
  browser("wait", "--text", "Overview");
  browser("eval", "location.hash='accounts?provider=claude'");
  browser("wait", "--text", "operator@example.invalid");
  settled();
  // Refuse mutations against a backend other than the disposable fixture.
  assert.equal(evaluate(`document.querySelector('main').textContent.includes('operator@example.invalid')`), true);
  for (const theme of ["dark", "light"]) {
    evaluate(`(()=>{if(document.documentElement.dataset.theme!=='${theme}')document.querySelector('[aria-label^="Switch to "]').click();return true})()`);
    for (const page of ["overview", "attention", "accounts", "clients", "models", "models?view=payload", "activity", "activity?view=logs"]) {
      const before = evaluate("window.__calls.length");
      browser("click", `nav a[href="#${page}"]`);
      browser("wait", "800");
      settled();
      const state = evaluate(
        `({theme:document.documentElement.dataset.theme,route:location.hash,error:document.querySelector('main [role=alert]')?.textContent||'',overflow:document.documentElement.scrollWidth>innerWidth,missing:document.querySelector('main').textContent.split('Not available on this server').length-1,calls:window.__calls.slice(${before})})`,
      );
      assert.equal(state.theme, theme);
      assert.equal(state.route, `#${page}`);
      assert.equal(state.error, "", `${page}: ${state.error}`);
      assert.equal(state.overflow, false, `${page}: viewport overflow`);
      // Reads succeed, or the route is honestly reported as not implemented (501/405).
      for (const c of state.calls)
        assert.ok(
          c.status < 400 || [404, 405, 501].includes(c.status),
          `${page}: ${c.method} ${c.path} → ${c.status}`,
        );
      results.push(state);
      console.log(`PASS ${theme} ${page}: no error banner or overflow; ${state.missing} not-available state(s)`);
      if (page === "overview" && theme === "dark") browser("screenshot", `${output}/rust-dashboard-desktop.png`, "--full");
    }
  }
  // Each credential action is offered exactly when the server implements it. The expected
  // answer comes from sending the same side-effect-free probe directly (it is refused; a
  // server without the route answers unknown_route), not from the UI under test.
  const base = new URL(url).origin + "/admin/v0";
  const implemented = async (method, path) => {
    const r = await fetch(base + path, {
      method,
      headers: { Authorization: "Bearer orb-dashboard-test-only", "Content-Type": "application/json" },
      body: "{}",
    });
    const text = await r.text();
    return !([404, 405, 501].includes(r.status) && (r.status !== 404 || !text || text.includes("unknown_route")));
  };
  // A menu's item is offered when it is there and not disabled.
  const offered = (menu, item) => {
    browser("find", "role", "button", "click", "--name", menu, "--exact");
    browser("wait", "[role=menu]");
    const off = evaluate(`![...document.querySelectorAll('[role=menuitem]')].some(e=>e.textContent.trim()===${JSON.stringify(item)}&&e.getAttribute('aria-disabled')!=='true')`);
    browser("press", "Escape");
    return !off;
  };
  const summary = [];
  const match = async (method, path, name, isOffered) => {
    const has = await implemented(method, path);
    assert.equal(isOffered(), has, `${method} ${path}: UI ${has ? "disables an implemented" : "offers a missing"} action`);
    summary.push(`${name} ${has ? "on" : "off"}`);
  };
  browser("eval", "location.hash='accounts'");
  settled();
  await match("POST", "/credentials", "upload", () => offered("More actions", "Upload credential files"));
  browser("eval", "location.hash='accounts/claude-research.json?provider=claude'");
  browser("wait", '[aria-label^="Details of"]');
  browser("wait", "2500");
  const menu = evaluate(`document.querySelector('[aria-label^="Details of"] [aria-label^="Actions for"]').getAttribute('aria-label')`);
  await match("POST", "/credentials/-/refresh", "token refresh", () => offered(menu, "Refresh token"));
  await match("POST", "/credentials/-/cooldown/reset", "cooldown reset", () => offered(menu, "Reset cooldown"));
  await match("POST", "/credentials/batch", "delete", () => offered(menu, "Delete"));
  await match("PATCH", "/credentials/-", "editing fields", () => {
    browser("find", "label", "Note", "fill", "unsaved");
    return evaluate(`![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Save').disabled`);
  });
  console.log(`PASS credential actions match server capabilities (${summary.join(", ")})`);
  // The note is dropped, so leaving the panel asks nothing.
  browser("find", "label", "Note", "fill", "");

  browser("click", 'nav a[href="#models?view=payload"]');
  settled();
  browser("find", "role", "button", "click", "--name", "Add rule");
  browser("find", "label", "Field", "fill", "reasoning.effort");
  browser("find", "label", "Value", "fill", "medium");
  browser("find", "role", "button", "click", "--name", "Add", "--exact");
  browser("wait", "--text", "Rule added.");
  assert.equal(evaluate("document.querySelectorAll('a[data-rule]').length"), 1);
  browser("find", "role", "button", "click", "--name", "Remove the rule for *", "--exact");
  browser("find", "role", "button", "click", "--name", "Remove", "--exact");
  browser("wait", "--fn", "document.querySelectorAll('a[data-rule]').length===0");
  console.log("PASS payload add/remove: persisted real Rust writes");


  browser("click", 'nav a[href="#accounts"]');
  settled();
  browser("set", "viewport", "390", "844", "2");
  settled();
  assert.equal(evaluate("document.documentElement.scrollWidth>innerWidth"), false);
  browser("screenshot", `${output}/rust-dashboard-narrow.png`, "--full");
  const storage = evaluate("({local:Object.keys(localStorage),session:Object.keys(sessionStorage)})");
  assert.deepEqual(storage.session, []);
  assert.ok(storage.local.every((k) => k.includes("cooker-")), storage.local.join(", "));
  assert.equal(evaluate("Object.values(localStorage).some(v=>v.includes('orb-dashboard-test-only'))"), false);
  console.log("PASS 390px Chromium: no overflow; management key absent from storage");
  writeFileSync(`${output}/rust-dashboard-checks.json`, JSON.stringify(results, null, 2));
} finally {
  browser("close");
}
