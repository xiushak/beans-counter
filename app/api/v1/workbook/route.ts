import { getOwnerAuthConfig } from "@/lib/auth/config";
import { getOwnerSession } from "@/lib/auth/session";
import { checkWorkbookWriteAccess } from "@/lib/workbook/access";
import { parseWorkbookEdit } from "@/lib/workbook/schema";
import { WorkbookWriteError } from "@/lib/workbook/sheets";
import { writeWorkbookEdit } from "@/lib/workbook/write";

const MAX_EDIT_BODY_BYTES = 32 * 1024;

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function readEditBody(request: Request) {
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
      if (size > MAX_EDIT_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    return parseWorkbookEdit(JSON.parse(body + decoder.decode()));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const owner = await getOwnerSession();
  if (!owner) return json({ error: "Sign in to save changes." }, 401);

  const config = getOwnerAuthConfig();
  if (!config || request.headers.get("origin") !== config.origin) {
    return json({ error: "This request origin is not authorized." }, 403);
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return json({ error: "Expected application/json." }, 415);
  }
  const edit = await readEditBody(request);
  if (!edit) return json({ error: "Invalid workbook edit." }, 400);
  const access = await checkWorkbookWriteAccess(owner);
  if (access.kind === "unavailable") {
    return json({ error: "Google workbook access could not be verified. Retry the same save." }, 503);
  }
  if (access.kind === "denied") return json({ error: "Connect workbook editing in Settings before saving." }, 403);

  try {
    return json(await writeWorkbookEdit(access.access, edit));
  } catch (error) {
    if (error instanceof WorkbookWriteError) return json({ error: error.message }, error.status);
    return json({ error: "The save could not be confirmed. Retry the same change." }, 503);
  }
}
