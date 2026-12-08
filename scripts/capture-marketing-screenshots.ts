import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";
import puppeteer, { type Page } from "puppeteer-core";
import fs from "node:fs/promises";
import path from "node:path";

loadEnvConfig(process.cwd());

const baseUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "http://localhost:3000";
const email = process.env.INITIAL_SUPER_ADMIN_EMAIL;
const password = process.env.INITIAL_SUPER_ADMIN_PASSWORD;
const chrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const output = path.join(process.cwd(), "docs", "generated", "marketing-screenshots");
if (!email || !password) throw new Error("Private administrator credentials are unavailable");

const desktopRoutes = [
  ["01-dashboard", "/dashboard"],
  ["02-all-tasks", "/tasks"],
  ["03-task-board", "/board"],
  ["04-calendar", "/calendar"],
  ["05-create-task", "/tasks/new"],
  ["06-reports", "/reports"],
  ["07-activity-logs", "/activity-logs"],
  ["08-notifications", "/notifications"],
  ["09-profile", "/profile"],
  ["10-administration", "/admin"],
  ["11-company-users", "/admin/users"],
  ["12-departments", "/admin/departments"],
  ["13-roles", "/admin/roles"],
  ["14-sla-policies", "/admin/sla"],
  ["15-audit-logs", "/admin/audit-logs"],
  ["16-configuration", "/admin/configuration"],
  ["17-branding", "/admin/branding"],
  ["18-profile-edit", "/profile?edit=1"],
  ["19-platform-organizations", "/platform/organizations"],
] as const;
const mobileRoutes = [
  ["01-mobile-dashboard", "/dashboard"],
  ["02-mobile-tasks", "/tasks"],
  ["03-mobile-board", "/board"],
  ["04-mobile-calendar", "/calendar"],
  ["05-mobile-create-task", "/tasks/new"],
  ["06-mobile-assistant", "/dashboard"],
] as const;

async function liveTerms() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { names: [] as string[], organizations: [] as string[], taskTitles: [] as string[] };
  const admin = createClient(url, key, { auth: { persistSession: false } });
  const [{ data: people }, { data: organizations }, { data: tasks }] = await Promise.all([
    admin.from("profiles").select("full_name"),
    admin.from("organizations").select("name"),
    admin.from("tasks").select("title").is("deleted_at", null),
  ]);
  return {
    names: (people ?? []).map((item) => item.full_name).filter(Boolean),
    organizations: (organizations ?? []).map((item) => item.name).filter(Boolean),
    taskTitles: (tasks ?? []).map((item) => item.title).filter(Boolean),
  };
}

async function sanitize(page: Page, terms: Awaited<ReturnType<typeof liveTerms>>) {
  await page.evaluate(({ names, organizations, taskTitles }) => {
    const replacements = new Map<string, string>();
    organizations.filter((name) => name.toLowerCase() !== "opsora").forEach((name) => replacements.set(name, "Your Company"));
    names.forEach((name, index) => replacements.set(name, index === 0 ? "Demo Administrator" : `Team Member ${index}`));
    const demoTasks = ["Monthly Compliance Review", "Vendor Invoice Verification", "Facility Safety Inspection", "Project Documentation Update", "Quarterly Operations Checklist", "Customer Service Follow-up"];
    taskTitles.forEach((title, index) => replacements.set(title, demoTasks[index % demoTasks.length]));
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    for (const node of nodes) {
      let value = node.nodeValue ?? "";
      for (const [source, replacement] of replacements) value = value.split(source).join(replacement);
      value = value
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "demo.user@example.com")
        .replace(/\bEMP\d+\b/gi, "USR001")
        .replace(/\b\d{4,6}\b/g, (match) => match.startsWith("20") ? match : "1001");
      node.nodeValue = value;
    }
    document.querySelectorAll<HTMLInputElement>('input[type="password"]').forEach((input) => { input.value = ""; input.setAttribute("value", ""); });
    document.querySelectorAll<HTMLInputElement>('input[type="email"], input[name="identifier"]').forEach((input) => { input.value = ""; input.setAttribute("value", ""); });
    const style = document.createElement("style");
    style.textContent = `
      .account-copy { display:none !important; }
      input[type=password] { color:transparent !important; }
      .voice-assistant { display:none !important; }
      .permission-gate { display:none !important; }
      * { caret-color:transparent !important; }
      html { scroll-behavior:auto !important; }
    `;
    document.head.appendChild(style);
    window.scrollTo(0, 0);
  }, terms);
  await new Promise((resolve) => setTimeout(resolve, 250));
}

async function capture(page: Page, name: string, route: string, terms: Awaited<ReturnType<typeof liveTerms>>) {
  await page.goto(`${baseUrl}${route}`, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForSelector("main", { timeout: 15000 });
  await new Promise((resolve) => setTimeout(resolve, 650));
  await sanitize(page, terms);
  await page.screenshot({ path: path.join(output, `${name}.png`), fullPage: false, type: "png" });
}

async function captureLinkedPage(page: Page, listing: string, selector: string, name: string, terms: Awaited<ReturnType<typeof liveTerms>>) {
  await page.goto(`${baseUrl}${listing}`, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForSelector("main", { timeout: 15000 });
  const href = await page.$eval(selector, (anchor) => anchor.getAttribute("href")).catch(() => null);
  if (href) await capture(page, name, href, terms);
}

async function main() {
  const assistantOnly = process.env.CAPTURE_ASSISTANT_ONLY === "1";
  await fs.mkdir(output, { recursive: true });
  const terms = await liveTerms();
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
    await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForSelector("main", { timeout: 15000 });
    await sanitize(page, terms);
    await page.screenshot({ path: path.join(output, "00-login.png"), fullPage: false, type: "png" });
    await page.type('input[name="identifier"]', email!);
    await page.type('input[name="password"]', password!);
    await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 30000 }), page.click('button[type="submit"]')]);
    await page.waitForSelector(".shell", { timeout: 15000 });
    if (!assistantOnly) {
      for (const [name, route] of desktopRoutes) await capture(page, name, route, terms);
      await captureLinkedPage(page, "/tasks", 'tbody a[href^="/tasks/"]', "20-task-details", terms);
      await captureLinkedPage(page, "/admin/users", 'a[href^="/admin/users/"][href$="/edit"]', "21-user-edit", terms);
      await captureLinkedPage(page, "/admin/departments", 'a[href^="/admin/departments/"][href$="/edit"]', "22-department-edit", terms);
      await captureLinkedPage(page, "/admin/roles", 'a[href^="/admin/roles/"][href$="/edit"]', "23-role-edit", terms);
      await captureLinkedPage(page, "/admin/sla", 'a[href^="/admin/sla/"][href$="/edit"]', "24-sla-edit", terms);
    }

    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
    for (const [name, route] of mobileRoutes.filter(([name]) => !assistantOnly || name === "06-mobile-assistant")) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForSelector("main", { timeout: 15000 });
      await new Promise((resolve) => setTimeout(resolve, 650));
      await sanitize(page, terms);
      if (name === "06-mobile-assistant") {
        await page.evaluate(() => {
          const assistant = document.querySelector<HTMLElement>(".voice-assistant");
          if (assistant) assistant.style.removeProperty("display");
        });
        await page.evaluate(() => document.querySelector<HTMLButtonElement>(".voice-assistant-launcher")?.click());
        await new Promise((resolve) => setTimeout(resolve, 400));
        await page.evaluate(() => document.querySelector<HTMLButtonElement>('button[aria-label="Open full screen"]')?.click());
        await new Promise((resolve) => setTimeout(resolve, 300));
        await sanitize(page, terms);
        await page.evaluate(() => {
          const assistant = document.querySelector<HTMLElement>(".voice-assistant");
          if (assistant) assistant.style.setProperty("display", "block", "important");
          const greeting = document.querySelector<HTMLElement>(".assistant-message.assistant");
          if (greeting) greeting.childNodes[0].textContent = "Hello! Ask me about open tasks, deadlines, progress or the latest work updates. ";
        });
      }
      await page.screenshot({ path: path.join(output, `${name}.png`), fullPage: false, type: "png" });
    }
    const files = (await fs.readdir(output)).filter((file) => file.endsWith(".png"));
    console.log(`Created ${files.length} anonymized marketing screenshots.`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
