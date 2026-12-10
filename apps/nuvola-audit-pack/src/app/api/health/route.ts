import {
  handleNuvolaAuthError,
  jsonWithNuvolaContext,
  resolveNuvolaRequestContext,
} from "../../../lib/nuvola/runtime.ts";

export async function GET(request?: Request): Promise<Response> {
  try {
    const ctx = resolveNuvolaRequestContext(request);
    return jsonWithNuvolaContext(ctx, {
      ok: true,
      service: "nuvola-audit-pack",
      version: "1.0.0",
      product_shape: "nuvola-addon",
      ecosystem: "nuvola",
    });
  } catch (err) {
    const authRes = handleNuvolaAuthError(err);
    if (authRes) return authRes;
    return Response.json({ ok: false, error: "Health check failed" }, { status: 500 });
  }
}
