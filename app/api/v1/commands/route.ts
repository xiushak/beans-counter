import { getOwnerAuthConfig } from "@/lib/auth/config";
import { getOwnerSession, getOwnerSheetsAccessToken } from "@/lib/auth/session";
import { isUuid, parseCommand } from "@/lib/commands/schema";
import { commandCapabilities, listCommands, queueCommand } from "@/lib/commands/server";

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function readCommandBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  let size = 0;
  let body = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 16_384) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    return parseCommand(JSON.parse(body + decoder.decode()));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function GET(request: Request) {
  const owner = await getOwnerSession();
  if (!owner) return json({ error: "Sign in to view commands." }, 401);
  const ids = new URL(request.url).searchParams.getAll("id");
  if (ids.length && (ids.length !== 1 || !isUuid(ids[0]))) return json({ error: "Invalid operation ID." }, 400);
  const capabilities = commandCapabilities();
  const accessToken = await getOwnerSheetsAccessToken(owner, "inbox");
  if (!accessToken) return json({ commands: [], capabilities: [] });

  try {
    return json({ commands: await listCommands(owner.subject, accessToken, ids[0]), capabilities });
  } catch {
    return json({ error: "Command inbox unavailable.", capabilities: [] }, 503);
  }
}

export async function POST(request: Request) {
  const owner = await getOwnerSession();
  if (!owner) return json({ error: "Sign in to submit commands." }, 401);
  const config = getOwnerAuthConfig();
  if (!config || request.headers.get("origin") !== config.origin) {
    return json({ error: "Command origin is not authorized." }, 403);
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return json({ error: "Expected application/json." }, 415);
  }
  const command = await readCommandBody(request);
  if (!command) return json({ error: "Invalid command." }, 400);
  if (!commandCapabilities().includes(command.type)) return json({ error: "This command is not enabled." }, 503);

  const accessToken = await getOwnerSheetsAccessToken(owner, "inbox");
  if (!accessToken) return json({ error: "Connect command access in Settings before submitting." }, 403);

  try {
    const result = await queueCommand(owner.subject, accessToken, command);
    switch (result.state) {
      case "accepted": return json({ id: result.id, status: result.status }, 202);
      case "collision": return json({ error: "Operation ID is already assigned to a different command." }, 409);
      case "disabled": return json({ error: "This command is not enabled." }, 503);
      case "full": return json({ error: "The command inbox is full." }, 503);
    }
  } catch {
    return json({ error: "Command inbox unavailable. Retry with the same operation ID." }, 503);
  }
}
