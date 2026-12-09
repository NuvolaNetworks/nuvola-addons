export async function GET(): Promise<Response> {
  return Response.json({
    ok: true,
    service: "nuvola-promo-prep",
    version: "1.0.0",
    product_shape: "hybrid",
    ecosystem: "nuvola",
  });
}
