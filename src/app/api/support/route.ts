import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendConfiguredEmail } from "@/lib/communications";

const schema = z.object({
  subject: z.string().trim().min(3).max(120),
  message: z.string().trim().min(10).max(5000),
});

const escapeHtml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export async function POST(request: Request) {
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Add a subject and at least 10 characters describing the issue." }, { status: 400 });
  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("organization_id,full_name,email,employee_id").eq("id", user.id).maybeSingle();
  if (!profile?.organization_id) return NextResponse.json({ error: "Your company profile is not configured." }, { status: 403 });
  const subject = `[Opsora Support] ${parsed.data.subject}`;
  const details = `User: ${profile.full_name}\nEmail: ${profile.email}\nEmployee ID: ${profile.employee_id ?? "—"}\n\n${parsed.data.message}`;
  try {
    await sendConfiguredEmail({
      organizationId: profile.organization_id,
      recipients: ["support@cubixtop.com"],
      replyTo: profile.email,
      subject,
      text: details,
      html: `<div style="font-family:Arial,sans-serif;max-width:680px;margin:auto"><h2>${escapeHtml(subject)}</h2><p><strong>User:</strong> ${escapeHtml(profile.full_name)}<br><strong>Email:</strong> ${escapeHtml(profile.email)}<br><strong>Employee ID:</strong> ${escapeHtml(profile.employee_id ?? "—")}</p><hr><p style="white-space:pre-wrap;line-height:1.6">${escapeHtml(parsed.data.message)}</p></div>`,
    });
    return NextResponse.json({ ok: true, answer: "Your support request has been emailed to support@cubixtop.com. The support team can reply directly to your email address." });
  } catch (error) {
    console.error("Support email failed", error);
    return NextResponse.json({ error: "Support email could not be sent. Ask your administrator to verify the organization email settings." }, { status: 503 });
  }
}
