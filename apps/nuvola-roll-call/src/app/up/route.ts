const UP_HEADERS: Record<string, string> = {
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "no-store",
};

export async function GET(): Promise<Response> {
  return new Response("ok", { status: 200, headers: UP_HEADERS });
}

export async function HEAD(): Promise<Response> {
  return new Response(null, { status: 200, headers: UP_HEADERS });
}
