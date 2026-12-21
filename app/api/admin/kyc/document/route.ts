import { NextRequest, NextResponse } from "next/server";
import { requireApiAdmin, UnauthorizedError } from "@/lib/auth/session";
import { validAccess } from "@/lib/storage/access";
import { readKycDocument } from "@/lib/storage/object-store";

/**
 * GET /api/admin/kyc/document?path=kyc/<userId>/<file>
 *
 * Streams a private KYC document from object storage to an authenticated admin.
 * Documents are never public: this route is the only way to view them.
 */
export async function GET(request: NextRequest) {
  let admin;
  try {
    admin = await requireApiAdmin();
  } catch (err) {
    const status = err instanceof UnauthorizedError ? 403 : 500;
    return NextResponse.json({ error: "Admin access required" }, { status });
  }

  const path = request.nextUrl.searchParams.get("path") ?? "";
  const document = /^kyc\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/([a-z0-9][a-z0-9_.-]*)$/i.exec(path);
  if (!document) {
    return NextResponse.json({ error: "Invalid document path" }, { status: 400 });
  }
  if (!validAccess(admin.id, path, request.nextUrl.searchParams)) {
    return NextResponse.json({ error: "Refresh the review page for a new link" }, { status: 403 });
  }
  const [, ownerId, filename] = document;

  try {
    const result = await readKycDocument(path);
    if (!result) {
      return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }
    console.info(JSON.stringify({
      event: "kyc.document.view",
      actorId: admin.id,
      ownerId,
      timestamp: new Date().toISOString(),
    }));
    return new Response(result.stream, {
      headers: {
        "Content-Type": result.contentType ?? "application/octet-stream",
        "Content-Disposition": `inline; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[admin/kyc/document]", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Could not load document" }, { status: 500 });
  }
}
