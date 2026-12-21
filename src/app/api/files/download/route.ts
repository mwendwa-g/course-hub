import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cohorts, comments, units, uploads } from "@/db/schema";
import { requireMember } from "@/lib/guards";
import { createDownloadUrl } from "@/lib/r2";

const uuidSchema = z.string().uuid();

const OFFICE_EXTENSIONS = new Set(["pptx", "docx", "xlsx"]);

function getExtension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  if (dot === -1 || dot === filename.length - 1) return "";
  return filename.slice(dot + 1).toLowerCase();
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const uploadId = url.searchParams.get("uploadId")?.trim() || "";
  const commentId = url.searchParams.get("commentId")?.trim() || "";
  const key = url.searchParams.get("key")?.trim() || "";
  const inline = url.searchParams.get("inline") === "1";
  const officeViewer = url.searchParams.get("viewer") === "office";

  if (!key || (!uuidSchema.safeParse(uploadId).success && !uuidSchema.safeParse(commentId).success)) {
    return NextResponse.json({ error: "Invalid download request." }, { status: 400 });
  }

  let cohortSlug = "";
  let attachments: { key: string; filename: string; mime_type: string }[] = [];

  if (commentId) {
    const [row] = await db
      .select({
        attachments: comments.attachments,
        cohortSlug: cohorts.slug,
      })
      .from(comments)
      .innerJoin(uploads, eq(comments.uploadId, uploads.id))
      .innerJoin(units, eq(uploads.unitId, units.id))
      .innerJoin(cohorts, eq(units.cohortId, cohorts.id))
      .where(eq(comments.id, commentId))
      .limit(1);

    if (!row) {
      return NextResponse.json({ error: "Comment not found." }, { status: 404 });
    }
    cohortSlug = row.cohortSlug;
    attachments = row.attachments;
  } else {
    const [row] = await db
      .select({
        attachments: uploads.attachments,
        cohortSlug: cohorts.slug,
      })
      .from(uploads)
      .innerJoin(units, eq(uploads.unitId, units.id))
      .innerJoin(cohorts, eq(units.cohortId, cohorts.id))
      .where(eq(uploads.id, uploadId))
      .limit(1);

    if (!row) {
      return NextResponse.json({ error: "Upload not found." }, { status: 404 });
    }
    cohortSlug = row.cohortSlug;
    attachments = row.attachments;
  }

  const guard = await requireMember(cohortSlug);
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const attachment = attachments.find((att) => att.key === key);
  if (!attachment) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  const isOfficeFile = OFFICE_EXTENSIONS.has(getExtension(attachment.filename));
  const signedUrl = await createDownloadUrl({
    key: attachment.key,
    filename: attachment.filename,
    mimeType: attachment.mime_type,
    inline: inline || (officeViewer && isOfficeFile),
  });

  if (officeViewer && isOfficeFile) {
    const viewerHost = ["view", "officeapps", "live", "com"].join(".");
    const viewerUrl = new URL("/op/view.aspx", `https://${viewerHost}`);
    viewerUrl.searchParams.set("src", signedUrl);
    return NextResponse.redirect(viewerUrl.toString());
  }

  return NextResponse.redirect(signedUrl);
}
