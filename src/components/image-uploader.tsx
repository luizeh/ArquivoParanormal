"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { cx } from "./ui";

const ACCEPT = "image/png,image/jpeg,image/webp,image/gif";
const MAX = 5 * 1024 * 1024;

/**
 * Upload com pré-visualização imediata, substituição e exclusão.
 * A imagem é gravada no servidor assim que escolhida; o arquivo anterior é apagado.
 */
export function ImageUploader({
  target,
  id,
  uploadId,
  label = "Imagem",
  shape = "portrait",
  onChange,
}: {
  target: "character" | "campaign" | "lore";
  id: string;
  uploadId: string | null;
  label?: string;
  shape?: "portrait" | "cover";
  onChange?: (hasImage: boolean) => void;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  // Pré-visualização local vale só enquanto o servidor ainda não devolveu a nova imagem.
  const [override, setOverride] = useState<{ base: string | null; url: string | null } | null>(null);
  const preview = override && override.base === uploadId ? override.url : uploadId ? `/api/arquivos/${uploadId}` : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  async function send(file: File | null) {
    setError(null);
    if (file) {
      if (!ACCEPT.split(",").includes(file.type)) return setError("Formato não suportado. Envie PNG, JPG, WEBP ou GIF.");
      if (file.size > MAX) return setError("A imagem deve ter no máximo 5 MB.");
    }
    const local = file ? URL.createObjectURL(file) : null;
    setOverride({ base: uploadId, url: local });
    setBusy(true);
    const body = new FormData();
    body.set("target", target);
    body.set("id", id);
    if (file) body.set("file", file);
    try {
      const res = await fetch("/api/imagens", { method: file ? "POST" : "DELETE", body });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Falha no envio.");
      onChange?.(!!file);
      router.refresh();
    } catch (e) {
      setOverride(null);
      setError(e instanceof Error ? e.message : "Falha no envio.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div>
      <p className="label">{label}</p>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) send(f);
        }}
        className={cx(
          "group relative overflow-hidden rounded-[var(--radius-card)] border border-dashed bg-bg-soft transition-colors",
          shape === "portrait" ? "aspect-[3/4] w-full max-w-56" : "aspect-[16/6] w-full",
          dragging ? "border-white/60 bg-surface-2" : "border-line-strong",
        )}
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Pré-visualização" className={cx("size-full object-cover transition-opacity", busy && "opacity-50")} />
        ) : (
          <button type="button" onClick={() => input.current?.click()} className="grid size-full place-items-center px-4 text-center text-xs text-faint hover:text-muted">
            <span>
              <span className="mx-auto mb-2 grid size-10 place-items-center rounded-full border border-line-strong text-lg">+</span>
              Clique ou arraste uma imagem
              <br />
              PNG, JPG, WEBP ou GIF · até 5 MB
            </span>
          </button>
        )}
        {busy && <div className="absolute inset-x-0 bottom-0 h-0.5 animate-pulse bg-white/70" />}
      </div>
      <input ref={input} type="file" accept={ACCEPT} className="hidden" onChange={(e) => send(e.target.files?.[0] ?? null)} />
      {preview && (
        <div className="mt-2 flex gap-2">
          <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => input.current?.click()}>
            Substituir
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm text-danger hover:text-danger"
            disabled={busy}
            onClick={() => {
              if (confirm("Remover esta imagem?")) send(null);
            }}
          >
            Remover
          </button>
        </div>
      )}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
