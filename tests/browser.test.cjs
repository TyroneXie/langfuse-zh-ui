"use strict";

// Independent acceptance fixtures: no application data, network, React bundle,
// or translator-private selectors/functions are needed. React-like updates use
// the same browser DOM operations (Text.data, replaceChildren, setAttribute).
// Run: CHROME_PATH=/path/to/chrome node --test tests/*.test.cjs
// Negative control: prepend NO_TRANSLATOR=1 to the same command.
// These fixtures exercise the translator directly. The extension test covers
// automatic startup and the persisted switch in the browser's extension world.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { chromium, expect } = require("@playwright/test");

const extensionDir = path.resolve(__dirname, "../extension");
// Freeze inputs for this run so a concurrent developer edit cannot mix versions.
const sources = Object.fromEntries(["dictionary.js", "translate.js"].map((file) => [file, fs.readFileSync(path.join(extensionDir, file), "utf8")]));
const noTranslator = process.env.NO_TRANSLATOR === "1";
let browser;

before(async () => {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });
});

after(async () => {
  if (browser) await browser.close();
});

function documentHTML(body, title = "Langfuse") {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`;
}

async function fixture(t, body, options = {}) {
  const url = options.url || "https://cloud.langfuse.com/project/fixture/traces";
  const html = documentHTML(body, options.title);
  const context = await browser.newContext({ serviceWorkers: "block" });
  context.setDefaultTimeout(2500);
  const unexpectedRequests = [];
  const errors = [];
  // Every request is either fulfilled from these synthetic fixtures or aborted.
  await context.route("**/*", async (route) => {
    if (route.request().url() === url && route.request().isNavigationRequest()) {
      await route.fulfill({ contentType: "text/html", body: html });
      return;
    }
    unexpectedRequests.push(route.request().url());
    await route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url);

  await page.addScriptTag({ content: sources["dictionary.js"] });
  if (!noTranslator) await page.addScriptTag({ content: sources["translate.js"] });

  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, [], "The browser must not report unhandled JavaScript errors");
    assert.deepEqual(unexpectedRequests, [], "The extension must not make network requests");
  });

  async function setEnabled(enabled) {
    return page.evaluate((value) => globalThis.langfuseZhUI?.setEnabled(value), enabled);
  }
  return { page, setEnabled };
}

test("loading the translator without activation leaves the page in English", { timeout: 15000 }, async (t) => {
  t.diagnostic(`translate.js sha256=${createHash("sha256").update(sources["translate.js"]).digest("hex")}; NO_TRANSLATOR=${noTranslator}`);
  const { page, setEnabled } = await fixture(t, '<nav><button id="settings">Settings</button></nav>');
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 80)));
  assert.equal(await page.locator("#settings").textContent(), "Settings");
  await setEnabled(true);
  await expect(page.locator("#settings")).toHaveText("设置");
});

test("login headings, labels, nested text, buttons and placeholders translate", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <main><h1>Sign in to your account</h1><form>
      <label for="email">Email</label><input id="email" type="email" placeholder="Email">
      <label for="password">Password (<a href="/auth/reset">forgot password?</a>)</label>
      <input id="password" type="password" placeholder="Password">
      <button type="button">Sign in</button><a href="/auth/signup">Create an account</a>
    </form></main>`, { url: "https://cloud.langfuse.com/auth/sign-in" });
  await setEnabled(true);
  await expect(page.locator("h1")).toHaveText("登录你的账号");
  await expect(page.locator('label[for="email"]')).toHaveText("邮箱");
  await expect(page.locator('label[for="password"]')).toContainText("密码");
  await expect(page.locator('a[href="/auth/reset"]')).toHaveText("忘记密码？");
  await expect(page.locator("#email")).toHaveAttribute("placeholder", "邮箱");
  await expect(page.locator("#password")).toHaveAttribute("placeholder", "密码");
  await expect(page.getByRole("button")).toHaveText("登录");
  await expect(page.locator('a[href="/auth/signup"]')).toHaveText("创建账号");
});

test("self-hosted Langfuse navigation, buttons, table headings and accessibility labels translate", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><a href="/">Langfuse</a><a id="projects" href="/">Projects</a><a id="traces" href="/project/fixture/traces">Traces</a><a id="prompts" href="/project/fixture/prompts">Prompts</a></nav>
    <main><button id="filter">Add filter</button><button id="refresh" title="Refresh" aria-label="Refresh">Refresh</button>
    <input id="search" placeholder="Search traces...">
    <table><thead><tr><th>Name</th><th>Latency</th><th>Cost</th></tr></thead><tbody><tr><td>customer trace</td><td>123ms</td><td>0.01</td></tr></tbody></table></main>`,
  { url: "https://observability.example.test/project/fixture/traces", title: "Traces | Langfuse" });
  await setEnabled(true);
  await expect(page.locator("#projects")).toHaveText("项目");
  await expect(page.locator("#traces")).toHaveText("调用链");
  await expect(page.locator("#prompts")).toHaveText("提示词");
  await expect(page.locator("#filter")).toHaveText("添加筛选条件");
  await expect(page.locator("th")).toHaveText(["名称", "耗时", "费用"]);
  await expect(page.locator("#search")).toHaveAttribute("placeholder", "搜索调用链…");
  await expect(page.locator("#refresh")).toHaveAttribute("title", "刷新");
  await expect(page.locator("#refresh")).toHaveAttribute("aria-label", "刷新");
});

test("Langfuse 4.86 translates project and organization settings navigation and headings", { timeout: 15000 }, async (t) => {
  const links = [
    ["/project/fixture/settings", "General", "常规"],
    ["/project/fixture/settings/api-keys", "API Keys", "API 密钥"],
    ["/project/fixture/settings/developer-tools", "MCP & CLI", "MCP & CLI"],
    ["/project/fixture/settings/llm-connections", "LLM Connections", "模型连接"],
    ["/project/fixture/settings/models", "Model Definitions", "模型定义"],
    ["/project/fixture/settings/protected-prompt-labels", "Protected Labels", "受保护的标签"],
    ["/project/fixture/settings/scores", "Scores Configs", "评分配置"],
    ["/project/fixture/settings/members", "Members", "成员"],
    ["/project/fixture/settings/integrations", "Integrations", "集成"],
    ["/project/fixture/settings/exports", "Exports", "导出记录"],
    ["/project/fixture/settings/batch-actions", "Batch Actions", "批量操作"],
    ["/project/fixture/settings/audit-logs", "Audit Logs", "审计日志"],
    ["/project/fixture/settings/notifications", "Notifications", "通知"],
    ["/organization/fixture/settings", "Organization Settings", "组织设置"],
    ["/organization/fixture/settings/usage", "Usage", "用量"],
    ["/organization/fixture/settings/feature-previews", "Feature Previews", "功能预览"],
    ["/account/settings?org=fixture", "Settings", "设置"],
  ];
  const { page, setEnabled } = await fixture(t, `
    <h1>Project Settings</h1>
    <nav>${links.map(([href, label]) => `<a href="${href}"><span>${label}</span></a>`).join("")}</nav>
    <h3>Host Name</h3><div>When connecting to Langfuse, use this hostname / baseurl.</div>
    <h3>Project Name</h3><p>Your Project is currently named &quot;<b>Rules</b>&quot;.</p>
    <h3>Debug Information</h3><div class="io-message-header"><div class="ph-no-capture">Metadata</div></div>
    <pre>{ "name": "Rules", "value": "Debug Information" }</pre>`,
  { url: "https://observability.example.test/project/fixture/settings", title: "Settings | Langfuse" });
  await setEnabled(true);
  await expect(page.locator("h1")).toHaveText("项目设置");
  await expect(page.locator("nav a")).toHaveText(links.map(([, , translated]) => translated));
  await expect(page.locator("h3")).toHaveText(["主机地址", "项目名称", "调试信息"]);
  await expect(page.locator("p")).toHaveText('当前项目名称为 "Rules".');
  await expect(page.locator(".io-message-header")).toHaveText("元数据");
  await expect(page.locator("pre")).toHaveText('{ "name": "Rules", "value": "Debug Information" }');
  await setEnabled(false);
  await expect(page.locator("nav a")).toHaveText(links.map(([, label]) => label));
});

test("Langfuse 4.86 translates deep tabs and lazy submenus while protecting entity names", { timeout: 15000 }, async (t) => {
  const links = [
    ["dashboards", "Dashboards", "仪表盘"], ["widgets", "Widgets", "组件"],
    ["traces", "Traces", "调用链"], ["observations", "Observations", "观测记录"],
    ["sessions", "Sessions", "会话"], ["users", "Users", "用户"], ["topics", "Topics", "主题"],
    ["alerts", "Alerts", "告警"], ["skills", "Skills", "Skills"], ["automations", "Automations", "自动化"],
    ["prompts/topic%2Ffolder", "Versions", "版本"], ["prompts/topic%2Ffolder/metrics", "Metrics", "指标"],
    ["playground", "Playground", "试验场"], ["scores/analytics", "Analytics", "数据分析"],
    ["evals/rules", "Rules", "规则"], ["evals/legacy", "Running Evaluators", "运行中的评估器"],
    ["evals/templates", "Evaluator Library", "评估器库"], ["annotation-queues", "Human annotation", "人工标注"],
    ["datasets/id/items", "Items", "条目"], ["datasets/id/experiments", "Experiments", "实验"],
    ["datasets/id/items/item-id", "Item", "条目"], ["datasets/id/items/item-id/runs", "Experiments", "实验"],
    ["datasets/id/compare", "Outputs", "输出"], ["datasets/id/compare/charts", "Charts", "图表"],
    ["experiments/results", "Experiments", "实验"],
  ];
  const { page, setEnabled } = await fixture(t, `
    <h1>Items</h1>
    <nav aria-label="Breadcrumb"><a href="/project/fixture/datasets/id/items">Items</a></nav>
    <nav id="tabs">${links.map(([route, label]) => `<a href="/project/fixture/${route}" data-state="inactive" title="${label}"><span>${label}</span></a>`).join("")}</nav>
    <nav id="gateway"><a href="/organization/fixture/ai-gateway/models?tab=providers">Connections &amp; Models</a><a href="/organization/fixture/ai-gateway/budgets">Budgets</a><a href="/organization/fixture/ai-gateway/api-keys">Gateway keys</a></nav>
    <a id="named-entity" href="/project/fixture/datasets/id/items" title="Items">Items</a>
    <div class="group/tab ph-no-capture"><button role="tab">Messages</button></div>
    <button role="tab" id="messages">Messages</button>
    <button role="tab">Skill</button><button role="tab">Agent</button>
    <button id="open" aria-haspopup="menu">Add to</button>`,
  { url: "https://observability.example.test/project/fixture/datasets/id/items", title: "Dataset | Langfuse" });
  await setEnabled(true);
  await expect(page.locator("#tabs a")).toHaveText(links.map(([, , translated]) => translated));
  assert.deepEqual(await page.locator("#tabs a").evaluateAll(nodes => nodes.map(node => node.title)), links.map(([, , translated]) => translated));
  await expect(page.locator("#gateway a")).toHaveText(["连接与模型", "预算", "网关密钥"]);
  await expect(page.locator("h1, [aria-label=Breadcrumb] a, #named-entity")).toHaveText(["Items", "Items", "Items"]);
  await expect(page.locator('[role="tab"]')).toHaveText(["Messages", "消息", "Skill", "Agent"]);
  await expect(page.locator("#open")).toHaveText("添加到");

  await page.evaluate(() => {
    history.pushState({}, "", "/project/fixture/evals");
    document.body.insertAdjacentHTML("beforeend", "<h4>Recommended starting points</h4>");
  });
  await expect(page.locator("h4")).toHaveText("推荐模板");

  // Radix can mount third-level menus after opening a submenu on an SPA route.
  await page.evaluate(() => {
    history.pushState({}, "", "/project/fixture/traces/id");
    document.body.insertAdjacentHTML("beforeend", `
      <div role="menu"><div role="menuitem" aria-haspopup="menu">Annotation queue</div></div>
      <div role="menu" aria-label="Annotation queue"><div role="menuitem"><button><svg></svg>Create new queue</button></div><div role="menuitemcheckbox">Rules</div></div>`);
  });
  await expect(page.locator('[role="menuitem"], [role="menuitemcheckbox"]')).toHaveText(["人工标注队列", "新建队列", "Rules"]);
  await setEnabled(false);
  await expect(page.locator('[role="menuitem"], [role="menuitemcheckbox"]')).toHaveText(["Annotation queue", "Create new queue", "Rules"]);
});

test("Langfuse dashboard localizes built-in cards, chart controls and date popovers", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav aria-label="breadcrumb"><a href="/project/fixture/dashboards">Dashboards</a></nav>
    <h1>Langfuse Home (Langfuse Maintained)</h1>
    <button>Add Widget</button>
    <div data-placement-id="home-traces"><h3 title="Traces">Traces</h3><p>Total traces tracked</p></div>
    <div data-placement-id="home-model-costs"><h3>Model costs</h3><p>Total cost</p><table>
      <tr><th>Avg<button aria-label="Sort by Avg"></button><button aria-label="Resize Avg column"></button></th><td>Model costs</td></tr>
      <tr><td><a href="/project/fixture/dashboards/langfuse-home-dashboard">Langfuse Home</a></td><td><a href="/project/fixture/dashboards/custom">Langfuse Home</a></td></tr></table></div>
    <div data-placement-id="custom-widget"><h3 title="Model costs">Model costs</h3><p>Total cost</p><svg><text data-x-axis-label>Nov 26</text></svg></div>
    <div data-placement-id="home-model-usage"><h3>Model Usage</h3><p>Cost</p><svg><text data-x-axis-label>Nov 26</text></svg></div>
    <div role="tooltip" class="ph-no-capture"><div id="user-label">Traces</div><div role="status">Click or press Enter to copy label</div></div>
    <div id="overlay"></div>`,
  { url: "https://observability.example.test/project/fixture/dashboards/langfuse-home-dashboard", title: "Dashboards | Langfuse" });
  await setEnabled(true);
  await expect(page.locator("h1")).toHaveText("Langfuse 首页（官方维护）");
  await expect(page.getByRole("link")).toHaveText(["仪表盘", "Langfuse 首页", "Langfuse Home"]);
  await expect(page.getByRole("button", { name: "添加组件" })).toHaveCount(1);
  await expect(page.locator("h3")).toHaveText(["调用链", "模型费用", "Model costs", "模型用量"]);
  await expect(page.locator("p")).toHaveText(["已记录的调用链总数", "总费用", "Total cost", "费用"]);
  await expect(page.locator("th,td")).toHaveText(["平均值", "Model costs", "Langfuse 首页", "Langfuse Home"]);
  await expect(page.getByRole("button", { name: "按平均值排序" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "调整平均值列宽" })).toHaveCount(1);
  await expect(page.locator("[data-x-axis-label]")).toHaveText(["Nov 26", "11月26日"]);
  await expect(page.locator("#user-label")).toHaveText("Traces");
  await expect(page.getByRole("status")).toHaveText("点击或按 Enter 复制标签");

  await page.locator("#overlay").evaluate((element) => {
    element.innerHTML = `<div role="dialog"><div class="p-1">
      <div class="cursor-pointer"><span>5m</span><span>Past 5 min</span></div>
      <div class="cursor-pointer"><span>7d</span><span>Past 7 days</span></div>
      <div class="cursor-pointer"><span></span><span>Select from calendar</span></div>
    </div><div class="rdp-root"><span class="text-sm font-bold">December 2026</span>
      <button aria-label="Go to the Next Month"></button><table><thead><tr><th aria-label="Thursday">Th</th></tr></thead></table>
    </div></div>`;
  });
  await expect(page.locator('[role="dialog"] .cursor-pointer')).toHaveText(["5m最近 5 分钟", "7d最近 7 天", "从日历选择"]);
  await expect(page.locator('.rdp-root > span')).toHaveText("2026年12月");
  await expect(page.locator('.rdp-root th')).toHaveText("四");
  await expect(page.locator('.rdp-root th')).toHaveAttribute("aria-label", "星期四");
  await expect(page.getByRole("button", { name: "下个月" })).toHaveCount(1);
  await setEnabled(false);
  await expect(page.locator("h1")).toHaveText("Langfuse Home (Langfuse Maintained)");
  await expect(page.locator('.rdp-root > span')).toHaveText("December 2026");
});

test("Langfuse shared filters and v4 system presets keep business values and option IDs intact", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <button>Quality</button><button>Slow</button><button>Cost</button>
    <div role="dialog" class="w-72"><div class="text-xs font-bold">Quality</div>
      <button><span>Errors Only</span><span>Focus on observations that failed</span></button>
      <button><span>Warnings &amp; errors</span><span>Observations logged at WARNING or ERROR level</span></button>
      <button aria-disabled="true"><span>Low quality</span><span>Soon</span></button>
    </div>
    <div role="dialog" class="max-w-[90vw]">
      <table><tr><td class="p-1 text-sm">Where</td><td><button>Column</button></td><td><button role="combobox" class="min-w-[60px]" aria-controls="operators">any of</button></td></tr></table>
    </div>
    <div cmdk-root><input cmdk-input class="font-mono" placeholder="Search for column" value="Trace Name">
      <div cmdk-item role="option" data-value="tracename"><span>Trace Name</span></div>
      <div cmdk-item role="option" data-value="tags"><span>Tags</span></div>
      <div cmdk-item role="option" data-value="custom-score:user"><span>Trace Name</span></div>
    </div>
    <div id="operators" role="listbox"><div role="option">any of</div><div role="option">none of</div></div>
    <div cmdk-root id="values"><input cmdk-input placeholder="Search values..."><div cmdk-item role="option" data-value="tracename">Trace Name</div></div>
    <div data-testid="search-bar-surface"><div class="font-mono pointer-events-none" title="Search — e.g. alice, level:ERROR">Search — e.g. alice, level:ERROR</div></div>
    <div id="query" contenteditable="true">isRootObservation:true tags:"Trace Name"</div>
    <div class="@container/pagination"><span>Rows per page</span><button role="combobox" aria-label="Rows per page">50</button><div>Page <input type="number" value="2"> <span>of 30</span></div></div>
    <table><tr><td>Where</td><td>Version</td><td><button role="checkbox" aria-label="Select row"></button></td></tr></table>`,
  { url: "https://observability.example.test/project/fixture/traces", title: "Tracing | Langfuse" });
  await setEnabled(true);
  await expect(page.locator('body > button')).toHaveText(["质量", "慢调用", "费用"]);
  await expect(page.locator('.w-72 > div')).toHaveText("质量");
  await expect(page.locator('.w-72 button span')).toHaveText(["仅错误", "仅查看失败的观测记录", "警告与错误", "查看级别为 WARNING 或 ERROR 的观测记录", "低质量", "即将推出"]);
  await expect(page.locator('td')).toHaveText(["条件", "字段", "匹配任一项", "Where", "Version", ""]);
  await expect(page.getByPlaceholder("搜索筛选字段")).toHaveValue("Trace Name");
  await expect(page.locator('[cmdk-item]')).toHaveText(["调用链名称", "标签", "Trace Name", "Trace Name"]);
  await expect(page.locator('[cmdk-item]').first()).toHaveAttribute("data-value", "tracename");
  await expect(page.locator('#operators [role="option"]')).toHaveText(["匹配任一项", "均不匹配"]);
  await expect(page.locator("#query")).toHaveText('isRootObservation:true tags:"Trace Name"');
  await expect(page.locator('[data-testid="search-bar-surface"] div')).toHaveText("搜索，例如 alice, level:ERROR");
  await expect(page.getByRole("combobox", { name: "每页行数" })).toHaveText("50");
  await expect(page.locator('[class~="@container/pagination"] div')).toHaveText("页码 共 30 页");
  await expect(page.getByRole("checkbox", { name: "选择此行" })).toHaveCount(1);
  await setEnabled(false);
  await expect(page.locator('[cmdk-item]').first()).toHaveText("Trace Name");
  await expect(page.getByPlaceholder("Search for column")).toHaveValue("Trace Name");
  await expect(page.getByRole("checkbox", { name: "Select row" })).toHaveCount(1);
});

test("Langfuse 4.86 Scores translates controls and keeps query syntax and user data", { timeout: 15000 }, async (t) => {
  const queryExample = 'name:helpfulness, name:("Rouge Score" OR confidence), source:EVAL, value:<0.5';
  const exampleHTML = queryExample.replace('<', '&lt;').replaceAll('"', '&quot;');
  const { page, setEnabled } = await fixture(t, `
    <aside id="app-sidebar"><nav><div role="group" aria-labelledby="group-heading">
      <div id="group-heading"><span>Context management</span></div>
      <a href="/project/fixture/skills">Skills</a><a href="/project/fixture/evals">Evaluators</a>
    </div></nav></aside>
    <main>
      <nav><a href="/project/fixture/scores">Scores</a><a href="/project/fixture/scores/analytics">Analytics</a></nav>
      <div role="search" data-testid="search-bar">
        <div data-testid="search-bar-surface">
          <div id="query-hint" class="font-mono pointer-events-none" title="Search — e.g. ${exampleHTML}">Search — e.g. ${exampleHTML}</div>
          <div id="query" role="combobox" aria-label="Search" contenteditable="true">source:EVAL</div>
        </div>
        <span id="score-collection-help">Press Enter or Space to edit values. Use Left and Right Arrow to return to the query.</span>
      </div>
      <div class="group/controls contents" data-expanded="true">
        <div class="h-10"><div><button aria-label="Hide filters"></button><span class="font-bold">Filters</span></div></div>
        <input id="filter-search" aria-label="Search filters" value="Agent">
      </div>
      <button id="views" title="My Views"><span title="My Views">My Views</span><span class="bg-input">2</span></button>
      <button id="saved-view" title="My Views"><span title="My Views">My Views</span></button>
      <button aria-label="Chart mode: Count"></button><svg id="chart" role="img" aria-label="Count per bucket"></svg>
      <div role="menu" aria-label="Version and updates">
        <a role="menuitem" id="releases" href="https://github.com/langfuse/langfuse/releases">Releases</a>
        <a role="menuitem" id="third-party" href="https://example.test/roadmap">Roadmap</a>
      </div>
      <div id="row-height-options"></div>
      <table><thead><tr><th><button role="checkbox" aria-label="Select all"></button></th>
        <th>Data Type</th><th>Execution Trace</th><th>Session</th></tr></thead>
        <tbody id="score-data"><tr><td>Analytics</td><td>First score</td><td>Agent Skill</td></tr></tbody>
      </table>
    </main>`, { url: "https://observability.example.test/project/fixture/scores", title: "Scores | Langfuse" });
  const originalQuery = await page.locator("#query").evaluate(node => node.outerHTML);
  const originalScoreData = await page.locator("#score-data").evaluate(node => node.outerHTML);
  await setEnabled(true);
  await expect(page.locator("#group-heading")).toHaveText("上下文管理");
  await expect(page.getByRole("link", { name: "Skills" })).toBeVisible();
  await expect(page.getByRole("link", { name: "数据分析" })).toBeVisible();
  await expect(page.locator("#query-hint")).toHaveText(`搜索，例如 ${queryExample}`);
  await expect(page.locator("#query-hint")).toHaveAttribute("title", `搜索，例如 ${queryExample}`);
  await expect(page.locator("#score-collection-help")).toHaveText("按 Enter 或空格键编辑值，按左右方向键返回查询。");
  await expect(page.locator("span.font-bold")).toHaveText("筛选条件");
  await expect(page.locator("#filter-search")).toHaveAttribute("aria-label", "搜索筛选条件");
  await expect(page.locator("#filter-search")).toHaveValue("Agent");
  await expect(page.locator("#views")).toHaveAttribute("title", "我的视图");
  await expect(page.locator("#saved-view")).toHaveText("My Views");
  await expect(page.locator("#chart")).toHaveAttribute("aria-label", "各区间的评分数量");
  await expect(page.locator("#releases")).toHaveText("发布记录");
  await expect(page.locator("#third-party")).toHaveText("Roadmap");
  await expect(page.getByRole("checkbox", { name: "全选" })).toBeVisible();
  await expect(page.locator("th")).toHaveText(["", "数据类型", "执行调用链", "会话"]);
  await page.locator("#row-height-options").evaluate(node => {
    node.innerHTML = '<div role="menu" aria-label="Row height"><div role="menuitemradio">Small</div></div>';
  });
  await expect(page.getByRole("menu", { name: "行高" }).getByRole("menuitemradio")).toHaveText("小");
  assert.equal(await page.locator("#query").evaluate(node => node.outerHTML), originalQuery);
  assert.equal(await page.locator("#score-data").evaluate(node => node.outerHTML), originalScoreData);

  await setEnabled(false);
  await expect(page.locator("#query-hint")).toHaveText(`Search — e.g. ${queryExample}`);
  await expect(page.locator("#query-hint")).toHaveAttribute("title", `Search — e.g. ${queryExample}`);
  await expect(page.getByRole("menu", { name: "Row height" }).getByRole("menuitemradio")).toHaveText("Small");
});

test("Langfuse 4.86 score analytics translates its instructions and leaves other content alone", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <main>
      <button role="combobox">First score</button><button role="combobox">Second score</button>
      <div><h3>Select a Score</h3><p>Choose one or two scores from the dropdowns above to view analytics</p>
        <div><p>View distribution and trends over time</p></div>
      </div>
      <div id="custom"><h3>My score</h3><p>View distribution and trends over time</p></div>
    </main>`, { url: "https://observability.example.test/project/fixture/scores/analytics", title: "Scores | Langfuse" });
  await setEnabled(true);
  await expect(page.getByRole("heading", { name: "请选择评分指标" })).toBeVisible();
  await expect(page.getByRole("combobox")).toHaveText(["第一个评分指标", "第二个评分指标"]);
  await expect(page.getByText("从上方下拉框选择一项或两项评分指标，查看分析结果。", { exact: true })).toBeVisible();
  await expect(page.getByText("查看分数分布和随时间变化的趋势。", { exact: true })).toBeVisible();
  await expect(page.locator("#custom p")).toHaveText("View distribution and trends over time");
});

test("translation and restore never read or write form values", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><button id="settings">Settings</button></nav><form>
      <label for="email">Email</label><input id="email" type="email" value="fixture@example.test" placeholder="Email">
      <input id="secret" type="password" value="Save" placeholder="Password">
      <input id="search" value="Traces" placeholder="Search...">
      <textarea id="prompt" placeholder="Search...">Settings</textarea>
      <select id="model"><option value="Output" selected>Output</option></select>
      <div id="editable" contenteditable="true"><b>Save</b><span title="Settings">Output</span></div>
    </form>`);
  await page.evaluate(() => {
    globalThis.valueAccess = [];
    globalThis.readNativeValues = [];
    for (const Type of [HTMLInputElement, HTMLTextAreaElement, HTMLSelectElement]) {
      const descriptor = Object.getOwnPropertyDescriptor(Type.prototype, "value");
      globalThis.readNativeValues.push(() => [...document.querySelectorAll(Type === HTMLInputElement ? "input" : Type === HTMLTextAreaElement ? "textarea" : "select")].map((node) => [node.id, descriptor.get.call(node)]));
      Object.defineProperty(Type.prototype, "value", {
        configurable: true,
        get() { globalThis.valueAccess.push(`read:${this.id}`); return descriptor.get.call(this); },
        set(value) { globalThis.valueAccess.push(`write:${this.id}`); descriptor.set.call(this, value); },
      });
    }
  });
  const values = await page.evaluate(() => globalThis.readNativeValues.flatMap((read) => read()));
  const editable = await page.locator("#editable").evaluate((node) => node.outerHTML);
  await setEnabled(true);
  await expect(page.locator("#settings")).toHaveText("设置");
  assert.deepEqual(await page.evaluate(() => globalThis.readNativeValues.flatMap((read) => read())), values);
  assert.deepEqual(await page.evaluate(() => globalThis.valueAccess), []);
  assert.equal(await page.locator("#editable").evaluate((node) => node.outerHTML), editable);
  await setEnabled(false);
  assert.deepEqual(await page.evaluate(() => globalThis.readNativeValues.flatMap((read) => read())), values);
  assert.deepEqual(await page.evaluate(() => globalThis.valueAccess), []);
  await expect(page.locator("#settings")).toHaveText("Settings");
});

test("code, JSON, rendered markdown and rich editors remain byte-for-byte unchanged", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><button id="settings">Settings</button></nav>
    <pre id="pre" data-protected><span>Input</span><button title="Copy">Copy</button></pre>
    <code id="code" data-protected>Save</code>
    <div id="json" class="json-view" data-protected><span>Output</span><span>{"Name":"Settings"}</span><span title="Value">Value</span></div>
    <article id="markdown" class="markdown" data-protected><h2>Settings</h2><p>Output</p><a title="Search">Search</a><table><tr><th>Name</th></tr></table></article>
    <div id="prose" class="prose" data-protected><p>Save</p><button>Delete</button></div>
    <div id="monaco" class="monaco-editor" data-protected><span>Input</span></div>
    <div id="codemirror" class="cm-editor" data-protected><span>Output</span></div>`);
  const beforeHTML = await page.locator("[data-protected]").evaluateAll((nodes) => nodes.map((node) => node.outerHTML));
  await setEnabled(true);
  await expect(page.locator("#settings")).toHaveText("设置");
  assert.deepEqual(await page.locator("[data-protected]").evaluateAll((nodes) => nodes.map((node) => node.outerHTML)), beforeHTML);
  await page.locator("#markdown").evaluate((node) => { node.innerHTML = "<h3>Traces</h3><p>Save</p>"; });
  await page.locator("#json").evaluate((node) => { node.firstElementChild.firstChild.data = "Input"; });
  const updatedHTML = await page.locator("[data-protected]").evaluateAll((nodes) => nodes.map((node) => node.outerHTML));
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
  assert.deepEqual(await page.locator("[data-protected]").evaluateAll((nodes) => nodes.map((node) => node.outerHTML)), updatedHTML);
  await setEnabled(false);
  assert.deepEqual(await page.locator("[data-protected]").evaluateAll((nodes) => nodes.map((node) => node.outerHTML)), updatedHTML);
});

test("user table cells stay unchanged even when names exactly match UI dictionary words", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><a id="traces" href="/project/fixture/traces">Traces</a></nav>
    <table><thead><tr><th>Name</th><th>Input</th><th>Output</th></tr></thead>
      <tbody id="rows"><tr><td><a href="/project/fixture/traces/t1" title="Settings">Settings</a></td><td><span>Save</span></td><td><button aria-label="Output">Output</button></td></tr></tbody>
    </table>`);
  const rows = await page.locator("#rows").evaluate((node) => node.outerHTML);
  await setEnabled(true);
  await expect(page.locator("#traces")).toHaveText("调用链");
  await expect(page.locator("th")).toHaveText(["名称", "输入", "输出"]);
  assert.equal(await page.locator("#rows").evaluate((node) => node.outerHTML), rows);
  await page.locator("#rows").evaluate((node) => { node.insertAdjacentHTML("beforeend", '<tr><td><a title="Save">Save</a></td><td>Input</td><td>Output</td></tr>'); });
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
  assert.equal(await page.locator("#rows tr").last().textContent(), "SaveInputOutput");
  await setEnabled(false);
  assert.equal(await page.locator("#rows tr").last().textContent(), "SaveInputOutput");
});

test("ARIA grid cells protect user names and their attributes", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><a id="traces" href="/project/fixture/traces">Traces</a></nav>
    <div role="grid"><div role="row"><div role="columnheader">Name</div></div>
      <div role="row" id="grid-row"><div role="gridcell"><a href="/project/fixture/traces" title="Traces">Traces</a></div><div role="cell">Delete</div></div>
    </div>`);
  const original = await page.locator("#grid-row").evaluate((node) => node.outerHTML);
  await setEnabled(true);
  await expect(page.locator("#traces")).toHaveText("调用链");
  await expect(page.getByRole("columnheader")).toHaveText("名称");
  assert.equal(await page.locator("#grid-row").evaluate((node) => node.outerHTML), original);
});

test("placeholders inside rendered user markdown are protected with their contents", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><button id="save">Save</button></nav>
    <article class="markdown" id="user-content"><p>Output</p><input placeholder="Search..." value="Save"></article>`);
  const original = await page.locator("#user-content").evaluate((node) => node.outerHTML);
  await setEnabled(true);
  await expect(page.locator("#save")).toHaveText("保存");
  assert.equal(await page.locator("#user-content").evaluate((node) => node.outerHTML), original);
});

test("new text nodes inside protected code and user data are not read by the translator", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><button id="save">Save</button></nav><pre id="code"></pre>
    <article id="markdown" class="markdown"></article><table><tbody><tr><td id="cell"></td></tr></tbody></table>`);
  await setEnabled(true);
  await expect(page.locator("#save")).toHaveText("保存");
  await page.evaluate(() => {
    globalThis.protectedReads = [];
    const descriptor = Object.getOwnPropertyDescriptor(Node.prototype, "nodeValue");
    for (const id of ["code", "markdown", "cell"]) {
      const text = document.createTextNode("Save");
      Object.defineProperty(text, "nodeValue", {
        configurable: true,
        get() { globalThis.protectedReads.push(id); return descriptor.get.call(this); },
        set(value) { descriptor.set.call(this, value); },
      });
      document.getElementById(id).append(text);
    }
  });
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
  assert.deepEqual(await page.evaluate(() => globalThis.protectedReads), [], "Excluded user content must be rejected before reading its text");
  assert.deepEqual(await page.locator("#code, #markdown, #cell").allTextContents(), ["Save", "Save", "Save"]);
});

for (const detail of ["traces/trace-123", "prompts/prompt-123", "datasets/dataset-123", "sessions/session-123", "observations/observation-123"]) {
  test(`detail page ${detail}: user headings and breadcrumb names remain English`, { timeout: 15000 }, async (t) => {
    const { page, setEnabled } = await fixture(t, `
      <aside><nav><a id="traces" href="/project/fixture/traces">Traces</a><a href="/project/fixture/settings">Settings</a></nav></aside>
      <main><nav aria-label="Breadcrumb"><a href="/project/fixture/traces">Traces</a><span id="breadcrumb" aria-current="page" title="Settings">Settings</span></nav>
        <h1 id="user-name" title="Settings">Settings</h1><div role="tablist"><button role="tab" id="details">Details</button></div>
        <dl><dt>Name</dt><dd id="user-description">Save</dd></dl>
      </main>`, { url: `https://cloud.langfuse.com/project/fixture/${detail}` });
    const original = await page.locator("#user-name, #breadcrumb, #user-description").evaluateAll((nodes) => nodes.map((node) => node.outerHTML));
    await setEnabled(true);
    await expect(page.locator("#traces")).toHaveText("调用链");
    await expect(page.locator("#details")).toHaveText("详情");
    assert.deepEqual(await page.locator("#user-name, #breadcrumb, #user-description").evaluateAll((nodes) => nodes.map((node) => node.outerHTML)), original);
    await setEnabled(false);
    assert.deepEqual(await page.locator("#user-name, #breadcrumb, #user-description").evaluateAll((nodes) => nodes.map((node) => node.outerHTML)), original);
  });
}

test("React-style text updates, replacement nodes and later attribute updates translate", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><button id="action">Save</button><div id="slot"></div></nav>
    <input id="search" placeholder="Search..."><button id="icon" title="Refresh" aria-label="Refresh">Refresh</button>`);
  await setEnabled(true);
  await expect(page.locator("#action")).toHaveText("保存");
  await page.evaluate(() => {
    document.querySelector("#action").firstChild.data = "Cancel";
    const inserted = document.createElement("button");
    inserted.id = "inserted";
    inserted.append(document.createTextNode("Create"));
    document.querySelector("#slot").replaceChildren(inserted);
    document.querySelector("#search").setAttribute("placeholder", "Search traces...");
    document.querySelector("#icon").setAttribute("title", "Copy");
    document.querySelector("#icon").setAttribute("aria-label", "Copy");
  });
  await expect(page.locator("#action")).toHaveText("取消");
  await expect(page.locator("#inserted")).toHaveText("创建");
  await expect(page.locator("#search")).toHaveAttribute("placeholder", "搜索调用链…");
  await expect(page.locator("#icon")).toHaveAttribute("title", "复制");
  await expect(page.locator("#icon")).toHaveAttribute("aria-label", "复制");
  await page.locator("#action").evaluate((node) => { node.textContent = "Delete"; });
  await expect(page.locator("#action")).toHaveText("删除");
  await setEnabled(false);
  await expect(page.locator("#action")).toHaveText("Delete");
  await expect(page.locator("#inserted")).toHaveText("Create");
  await expect(page.locator("#search")).toHaveAttribute("placeholder", "Search traces...");
  await expect(page.locator("#icon")).toHaveAttribute("title", "Copy");
});

test("restore preserves application updates and removed attributes before observer delivery", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav><button id="unchanged">Save</button><button id="changed">Cancel</button><button id="recognised">Create</button></nav>
    <input id="search" placeholder="Search..."><button id="icon" title="Copy" aria-label="Copy">Copy</button>`);
  await setEnabled(true);
  await expect(page.locator("#unchanged")).toHaveText("保存");
  await page.evaluate(() => {
    document.querySelector("#changed").firstChild.data = "Server changed this label";
    document.querySelector("#recognised").firstChild.data = "Delete";
    document.querySelector("#search").setAttribute("placeholder", "Search new records");
    document.querySelector("#icon").removeAttribute("title");
    document.querySelector("#icon").setAttribute("aria-label", "New application label");
    // Translator API, called synchronously to cover a real MutationObserver race.
    globalThis.langfuseZhUI.setEnabled(false);
  });
  await expect(page.locator("#unchanged")).toHaveText("Save");
  await expect(page.locator("#changed")).toHaveText("Server changed this label");
  await expect(page.locator("#recognised")).toHaveText("Delete");
  await expect(page.locator("#search")).toHaveAttribute("placeholder", "Search new records");
  assert.equal(await page.locator("#icon").getAttribute("title"), null);
  await expect(page.locator("#icon")).toHaveAttribute("aria-label", "New application label");
  await page.locator("#unchanged").evaluate((node) => { node.firstChild.data = "Cancel"; });
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
  await expect(page.locator("#unchanged")).toHaveText("Cancel");
});

test("restore after translation returns exact original whitespace and attributes", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, '<nav><button id="save">  Save\n</button><button id="copy" title="Copy" aria-label="Copy">Copy</button><input id="search" placeholder="Search..."></nav>');
  const original = await page.locator("nav").evaluate((node) => node.outerHTML);
  await setEnabled(true);
  await expect(page.locator("#save")).toHaveText("保存");
  await setEnabled(false);
  assert.equal(await page.locator("nav").evaluate((node) => node.outerHTML), original);
});

test("repeated activation and sustained DOM churn settle without a mutation loop", { timeout: 30000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, '<nav><button id="live">Save</button><span id="ephemeral"></span></nav><input id="search" placeholder="Search...">');
  await setEnabled(true);
  await expect(page.locator("#live")).toHaveText("保存");
  for (let index = 0; index < 6; index++) await setEnabled(true);
  const result = await page.evaluate(async () => {
    let mutations = 0;
    const probe = new MutationObserver((records) => { mutations += records.length; });
    probe.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    const start = performance.now();
    let updates = 0;
    while (performance.now() - start < 5000) {
      document.querySelector("#live").firstChild.data = updates % 2 ? "Save" : "Cancel";
      document.querySelector("#search").setAttribute("placeholder", updates % 2 ? "Search..." : "Search traces...");
      const child = document.createElement("button");
      child.textContent = "Refresh";
      document.querySelector("#ephemeral").replaceChildren(child);
      updates++;
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    document.querySelector("#live").firstChild.data = "Delete";
    await new Promise((resolve) => setTimeout(resolve, 150));
    const settled = mutations;
    await new Promise((resolve) => setTimeout(resolve, 150));
    probe.disconnect();
    return { updates, mutations, afterIdle: mutations - settled, duration: performance.now() - start };
  });
  t.diagnostic(`DOM churn: ${JSON.stringify(result)}`);
  assert.ok(result.updates >= 100, "Timers must continue to run during translation");
  assert.ok(result.duration < 15000, "The browser must remain responsive");
  assert.ok(result.mutations < result.updates * 30 + 100, "Translation must not amplify updates indefinitely");
  assert.equal(result.afterIdle, 0, "Translation must become idle once the application stops updating");
  await expect(page.locator("#live")).toHaveText("删除");
  for (let index = 0; index < 4; index++) {
    await setEnabled(false);
    await expect(page.locator("#live")).toHaveText("Delete");
    await setEnabled(true);
    await expect(page.locator("#live")).toHaveText("删除");
  }
});

for (const unrelated of [
  { url: "https://example.test/dashboard", title: "Customer Portal" },
  { url: "https://cloud.langfuse.com.evil.test/dashboard", title: "Customer Portal" },
  { url: "https://example.test/dashboard?next=https://cloud.langfuse.com", title: "Customer Portal" },
]) {
  test(`non-Langfuse page stays unchanged: ${unrelated.url}`, { timeout: 15000 }, async (t) => {
    const { page, setEnabled } = await fixture(t, '<nav><a href="/traces">Traces</a><button>Settings</button></nav><label>Email</label><input placeholder="Search..."><h1>Overview</h1>', unrelated);
    const original = await page.locator("body").evaluate((node) => node.innerHTML);
    const recognized = await setEnabled(true);
    if (!noTranslator) assert.equal(recognized, false);
    assert.equal(await page.locator("body").evaluate((node) => node.innerHTML), original);
    await page.locator("nav").evaluate((node) => { node.insertAdjacentHTML("beforeend", "<button>Save</button>"); });
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
    assert.equal(await page.locator("nav button").last().textContent(), "Save");
    await setEnabled(false);
    assert.equal(await page.locator("input").getAttribute("placeholder"), "Search...");
  });
}

for (const mention of [
  { title: "Langfuse integration guide | Engineering notes", body: "<article>How to connect a tracing SDK.</article>" },
  { title: "Engineering tools directory", body: '<article><a href="https://langfuse.com">Langfuse website</a></article>' },
]) {
  test(`an unrelated article mentioning Langfuse stays unchanged: ${mention.title}`, { timeout: 15000 }, async (t) => {
    const { page, setEnabled } = await fixture(t, `${mention.body}<nav><button>Settings</button><button>Save</button></nav><input placeholder="Search...">`, {
      url: "https://notes.example.test/articles/observability", title: mention.title,
    });
    const original = await page.locator("body").evaluate((node) => node.innerHTML);
    await setEnabled(true);
    assert.equal(await page.locator("body").evaluate((node) => node.innerHTML), original);
  });
}

test("dashboard picker and clone dialog translate lazily while retaining project dashboard names", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <button name="home-dashboard" aria-controls="picker"><span class="truncate" title="default">default</span><span class="ml-1.5"><span class="font-mono">default</span></span></button>
    <button id="clone">Clone</button><div id="overlay"></div>`,
    { url: "https://observability.example.test/project/fixture/dashboards/langfuse-home-dashboard" });
  await setEnabled(true);
  await expect(page.locator('button[name="home-dashboard"] span[title]')).toHaveText("default");
  await expect(page.locator('button[name="home-dashboard"] > span:last-child')).toHaveText("默认");
  await page.evaluate(() => {
    document.querySelector('button[name="home-dashboard"]').onclick = () => {
      document.querySelector("#overlay").innerHTML = `<div id="picker" role="dialog" cmdk-root>
        <input cmdk-input placeholder="Search dashboards...">
        <div cmdk-group-heading>This project</div>
        <div cmdk-item role="option" data-value="project-dashboard">Langfuse Home<span class="ml-auto"><span class="font-mono">default</span></span></div>
        <div cmdk-group-heading>Langfuse-maintained</div>
        <div cmdk-item role="option" data-value="langfuse-home-dashboard">Langfuse Home</div>
        <div cmdk-item role="option" data-value="cmtdm68000006ad07dzdb73zw">Langfuse Agent Dashboard</div>
      </div>`;
    };
    document.querySelector("#clone").onclick = () => {
      document.querySelector("#overlay").innerHTML = `<div role="dialog" aria-labelledby="clone-title">
        <h2 id="clone-title">Clone dashboard</h2>
        <p class="text-muted-foreground">The dashboard <span class="text-foreground font-bold">“Langfuse Home”</span> is maintained by Langfuse and can’t be edited directly. Clone it to create an editable version in this project.</p>
        <p class="text-muted-foreground">You can rearrange or remove Langfuse-maintained tiles. Editing their content isn’t available yet.</p>
      </div>`;
    };
  });
  await page.locator('button[name="home-dashboard"]').click();
  await expect(page.getByPlaceholder("搜索仪表盘…")).toBeVisible();
  await expect(page.getByRole("option")).toHaveText(["Langfuse Home默认", "Langfuse 首页", "Langfuse Agent 仪表盘"]);
  await expect(page.locator('[cmdk-group-heading]')).toHaveText(["当前项目", "由 Langfuse 维护"]);
  await page.getByRole("button", { name: "克隆" }).click();
  await expect(page.getByRole("dialog", { name: "克隆仪表盘" })).toBeVisible();
  await expect(page.locator("#overlay p").first()).toHaveText(
    "仪表盘 “Langfuse Home” 由 Langfuse 维护，无法直接编辑。克隆后即可在当前项目中编辑副本。");
  await expect(page.locator("#overlay p").last()).toContainText("重新排列或移除");
  await setEnabled(false);
  await expect(page.getByRole("heading", { name: "Clone dashboard" })).toBeVisible();
});

test("session filter options, environment help and auto-refresh translate independently of fact values", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <button id="refresh">Off</button>
    <div class="space-y-2">
      <div class="px-3"><button id="operator" class="h-7 w-full text-xs" role="combobox" aria-controls="operators">contains</button></div>
      <div class="px-3"><input placeholder="Enter value..." value="contains"></div>
    </div>
    <div class="min-h-6"><label class="flex size-6"><button role="checkbox" aria-label="Off"></button></label><button class="group/label" aria-label="Select only Off">Off</button></div>
    <button role="checkbox" aria-label="default">default</button>
    <div class="text-muted-foreground mt-2 px-2 text-xs"><a href="https://langfuse.com/docs/observability/features/environments">See docs</a> </div>
    <div id="overlay"></div>`,
    { url: "https://observability.example.test/project/fixture/sessions" });
  await page.evaluate(() => {
    document.querySelector("a").parentElement.append("on how to add environments to your ", "sessions", ".");
    document.querySelector("#refresh").onclick = () => {
      document.querySelector("#overlay").innerHTML = `<div role="menu">${["Auto-refresh off", "Every 30s", "Every 1m", "Every 5m", "Every 15m"].map(
        text => `<div role="menuitemradio">${text}</div>`).join("")}</div>`;
    };
    document.querySelector("#operator").onclick = () => {
      document.querySelector("#overlay").innerHTML = `<div id="operators" role="listbox">
        <div role="option" data-value="contains">contains</div><div role="option" data-value="does not contain">does not contain</div>
      </div><div id="unrelated" role="listbox"><div role="option">does not contain</div></div>`;
    };
  });
  await setEnabled(true);
  await expect(page.getByRole("checkbox")).toHaveText(["", "default"]);
  await expect(page.getByRole("checkbox", { name: "Off" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Select only Off" })).toHaveText("Off");
  await expect(page.locator(".mt-2")).toHaveText(/查看文档.*了解如何为.*会话添加环境。/);
  await page.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(page.getByRole("menuitemradio")).toHaveText(["关闭自动刷新", "每 30 秒", "每 1 分钟", "每 5 分钟", "每 15 分钟"]);
  await expect(page.locator("#operator")).toHaveText("包含");
  await page.locator("#operator").click();
  await expect(page.locator("#operators [role=option]")).toHaveText(["包含", "不包含"]);
  await expect(page.locator("#unrelated [role=option]")).toHaveText("does not contain");
  await expect(page.locator("#operators [role=option]").last()).toHaveAttribute("data-value", "does not contain");
  await expect(page.getByPlaceholder("输入筛选值…")).toHaveValue("contains");
});

test("alert form translates the metric menu, title hint and live preview", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav aria-label="breadcrumb"><a href="/project/fixture/alerts">Alerts</a></nav>
    <form><div>Alert Configuration</div><h3>Metric Definition</h3>
      <button type="button" role="combobox" aria-label="View" aria-controls="metric">Observations</button>
      <h3>Alert Conditions</h3><span>Trigger when the value is</span>
      <div class="inline-flex h-5.25">WARNING</div>
      <label>Title<input id="monitor-title" maxlength="200" placeholder="Count of Observations is above 0" value="Alert Configuration"></label>
      <h3>Live Preview</h3><p class="text-muted-foreground">Count of Observations every 5 minutes</p>
      <svg><text data-x-axis-label>Dec 2, 3:30:00 PM</text></svg>
    </form><div id="overlay"></div><button id="cancel">Cancel</button>`,
    { url: "https://observability.example.test/project/fixture/alerts/new" });
  await page.evaluate(() => {
    document.querySelector("button").onclick = () => {
      document.querySelector("#overlay").innerHTML = `<div role="listbox" id="metric">
        <div role="option" data-value="observations">Observations</div>
        <div role="option" data-value="scores-numeric">Scores (numeric)</div>
        <div role="option" data-value="scores-categorical">Scores (categorical)</div>
        <div role="option" data-value="scores-boolean">Scores (boolean)</div>
      </div>`;
    };
    document.querySelector("#cancel").onclick = () => {
      document.querySelector("#overlay").innerHTML = `<div role="dialog" aria-labelledby="discard-title">
        <h2 id="discard-title">Discard this alert?</h2>
        <div>Your changes to this alert will be lost.</div><button>Discard</button>
      </div>`;
    };
  });
  await setEnabled(true);
  await expect(page.getByRole("link", { name: "告警" })).toBeVisible();
  await expect(page.locator("h3")).toHaveText(["指标定义", "告警条件", "实时预览"]);
  await expect(page.locator("form > p")).toHaveText("每 5 分钟的观测记录数量");
  await expect(page.locator("[data-x-axis-label]")).toHaveText("12月2日 15:30:00");
  await expect(page.getByPlaceholder("观测记录数量高于 0")).toHaveValue("Alert Configuration");
  await page.getByRole("combobox", { name: "视图" }).click();
  await expect(page.getByRole("option")).toHaveText(["观测记录", "评分（数值）", "评分（分类）", "评分（布尔）"]);
  await expect(page.getByRole("option").last()).toHaveAttribute("data-value", "scores-boolean");
  await page.locator("#cancel").click();
  await expect(page.getByRole("dialog", { name: "放弃当前告警？" })).toContainText("对当前告警的更改将丢失。");
});

test("playground Schema popup, chat role and split window count translate without renaming saved schemas", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <div class="text-muted-foreground text-sm md:flex"><span class="whitespace-nowrap"></span></div>
    <button class="h-6 text-[10px] font-bold">System</button><button>System</button>
    <button id="schema">Schema</button><button>Submit</button><div id="overlay"></div>`,
    { url: "https://observability.example.test/project/fixture/playground" });
  await page.evaluate(() => {
    document.querySelector("span").append("2", " window", "s");
    document.querySelector("#schema").onclick = () => {
      document.querySelector("#overlay").innerHTML = `<div role="dialog">
        <h4>Structured Output</h4><p>Configure JSON schema for structured output.</p><p>No schema provided.</p>
        <div cmdk-root><input cmdk-input placeholder="Search schemas..." value="Structured Output">
          <div cmdk-empty>No schemas found.</div><div cmdk-item>Structured Output</div>
        </div><button>Create new schema</button>
      </div>`;
    };
  });
  await setEnabled(true);
  await expect(page.getByRole("button")).toHaveText(["系统", "跟随系统", "Schema", "提交"]);
  await expect(page.locator("span.whitespace-nowrap")).toHaveText("2 个窗口");
  await page.getByRole("button", { name: "Schema", exact: true }).click();
  await expect(page.getByRole("heading", { name: "结构化输出" })).toBeVisible();
  await expect(page.getByRole("dialog").locator("p")).toHaveText(["为结构化输出配置 JSON Schema。", "尚未选择 Schema。"]);
  await expect(page.getByPlaceholder("搜索 Schema…")).toHaveValue("Structured Output");
  await expect(page.locator("[cmdk-item]")).toHaveText("Structured Output");
  await expect(page.getByRole("button", { name: "新建 Schema" })).toBeVisible();
  await setEnabled(false);
  await expect(page.locator("span.whitespace-nowrap")).toHaveText("2 windows");
});

test("splash and experiment empty states translate without touching embedded media or result rows", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <div class="mx-auto flex max-w-4xl flex-col items-center p-8"><h2>Get Started with Prompt Management</h2>
      <div class="text-muted-foreground text-base">Langfuse Prompt Management helps you centrally manage, version control, and collaboratively iterate on your prompts. Start using prompt management to improve your LLM application's performance and maintainability.</div>
      <div role="alert"><h5>Performance optimized</h5><p>Client-side caching prevents latency or availability issues for your applications</p></div>
      <video title="Datasets"></video>
    </div>`, { url: "https://observability.example.test/project/fixture/prompts" });
  await setEnabled(true);
  await expect(page.locator("h2")).toHaveText("开始管理提示词");
  await expect(page.locator(".text-base")).toContainText("集中管理提示词");
  await expect(page.locator("p")).toHaveText("通过客户端缓存减少应用的延迟和可用性问题");
  await expect(page.locator("video")).toHaveAttribute("title", "Datasets");

  await page.evaluate(() => {
    history.pushState(null, "", "/project/fixture/experiments");
    document.body.innerHTML = `<button>Run experiment</button>
      <div class="text-muted-foreground px-2 py-1 text-xs">No options found</div>
      <div class="text-muted-foreground flex h-full items-center justify-center text-sm">No experiments in view</div>
      <table><thead><tr><th scope="col">Referenced Prompts</th><th scope="col">Experiment Scores</th></tr></thead>
      <tbody><tr><td class="h-24" colspan="2"><div class="pointer-events-none text-center">No results.</div></td></tr>
      <tr><td>No results.</td><td>Run experiment</td></tr></tbody></table>`;
  });
  await expect(page.getByRole("button", { name: "运行实验" })).toBeVisible();
  await expect(page.locator(".px-2")).toHaveText("暂无可选项");
  await expect(page.locator(".h-full")).toHaveText("当前视图暂无实验");
  await expect(page.getByRole("columnheader")).toHaveText(["引用的提示词", "实验评分"]);
  await expect(page.getByRole("cell")).toHaveText(["没有结果。", "No results.", "Run experiment"]);
});

test("connection and model settings translate fixed copy and preserve organization names, patterns and commands", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <h1>Organization connections</h1><button>Organization Connection</button>
    <p class="text-xs">No organization connections</p>
    <p class="text-xs">Organization connections are shared with every project in Observations.</p>
    <p class="text-xs">Project connections are only available in Project  Blue and take precedence over organization connections with the same provider.</p>`,
    { url: "https://observability.example.test/project/fixture/settings/llm-connections" });
  await setEnabled(true);
  await expect(page.locator("h1")).toHaveText("组织级连接");
  await expect(page.locator("p").first()).toHaveText("暂无组织级连接");
  assert.equal(await page.locator("p").nth(1).textContent(), "Observations 中的所有项目共享组织级连接。");
  assert.equal(await page.locator("p").nth(2).textContent(), "项目级连接仅在 Project  Blue 中可用。当提供方相同时，优先使用项目级连接。");

  await page.evaluate(() => {
    history.pushState(null, "", "/project/fixture/settings/models");
    document.body.innerHTML = `<p id="banner"></p><input placeholder="Search models">
      <table><tr><th>Model name</th><th>Match Pattern</th></tr><tr><td>Model name</td><td>(?i)^(babbage-002)$</td></tr></table>`;
    document.querySelector("#banner").append("Organization models apply to all projects in ", "Observations", " when no project model matches.");
  });
  await expect(page.getByPlaceholder("搜索模型")).toBeVisible();
  await expect(page.locator("#banner")).toHaveText("在 Observations 的各个项目中，若没有匹配的项目级模型定义，则使用组织级模型定义。");
  await expect(page.locator("th,td")).toHaveText(["模型名称", "匹配规则", "Model name", "(?i)^(babbage-002)$"]);

  await page.evaluate(() => {
    history.pushState(null, "", "/project/fixture/settings/developer-tools");
    document.body.innerHTML = `<span class="font-bold">MCP Server</span>
      <a href="https://langfuse.com/docs/api-and-data-platform/features/mcp-server">Documentation ↗</a>
      <a href="/project/fixture/settings/api-keys">Manage API keys</a><pre><code>npx skills add langfuse/skills --skill "langfuse"</code></pre>`;
  });
  await expect(page.locator("span.font-bold")).toHaveText("MCP 服务");
  await expect(page.getByRole("link")).toHaveText(["文档 ↗", "管理 API 密钥"]);
  await expect(page.locator("code")).toHaveText('npx skills add langfuse/skills --skill "langfuse"');
});

test("project export and bulk settings translate the design-system empty row without translating records", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <h2>Batch Actions</h2>
    <p>Track the status of bulk operations performed on tables, such as adding observations to datasets, deleting traces, and adding items to annotation queues. Actions are processed asynchronously in the background.</p>
    <table><thead><tr><th scope="col"><span>Action Type</span><button aria-label="Resize Action Type column"></button></th><th scope="col">Created By</th></tr></thead>
      <tbody><tr class="hover:bg-transparent"><td class="text-muted-foreground h-24 border-b p-2 text-center align-middle" colspan="2">No results</td></tr></tbody>
    </table>
    <table><tbody><tr><td>Created By</td><td>No results</td></tr></tbody></table>`,
    { url: "https://observability.example.test/project/fixture/settings/batch-actions" });
  await setEnabled(true);
  await expect(page.getByRole("heading")).toHaveText("批量操作");
  await expect(page.locator("p")).toContainText("操作在后台异步执行");
  await expect(page.locator("th")).toHaveText(["操作类型", "创建人"]);
  await expect(page.getByRole("button", { name: "调整操作类型列宽" })).toBeVisible();
  await expect(page.locator("td")).toHaveText(["没有结果", "Created By", "No results"]);

  await page.evaluate(() => {
    history.pushState(null, "", "/project/fixture/settings/exports");
    document.body.innerHTML = `<h2>Exports</h2><p>Export large datasets in your preferred format via the export buttons across Langfuse. Exports are processed asynchronously and remain available for download until the expiry shown for each export below. You will receive an email notification once your export is ready.</p>
      <table><thead><tr><th scope="col">Expires</th><th scope="col">Format</th></tr></thead></table>`;
  });
  await expect(page.getByRole("heading")).toHaveText("导出记录");
  await expect(page.locator("p")).toContainText("导出在后台异步处理");
  await expect(page.locator("th")).toHaveText(["到期时间", "格式"]);
  await setEnabled(false);
  await expect(page.locator("th")).toHaveText(["Expires", "Format"]);
});

test("settings forms translate portaled options while preserving IDs, endpoints and business options", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav aria-label="breadcrumb"><a href="/project/fixture/settings">Settings</a></nav>
    <h2>Blob Storage Integration</h2>
    <a href="https://langfuse.com/docs/api-and-data-platform/features/export-to-blob-storage">Integration Docs ↗</a>
    <form>
      <label for="cadence">Export Frequency</label><button type="button" id="cadence" role="combobox" aria-controls="frequency">Daily</button>
      <label for="endpoint">Endpoint URL</label><input id="endpoint" value="https://example.com/Daily">
      <label for="unknown">Destination</label><button type="button" id="unknown" role="combobox" aria-controls="destinations">Customer endpoint</button>
      <code>LANGFUSE_BLOB_STORAGE_GCS_ALLOWED_BUCKETS</code>
    </form><div id="overlay"></div>`,
    { url: "https://observability.example.test/project/fixture/settings/integrations/blobstorage" });
  await page.evaluate(() => {
    document.querySelector("#cadence").onclick = () => {
      document.querySelector("#overlay").innerHTML = `<div id="frequency" role="listbox">
        <div role="option" data-value="hourly">Hourly</div><div role="option" data-value="daily">Daily</div>
      </div><div id="destinations" role="listbox"><div role="option">Daily</div></div>`;
    };
  });
  await setEnabled(true);
  await expect(page.getByRole("heading")).toHaveText("对象存储集成");
  await expect(page.getByRole("link")).toHaveText(["设置", "集成文档 ↗"]);
  await page.getByRole("combobox", { name: "导出频率" }).click();
  await expect(page.getByRole("option")).toHaveText(["每小时", "每天", "Daily"]);
  await expect(page.getByRole("option").nth(1)).toHaveAttribute("data-value", "daily");
  await expect(page.getByRole("textbox", { name: "端点 URL" })).toHaveValue("https://example.com/Daily");
  await expect(page.locator("code")).toHaveText("LANGFUSE_BLOB_STORAGE_GCS_ALLOWED_BUCKETS");

  await page.evaluate(() => {
    history.pushState(null, "", "/project/fixture/settings/members");
    document.body.innerHTML = `<table><tbody><tr><td>Admin</td><td>
      <button role="combobox" class="w-30" disabled><span class="truncate" title="Admin">Admin</span></button>
    </td></tr></tbody></table>`;
  });
  await expect(page.locator("td")).toHaveText(["Admin", "管理员"]);
  await expect(page.locator("td span")).toHaveAttribute("title", "管理员");
});

test("score settings translate the complete introduction and keep the annotation link intact", { timeout: 15000 }, async (t) => {
  const docs = "https://langfuse.com/docs/evaluation/evaluation-methods/annotation";
  const { page, setEnabled } = await fixture(t, `
    <div id="score-configs"><p>Score configs define which scores are available for <a href="${docs}" target="_blank">annotation</a> and API/SDK scoring in your project. Data type cannot be changed after creation. You can edit the name, description, range, and categories where supported. Changes affect future scoring wherever the score config is used.</p></div>
    <a href="${docs}">annotation</a>`,
    { url: "https://observability.example.test/project/fixture/settings/scores" });
  await setEnabled(true);
  await expect(page.locator("#score-configs p")).toContainText("更改会影响所有使用此配置的后续评分。");
  await expect(page.getByRole("link")).toHaveText(["人工标注", "annotation"]);
  await expect(page.getByRole("link", { name: "人工标注" })).toHaveAttribute("href", docs);
  await expect(page.getByRole("link", { name: "人工标注" })).toHaveAttribute("target", "_blank");
});

test("model dialogs localize controls and results while protecting model names, usage keys and regex", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <div role="dialog" aria-labelledby="match-title">
      <h2 id="match-title">Test Model Match</h2>
      <p>Test which model and pricing tier your ingestion data would match against.</p>
      <form><div>Model Name *</div><input placeholder="e.g. gpt-4-turbo" value="Match found">
        <div>Usage Details (optional)</div>
        <button type="button">Add Attribute</button>
        <div role="alert"><h5>Match found</h5></div>
        <span class="font-mono text-base font-bold">Match found</span>
        <code>(?i)^(modelname)$</code>
        <span class="text-base font-bold">Prices</span>
        <span class="group/badge font-mono"><span class="truncate" title="Default">Default</span></span>
        <a href="/project/fixture/settings/models/my-model?pricingTier=priority">View Model Details</a>
      </form>
    </div>`,
    { url: "https://observability.example.test/project/fixture/settings/models" });
  await setEnabled(true);
  await expect(page.getByRole("dialog", { name: "测试模型匹配" })).toBeVisible();
  await expect(page.getByPlaceholder("例如 gpt-4-turbo")).toHaveValue("Match found");
  await expect(page.getByRole("alert")).toHaveText("已找到匹配项");
  await expect(page.locator("span.font-bold")).toHaveText(["Match found", "Prices"]);
  await expect(page.locator("code")).toHaveText("(?i)^(modelname)$");
  await expect(page.locator('[class~="group/badge"] span')).toHaveText("默认");
  await expect(page.locator('[class~="group/badge"] span')).toHaveAttribute("title", "默认");
  await expect(page.getByRole("link", { name: "查看模型详情" })).toHaveAttribute("href", "/project/fixture/settings/models/my-model?pricingTier=priority");

  await page.evaluate(() => {
    history.pushState(null, "", "/project/fixture/settings/llm-connections");
    document.body.innerHTML = `<div role="dialog" aria-labelledby="connection-title"><h2 id="connection-title">New LLM Connection</h2>
      <form><label for="provider">Provider name</label><input id="provider" placeholder="e.g. openai" value="Prices">
      <button type="button">Show advanced settings</button><input placeholder="Custom model name 1" value="API Base URL"></form></div>`;
  });
  await expect(page.getByRole("dialog", { name: "新建模型连接" })).toBeVisible();
  await expect(page.getByPlaceholder("例如 openai")).toHaveValue("Prices");
  await expect(page.getByPlaceholder("自定义模型名称 1")).toHaveValue("API Base URL");
});

test("command menu translates fixed navigation while preserving same-named entities and editor content", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <div cmdk-root><input cmdk-input placeholder="Search pages, projects, dashboards…" value="Home">
      <div cmdk-group><div cmdk-group-heading>Go to</div>
        <div cmdk-item data-value="/project/fixture">Home</div><div cmdk-item data-value="/project/fixture/traces">Tracing</div></div>
      <div cmdk-group><div cmdk-group-heading>Dashboards</div><div cmdk-item data-value="Dashboard > Home">Home</div></div>
    </div>
    <div class="cm-editor"><div class="cm-content" data-language="prompt" translate="no" contenteditable="true" aria-placeholder="Enter a system message here.">
      <div class="cm-line"><span class="cm-placeholder" aria-hidden="true" contenteditable="false">Enter a system message here.</span></div></div></div>
    <div class="cm-editor"><div class="cm-content" data-language="prompt" translate="no" contenteditable="true"><div class="cm-line" id="message">Enter a system message here.</div></div></div>
    <div role="dialog"><p>No variables or message placeholders defined.</p></div>`,
    { url: "https://observability.example.test/project/fixture/playground" });
  await setEnabled(true);
  await expect(page.getByPlaceholder("搜索页面、项目、仪表盘…")).toHaveValue("Home");
  await expect(page.locator("[cmdk-group-heading]")).toHaveText(["前往", "仪表盘"]);
  await expect(page.locator("[cmdk-item]")).toHaveText(["首页", "调用追踪", "Home"]);
  await expect(page.locator("[cmdk-item]").first()).toHaveAttribute("data-value", "/project/fixture");
  await expect(page.locator(".cm-placeholder")).toHaveText("输入系统消息。");
  await expect(page.locator(".cm-content").first()).toHaveAttribute("aria-placeholder", "输入系统消息。");
  await expect(page.locator("#message")).toHaveText("Enter a system message here.");
  await expect(page.locator("p")).toHaveText("尚未定义变量或消息占位符。");
  await setEnabled(false);
  await expect(page.locator(".cm-placeholder")).toHaveText("Enter a system message here.");
  await expect(page.locator(".cm-content").first()).toHaveAttribute("aria-placeholder", "Enter a system message here.");
});

test("missing fixed labels in lazily opened menus translate without touching user data", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav aria-label="breadcrumb"><a href="/project/fixture/traces">Traces</a></nav>
    <button aria-label="Annotation Queue">Annotation Queue</button>
    <div role="dialog"><input placeholder="Search values..." value="Alice"></div>
    <table><thead><tr><th>Summary</th></tr></thead><tbody><tr><td>Summary</td></tr></tbody></table>`,
    { url: "https://observability.example.test/project/fixture/traces" });
  await setEnabled(true);
  await expect(page.locator("button")).toHaveAttribute("aria-label", "人工标注队列");
  await expect(page.locator("button")).toHaveText("人工标注队列");
  await expect(page.locator("input")).toHaveAttribute("placeholder", "搜索选项值…");
  await expect(page.locator("input")).toHaveValue("Alice");
  await expect(page.locator("th")).toHaveText("摘要");
  await expect(page.locator("td")).toHaveText("Summary");
  await setEnabled(false);
  await expect(page.locator("button")).toHaveAttribute("aria-label", "Annotation Queue");
  await expect(page.locator("input")).toHaveAttribute("placeholder", "Search values...");
  await expect(page.locator("th")).toHaveText("Summary");
});

test("shared controls translate their hidden action labels without altering business values", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav aria-label="breadcrumb"><a href="/project/fixture/traces">Traces</a></nav>
    <button title="Copy code" aria-label="Copy code">Copy code</button>
    <button aria-label="Open in new tab">Open in new tab</button>
    <button aria-label="Clear search">Clear search</button>
    <input placeholder="Search session" value="gpt-4">
    <div role="dialog"><button>Retry</button><button>Show more</button><button>Show less</button>
      <button>Annotate session</button><button>Skip to next item</button><button>Send message</button></div>
    <table><thead><tr><th>Generations</th></tr></thead><tbody><tr><td>Show more</td></tr></tbody></table>`,
    { url: "https://observability.example.test/project/fixture/sessions" });
  await setEnabled(true);
  await expect(page.locator("button").nth(0)).toHaveAttribute("aria-label", "复制代码");
  await expect(page.locator("button").nth(1)).toHaveAttribute("aria-label", "在新标签页打开");
  await expect(page.locator("button").nth(2)).toHaveAttribute("aria-label", "清空搜索");
  await expect(page.locator("input")).toHaveAttribute("placeholder", "搜索会话");
  await expect(page.locator("input")).toHaveValue("gpt-4");
  await expect(page.locator("[role=dialog] button")).toHaveText(["重试", "展开更多", "收起", "标注会话", "跳到下一项", "发送消息"]);
  await expect(page.locator("th")).toHaveText("生成记录");
  await expect(page.locator("td")).toHaveText("Show more");
  await setEnabled(false);
  await expect(page.locator("button").nth(0)).toHaveAttribute("aria-label", "Copy code");
  await expect(page.locator("input")).toHaveAttribute("placeholder", "Search session");
});

test("short fixed labels translate in controls while business cells stay English", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav aria-label="breadcrumb"><a href="/project/fixture/traces">Traces</a></nav>
    <div role="dialog"><button>Hide</button><button>Show</button><button>Other</button>
      <button>Use</button><button>Upgrade now</button><button>Ask AI</button>
      <input placeholder="Select an option" value="Other">
      <label>Distribution</label><button aria-label="Not available">Not available</button></div>
    <table><thead><tr><th>Unit</th></tr></thead><tbody><tr><td>Other</td><td>Show</td></tr></tbody></table>`,
    { url: "https://observability.example.test/project/fixture/dashboards" });
  await setEnabled(true);
  await expect(page.locator("[role=dialog] button")).toHaveText(["隐藏", "显示", "其他", "使用", "立即升级", "询问 AI", "不可用"]);
  await expect(page.locator("input")).toHaveAttribute("placeholder", "选择选项");
  await expect(page.locator("input")).toHaveValue("Other");
  await expect(page.locator("label")).toHaveText("分布");
  await expect(page.locator("[role=dialog] button").last()).toHaveAttribute("aria-label", "不可用");
  await expect(page.locator("th")).toHaveText("单位");
  await expect(page.locator("td")).toHaveText(["Other", "Show"]);
  await setEnabled(false);
  await expect(page.locator("[role=dialog] button").first()).toHaveText("Hide");
  await expect(page.locator("input")).toHaveAttribute("placeholder", "Select an option");
});

test("experiment and usage screenshots localize fixed labels but preserve names and data", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav aria-label="breadcrumb"><a href="/project/fixture/experiments">Experiments</a></nav>
    <main>
      <input placeholder="Search experiments..." value="verification-smoke">
      <div role="tablist"><div role="tab">Baseline</div><div role="tab">Compare</div></div>
      <div class="cm-editor"><div class="cm-content" data-language="json" translate="no">{"app_id":"41260917"}</div></div>
      <div role="menu"><div role="menuitemcheckbox">Show only active</div></div>
      <p>No active filters.</p>
      <div cmdk-root><div cmdk-item data-value="scores">Scores</div><div cmdk-item data-value="base">Base Metrics</div>
        <div cmdk-item data-value="cost">Cost ($)</div><div cmdk-item data-value="latency">Latency (ms)</div></div>
      <table><thead><tr><th>Item Count</th><th>Error Count</th></tr></thead><tbody><tr><td>submission_accepted</td><td>verification_json_delivered</td></tr></tbody></table>
    </main>`,
    { url: "https://observability.example.test/project/fixture/experiments" });
  await setEnabled(true);
  await expect(page.locator("input")).toHaveAttribute("placeholder", "搜索实验…");
  await expect(page.locator("input")).toHaveValue("verification-smoke");
  await expect(page.locator('[role="tab"]')).toHaveText(["基线", "比较"]);
  await expect(page.locator('[role="menuitemcheckbox"]')).toHaveText("仅显示启用项");
  await expect(page.locator("p")).toHaveText("暂无生效的筛选条件");
  await expect(page.locator("[cmdk-item]")).toHaveText(["评分", "基础指标", "费用（美元）", "耗时（毫秒）"]);
  await expect(page.locator("th")).toHaveText(["条目数", "错误数"]);
  await expect(page.locator("td")).toHaveText(["submission_accepted", "verification_json_delivered"]);
  await expect(page.locator(".cm-content")).toHaveText('{"app_id":"41260917"}');
  await setEnabled(false);
  await expect(page.locator('[role="tab"]').first()).toHaveText("Baseline");
});

test("usage settings localize chart controls and keep user data unchanged", { timeout: 15000 }, async (t) => {
  const { page, setEnabled } = await fixture(t, `
    <nav aria-label="breadcrumb"><a href="/organization/fixture/settings/usage">Usage</a></nav>
    <main><h3>Usage breakdown</h3>
      <div role="tablist"><div role="tab">By project</div><div role="tab">By type</div></div>
      <p>Usage is recorded from <span>2026-11-26</span> (UTC).</p>
      <p>43,088 <span>units, daily buckets (UTC)</span></p>
      <table><thead><tr><th>Project</th></tr></thead><tbody><tr><td>zhiqin</td></tr></tbody></table>
    </main>`,
    { url: "https://observability.example.test/organization/fixture/settings/usage" });
  await setEnabled(true);
  await expect(page.locator("h3")).toHaveText("用量明细");
  await expect(page.locator('[role="tab"]')).toHaveText(["按项目", "按类型"]);
  await expect(page.locator("main p").first()).toHaveText(/用量记录起始时间：\s*2026-11-26 \(UTC\)\./);
  await expect(page.locator("main p").nth(1)).toContainText("个单位，按天统计（UTC）");
  await expect(page.locator("td")).toHaveText("zhiqin");
  await setEnabled(false);
  await expect(page.locator("h3")).toHaveText("Usage breakdown");
});
