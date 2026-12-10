import { getPartitionDiagnostics } from "../../../lib/domain/store.ts";
import {
  resolveRequestRuntime,
  runtimeAuthErrorResponse,
  type RuntimeMode,
} from "../../../lib/nuvola/runtime.ts";

export async function GET(request?: Request): Promise<Response> {
  let mode: RuntimeMode = "sandbox";
  if (request) {
    try {
      const ctx = resolveRequestRuntime(request);
      mode = ctx.mode;
    } catch (err) {
      return runtimeAuthErrorResponse(err);
    }
  }

  return Response.json({
    ok: true,
    service: "nuvola-instructor-studio",
    version: "1.0.0",
    product_shape: "hybrid",
    ecosystem: "nuvola",
    mode,
    tenant_isolation: "strict",
    sandbox_store: getPartitionDiagnostics(),
  });
}
