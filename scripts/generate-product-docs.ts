import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const outDir = path.join(root, "docs", "generated");
const navy = rgb(0.075, 0.094, 0.20);
const violet = rgb(0.38, 0.18, 0.92);
const blue = rgb(0.18, 0.36, 0.88);
const slate = rgb(0.35, 0.37, 0.45);
const pale = rgb(0.96, 0.95, 0.99);
const green = rgb(0.10, 0.58, 0.42);
const orange = rgb(0.92, 0.48, 0.15);
const W = 595.28;
const H = 841.89;
const M = 48;

type Ctx = { doc: PDFDocument; regular: PDFFont; bold: PDFFont; page: PDFPage; y: number; title: string; pageNo: number };

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= width) line = candidate;
    else { if (line) lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

function footer(ctx: Ctx) {
  ctx.page.drawLine({ start: { x: M, y: 35 }, end: { x: W - M, y: 35 }, color: rgb(.87,.87,.91), thickness: .7 });
  ctx.page.drawText("OPSORA  |  Assign. Execute. Verify. Track.", { x: M, y: 20, size: 7.5, font: ctx.bold, color: slate });
  const pageText = String(ctx.pageNo);
  ctx.page.drawText(pageText, { x: W - M - ctx.regular.widthOfTextAtSize(pageText, 8), y: 20, size: 8, font: ctx.regular, color: slate });
}

function newPage(ctx: Ctx) {
  footer(ctx);
  ctx.page = ctx.doc.addPage([W, H]);
  ctx.pageNo += 1;
  ctx.y = H - 62;
  ctx.page.drawText(ctx.title, { x: M, y: H - 29, size: 8, font: ctx.bold, color: violet });
  ctx.page.drawLine({ start: { x: M, y: H - 38 }, end: { x: W - M, y: H - 38 }, color: rgb(.88,.86,.94), thickness: .8 });
}

function ensure(ctx: Ctx, height: number) { if (ctx.y - height < 52) newPage(ctx); }
function heading(ctx: Ctx, text: string, subtitle?: string) {
  ensure(ctx, subtitle ? 62 : 42);
  ctx.page.drawText(text, { x: M, y: ctx.y, size: 18, font: ctx.bold, color: navy });
  ctx.y -= 24;
  if (subtitle) { paragraph(ctx, subtitle, 9.5, slate); ctx.y -= 4; }
}
function subheading(ctx: Ctx, text: string, color = violet) {
  ensure(ctx, 30); ctx.page.drawText(text, { x: M, y: ctx.y, size: 11.5, font: ctx.bold, color }); ctx.y -= 19;
}
function paragraph(ctx: Ctx, text: string, size = 9.5, color = slate, indent = 0) {
  const lines = wrap(text, ctx.regular, size, W - M * 2 - indent);
  ensure(ctx, lines.length * (size + 4) + 6);
  for (const line of lines) { ctx.page.drawText(line, { x: M + indent, y: ctx.y, size, font: ctx.regular, color }); ctx.y -= size + 4; }
  ctx.y -= 5;
}
function bullet(ctx: Ctx, text: string, color = slate) {
  const lines = wrap(text, ctx.regular, 9.2, W - M * 2 - 22);
  ensure(ctx, lines.length * 13 + 5);
  ctx.page.drawCircle({ x: M + 4, y: ctx.y + 3, size: 2.3, color: violet });
  for (const line of lines) { ctx.page.drawText(line, { x: M + 16, y: ctx.y, size: 9.2, font: ctx.regular, color }); ctx.y -= 13; }
  ctx.y -= 3;
}
function callout(ctx: Ctx, title: string, text: string, color = violet) {
  const lines = wrap(text, ctx.regular, 9.2, W - M * 2 - 32);
  const height = 32 + lines.length * 13;
  ensure(ctx, height + 10);
  ctx.page.drawRectangle({ x: M, y: ctx.y - height + 10, width: W - M * 2, height, color: pale, borderColor: color, borderWidth: 1 });
  ctx.page.drawRectangle({ x: M, y: ctx.y - height + 10, width: 5, height, color });
  ctx.page.drawText(title, { x: M + 16, y: ctx.y - 10, size: 10, font: ctx.bold, color });
  let y = ctx.y - 27;
  for (const line of lines) { ctx.page.drawText(line, { x: M + 16, y, size: 9.2, font: ctx.regular, color: slate }); y -= 13; }
  ctx.y -= height + 6;
}
function table(ctx: Ctx, headers: string[], rows: string[][], widths: number[]) {
  const total = widths.reduce((a,b) => a+b, 0);
  const scale = (W - M * 2) / total;
  const ws = widths.map(v => v * scale);
  const drawRow = (cells: string[], isHeader: boolean, fill: ReturnType<typeof rgb>, rowHeight: number) => {
    ensure(ctx, rowHeight + 2);
    let x = M;
    cells.forEach((cell, i) => {
      ctx.page.drawRectangle({ x, y: ctx.y - rowHeight + 5, width: ws[i], height: rowHeight, color: fill, borderColor: rgb(.84,.83,.88), borderWidth: .6 });
      const font = isHeader ? ctx.bold : ctx.regular;
      const size = isHeader ? 8.5 : 8.2;
      const lines = wrap(cell, font, size, ws[i] - 12).slice(0, 3);
      let ty = ctx.y - 8;
      for (const line of lines) { ctx.page.drawText(line, { x: x + 6, y: ty, size, font, color: isHeader ? rgb(1,1,1) : slate }); ty -= 11; }
      x += ws[i];
    });
    ctx.y -= rowHeight;
  };
  drawRow(headers, true, navy, 34);
  rows.forEach((row, i) => drawRow(row, false, i % 2 ? rgb(.985,.983,.995) : rgb(1,1,1), 43));
  ctx.y -= 12;
}

async function setup(title: string) {
  const doc = await PDFDocument.create();
  doc.setTitle(title); doc.setAuthor("Opsora"); doc.setCreator("Opsora Product Documentation");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  return { doc, regular, bold };
}

async function cover(ctx: Ctx, kicker: string, title: string, subtitle: string, audience: string) {
  ctx.page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: navy });
  ctx.page.drawCircle({ x: W - 55, y: H - 115, size: 145, color: violet, opacity: .48 });
  ctx.page.drawCircle({ x: W - 150, y: 115, size: 180, color: blue, opacity: .25 });
  try {
    const logo = await ctx.doc.embedPng(await fs.readFile(path.join(root, "public", "opsora-logo.png")));
    const dims = logo.scaleToFit(160, 58);
    ctx.page.drawImage(logo, { x: M, y: H - 115, width: dims.width, height: dims.height });
  } catch { ctx.page.drawText("OPSORA", { x: M, y: H - 90, size: 24, font: ctx.bold, color: rgb(1,1,1) }); }
  ctx.page.drawText(kicker.toUpperCase(), { x: M, y: H - 205, size: 10, font: ctx.bold, color: rgb(.72,.67,1) });
  let y = H - 260;
  for (const line of wrap(title, ctx.bold, 31, 440)) { ctx.page.drawText(line, { x: M, y, size: 31, font: ctx.bold, color: rgb(1,1,1) }); y -= 39; }
  y -= 14;
  for (const line of wrap(subtitle, ctx.regular, 13, 430)) { ctx.page.drawText(line, { x: M, y, size: 13, font: ctx.regular, color: rgb(.82,.83,.91) }); y -= 19; }
  ctx.page.drawRectangle({ x: M, y: 95, width: 270, height: 42, color: rgb(1,1,1), opacity: .09, borderColor: rgb(1,1,1), borderWidth: .5 });
  ctx.page.drawText(audience, { x: M + 14, y: 111, size: 9.5, font: ctx.bold, color: rgb(1,1,1) });
  ctx.page.drawText("Prepared 27 November 2026", { x: M, y: 56, size: 8.5, font: ctx.regular, color: rgb(.65,.67,.78) });
}

async function customerPdf() {
  const base = await setup("Opsora Customer Product & Subscription Proposal");
  const ctx: Ctx = { ...base, page: base.doc.addPage([W,H]), y: H-62, title: "CUSTOMER PRODUCT & SUBSCRIPTION PROPOSAL", pageNo: 1 };
  await cover(ctx, "Commercial proposal", "Accountable work. Visible progress. Reliable execution.", "Opsora brings task assignment, execution, evidence, verification and reporting into one secure operations workspace.", "For prospective customers and commercial discussions");
  newPage(ctx);
  heading(ctx, "What is Opsora?", "A multi-company operations platform designed to make responsibility clear from assignment to verified closure.");
  paragraph(ctx, "Opsora replaces scattered messages, spreadsheets and follow-up calls with a structured system where every task has an owner, deadline, lifecycle, evidence trail and accountable approval.");
  subheading(ctx, "The business outcomes");
  bullet(ctx, "Know what is open, overdue, on hold, completed or awaiting verification at any time.");
  bullet(ctx, "Give every employee a clear list of assigned work, deadlines and required completion steps.");
  bullet(ctx, "Require remarks, documents or photographs before work can move forward.");
  bullet(ctx, "Keep creators and assignees informed through in-app, email and supported web-push notifications.");
  bullet(ctx, "Generate professional PDF, Excel and CSV reports without rebuilding data manually.");
  bullet(ctx, "Use the English voice assistant to ask about tasks, owners, progress, deadlines and latest updates.");
  callout(ctx, "Best suited for", "Operations teams, property and facility management, procurement, finance, HR, compliance, administration, projects, maintenance and any organization that requires measurable follow-through.", blue);
  heading(ctx, "A complete execution workflow");
  table(ctx, ["Stage", "What happens", "Visible progress"], [
    ["Assign", "Creator defines owner, deadline, priority, instructions, SLA, evidence and optional checklist.", "0%"],
    ["Work in progress", "Assignee starts work and completes checklist steps with live updates.", "30%-85%"],
    ["Submit", "Assignee adds remarks/evidence and submits completed work for verification.", "90%"],
    ["Verify & close", "Creator reviews the work and provides final approval.", "100%"],
  ], [1.1,3.4,1]);
  subheading(ctx, "Included capabilities");
  ["Live dashboard and attention metrics", "Task lists, Kanban board and calendar", "Custom completion checklists", "Evidence files and private signed access", "Role-aware administration and bulk user controls", "SLA policies, audit logs and status history", "Voice and text task assistant", "Responsive mobile, tablet and desktop experience", "Per-user notifications and workspace preferences", "Branded task PDF and spreadsheet reports"].forEach(v => bullet(ctx,v));
  newPage(ctx);
  heading(ctx, "Recommended subscription plans", "Suggested launch pricing in Indian Rupees. Prices exclude GST and may be adjusted for implementation scope, hosting, support and contract terms.");
  table(ctx, ["Plan", "Monthly", "Annual", "Recommended for"], [
    ["Starter", "Rs. 4,999 / month", "Rs. 49,990 / year", "Up to 25 users; core tasks, dashboard, reports and notifications"],
    ["Business", "Rs. 12,999 / month", "Rs. 129,990 / year", "Up to 100 users; governance, SLA, audit, branding and priority support"],
    ["Enterprise", "From Rs. 29,999 / month", "From Rs. 299,990 / year", "100+ users; tailored rollout, integrations, dedicated environment and support"],
  ], [1.1,1.2,1.3,2.4]);
  callout(ctx, "Annual value", "Annual subscriptions provide approximately two months of savings compared with monthly billing and improve budgeting continuity.", green);
  subheading(ctx, "Suggested commercial add-ons");
  table(ctx, ["Service", "Recommended charge"], [
    ["One-time onboarding and configuration", "Rs. 25,000 to Rs. 1,50,000 depending on organization size"],
    ["Additional users", "Rs. 149 per user/month or Rs. 1,490 per user/year"],
    ["Data import and department setup", "Quoted after data review"],
    ["Custom reports or integrations", "Quoted by scope"],
    ["On-site training", "Travel plus professional-services day rate"],
  ], [2.6,2.7]);
  paragraph(ctx, "Final pricing should be confirmed in an order form covering user limits, storage, support hours, implementation services, taxes, payment terms and renewal conditions.", 8.5, slate);
  heading(ctx, "Why customers choose Opsora");
  bullet(ctx, "Accountability by design: the creator, owner, deadline and verification responsibility remain visible.");
  bullet(ctx, "Proof of completion: remarks, status history, checklists and evidence create a defensible work record.");
  bullet(ctx, "Management visibility: leaders see bottlenecks and overdue work without interrupting teams for updates.");
  bullet(ctx, "Controlled access: task visibility follows the user’s organization, role and participation.");
  bullet(ctx, "Fast adoption: browser-based responsive screens work across common computers, tablets and phones.");
  bullet(ctx, "Professional communication: lifecycle notifications and reports keep stakeholders aligned.");
  callout(ctx, "Customer assurance", "Opsora uses authenticated access, tenant isolation, private evidence storage, signed file links and server-side authorization. Final production deployment should include the approved security, backup, retention and support plan.", violet);
  newPage(ctx);
  heading(ctx, "Implementation approach");
  table(ctx, ["Phase", "Typical activities", "Indicative duration"], [
    ["1. Discovery", "Confirm departments, users, roles, SLAs, branding and reporting needs.", "2-5 working days"],
    ["2. Configuration", "Prepare organization, access, notification settings and initial data.", "3-10 working days"],
    ["3. Pilot", "Train champions, run representative workflows and refine operating rules.", "1-2 weeks"],
    ["4. Rollout", "Activate users, monitor adoption and provide launch support.", "1-4 weeks"],
  ], [1.1,3.2,1.2]);
  subheading(ctx, "What the customer provides");
  bullet(ctx, "A project owner and decision maker.");
  bullet(ctx, "Approved company-user list, departments, designations and reporting relationships.");
  bullet(ctx, "Notification sender details, branding assets and required policies.");
  bullet(ctx, "Agreement on data retention, support, security and acceptable use.");
  heading(ctx, "Next step");
  paragraph(ctx, "Schedule a discovery demonstration using the customer’s real operating scenario. Select one department, define two or three representative tasks and demonstrate assignment, checklist execution, evidence, verification, reporting and voice-assisted status retrieval.");
  callout(ctx, "Recommended call to action", "Start with a 14-day guided pilot for up to 15 users. Convert to Starter, Business or Enterprise after acceptance of the agreed success criteria.", orange);
  footer(ctx);
  return base.doc.save();
}

async function internalPdf() {
  const base = await setup("Opsora Internal Product & Commercial Guide");
  const ctx: Ctx = { ...base, page: base.doc.addPage([W,H]), y: H-62, title: "INTERNAL PRODUCT & COMMERCIAL GUIDE", pageNo: 1 };
  await cover(ctx, "Internal document", "Opsora product, operations and commercial handbook", "A shared reference for sales, implementation, support, product, engineering and management teams.", "Confidential - internal use only");
  newPage(ctx);
  heading(ctx, "Product definition");
  paragraph(ctx, "Opsora is a multi-tenant accountable-work platform built around a controlled task lifecycle: assign, execute, submit, verify and close. Its differentiation is not basic task entry; it is operational proof, permission-aware visibility, lifecycle governance, reporting and cross-device accessibility.");
  subheading(ctx, "Primary personas");
  table(ctx, ["Persona", "Primary need", "Core capabilities"], [
    ["Company User", "See and complete authorized work", "Tasks, checklist, evidence, remarks, calendar, notifications, assistant"],
    ["Task Creator", "Assign and verify outcomes", "Creation, SLA/evidence rules, monitoring, approval and reports"],
    ["Company Admin", "Manage the organization", "Users, departments, roles, SLA, branding, configuration and audit"],
    ["Platform Admin", "Operate multiple organizations", "Organization provisioning and platform oversight"],
  ], [1.2,1.8,2.6]);
  subheading(ctx, "Lifecycle and progress model");
  bullet(ctx, "Assigned: 0%. Work has an accountable owner but has not started.");
  bullet(ctx, "Work in progress: 30%. Optional checklist completion increases progress gradually to 85%.");
  bullet(ctx, "Submitted by assignee: 90%. Work awaits creator verification and is not yet finally closed.");
  bullet(ctx, "Verified and closed by creator: 100%. The lifecycle is complete.");
  callout(ctx, "Operating principle", "Never market 90% as final completion. The final 10% represents independent verification by the task creator and is central to Opsora’s accountability model.", orange);
  heading(ctx, "Functional scope");
  ["Dashboard with open, due, overdue and completed views", "Authorized task list with filters and pagination", "Task creation with owner, deadline, priority, confidentiality, SLA, evidence and checklist", "Forward-only lifecycle actions and compulsory update remarks", "Kanban board, calendar and activity timeline", "Evidence uploads to private storage with signed access", "PDF, Excel and CSV reporting", "Company user, role, department and SLA administration", "Organization branding, notification configuration and audit logs", "Profile preferences, password management and workspace themes", "English voice/text assistant with permission-scoped task answers", "PWA, responsive navigation and supported push notifications"].forEach(v=>bullet(ctx,v));
  newPage(ctx);
  heading(ctx, "Technical architecture");
  table(ctx, ["Layer", "Technology", "Responsibility"], [
    ["Application", "Next.js 16, React 19, TypeScript", "Server-rendered pages, route handlers, server actions and responsive UI"],
    ["Data & identity", "Supabase/PostgreSQL/Auth", "Profiles, organizations, tasks, roles, lifecycle history and authentication"],
    ["Authorization", "Server checks plus PostgreSQL RLS", "Tenant isolation and participant/administrator task boundaries"],
    ["Storage", "Private Supabase Storage", "Evidence and branding assets with time-limited signed URLs"],
    ["Communications", "SMTP/Resend and Web Push", "Task assignment and lifecycle notifications"],
    ["Reporting", "pdf-lib and ExcelJS", "Private, authenticated PDF/Excel/CSV exports"],
  ], [1.2,1.7,2.7]);
  subheading(ctx, "Security controls");
  bullet(ctx, "Service-role credentials remain server-only; client code receives publishable credentials only.");
  bullet(ctx, "Organization and participant authorization is checked close to each data operation.");
  bullet(ctx, "Private files use MIME/size validation, checksum metadata and signed URLs.");
  bullet(ctx, "Sensitive configuration values are encrypted at rest with the application encryption key.");
  bullet(ctx, "Audit records and status histories provide traceability for administrative and work events.");
  bullet(ctx, "Production requires HTTPS, protected secrets, controlled administrator access and an agreed backup/retention policy.");
  heading(ctx, "Deployment and release checklist");
  ["Apply every committed Supabase migration in order, including checklist and lifecycle-progress migrations.", "Configure production URLs, Supabase keys, encryption key, VAPID values and cron secret.", "Run environment validation, TypeScript, lint and production build.", "Configure approved email and push settings inside Administration.", "Verify login, password recovery, organization isolation, task lifecycle, uploads and reports.", "Run desktop, Android and iOS browser checks, including microphone and notification permissions.", "Confirm backup, monitoring, error reporting, incident ownership and rollback procedure."].forEach(v=>bullet(ctx,v));
  newPage(ctx);
  heading(ctx, "Commercial model", "Recommended baseline for management approval; not a legally binding price list.");
  table(ctx, ["Plan", "Monthly / annual", "Internal positioning"], [
    ["Starter", "Rs. 4,999 / Rs. 49,990", "Land smaller teams quickly with up to 25 users and guided onboarding."],
    ["Business", "Rs. 12,999 / Rs. 129,990", "Primary offer for established organizations with up to 100 users."],
    ["Enterprise", "From Rs. 29,999 / Rs. 299,990", "Custom scope, environment, integrations, rollout and support."],
  ], [1.1,1.6,2.9]);
  subheading(ctx, "Pricing rules");
  bullet(ctx, "Quote all prices exclusive of GST unless the proposal explicitly states otherwise.");
  bullet(ctx, "Annual contracts target approximately ten months of monthly fees, paid in advance.");
  bullet(ctx, "Separate subscription fees from onboarding, data preparation, customization and on-site services.");
  bullet(ctx, "Define user limits, storage, support hours, response targets, renewal, termination and data export in the order form.");
  bullet(ctx, "Do not promise custom integrations, unlimited storage or 24x7 support without approved scope and margin.");
  subheading(ctx, "Sales qualification questions");
  ["How is work assigned and followed up today?", "How many users, departments and locations are involved?", "Which work requires proof, approval or audit history?", "What reports are prepared manually?", "Which notification channels and response times are expected?", "Are there data-residency, retention, security or integration constraints?", "Who owns rollout, training and final acceptance?"].forEach(v=>bullet(ctx,v));
  heading(ctx, "Demo storyline");
  paragraph(ctx, "Use one realistic customer workflow. Create a task with a deadline, evidence requirement and checklist; show the assignee starting work and updating steps; submit at 90%; verify as creator to reach 100%; then show dashboard metrics, report export and a voice question about the owner’s latest update.");
  newPage(ctx);
  heading(ctx, "Support and operating model");
  table(ctx, ["Severity", "Example", "Target response suggestion"], [
    ["Critical", "Service unavailable or organization-wide login failure", "Business: 4 business hours; Enterprise: contract SLA"],
    ["High", "Major workflow unavailable with no acceptable workaround", "1 business day"],
    ["Normal", "Individual defect with workaround or configuration request", "2 business days"],
    ["Enhancement", "New capability, report or integration", "Review in roadmap/scope cycle"],
  ], [1,2.7,1.8]);
  subheading(ctx, "Internal ownership");
  bullet(ctx, "Sales owns qualification, approved proposal wording and commercial handoff.");
  bullet(ctx, "Implementation owns configuration, migration inputs, training and acceptance evidence.");
  bullet(ctx, "Support owns triage, reproduction details, customer communication and escalation.");
  bullet(ctx, "Engineering owns defects, secure releases, migrations and technical documentation.");
  bullet(ctx, "Management approves pricing exceptions, enterprise commitments and service-risk acceptance.");
  heading(ctx, "Known readiness considerations");
  callout(ctx, "Important", "Before customer production use, apply and verify all database migrations in the target environment. Confirm backups, monitoring, email/push delivery, browser/device behavior and customer-specific security requirements. Do not describe unverified integrations or roadmap items as delivered functionality.", orange);
  bullet(ctx, "ExcelJS currently carries moderate transitive dependency findings; track and remediate through a tested dependency upgrade path.");
  bullet(ctx, "Browser voice recognition and audible notifications depend on browser/OS capability and user permissions; always retain typed interaction and visible alerts as fallbacks.");
  bullet(ctx, "Customer-specific legal terms, privacy documentation, data processing terms and SLA commitments require formal review.");
  heading(ctx, "Internal success metrics");
  ["Weekly active users and department adoption", "Tasks started before deadline", "Overdue task rate", "Time from submission to creator verification", "Checklist/evidence compliance", "Notification delivery success", "Support incidents per active organization", "Renewal, expansion and annual-plan conversion"].forEach(v=>bullet(ctx,v));
  footer(ctx);
  return base.doc.save();
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const [customer, internal] = await Promise.all([customerPdf(), internalPdf()]);
  await Promise.all([
    fs.writeFile(path.join(outDir, "Opsora-Customer-Product-and-Pricing.pdf"), customer),
    fs.writeFile(path.join(outDir, "Opsora-Internal-Product-Guide.pdf"), internal),
  ]);
  console.log(`Created customer PDF: ${Math.round(customer.length / 1024)} KB`);
  console.log(`Created internal PDF: ${Math.round(internal.length / 1024)} KB`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
