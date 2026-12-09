export async function GET() {
  return Response.json({
    ok: true,
    service: "nuvola-roll-call",
    version: "1.0.0",
    product_shape: "nuvola-addon",
    ecosystem: "nuvola",
  });
}
