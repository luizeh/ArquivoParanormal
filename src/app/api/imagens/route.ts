import { NextResponse, type NextRequest } from "next/server";
import { setCharacterImage } from "@/server/characters";
import { setCampaignCover } from "@/server/covers";
import { AppError } from "@/server/errors";
import { setLoreImage } from "@/server/lore";
import { getCurrentUser } from "@/server/session";
import { MAX_UPLOAD_BYTES } from "@/server/uploads";

const TARGETS = {
  character: setCharacterImage,
  campaign: setCampaignCover,
  lore: setLoreImage,
} as const;

/** Bloqueia requisições de outros sites (CSRF): a origem precisa ser este mesmo host. */
function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

function fail(e: unknown) {
  if (e instanceof AppError) {
    const status = e.kind === "not_found" ? 404 : e.kind === "forbidden" ? 403 : 400;
    return NextResponse.json({ error: e.message }, { status });
  }
  console.error(e);
  return NextResponse.json({ error: "Não foi possível processar a imagem." }, { status: 500 });
}

async function handle(req: NextRequest, remove: boolean) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Origem não permitida." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Faça login novamente." }, { status: 401 });

  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES + 64 * 1024) return NextResponse.json({ error: "A imagem deve ter no máximo 5 MB." }, { status: 413 });

  try {
    const form = await req.formData();
    const target = String(form.get("target") ?? "") as keyof typeof TARGETS;
    const id = String(form.get("id") ?? "");
    const setter = TARGETS[target];
    if (!setter || !id) return NextResponse.json({ error: "Destino inválido." }, { status: 400 });
    if (remove) {
      setter(user.id, id, null);
      return NextResponse.json({ ok: true });
    }
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Selecione uma imagem." }, { status: 400 });
    if (file.size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "A imagem deve ter no máximo 5 MB." }, { status: 413 });
    setter(user.id, id, new Uint8Array(await file.arrayBuffer()));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  return handle(req, false);
}

export async function DELETE(req: NextRequest) {
  return handle(req, true);
}
