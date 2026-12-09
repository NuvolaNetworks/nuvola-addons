export async function GET(): Promise<Response> {
  return Response.json({
    ok: true,
    service: "nuvola-audit-pack",
    version: "1.0.0",
    product_shape: "nuvola-addon",
    ecosystem: "nuvola",
  });
}
