import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { confirmationRequired } from "@/lib/auth/email";

export const dynamic = "force-dynamic";

/**
 * Who is signed in, for the header and the confirmation reminder: the email, whether it is
 * confirmed, and whether confirmation is required (only once emails can be sent).
 */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    const user = await currentUser();
    return NextResponse.json({ user: user ? { email: user.email, confirmed: !!user.confirmed, confirmRequired: confirmationRequired() } : null }, { headers });
  } catch {
    return NextResponse.json({ user: null }, { headers });
  }
}
