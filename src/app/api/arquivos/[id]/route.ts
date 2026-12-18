import { NextResponse, type NextRequest } from "next/server";
import { AppError } from "@/server/errors";
import { getCurrentUser } from "@/server/session";
import { readUpload } from "@/server/uploads";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/arquivos/[id]">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return new NextResponse(null, { status: 401 });
  try {
    const { row, data } = readUpload(user.id, id);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": row.mime,
        "Content-Length": String(data.byteLength),
        // Arquivos são imutáveis (substituir gera um novo ID), mas privados.
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch (e) {
    if (e instanceof AppError) return new NextResponse(null, { status: 404 });
    throw e;
  }
}
