export async function GET(): Promise<Response> {
  return Response.json({
    ok: true,
    service: "nuvola-instructor-studio",
    version: "1.0.0",
    product_shape: "hybrid",
    ecosystem: "nuvola",
  });
}
