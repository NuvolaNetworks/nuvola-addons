import { getPartitionDiagnostics } from "../../../lib/briefings/store.ts";
import {
  authErrorResponse,
  resolveRequestRuntime,
  type RuntimeMode,
} from "../../../lib/nuvola/runtime.ts";

export async function GET(request?: Request) {
  let mode: RuntimeMode = "sandbox";
  if (request) {
    try {
      const ctx = resolveRequestRuntime(request);
      mode = ctx.mode;
    } catch (err) {
      return authErrorResponse(err);
    }
  }

  return Response.json({
    ok: true,
    service: "nuvola-roll-call",
    version: "1.0.0",
    product_shape: "nuvola-addon",
    ecosystem: "nuvola",
    mode,
    tenant_isolation: "strict",
    sandbox_store: getPartitionDiagnostics(),
  });
}
