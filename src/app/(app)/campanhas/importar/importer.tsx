"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Callout, Card, SectionTitle } from "@/components/ui";
import { importCrisAction, type ImportState } from "./actions";

type Raw = Record<string, unknown>;
type Option = { key: string; label: string; detail: string; characters: Raw[]; payload: () => string; choice: "campaign" | "own" };

const MAX_PAYLOAD = 1_900_000;
const text = (v: unknown) => (typeof v === "string" ? v : "");
const arr = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((x): x is Raw => !!x && typeof x === "object") : []);

/** Remove o que o importador não usa (as descrições das perícias são longas e iguais em todas as fichas). */
function slim(c: Raw): Raw {
  return { ...c, skills: arr(c.skills).map((s) => ({ name: s.name, attribute: s.attribute, trainingDegree: s.trainingDegree })) };
}

function readOptions(data: unknown): Option[] {
  if (!data || typeof data !== "object" || (data as Raw).source !== "cris") throw new Error("Este arquivo não veio do script de exportação do C.R.I.S.");
  const d = data as Raw;
  const options: Option[] = arr(d.campaigns).map((c, i) => {
    const characters = arr(c.characters);
    return {
      key: `c${i}`,
      label: text(c.name) || "Campanha sem nome",
      detail: `${characters.length} ficha(s)${c.accessNote ? ` · ${text(c.accessNote)}` : ""}`,
      characters,
      choice: "campaign" as const,
      payload: () => JSON.stringify({ source: "cris", campaigns: [{ ...c, characters: characters.map(slim) }], ownCharacters: [] }),
    };
  });
  const own = arr(d.ownCharacters);
  if (own.length)
    options.push({
      key: "own",
      label: "Fichas fora dessas campanhas",
      detail: `${own.length} ficha(s) sua(s) · vira uma campanha nova chamada "Fichas importadas do C.R.I.S."`,
      characters: own,
      choice: "own",
      payload: () => JSON.stringify({ source: "cris", campaigns: [], ownCharacters: own.map(slim) }),
    });
  return options;
}

export function CrisImporter() {
  const [options, setOptions] = useState<Option[] | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [images, setImages] = useState(true);
  const [state, setState] = useState<ImportState>({});
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  const option = options?.find((o) => o.key === selected) ?? null;

  async function onFile(file: File | undefined) {
    setOptions(null);
    setSelected(null);
    setState({});
    setFileError(null);
    if (!file) return;
    try {
      const opts = readOptions(JSON.parse(await file.text()));
      if (!opts.length) throw new Error("O arquivo não tem campanhas nem fichas.");
      setOptions(opts);
      setSelected(opts[0].key);
    } catch (e) {
      setFileError(e instanceof SyntaxError ? "O arquivo não é um JSON válido." : (e as Error).message);
    }
  }

  async function copyScript() {
    const res = await fetch("/exportar-cris.js");
    await navigator.clipboard.writeText(await res.text());
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  function submit() {
    if (!option) return;
    const payload = option.payload();
    if (payload.length > MAX_PAYLOAD) {
      setState({ error: "Esta campanha é grande demais para importar de uma vez. Fale com quem administra o sistema." });
      return;
    }
    setState({});
    start(async () => setState(await importCrisAction(payload, option.choice, images)));
  }

  if (state.result) {
    const r = state.result;
    return (
      <Card>
        <Callout tone="success" title="Importação concluída">
          {r.characters} ficha(s) importada(s){r.images ? `, ${r.images} imagem(ns)` : ""}.
        </Callout>
        {r.warnings.map((w) => (
          <p key={w} className="mt-3 text-sm text-warning">
            {w}
          </p>
        ))}
        <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm text-muted">
          <li>As fichas entram como aprovadas e ficam no seu nome. Na aba Fichas você pode vinculá-las aos jogadores depois de convidá-los.</li>
          <li>As regras da campanha foram criadas a partir do modelo Ordem Paranormal, com PV/PE/SAN manuais para manter os valores do C.R.I.S. Revise-as na aba Regras.</li>
        </ul>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href={`/campanhas/${r.campaignId}`} className="btn-primary">
            Abrir campanha
          </Link>
          <button type="button" className="btn-secondary" onClick={() => { setState({}); setOptions(null); }}>
            Importar outra
          </button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Card>
        <SectionTitle hint="O script roda no seu navegador, com o seu login do C.R.I.S., e só lê os seus dados.">1. Exporte do C.R.I.S.</SectionTitle>
        <ol className="list-decimal space-y-2 pl-5 text-sm text-muted">
          <li>
            Abra <span className="text-ink">crisordemparanormal.com</span> e entre na sua conta.
          </li>
          <li>
            Com o site aberto, aperte <kbd className="chip">F12</kbd> e vá na aba <span className="text-ink">Console</span>.
          </li>
          <li>Copie o script abaixo, cole no console e aperte Enter. Se o navegador pedir, digite &quot;allow pasting&quot; antes de colar.</li>
          <li>Um arquivo <span className="text-ink">cris-exportacao-….json</span> será baixado.</li>
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-sm" onClick={copyScript}>
            {copied ? "Script copiado!" : "Copiar script"}
          </button>
          <a href="/exportar-cris.js" target="_blank" className="btn-ghost btn-sm">
            Ver o script
          </a>
        </div>
      </Card>

      <Card>
        <SectionTitle>2. Envie o arquivo</SectionTitle>
        <input type="file" accept="application/json,.json" className="input" data-testid="cris-file" onChange={(e) => onFile(e.target.files?.[0])} />
        {fileError && <p className="mt-3 text-sm text-danger">{fileError}</p>}

        {options && (
          <div className="mt-5 space-y-2">
            <p className="label">O que importar</p>
            {options.map((o) => (
              <label key={o.key} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${selected === o.key ? "border-white/40 bg-surface-2" : "border-line hover:border-line-strong"}`}>
                <input type="radio" name="cris-option" className="mt-1" checked={selected === o.key} onChange={() => setSelected(o.key)} />
                <span>
                  <span className="block font-medium">{o.label}</span>
                  <span className="block text-xs text-faint">{o.detail}</span>
                </span>
              </label>
            ))}
          </div>
        )}

        {option && (
          <div className="mt-5">
            <p className="label">Fichas</p>
            {option.characters.length ? (
              <ul className="flex flex-wrap gap-2">
                {option.characters.map((c, i) => (
                  <li key={i} className="chip">
                    {text(c.name) || "Sem nome"}
                    {text(c.className) && <span className="text-faint"> · {text(c.className)}</span>}
                    {text(c.nex) && <span className="text-faint"> · {text(c.nex)}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-faint">Nenhuma ficha. Só a campanha será criada.</p>
            )}
            <label className="mt-5 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={images} onChange={(e) => setImages(e.target.checked)} />
              Copiar as imagens das fichas e a capa
            </label>
            {state.error && <p className="mt-3 text-sm text-danger">{state.error}</p>}
            <button type="button" className="btn-primary mt-5" disabled={pending} onClick={submit}>
              {pending ? "Importando…" : "Importar como nova campanha"}
            </button>
          </div>
        )}
      </Card>
    </div>
  );
}
