"use strict";

(() => {
  if (globalThis.langfuseZhUI) return;
  const dictionary = globalThis.langfuseZhDictionary;
  const projectSettingsCopy = globalThis.langfuseZhProjectSettings;
  const originals = new Map();
  let enabled = false;
  let scheduled = false;
  const pending = new Set();

  // Translate controls, never scan free-form page text for word replacements.
  const searchPlaceholder = '[data-testid="search-bar-surface"] > div[title].pointer-events-none';
  const filterDialog = '[role="dialog"][class~="max-w-[90vw]"]';
  const filterConnectorCell = `${filterDialog} tr > td.p-1.text-sm:first-child`;
  const filterControlCells = `${filterDialog} tr > td:is(:nth-child(2),:nth-child(3))`;
  const filterColumnPicker = '[cmdk-root]:has([cmdk-input][placeholder="Search for column"], [cmdk-input][placeholder="搜索筛选字段"])';
  const calendar = '.rdp-root';
  const pagination = '[class~="@container/pagination"]';
  const homeCard = '[data-placement-id^="home-"]';
  const homeDashboardLink = 'a[href$="/dashboards/langfuse-home-dashboard"]';
  const homeDashboardTrigger = 'button[name="home-dashboard"]';
  const homeDashboardBadge = `${homeDashboardTrigger} > [class~="ml-1.5"],[cmdk-item] > span.ml-auto`;
  const homeDashboardPicker = '[cmdk-root]:has([cmdk-input][placeholder="Search dashboards..."], [cmdk-input][placeholder="搜索仪表盘…"])';
  const maintainedDashboardIds = new Set([
    'langfuse-home-dashboard', 'cmtdm68000006ad07dzdb73zw', 'cmawoi7yd00aqad07f3why08w',
    'cmawk4ywj00jmad072jn7s0ru', 'cmawln8k700xqad07000k1q8b',
  ]);
  const environmentHelp = 'div.text-xs:has(> a[href="https://langfuse.com/docs/observability/features/environments"])';
  const categoricalOption = 'div.min-h-6 > :is(button[class~="group/label"],label.flex.size-6)';
  const filterValueInput = 'input[placeholder="Enter value..."],input[placeholder="输入筛选值…"]';
  const emptyTableMessage = 'td[colspan].h-24 > .pointer-events-none.text-center';
  const emptyTableCell = 'td[colspan].h-24.text-muted-foreground.text-center';
  const splashScreen = '.mx-auto.max-w-4xl.flex-col.items-center.p-8';
  const alertFormRoute = /^\/project\/[^/]+\/alerts\/(?:new|[^/]+\/edit)\/?$/;
  const playgroundRoute = /^\/project\/[^/]+\/playground\/?$/;
  const playgroundPromptEditor = '.cm-editor .cm-content[data-language="prompt"]';
  const playgroundPlaceholder = `${playgroundPromptEditor} .cm-placeholder[aria-hidden="true"][contenteditable="false"]`;
  const playgroundWindowCount = 'div.text-sm.md\\:flex > span.whitespace-nowrap';
  const chatRole = 'button.h-6.font-bold[class~="text-[10px]"]';
  const connectionSettingsRoute = /^\/(?:project|organization)\/[^/]+\/settings\/llm-connections\/?$/;
  const modelSettingsRoute = /^\/(?:project|organization)\/[^/]+\/settings\/models\/?$/;
  const modelDialogs = ['Test Model Match', 'Create Model', 'Edit Model', 'Clone Model'];
  const connectionDialogs = ['New LLM Connection', 'Update LLM Connection'];
  const modelValueLabel = 'span.font-bold.break-all,span.truncate[title],span.text-base.font-bold,button[aria-controls] span.font-bold';
  const modelDefaultBadge = 'span[class~="group/badge"] > span[title="Default"],span[class~="group/badge"] > span[title="默认"]';
  const annotationDocs = 'https://langfuse.com/docs/evaluation/evaluation-methods/annotation';
  const commandMenu = '[cmdk-root]:has([cmdk-input]:is([placeholder="Search pages, projects, dashboards…"],[placeholder="Search pages, projects, dashboards..."],[placeholder="搜索页面、项目、仪表盘…"]))';
  const projectSettingsDetails = /^\/project\/[^/]+\/settings\/(?:scores|members|integrations(?:\/(?:posthog|mixpanel|blobstorage|external-media-storage|slack|web-callouts))?|exports|batch-actions|audit-logs|notifications)\/?$/;
  const projectMembersRoute = /^\/project\/[^/]+\/settings\/members\/?$/;
  const settingsSelectLabels = [
    'Data type', 'Organization Role', 'Project Role', 'Mixpanel Region', 'Storage Provider',
    'Authentication', 'Export Source', 'Export Frequency', 'File Type', 'Export Mode', 'Action Type', 'Region',
  ];
  const memberRoleLabel = 'button[role="combobox"] span.truncate[title]';
  const memberRoleCell = 'td:has(button[role="combobox"].w-30 span.truncate[title])';
  const rolePermissionPanel = '[role="dialog"]:has(h2 .tabular-nums)';
  const timeAxis = ':is([data-placement-id="home-traces-obs-time-series"],[data-placement-id="home-model-usage"],[data-placement-id="home-chart-scores"],[data-placement-id="home-generation-latency"]) [data-x-axis-label]';
  const chartStatus = '[role="tooltip"].ph-no-capture [role="status"]';
  const controls = [
    'button', 'label', 'th', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    '[role="columnheader"]', '[role="tab"]', '[role="tablist"]', '[role="checkbox"]', '[role="slider"]',
    '[role="menu"][aria-label]', '[role="menuitem"]', '[role="menuitemradio"]', '[role="menuitemcheckbox"]',
    '[data-slot="dropdown-menu-label"]', 'svg[role="img"][aria-label$=" per bucket"]',
    '[data-sidebar="group-label"]', '#app-sidebar nav [role="group"][aria-labelledby] > div[id]',
    '[class~="group/controls"][data-expanded] .h-10 > div > span.font-bold',
    '[data-testid="search-bar"] > span[id$="-collection-help"]', searchPlaceholder,
    `${homeCard} p[title]`, '[role="tabpanel"][id$="-content-home-cards"] button [title]',
    '[role="separator"][aria-label^="Resize "]',
    '[role="combobox"][aria-label]',
    `${homeDashboardTrigger} > span[title]`,
  ].join(',');
  const protectedContent = `script,style,code,pre,select,[contenteditable]:not([contenteditable="false"]),[translate="no"],[data-no-translate],td:not(${filterConnectorCell},${filterControlCells},${emptyTableCell},:has(${homeDashboardLink}),:has(> .pointer-events-none.text-center):is([colspan].h-24)),[role="cell"],[role="gridcell"],.ph-no-capture:is([role="tab"],[role="menuitem"],[role="menuitemcheckbox"]),.ph-no-capture[class~="group/tab"],.cm-editor,.monaco-editor,.prose,.markdown,.react-json-view,.json-view,.whitespace-pre-wrap`;
  const protectedMemberContent = protectedContent.replace('td:not(', `td:not(${memberRoleCell},`);
  const excluded = protectedContent + ',textarea,input';
  const headings = new Set([
    "Sign in to your account", "Create an account", "Reset password", "Organizations", "Projects",
    "Traces", "Observations", "Sessions", "Users", "Scores", "Prompts", "Datasets", "Experiments",
    "Evaluators", "Evaluation", "Dashboards", "Overview", "Settings", "General", "Members",
    "API Keys", "LLM Connections", "Models", "Integrations", "Profile", "Danger Zone", "Home", "Langfuse Home", "Tracing",
    "Topics", "Alerts", "Playground", "Human annotation", "Annotation Queues", "Rules", "Evaluator Library",
    "Widgets", "Scores Configs", "Create dashboard", "Create widget", "Create evaluator", "Create skill",
    "Create Evaluation Rule", "New alert", "Create Alert", "New snapshot", "New live map",
    "Connections & Models", "Budgets", "Gateway keys", "AI Gateway isn’t set up yet", "AI Gateway isn’t deployed",
    "Automations", "Select an automation", "See what your traces are about", "Catch issues before they impact your users",
    "Choose where alerts should go", "Decide what to monitor", "Get Started with Skills", "Manage Skills", "Track skill usage",
    "Version and iterate", "Use via CLI or SDK", "Get Started with Prompt Management", "Decoupled from code",
    "Edit in UI or programmatically", "Performance optimized", "Compare metrics", "No LLM connection configured",
    "Turn traces into quality signals", "Recommended starting points", "Get Started with Annotation Queues",
    "Manage scoring workflows", "Collaborate with annotators", "Track annotation metrics", "Baseline evaluation efforts",
    "Get Started with Datasets & Experiments", "Continuous improvement", "Pre-deployment testing", "Structured testing", "Custom workflows",
    "Add widget", "Edit Dashboard", "Widget Configuration", "Data Selection", "Visualization", "Row Dimensions", "Default Sort Configuration",
  ]);
  const projectRoutes = /^\/project\/[^/]+(?:\/(?:traces(?:\/setup)?|observations(?:\/new)?|sessions|users|topics|skills(?:\/new)?|scores(?:\/analytics)?|prompts(?:\/(?:new|metrics))?|datasets|experiments(?:\/results)?|evals(?:\/(?:configs|legacy|templates|v2)(?:\/new)?|\/(?:new|rules|remap|default-model|v2\/rules))?|evaluators|dashboards(?:\/new)?|widgets(?:\/new)?|metrics|alerts(?:\/new)?|annotation-queues|playground|automations|models|setup))?\/?$/;
  const settingsRoutes = /^(?:\/(?:organization|project)\/[^/]+\/settings(?:\/(?:general|members|api-keys|developer-tools|llm-connections|models|protected-prompt-labels|scores|integrations(?:\/(?:blobstorage|external-media-storage|mixpanel|posthog|slack|web-callouts))?|exports|batch-actions|audit-logs|notifications|billing|usage|sso|feature-previews))?|\/account\/settings)\/?$/;
  const gatewayRoutes = /^\/organization\/[^/]+\/ai-gateway(?:\/(?:index|models|providers|budgets|api-keys))?\/?$/;
  const topLevelRoutes = /^(?:\/|\/(?:setup|auth\/[^/]+|background-migrations|v4-migration|organization\/[^/]+\/setup)\/?)$/;
  const namedEntity = /^\/project\/[^/]+\/(?:prompts|datasets|traces|observations|sessions|experiments|skills|alerts|annotation-queues|users|dashboards|widgets|evals)\//;
  const homeDashboard = /^\/project\/[^/]+(?:\/dashboards\/langfuse-home-dashboard)?\/?$/;
  const dashboardDetail = /^\/project\/[^/]+\/dashboards\/[^/]+\/?$/;
  const chartPicker = '[role="tabpanel"][id$="-content-home-cards"]';
  const alertHeadings = new Set(['Alert Configuration', 'Metric Definition', 'Alert Conditions', 'Notifications', 'Live Preview']);
  const alertCopy = new Set([
    'Receive notifications when a metric crosses a threshold. (eg. “sudden cost increase”, “accuracy has dropped”)',
    'Trigger when the value is', 'Threshold', 'Over the past', 'observations', 'scores', 'milliseconds',
    'Send Alerts to Slack, Webhooks, and GitHub Actions.',
    'Set up Slack, Webhook, and Github Action Automations to Receive Alerts',
  ]);
  const playgroundCopy = new Set([
    'To use the playground, you need to configure a model first. Go to LLM Connection Settings to add an LLM API key and configure your models.',
    'Model', 'Output', 'Structured Output', 'Configure JSON schema for structured output.', 'No schema provided.',
    'No schemas found.', 'No schemas found', 'Tools', 'Configure tools for your model to use.', 'No tools attached.',
    'No tools found.', 'Variables & Message Placeholders', 'Configure variables and message placeholders for your prompts.',
    'No variables or message placeholders defined.', 'No variables defined.', 'No message placeholders defined.', 'Message Placeholders',
  ]);
  const dateOptionLabels = new Set([
    'Past 5 min', 'Past 30 min', 'Past 1 hour', 'Past 3 hours', 'Past 6 hours', 'Past 1 day', 'Past 3 days',
    'Past 7 days', 'Past 14 days', 'Past 30 days', 'Past 90 days', 'Past 1 year', 'All time', 'Custom', 'Select from calendar',
  ]);
  const dateMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const weekDays = { Sunday: '日', Monday: '一', Tuesday: '二', Wednesday: '三', Thursday: '四', Friday: '五', Saturday: '六' };
  const dashboardLabels = new Set([
    'Traces', 'Model costs', 'Scores', 'Observations by time', 'Traces by time', 'Model Usage', 'User consumption',
    'Scores Analytics', 'Model latencies', 'Generation latency percentiles', 'Observation latency percentiles',
    'Trace latency percentiles', 'Root observation latency percentiles', 'Total traces tracked', 'Total scores tracked',
    'Observations tracked', 'Traces tracked', 'Total cost', 'Total traces', 'Cost', 'Units', 'No data available', 'No data',
  ]);
  const filterColumnIds = new Set([
    'environment', 'tracename', 'observationname', 'scorename', 'tags', 'user', 'session', 'metadata', 'release', 'version',
    'name', 'type', 'level', 'id', 'userid', 'sessionid', 'traceid', 'observationid', 'model', 'providedmodelname', 'promptname',
    'latency', 'duration', 'starttime', 'endtime', 'timestamp', 'status', 'statusmessage', 'totalcost', 'totaltokens', 'toolcalls',
    'tooldefinitions', 'source', 'datatype', 'value', 'createdat', 'updatedat', 'isrootobservation', 'experimentid', 'experimentname',
  ]);
  const presetLabels = new Set(['Quality', 'Slow', 'Cost']);
  // These links carry fixed product labels inside a user-named prompt or dataset.
  const detailTabs = [
    [/^\/project\/[^/]+\/prompts\/[^/]+\/?$/, ["Versions"]],
    [/^\/project\/[^/]+\/prompts\/[^/]+\/metrics\/?$/, ["Metrics"]],
    [/^\/project\/[^/]+\/datasets\/[^/]+\/items\/?$/, ["Items"]],
    [/^\/project\/[^/]+\/datasets\/[^/]+\/items\/[^/]+\/?$/, ["Item"]],
    [/^\/project\/[^/]+\/datasets\/[^/]+\/(?:experiments|items\/[^/]+\/runs)\/?$/, ["Experiments"]],
    [/^\/project\/[^/]+\/datasets\/[^/]+\/compare\/?$/, ["Outputs"]],
    [/^\/project\/[^/]+\/datasets\/[^/]+\/compare\/charts\/?$/, ["Charts"]],
  ];
  const settingsHeadings = new Set([
    "Project Settings", "Organization Settings", "Account Settings", "Host Name", "Project Name", "Organization Name",
    "Debug Information", "Model Definitions", "Model definitions", "Organization models", "Score Configs", "Exports", "Batch Actions",
    "Audit Logs", "Notifications", "Project Notifications", "Personal Notifications", "Email Notifications",
    "Project Members", "Organization Members", "Membership Invites", "Organization LLM Connections", "Display Name",
    "Email", "Password", "Usage", "Billing", "Feature Previews", "AI Features", "Data Retention", "Events",
    "Delete this organization", "Enable AI powered features for your organization",
    "Organization connections", "Project connections",
  ]);
  const settingsMessages = new Set([
    "When connecting to Langfuse, use this hostname / baseurl.", 'Your Project is currently named "',
    "Transfer ownership", "Transfer this project to another organization where you have the ability to create projects.",
    "Delete this project", "Once you delete a project, there is no going back. Deletion time scales with project size and can take multiple days for very large projects.",
  ]);
  const entityMenus = [
    { title: "Dataset", create: "Create new dataset", empty: "No datasets defined" },
    { title: "Annotation queue", create: "Create new queue", empty: "No queues defined" },
  ];
  const gatewayMessages = new Set([
    "Finish the gateway setup on Overview first.",
    "On self-hosted Langfuse, the AI Gateway runs as a separate service. Deploy it next to your Langfuse instance to configure provider connections, models and gateway keys.",
  ]);
  const scoresAnalytics = /^\/project\/[^/]+\/scores\/analytics\/?$/;
  const experimentsRoute = /^\/project\/[^/]+\/experiments(?:\/.*)?\/?$/;
  const usageRoute = /^\/(?:organization|project)\/[^/]+\/settings\/usage\/?$/;
  const experimentCopy = new Set([
    'Scores', 'Base Metrics', 'Cost ($)', 'Latency (ms)', 'Item Count', 'Error Count',
    'No scores selected', 'Loading scores…', 'No active filters.', 'SUMMARY · this page (', ' items)',
    'Show only active', 'Baseline', 'Compare', 'Search experiments...',
  ]);
  const usageCopy = new Set([
    'Usage breakdown', 'By project', 'By type', 'Usage is recorded from',
    'units, daily buckets (UTC)',
  ]);
  const analyticsHeadings = ["Select a Score", "No Scores Available", "Error Loading Scores"];
  const versionLinks = new Set([
    'https://github.com/langfuse/langfuse/releases', 'https://langfuse.com/changelog',
    'https://langfuse.com/roadmap', 'https://langfuse.com/pricing-self-host',
  ]);

  function recognized() {
    const appRoute = topLevelRoutes.test(location.pathname) || /^(?:\/(?:project|organization)(?:\/|$)|\/account\/settings\/?$)/.test(location.pathname);
    const productTitle = /(?:^|\|\s*)Langfuse\s*$/i.test(document.title.trim());
    const productBranding = document.querySelector('link[rel="icon"][href="/icon256.png"]') &&
      document.querySelector('a[href="https://langfuse.com"]');
    return appRoute && (productTitle || Boolean(productBranding));
  }

  function labelTranslation(label) {
    const route = location.pathname;
    if (Object.hasOwn(projectSettingsCopy, label) && (projectSettingsDetails.test(route) ||
      modelSettingsRoute.test(route) || connectionSettingsRoute.test(route) || playgroundRoute.test(route))) {
      return projectSettingsCopy[label];
    }
    return Object.hasOwn(dictionary, label) ? dictionary[label] : null;
  }

  function translate(text, element) {
    const key = text.trim().replace(/\s+/g, " ");
    let translated = labelTranslation(key);
    if (key === 'Owner' && projectMembersRoute.test(location.pathname) &&
      element?.closest(`${memberRoleLabel},[role="option"],${rolePermissionPanel} h2`)) translated = '所有者';
    if (key === 'System' && element?.closest(chatRole)) {
      translated = '系统';
    }
    if (!translated) {
      translated = translateComponentText(key, element, text.trim());
      const date = /^([A-Z][a-z]+) (\d{1,4})(?:, (\d{4}))?(?:,? (\d{1,2}:\d{2}(?::\d{2})? [AP]M))?$/.exec(key);
      if (date && element?.matches('.text-sm.font-bold') && element.closest(calendar) && date[2].length === 4) {
        const month = dateMonths.indexOf(date[1]) + 1;
        if (month) translated = `${date[2]}年${month}月`;
      }
      if (date && date[1].length === 3 && isChartAxis(element)) {
        const month = dateMonths.findIndex((name) => name.startsWith(date[1])) + 1;
        const time = date[4]?.replace(/(\d{1,2})(:\d{2}(?::\d{2})?) ([AP]M)/, (_, hours, rest, period) =>
          `${String(Number(hours) % 12 + (period === 'PM' ? 12 : 0)).padStart(2, '0')}${rest}`);
        if (month) translated = date[2].length === 4 ? `${date[2]}年${month}月` :
          `${date[3] ? `${date[3]}年` : ''}${month}月${date[2]}日${time ? ` ${time}` : ''}`;
      }
      if (/^[A-Z][a-z]{1,8}$/.test(key) && element?.matches('th') && element.closest(calendar)) {
        const weekday = Object.keys(weekDays).find((name) => name.startsWith(key));
        if (weekday) translated = key === weekday ? `星期${weekDays[weekday]}` : weekDays[weekday];
      }
      const widgetTab = /^(Home cards|Your widgets) \((\d+)\)$/.exec(key);
      if (widgetTab && dashboardDetail.test(location.pathname) && element?.closest('[role="tab"]')) {
        translated = `${dictionary[widgetTab[1]]}（${widgetTab[2]}）`;
      }
      const column = /^(?:Resize (.+) column|Sort by (.+))$/.exec(key);
      if (column && element?.closest('th,[role="columnheader"]')) {
        const header = column[1] || column[2];
        const name = labelTranslation(header) ?? header;
        translated = column[1] ? `调整${name}列宽` : `按${name}排序`;
      }
      const example = /^Search\s+—\s+e\.g\.\s+([\s\S]+)$/.exec(text.trim());
      if (example && element?.matches(searchPlaceholder)) translated = `搜索，例如 ${example[1]}`;
      const page = /^(Page|of) (\d+|…)$/.exec(key);
      if (page && element?.closest(pagination)) translated = page[1] === 'of' ? `共 ${page[2]} 页` : `第 ${page[2]} 页`;
    }
    if (translated === null || translated === key) return null;
    return text.slice(0, text.length - text.trimStart().length) + translated + text.slice(text.trimEnd().length);
  }

  function translateComponentText(key, element, source) {
    if (key === 'default' && isHomeDashboardBadge(element)) return '默认';
    if (element.matches(environmentHelp)) {
      const tables = { sessions: '会话', traces: '调用链', observations: '观测记录', data: '数据' };
      const sentence = /^on how to add environments to your (sessions|traces|observations|data)\.$/.exec(key);
      if (sentence) return `，了解如何为${tables[sentence[1]]}添加环境。`;
      if (key === 'on how to add environments to your') return '，了解如何为';
      if (Object.hasOwn(tables, key)) return `${tables[key]}添加环境`;
      if (key === '.') return '。';
    }
    if (connectionSettingsRoute.test(location.pathname) && element.matches('p.text-xs')) {
      const organization = /^Organization connections are shared with every project in (.+)\.$/s.exec(source);
      if (organization) return `${organization[1]} 中的所有项目共享组织级连接。`;
      const project = /^Project connections are only available in (.+) and take precedence over organization connections with the same provider\.$/s.exec(source);
      if (project) return `项目级连接仅在 ${project[1]} 中可用。当提供方相同时，优先使用项目级连接。`;
    }
    if (alertFormRoute.test(location.pathname) && element.matches('form input[maxlength="200"],form h3 + p')) {
      const metric = /^(\w+) of (Observations|Scores \((?:numeric|categorical|boolean)\))(?: ([A-Za-z ]+?))? (?:every (.+)|is (above(?: or equal to)?|below(?: or equal to)?|equal to|not equal to) (-?[\d.eE+-]+))$/.exec(key);
      if (metric && (Object.hasOwn(dictionary, metric[1]) || /^p\d+$/.test(metric[1]))) {
        const measure = metric[3] ? `${dictionary[metric[3]] || metric[3]}的` : '';
        const subject = `${dictionary[metric[2]]}${measure ? '的' + measure : ''}${dictionary[metric[1]] || metric[1]}`;
        if (metric[4] && Object.hasOwn(dictionary, metric[4])) return `每 ${dictionary[metric[4]]}的${subject}`;
        if (metric[5]) return `${subject}${dictionary[metric[5]]} ${metric[6]}`;
      }
    }
    if (playgroundRoute.test(location.pathname) && element.matches(playgroundWindowCount)) {
      const windows = /^(\d+) windows?$/.exec(key);
      if (windows) return `${windows[1]} 个窗口`;
      if (key === 'window') return '个窗口';
      if (key === 's') return '';
    }
    if ((modelSettingsRoute.test(location.pathname) || connectionSettingsRoute.test(location.pathname) ||
      playgroundRoute.test(location.pathname)) && element.matches('input[placeholder]') && isModelSettingsDialog(element)) {
      const example = /^e\.g\.,? (.+)$/.exec(source);
      if (example) return `例如 ${example[1]}`;
      const model = /^Custom model name (\d+)$/.exec(key);
      if (model) return `自定义模型名称 ${model[1]}`;
    }
    if (element.closest(commandMenu + ' [cmdk-item]')) {
      const settings = /^(Project|Organization|Account) Settings > (.+)$/.exec(key);
      if (settings && dictionary[settings[2]]) return `${dictionary[settings[1] + ' Settings']} › ${dictionary[settings[2]]}`;
    }
    return null;
  }

  function isChartAxis(element) {
    return element?.matches(timeAxis) || (alertFormRoute.test(location.pathname) && element?.matches('form [data-x-axis-label]'));
  }

  function isHomeDashboardBadge(element) {
    return element.closest(homeDashboardBadge) && element.closest(homeDashboardTrigger + ',' + homeDashboardPicker);
  }

  function dialogHasTitle(element, title) {
    const headingId = element.closest('[role="dialog"][aria-labelledby]')?.getAttribute('aria-labelledby');
    const heading = headingId && document.getElementById(headingId)?.textContent.trim();
    return heading === title || heading === labelTranslation(title);
  }

  function isModelSettingsDialog(element) {
    if (!element.closest('[role="dialog"]')) return false;
    if (modelSettingsRoute.test(location.pathname)) return modelDialogs.some(title => dialogHasTitle(element, title));
    return (connectionSettingsRoute.test(location.pathname) || playgroundRoute.test(location.pathname)) &&
      connectionDialogs.some(title => dialogHasTitle(element, title));
  }

  function isPlaygroundEditorHint(element) {
    if (!playgroundRoute.test(location.pathname) || !element) return false;
    const editor = element.closest(playgroundPromptEditor);
    return Boolean(editor && !element.closest('[data-no-translate]') &&
      !editor.parentElement.closest('[translate="no"]'));
  }

  function isProtected(element, selector) {
    // CodeMirror marks the entire editor translate=no. Only its standalone hint may change.
    if (element?.matches(playgroundPlaceholder) && isPlaygroundEditorHint(element)) return false;
    if (projectMembersRoute.test(location.pathname) && element?.matches(memberRoleLabel)) {
      selector = selector === excluded ? protectedMemberContent + ',textarea,input' : protectedMemberContent;
    }
    if (!element || element.closest(selector)) return true;
    const monospace = element.closest('.font-mono');
    // Placeholders on controls are labels. Their values remain excluded.
    if (!monospace || (monospace === element && element.matches('input,textarea')) || isHomeDashboardBadge(element) ||
      (projectMembersRoute.test(location.pathname) && element.closest(`${rolePermissionPanel} h2`)) ||
      (element.matches(modelDefaultBadge) && isModelSettingsDialog(element))) return false;
    // The 4.86 search hint is monospace and sits outside the editable query.
    return monospace !== element || !element.matches(searchPlaceholder) || Boolean(element.parentElement?.closest('.font-mono'));
  }

  function isSettingsSelect(trigger) {
    if (isModelSettingsDialog(trigger)) return true;
    if (!projectSettingsDetails.test(location.pathname)) return false;
    if (projectMembersRoute.test(location.pathname) && trigger.querySelector('span.truncate[title]')) return true;
    const titles = [trigger.getAttribute('aria-label'), ...Array.from(trigger.labels || [], label => label.textContent.trim())];
    return settingsSelectLabels.some(key => titles.includes(key) || titles.includes(projectSettingsCopy[key]));
  }

  function isSharedComponentLabel(element, label) {
    if (isChartAxis(element) || element.closest(calendar) || element.closest(pagination)) return true;
    if (dateOptionLabels.has(label) && element.matches('[role="dialog"] > .p-1 > .cursor-pointer > span:nth-child(2)')) return true;
    if ((label === 'Start time' || label === 'End time') && element.matches('[role="dialog"] p.px-1.text-sm.font-bold')) return true;
    if ((label === 'Where' || label === 'And') && element.closest(`${filterConnectorCell},${filterDialog} span.w-11.shrink-0.text-sm`)) return true;
    const command = element.closest('[cmdk-item],[cmdk-empty]');
    if (command?.closest(filterColumnPicker)) {
      return command.matches('[cmdk-empty]') || filterColumnIds.has((command.getAttribute('data-value') || '').toLowerCase());
    }
    const listbox = element.closest('[role="listbox"][id]');
    if (listbox && element.closest('[role="option"]')) {
      const trigger = document.querySelector(`button[aria-controls="${CSS.escape(listbox.id)}"]`);
      return Boolean(trigger && (trigger.matches('[class~="min-w-[60px]"]') ||
        (trigger.matches('.h-7.w-full.text-xs') && trigger.closest('.space-y-2')?.querySelector(filterValueInput)) ||
        (alertFormRoute.test(location.pathname) && trigger.closest('form')) ||
        isSettingsSelect(trigger)));
    }
    return presetLabels.has(label) && element.matches('[role="dialog"].w-72 > .text-xs.font-bold');
  }

  function isCommandMenuLabel(element) {
    if (element.closest('[cmdk-group-heading],[cmdk-empty]')) return true;
    const item = element.closest('[cmdk-item]');
    if (!item) return false;
    const value = item.getAttribute('data-value') || '';
    const route = value.replace(/^recent:/, '');
    if (route.startsWith('/') && (projectRoutes.test(route) || settingsRoutes.test(route) || gatewayRoutes.test(route))) return true;
    const groupTitle = item.closest('[cmdk-group]')?.querySelector('[cmdk-group-heading]')?.textContent.trim();
    if (groupTitle === 'Go to' || groupTitle === dictionary['Go to']) {
      return ['Find trace by ID', 'Find observation by ID', 'New dashboard', 'New prompt', 'New evaluator', 'New alert', 'Ask Assistant'].includes(value);
    }
    return ['Project settings', 'Organization settings', 'Account settings'].some(title =>
      (groupTitle === title || groupTitle === dictionary[title]) && /^(?:Project|Organization|Account) Settings > /.test(value));
  }

  function isAnalyticsMessage(element) {
    if (!scoresAnalytics.test(location.pathname) || !element.closest('p')) return false;
    const heading = element.closest('div:has(> h3)')?.querySelector(':scope > h3')?.textContent.trim();
    return analyticsHeadings.some(key => key === heading || dictionary[key] === heading);
  }

  function allowed(element, text) {
    if (isProtected(element, excluded)) return false;
    const label = text.trim().replace(/\s+/g, " ");
    const inProjectSettings = projectSettingsDetails.test(location.pathname);
    if (element.closest(commandMenu) && !element.matches('input')) return isCommandMenuLabel(element);
    const facetValue = element.closest(categoricalOption);
    if (facetValue) return facetValue.matches('[aria-label="Select all values"],[aria-label="选择所有值"]') &&
      (label === 'All' || label === 'Select all values');
    const dashboardTrigger = element.closest(homeDashboardTrigger);
    if (dashboardTrigger) {
      return (label === 'default' && Boolean(isHomeDashboardBadge(element))) ||
        Boolean(dashboardTrigger.querySelector('img[alt="Langfuse"][src$="/icon.svg"]'));
    }
    if (element.closest(homeDashboardPicker)) {
      const item = element.closest('[cmdk-item]');
      if (item) return (label === 'default' && Boolean(isHomeDashboardBadge(element))) ||
        maintainedDashboardIds.has(item.getAttribute('data-value'));
      return Boolean(element.closest('[cmdk-group-heading],[cmdk-empty]'));
    }
    if (element.matches(environmentHelp)) return true;
    if (element.matches(emptyTableMessage)) return label === 'No results.';
    if (element.closest(emptyTableCell)) return label === 'No results' ||
      (inProjectSettings && label === 'No callout endpoint configured.');
    if (element.matches('.text-muted-foreground.px-2.py-1.text-xs') && label === 'No options found') return true;
    if (homeDashboard.test(location.pathname) || dashboardDetail.test(location.pathname) ||
      /^\/project\/[^/]+\/dashboards\/?$/.test(location.pathname)) {
      if (dialogHasTitle(element, 'Clone dashboard')) {
        if (element.matches('h2,p.text-muted-foreground') ||
          ['This project already has a dashboard named', 'Opening it won’t apply your current change.'].includes(label)) return true;
      }
    }
    if (element.closest(splashScreen) && projectRoutes.test(location.pathname) && !element.closest('a[href]')) return true;
    if (alertFormRoute.test(location.pathname)) {
      if (element.closest('form')) {
        if (alertHeadings.has(label) && element.matches('h1,h2,h3,div')) return true;
        if (alertCopy.has(label) || element.matches('h3 + p.text-muted-foreground,div.inline-flex.h-5\\.25')) return true;
      }
      if ((label === 'Discard this alert?' || label === 'Your changes to this alert will be lost.') &&
        dialogHasTitle(element, 'Discard this alert?')) return true;
    }
    if (playgroundRoute.test(location.pathname)) {
      if (element.matches(playgroundPlaceholder)) return true;
      if (playgroundCopy.has(label) && !element.closest('[cmdk-item]')) return true;
      if (element.matches(playgroundWindowCount)) return true;
    }
    if (/\/settings\/developer-tools\/?$/.test(location.pathname) &&
      (element.matches('p.text-sm') || (label === 'MCP Server' && element.matches('span.font-bold')))) return true;
    if (connectionSettingsRoute.test(location.pathname) && element.matches('p.text-xs,p.text-sm')) return true;
    if (modelSettingsRoute.test(location.pathname) && (element.matches('p.text-sm') ||
      ['Organization models apply to all projects in', 'when no project model matches.', 'Ask an organization owner or admin to change them.'].includes(label))) return true;
    if (/^\/project\/[^/]+\/(?:evals|evaluators)(?:\/|$)/.test(location.pathname) && element.matches('.max-w-5xl .text-muted-foreground.text-base')) return true;
    if (experimentsRoute.test(location.pathname) && experimentCopy.has(label)) {
      return element.matches('button,label,th,h1,h2,h3,h4,h5,h6,[role="columnheader"],[role="tab"],[role="menuitem"],[role="menuitemcheckbox"],[role="checkbox"],[role="combobox"],input[placeholder],div,span,p');
    }
    if (usageRoute.test(location.pathname) && usageCopy.has(label)) {
      return element.matches('button,label,th,h1,h2,h3,h4,h5,h6,[role="columnheader"],[role="tab"],div,span,p');
    }
    if (label === 'No experiments in view' || label === 'No values for these experiments') {
      return /^\/project\/[^/]+\/experiments\/?$/.test(location.pathname) &&
        element.matches('div.h-full.justify-center.text-sm');
    }
    if (isSharedComponentLabel(element, label)) return true;
    if (isModelSettingsDialog(element)) {
      const dialog = element.closest('[role="dialog"]');
      if (dialog.getAttribute('aria-describedby') === element.id && dialogHasTitle(element, 'Edit Model')) return false;
      if (label === 'Default' && element.matches(modelDefaultBadge)) return true;
      if (modelSettingsRoute.test(location.pathname) && element.matches(modelValueLabel)) return false;
      if (dialogHasTitle(element, 'Test Model Match') && element.matches('[role="alert"] p')) {
        return ['No model configuration matches "', '" in this project.', 'Suggestions:'].includes(label);
      }
      if (Object.hasOwn(projectSettingsCopy, label) || ['Test Model Match', 'Model Parameters', 'Metadata', 'Value', 'Key', 'Source', 'API key'].includes(label)) return true;
    }
    if (projectMembersRoute.test(location.pathname) && element.closest(rolePermissionPanel)) return true;
    if (inProjectSettings && Object.hasOwn(projectSettingsCopy, label) &&
      !element.closest('a[href],[cmdk-item],[role="option"],[role="listbox"],span.truncate.text-sm.font-bold[title]')) return true;
    if (inProjectSettings && label === 'Settings' && element.closest('[aria-label="breadcrumb" i] [role="link"][aria-disabled="true"]')) return true;
    const filterCell = element.closest(filterControlCells);
    if (filterCell) {
      const button = element.closest('button');
      return Boolean(button && button === filterCell.querySelector('button'));
    }
    if (element.closest(chartStatus)) return true;
    if (element.closest('[role="tooltip"].ph-no-capture')) return label === 'No data available';
    if (element.closest(homeCard) && dashboardLabels.has(label) && element.closest('h3,p')) return true;
    if (dashboardDetail.test(location.pathname) && element.closest(chartPicker)) return true;
    if (dashboardDetail.test(location.pathname) && element.closest('[role="tabpanel"][id$="-content-project"] button [title]')) return false;
    const anchor = element.closest("a[href]");
    if (anchor) {
      const url = new URL(anchor.href, location.href);
      if (label === 'annotation' && anchor.matches('#score-configs > p > a') && url.href === annotationDocs &&
        /^\/project\/[^/]+\/settings\/scores\/?$/.test(location.pathname)) return true;
      // Match known navigation/action labels on known routes. Entity links are data.
      const isVersionItem = anchor.matches('[role="menuitem"]') && versionLinks.has(url.href);
      if (url.origin !== location.origin) return isVersionItem || ["Learn more", "Learn More", "Documentation", "Documentation ↗", "Book a call"].includes(label) ||
        (url.hostname === 'langfuse.com' && (['How evaluators work.', 'Self-hosting guide', 'See docs'].includes(label) ||
          (inProjectSettings && (['Integration Docs', 'Integration Docs ↗'].includes(label) ||
            (['here', 'View docs'].includes(label) && url.pathname === '/docs/observability/features/web-callouts')))));
      if (anchor.closest('[aria-label="breadcrumb" i]')) {
        if (label === 'Settings' && inProjectSettings) return /^\/project\/[^/]+\/settings\/?$/.test(url.pathname);
        return /^(?:Dashboards|Alerts)$/.test(label) &&
          new RegExp(`^/project/[^/]+/${label.toLowerCase()}/?$`).test(url.pathname);
      }
      if (label === 'Langfuse Home' && anchor.matches(homeDashboardLink) && homeDashboard.test(url.pathname)) return true;
      if (topLevelRoutes.test(url.pathname) || projectRoutes.test(url.pathname) || settingsRoutes.test(url.pathname) || gatewayRoutes.test(url.pathname)) return true;
      if (label === "Projects" && /^\/organization\/[^/]+\/?$/.test(url.pathname)) return true;
      return anchor.matches('a[data-state="active"],a[data-state="inactive"]') &&
        detailTabs.some(([route, labels]) => route.test(url.pathname) && labels.includes(label));
    }
    const control = element.closest(controls);
    if (!control) {
      return (settingsRoutes.test(location.pathname) && (settingsMessages.has(label) ||
        (label === 'Metadata' && Boolean(element.closest('.io-message-header > .ph-no-capture'))))) ||
        (gatewayRoutes.test(location.pathname) && gatewayMessages.has(label)) || isAnalyticsMessage(element);
    }
    if (/^H[1-6]$/.test(control.tagName)) {
      if (scoresAnalytics.test(location.pathname) && analyticsHeadings.includes(label)) return true;
      if (settingsRoutes.test(location.pathname) && settingsHeadings.has(label)) return true;
      if (homeDashboard.test(location.pathname) && label === 'Langfuse Home (Langfuse Maintained)') return true;
      if (dashboardDetail.test(location.pathname) && control.closest('[role="dialog"]') &&
        (label === 'Add widget' || label === 'Edit Dashboard')) return true;
      // Detail-page headings are often user-created names.
      return headings.has(label) && (!namedEntity.test(location.pathname) || projectRoutes.test(location.pathname));
    }
    const menuItem = element.closest('[role="menuitem"],[role="menuitemcheckbox"]');
    if (menuItem) {
      const menuLabel = menuItem.closest('[role="menu"]')?.getAttribute('aria-label');
      const entityMenu = entityMenus.find(({ title }) => title === menuLabel || dictionary[title] === menuLabel);
      if (entityMenu) {
        // The search submenus also contain user-named datasets and queues.
        return (label === entityMenu.create && Boolean(menuItem.querySelector('svg'))) ||
          (label === entityMenu.empty && menuItem.getAttribute('aria-disabled') === 'true');
      }
    }
    // The org/project/account switchers display user-created names.
    if (control.matches('[data-sidebar="menu-button"][aria-haspopup]')) return false;
    // The count pill distinguishes the default trigger from a named saved view.
    if (label === 'My Views' && control.matches('button')) {
      return Boolean(control.querySelector('span.bg-input'));
    }
    return true;
  }

  function remember(target, key, source, translated) {
    let fields = originals.get(target);
    if (!fields) originals.set(target, fields = new Map());
    fields.set(key, { source, translated });
  }

  function visit(root) {
    if (!root.isConnected) return;
    const elements = [];
    if (root.nodeType === Node.ELEMENT_NODE) elements.push(root);
    if (root.querySelectorAll) {
      const settingsControls = projectMembersRoute.test(location.pathname) ? ',' + memberRoleLabel : '';
      const modelControls = modelSettingsRoute.test(location.pathname) ? ',' + modelDefaultBadge : '';
      const editorControls = playgroundRoute.test(location.pathname) ? ',' + playgroundPromptEditor + '[aria-placeholder]' : '';
      elements.push(...root.querySelectorAll(controls + ',a[href],input[placeholder],input[aria-label],textarea[placeholder],textarea[aria-label]' +
        settingsControls + modelControls + editorControls));
    }
    for (const element of elements) {
      if (element.matches(playgroundPromptEditor + '[aria-placeholder]') && isPlaygroundEditorHint(element)) {
        const source = element.getAttribute('aria-placeholder');
        const translated = translate(source, element);
        if (translated !== null) {
          remember(element, 'aria-placeholder', source, translated);
          element.setAttribute('aria-placeholder', translated);
        }
      }
      // Only translate these fixed control labels inside otherwise protected cells.
      if (element.matches('button:is([role="checkbox"][aria-label="Select row"],[aria-label="Open actions menu"])') && element.closest('td,[role="gridcell"]')) {
        const label = element.getAttribute('aria-label');
        remember(element, "aria-label", label, dictionary[label]);
        element.setAttribute("aria-label", dictionary[label]);
      }
      if (isProtected(element, protectedContent)) continue;
      for (const attribute of ["aria-label", "title", "placeholder"]) {
        const source = element.getAttribute(attribute);
        if (!source) continue;
        // Read only labels and placeholders, never input values (including passwords).
        const canTranslate = attribute !== "title" && element.matches('input,textarea')
          ? true
          : allowed(element, source);
        const translated = canTranslate && translate(source, element);
        if (translated) {
          remember(element, attribute, source, translated);
          element.setAttribute(attribute, translated);
        }
      }
    }
    const nodes = [];
    if (root.nodeType === Node.TEXT_NODE) nodes.push(root);
    else {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: node => isProtected(node.parentElement, excluded) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
      });
      while (walker.nextNode()) nodes.push(walker.currentNode);
    }
    for (const node of nodes) {
      if (isProtected(node.parentElement, excluded)) continue;
      const source = node.nodeValue;
      const translated = translate(source, node.parentElement);
      if (translated !== null && allowed(node.parentElement, source)) {
        remember(node, "text", source, translated);
        node.nodeValue = translated;
      }
    }
  }

  function flush() {
    scheduled = false;
    if (!enabled) { pending.clear(); return; }
    for (const root of pending) visit(root);
    pending.clear();
    // Detached React nodes must not accumulate across route changes.
    for (const node of originals.keys()) if (!node.isConnected) originals.delete(node);
  }

  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "childList") for (const node of record.addedNodes) pending.add(node);
      else pending.add(record.target);
    }
    if (pending.size && !scheduled) {
      scheduled = true;
      queueMicrotask(flush);
    }
  });

  globalThis.langfuseZhUI = Object.freeze({
    isRecognized: recognized,
    setEnabled(value) {
      if (value && !recognized()) return false;
      observer.disconnect();
      pending.clear();
      enabled = Boolean(value);
      if (enabled) {
        visit(document.body);
        observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["placeholder", "title", "aria-label", "aria-placeholder"] });
      } else {
        for (const [node, fields] of originals) {
          if (!node.isConnected) continue;
          for (const [key, { source, translated }] of fields) {
            if (key === "text") {
              if (node.nodeValue === translated) node.nodeValue = source;
            } else if (node.getAttribute(key) === translated) node.setAttribute(key, source);
          }
        }
        originals.clear();
      }
      return true;
    },
  });
})();
