"use server";

/**
 * Server Action: Handle KYC document upload
 * Validates the caller, stores the file in Vercel Blob (private), and records
 * the reference on the caller's profile.
 */

import { randomUUID } from "node:crypto";
import { put } from "@vercel/blob";
import { eq } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { profiles } from "@/lib/db/schema";

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const FILE_TYPES = [
  { mime: "image/jpeg", extensions: ["jpg", "jpeg"], signature: [0xff, 0xd8, 0xff] },
  { mime: "image/png", extensions: ["png"], signature: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: "image/webp", extensions: ["webp"], signature: [0x52, 0x49, 0x46, 0x46] },
  { mime: "application/pdf", extensions: ["pdf"], signature: [0x25, 0x50, 0x44, 0x46] },
];

async function detectFileType(file: File) {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  return FILE_TYPES.find(({ mime, signature }) =>
    signature.every((byte, index) => header[index] === byte) &&
    (mime !== "image/webp" ||
      [0x57, 0x45, 0x42, 0x50].every((byte, index) => header[index + 8] === byte))
  );
}

export async function uploadKYCDocument(formData: FormData): Promise<{
  success: boolean;
  path?: string;
  error?: string;
}> {
  try {
    const user = await getSessionUser();
    if (!user) {
      return { success: false, error: "Not authenticated" };
    }
    const db = getDb();
    if (!db) {
      return { success: false, error: "Database unavailable" };
    }

    const file = formData.get("government_id");
    if (!(file instanceof File)) {
      return { success: false, error: "No file provided" };
    }
    if (file.size > MAX_BYTES) {
      return { success: false, error: "File too large. Maximum 10MB allowed." };
    }

    const detected = await detectFileType(file);
    const dot = file.name.lastIndexOf(".");
    const claimedExtension = file.name.slice(dot + 1).toLowerCase();
    if (!detected || detected.mime !== file.type ||
        (dot >= 0 && !detected.extensions.includes(claimedExtension))) {
      return {
        success: false,
        error: "Invalid file type. Please upload JPG, PNG, WebP, or PDF.",
      };
    }
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      return {
        success: false,
        error: "Document storage is not configured yet (BLOB_READ_WRITE_TOKEN missing).",
      };
    }

    const filepath = `kyc/${user.id}/government_id_${randomUUID()}.${detected.extensions[0]}`;

    const blob = await put(filepath, file, {
      access: "private",
      contentType: detected.mime,
      addRandomSuffix: false,
    });

    await db
      .update(profiles)
      .set({
        governmentIdIpfsHash: blob.pathname,
        governmentIdUrl: blob.url,
        kycStatus: "submitted",
        kycSubmittedAt: new Date(),
      })
      .where(eq(profiles.id, user.id));

    console.log(`[TrustLend] KYC document uploaded for user ${user.id}: ${blob.pathname}`);

    return { success: true, path: blob.pathname };
  } catch (error) {
    console.error("[TrustLend] KYC upload failed:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Upload failed",
    };
  }
}
