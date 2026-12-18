import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { themeTokens } from "../src/sdk/skin";
import { paintPanel, panelForm, panelPages } from "../src/ux/tool-panel";

afterEach(() => vi.unstubAllGlobals());

function node(tag) {
  return Object.assign(new EventTarget(), {
    tag, dataset: {}, attributes: {}, children: [], ownerDocument: { createElement: node },
    append(...children) { this.children.push(...children); },
    setAttribute(name, value) { this.attributes[name] = value; }
  });
}

it("switches tool pages without submitting a dialog, losing unsaved inputs or unlocking a fieldset", () => {
  const root = node("section"), setup = node("fieldset"), orders = node("section"), amount = node("input");
  amount.value = "37";
  orders.append(amount);
  setup.disabled = true;
  panelPages(root, "Economy", [
    { key: "setup", label: "Setup", content: setup },
    { key: "orders", label: "Orders", content: orders }
  ], "orders");
  const [a, b] = root.children[0].children;
  expect([a.type, b.type]).toEqual(["button", "button"]);
  expect([setup.hidden, orders.hidden]).toEqual([true, false]);
  a.dispatchEvent(new Event("click"));
  expect([setup.hidden, orders.hidden, setup.disabled]).toEqual([false, true, true]);
  expect([a.attributes["aria-pressed"], b.attributes["aria-pressed"]]).toEqual(["true", "false"]);
  b.dispatchEvent(new Event("click"));
  expect(orders.children[0]).toBe(amount);
  expect(amount.value).toBe("37");
  expect(root.dataset.pf1Page).toBe("orders");
});

it("uses the native form result, escapes titles and confirmation content, and repaints both tool surfaces", async () => {
  const values = { theme: "emerald-grove", sheetDensity: "spacious", sheetShape: "classic", sheetLayout: "modern-dashboard" };
  vi.stubGlobal("game", { settings: { get: (_, key) => values[key] } });
  const frame = node("dialog"), root = node("section");
  root.closest = () => frame;
  frame.querySelector = () => root;
  const result = { units: 3, masterwork: false };
  const input = vi.fn(async options => {
    options.render(new Event("render"), { element: frame });
    return result;
  });
  const confirm = vi.fn(async () => null);
  vi.stubGlobal("foundry", {
    utils: { escapeHTML: text => text.replaceAll("<", "&lt;").replaceAll(">", "&gt;") },
    applications: { api: { DialogV2: { input, confirm } } }
  });
  const workbench = panelForm("craft"), onRender = vi.fn();
  await expect(workbench.input("<Name>", '<input name="units" type="number" required>', "Quote", onRender)).resolves.toBe(result);
  expect(input.mock.calls[0][0]).toMatchObject({ rejectClose: false, ok: { label: "Quote" } });
  const html = input.mock.calls[0][0].content;
  expect(html).toContain('data-pf1-panel="craft"');
  expect(html).toContain("&lt;Name&gt;");
  expect(html).toContain('name="units" type="number" required');
  expect(html).not.toMatch(/<form\b|style=|on\w+=/i);
  expect(onRender).toHaveBeenCalledExactlyOnceWith(frame);
  for (const surface of [root, frame]) {
    expect(surface.dataset).toMatchObject({ pf1Theme: "emerald-grove", pf1Density: "spacious", pf1Shape: "classic", pf1Layout: "modern-dashboard" });
  }
  values.sheetShape = "chamfered";
  paintPanel(root);
  expect(frame.dataset).toMatchObject({ pf1Shape: "chamfered", pf1Density: "spacious", pf1Theme: "emerald-grove" });
  await expect(workbench.confirm("Confirm", "<untrusted>")).resolves.toBeNull();
  expect(confirm.mock.calls[0][0].content).toContain("&lt;untrusted&gt;");
});

it("keeps panel colors, shape, spacing and small-window rules independent of palette and layout", () => {
  const read = file => readFileSync(new URL(`../public/${file}.css`, import.meta.url), "utf8");
  const shared = read("panels-classic");
  for (const token of [...themeTokens.map(name => `theme-${name}`), "radius-sm", "radius-md", "space-unit", "row-height", "stat-clip"]) {
    expect(shared).toContain(`var(--pf1-${token})`);
  }
  expect(shared).toContain("style(--pf1-density:");
  expect(shared).toContain("style(--pf1-shape:");
  expect(shared).toContain("@container pf1-tool (width");
  for (const file of ["panels-classic", "quarter", "party", "shop", "forms", "prep-encounter", "prep-grid",
    "chronicle", "governance", "depth", "core-actor"]) {
    const css = read(file);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(|border-radius:\s*\d|@import|url\s*\(/i);
    expect(css).not.toMatch(/\[data-pf1-(?:theme|layout)=/);
  }
});
