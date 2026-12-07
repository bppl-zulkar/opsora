import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendConfiguredEmail } from "@/lib/communications";
import { formatIST } from "@/lib/format";

const finished = ["completed", "closed", "cancelled"];
const escapeHtml = (value: unknown) => String(value ?? "—").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  const { data: tasks, error } = await admin.from("tasks")
    .select("id,organization_id,reference,title,status,current_deadline,created_by,primary_owner_id,creator:profiles!tasks_created_by_fkey(email,full_name),owner:profiles!tasks_primary_owner_id_fkey(email,full_name)")
    .lt("current_deadline", new Date().toISOString()).not("status", "in", `(${finished.join(",")})`).is("deleted_at", null).limit(250);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  let sent = 0;
  let failed = 0;
  for (const task of tasks ?? []) {
    let { data: claim } = await admin.from("task_deadline_notifications").insert({ task_id: task.id, deadline: task.current_deadline, status: "processing" }).select("id").maybeSingle();
    if (!claim) {
      const { data: retry } = await admin.from("task_deadline_notifications").select("id,status,created_at").eq("task_id", task.id).eq("deadline", task.current_deadline).maybeSingle();
      const retryIsDue = retry?.status === "failed" || (retry?.status === "processing" && Date.now() - new Date(retry.created_at).getTime() > 15 * 60 * 1000);
      if (!retry || !retryIsDue) continue;
      const { data: reclaimed } = await admin.from("task_deadline_notifications").update({ status: "processing", error_message: null }).eq("id", retry.id).select("id").maybeSingle();
      claim = reclaimed;
    }
    if (!claim) continue;
    const creator = task.creator as unknown as { email?: string; full_name?: string } | null;
    const owner = task.owner as unknown as { email?: string; full_name?: string } | null;
    const recipients = [creator?.email, owner?.email].filter((value): value is string => Boolean(value));
    const taskUrl = new URL(`/tasks/${task.id}`, process.env.APP_PRODUCTION_URL || process.env.NEXT_PUBLIC_APP_URL!).toString();
    try {
      await sendConfiguredEmail({
        organizationId: task.organization_id,
        recipients,
        subject: `${task.reference} · Deadline crossed · Work incomplete`,
        text: `The deadline for ${task.title} has passed and the task is still incomplete.\nDeadline: ${formatIST(task.current_deadline)}\nStatus: ${task.status}\n${taskUrl}`,
        html: `<div style="font-family:Arial,sans-serif;max-width:650px;margin:auto;border:1px solid #ffd0d6;border-radius:14px;overflow:hidden"><div style="padding:20px 24px;color:white;background:#a51632"><strong>Opsora deadline alert</strong></div><div style="padding:26px"><h2 style="color:#8c1028">Work is incomplete</h2><p>The deadline for <strong>${escapeHtml(task.title)}</strong> has passed.</p><table style="width:100%;border-collapse:collapse"><tr><td style="padding:8px;border-bottom:1px solid #eee">Reference</td><td>${escapeHtml(task.reference)}</td></tr><tr><td style="padding:8px;border-bottom:1px solid #eee">Deadline</td><td>${escapeHtml(formatIST(task.current_deadline))}</td></tr><tr><td style="padding:8px">Status</td><td>${escapeHtml(task.status)}</td></tr></table><p style="margin-top:24px"><a href="${taskUrl}" style="padding:11px 18px;border-radius:8px;color:#fff;background:#a51632;text-decoration:none">Open task</a></p></div></div>`,
      });
      await admin.from("task_deadline_notifications").update({ status: "sent", sent_at: new Date().toISOString(), error_message: null }).eq("id", claim.id);
      sent += 1;
    } catch (mailError) {
      await admin.from("task_deadline_notifications").update({ status: "failed", error_message: mailError instanceof Error ? mailError.message.slice(0, 500) : "Unknown email error" }).eq("id", claim.id);
      failed += 1;
    }
  }
  return NextResponse.json({ checked: tasks?.length ?? 0, sent, failed });
}
