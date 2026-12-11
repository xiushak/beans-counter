import type { NextRequest } from "next/server";
import { getOwnerAuthConfig, handlers } from "@/lib/auth/config";

async function handleRequest(request: NextRequest, method: "GET" | "POST") {
  if (!getOwnerAuthConfig()) {
    return Response.json({ error: "Sign-in is unavailable." }, {
      status: 503,
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  const response = await handlers[method](request);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export function GET(request: NextRequest) {
  return handleRequest(request, "GET");
}

export function POST(request: NextRequest) {
  return handleRequest(request, "POST");
}
