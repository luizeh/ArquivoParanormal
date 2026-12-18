"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, useTransition } from "react";
import {
  MAX_DICE_PER_ROLL,
  ROLL_DICE,
  formatRoll,
  groupValue,
  physicalCount,
  type Participant,
  type RollDie,
  type RollEvent,
  type RollInput,
  type RollRecord,
} from "@/lib/dice/roll";
import { ATTRIBUTES, ATTRIBUTE_LABELS } from "@/lib/rules/catalog";
import { cx } from "@/components/ui";
import { rollDiceAction, saveDiceStyleAction } from "@/app/mesa/[id]/actions";
import type { RollableCharacter } from "@/server/dice/rolls";
import { DICE_STYLES, resolveStyle } from "./styles";
import type { DiceTableScene } from "./table-scene";

// Preferência local de som, sem quebrar a renderização no servidor.
const listeners = new Set<() => void>();
function useStored(key: string, fallback: string): [string, (v: string) => void] {
  const value = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => localStorage.getItem(key) ?? fallback,
    () => fallback,
  );
  return [
    value,
    (v) => {
      localStorage.setItem(key, v);
      listeners.forEach((l) => l());
    },
  ];
}

/** Silhuetas simples de cada dado, para os botões. */
function DieIcon({ type, className }: { type: RollDie; className?: string }) {
  const paths: Record<RollDie, string> = {
    d4: "M12 3 21 19H3Z",
    d6: "M5 5h14v14H5Z",
    d8: "M12 2 21 12 12 22 3 12Z",
    d10: "M12 2 21 10 12 22 3 10Z",
    d12: "M12 2.5 21 9l-3.4 10.5H6.4L3 9Z",
    d20: "M12 2 20.7 7v10L12 22l-8.7-5V7Z",
    d100: "M12 2 21 10 12 22 3 10Z",
  };
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" aria-hidden>
      <path d={paths[type]} />
      {type === "d100" && <path d="M15.5 6 20 10l-5 7" opacity={0.6} />}
    </svg>
  );
}

const time = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Hoje";
  if (d.toDateString() === yesterday.toDateString()) return "Ontem";
  return d.toLocaleDateString("pt-BR");
}

const who = (r: RollRecord) => (r.character ? `${r.user.name} · ${r.character.name}` : r.user.name);

function breakdown(r: RollRecord) {
  const parts = r.groups.map((g) => (g.keep ? `${g.values.join(", ")} → ${groupValue(g)}` : g.values.join(", ")));
  return parts.join(" | ") + (r.modifier ? ` ${r.modifier > 0 ? "+" : "−"} ${Math.abs(r.modifier)}` : "");
}

function HistoryList({ items }: { items: RollRecord[] }) {
  if (!items.length) return <p className="text-sm text-faint">Nenhuma rolagem ainda.</p>;
  return (
    <ul className="space-y-2">
      {items.map((h, i) => {
        const day = dayLabel(h.createdAt);
        const header = i === 0 || dayLabel(items[i - 1].createdAt) !== day ? day : null;
        return (
          <li key={h.id}>
            {header && <p className="eyebrow mt-3 mb-2 first:mt-0">{header}</p>}
            <div className="rounded-xl border border-line bg-surface px-3.5 py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate text-sm font-medium">{h.label || h.notation}</span>
                <span className="font-display text-lg font-bold">{h.total}</span>
              </div>
              <p className="truncate text-xs text-muted">{who(h)}</p>
              <p className="text-xs text-faint">
                {time(h.createdAt)} · {h.label ? `${h.notation} · ` : ""}
                {breakdown(h)}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

type Me = { id: string; name: string; role: "master" | "player" };

export function DiceRoom({
  campaignId,
  campaignName,
  me,
  initialStyle,
  characters,
}: {
  campaignId: string;
  campaignName: string;
  me: Me;
  initialStyle: string;
  characters: RollableCharacter[];
}) {
  const isMaster = me.role === "master";
  const container = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<DiceTableScene | null>(null);
  const played = useRef(new Set<string>());
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState<"connecting" | "online" | "reconnecting">("connecting");
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [history, setHistory] = useState<{ public: RollRecord[]; private: RollRecord[] }>({ public: [], private: [] });
  const [historyTab, setHistoryTab] = useState<"public" | "private">("public");
  const [selection, setSelection] = useState<Partial<Record<RollDie, number>>>({ d20: 1 });
  const [modifier, setModifier] = useState(0);
  const [visibility, setVisibility] = useState<"public" | "private">(isMaster ? "private" : "public");
  const [rollAs, setRollAs] = useState<string>(!isMaster && characters.length === 1 ? characters[0].id : "");
  const [allSkills, setAllSkills] = useState(false);
  const [style, setStyle] = useState(initialStyle || DICE_STYLES[0].id);
  const [sound, setSound] = useStored("dados:som", "1");
  const [current, setCurrent] = useState<RollEvent | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const [presetId, customBody, customNumbers] = style.split(":");
  const custom = !!customBody;
  const character = characters.find((c) => c.id === rollAs) ?? null;

  // --- Cena 3D --------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    let scene: DiceTableScene | null = null;
    import("./table-scene")
      .then((m) => m.DiceTableScene.create(container.current!, labels.current!))
      .then((s) => {
        if (cancelled) return s.dispose();
        scene = s;
        sceneRef.current = s;
        s.setSound(localStorage.getItem("dados:som") !== "0");
        setReady(true);
      })
      .catch((e) => {
        console.error(e);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      scene?.dispose();
      sceneRef.current = null;
    };
  }, []);

  // --- Rolagens (próprias e dos outros) ---------------------------------------
  const addToHistory = (r: RollRecord) =>
    setHistory((h) => {
      const key = r.visibility === "private" ? "private" : "public";
      if (h[key].some((x) => x.id === r.id)) return h;
      return { ...h, [key]: [r, ...h[key]].slice(0, 100) };
    });

  function showRoll(event: RollEvent) {
    if (played.current.has(event.id)) return;
    played.current.add(event.id);
    const scene = sceneRef.current;
    setShowResult(false);
    setCurrent(event);
    if (!scene) {
      addToHistory(event);
      setShowResult(true);
      return;
    }
    scene.play(event.id, event.playback, resolveStyle(event.style), () => {
      setShowResult(true);
      addToHistory(event);
    });
  }
  const onRemoteRoll = useEffectEvent((event: RollEvent) => showRoll(event));

  // --- Conexão ao vivo com a sala -----------------------------------------------
  const onHello = useEffectEvent((data: { history: { public: RollRecord[]; private: RollRecord[] }; participants: Participant[] }) => {
    for (const r of [...data.history.public, ...data.history.private]) played.current.add(r.id);
    setHistory(data.history);
    setParticipants(data.participants);
    setStatus("online");
  });

  useEffect(() => {
    const es = new EventSource(`/api/mesa/${campaignId}/eventos`);
    es.addEventListener("hello", (e) => onHello(JSON.parse((e as MessageEvent).data)));
    es.addEventListener("presence", (e) => setParticipants(JSON.parse((e as MessageEvent).data)));
    es.addEventListener("roll", (e) => onRemoteRoll(JSON.parse((e as MessageEvent).data)));
    es.onopen = () => setStatus("online");
    es.onerror = () => setStatus("reconnecting");
    return () => es.close();
  }, [campaignId]);

  // --- Ações ------------------------------------------------------------------
  const dice = ROLL_DICE.flatMap((type) => (selection[type] ? [{ type, count: selection[type]! }] : []));
  const totalDice = physicalCount(dice);
  const canAdd = (type: RollDie) => totalDice + (type === "d100" ? 2 : 1) <= MAX_DICE_PER_ROLL;

  function change(type: RollDie, delta: number) {
    setSelection((s) => ({ ...s, [type]: Math.max(0, (s[type] ?? 0) + delta) || undefined }));
  }

  function send(extra: Partial<RollInput>) {
    sceneRef.current?.unlockAudio();
    setError(null);
    start(async () => {
      const r = await rollDiceAction(campaignId, { dice, modifier, style, visibility, characterId: rollAs || null, ...extra });
      if (!r.ok) setError(r.error);
      else showRoll(r.data);
    });
  }

  function pickStyle(next: string) {
    setStyle(next);
    void saveDiceStyleAction(next);
  }

  const busy = pending || !ready;

  return (
    <div className="fixed inset-0 flex flex-col bg-black text-ink">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <Link href={`/campanhas/${campaignId}`} className="btn-ghost btn-sm shrink-0">
            ← Voltar
          </Link>
          <div className="min-w-0">
            <p className="eyebrow leading-none">Mesa de dados</p>
            <p className="truncate font-display text-sm font-semibold">{campaignName}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="mr-2 hidden items-center gap-1.5 text-xs text-muted sm:flex" data-testid="room-status">
            <span className={cx("size-2 rounded-full", status === "online" ? "bg-success" : "animate-pulse bg-warning")} />
            {status === "online" ? "Ao vivo" : status === "connecting" ? "Conectando…" : "Reconectando…"}
          </span>
          <button type="button" className="btn-ghost btn-sm" onClick={() => sceneRef.current?.resetCamera()} title="Voltar a câmera ao enquadramento inicial">
            Centralizar
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm"
            aria-pressed={sound === "1"}
            onClick={() => {
              const on = sound !== "1";
              setSound(on ? "1" : "0");
              sceneRef.current?.setSound(on);
              if (on) sceneRef.current?.unlockAudio();
            }}
          >
            {sound === "1" ? "Som ligado" : "Som desligado"}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="dice-room-bg relative min-h-[58vh] flex-1 overflow-hidden lg:min-h-0">
          <div ref={container} className="absolute inset-0" data-testid="dice-canvas" />
          <div ref={labels} className="pointer-events-none absolute inset-0 overflow-hidden" />
          {!ready && !failed && <div className="absolute inset-0 grid place-items-center text-sm text-faint">Preparando a mesa…</div>}
          {failed && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted">
              Não foi possível iniciar o 3D neste navegador. Verifique se a aceleração de hardware (WebGL) está ativada.
            </div>
          )}

          <div className="pointer-events-none absolute top-3 left-3 flex max-w-[70%] flex-wrap gap-1.5" data-testid="participants">
            {participants.map((p) => (
              <span key={p.userId} className="chip border-white/15 bg-black/60 text-ink backdrop-blur">
                <span className="size-1.5 rounded-full bg-success" />
                {p.name}
                {p.role === "master" && <span className="text-faint">· mestre</span>}
              </span>
            ))}
          </div>

          {current && !showResult && current.user.id !== me.id && (
            <p className="pointer-events-none absolute top-12 left-3 text-xs text-muted animate-fade-in">{who(current)} está rolando…</p>
          )}

          <div
            className={cx(
              "pointer-events-none absolute bottom-4 left-4 transition-all duration-500 ease-[var(--ease-out-soft)]",
              showResult && current ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0",
            )}
            data-testid="dice-result"
            aria-live="polite"
          >
            {current && (
              <div className="max-w-sm rounded-2xl border border-line bg-black/75 px-5 py-4 shadow-[var(--shadow-glow)] backdrop-blur-md">
                <p className="flex items-center gap-2 text-xs text-muted">
                  <span className="truncate">{who(current)}</span>
                  {current.visibility === "private" && <span className="chip shrink-0 border-violet/40 text-violet">Secreta · só você vê</span>}
                </p>
                {current.label && <p className="mt-1 text-sm font-medium">{current.label}</p>}
                <p className="mt-1 font-display text-4xl font-bold tracking-tight" data-testid="dice-total">
                  {current.total}
                </p>
                <p className="mt-1 text-xs text-faint">
                  {current.notation} · {breakdown(current)}
                </p>
              </div>
            )}
          </div>
        </div>

        <aside className="w-full shrink-0 overflow-y-auto border-t border-line bg-bg-soft lg:w-[23rem] lg:border-t-0 lg:border-l">
          <section className="space-y-4 border-b border-line p-5">
            <div>
              <label className="label" htmlFor="roll-as">
                Rolar como
              </label>
              <select id="roll-as" className="input" value={rollAs} onChange={(e) => setRollAs(e.target.value)}>
                <option value="">{isMaster ? "Mestre" : `${me.name} (sem personagem)`}</option>
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {isMaster ? ` — ${c.owner}` : ""}
                  </option>
                ))}
              </select>
            </div>

            {isMaster && (
              <div>
                <p className="label">Quem vê a rolagem</p>
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-line p-1" role="radiogroup">
                  {(["private", "public"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={visibility === v}
                      onClick={() => setVisibility(v)}
                      className={cx("rounded-lg px-3 py-1.5 text-sm font-medium transition-colors", visibility === v ? "bg-white text-black" : "text-muted hover:text-ink")}
                    >
                      {v === "private" ? "Secreta" : "Pública"}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[0.7rem] text-faint">
                  {visibility === "private" ? "Os jogadores não recebem nada desta rolagem: nem os dados, nem o resultado." : "Todos na sala veem os dados e o resultado."}
                </p>
              </div>
            )}
          </section>

          {character && (
            <section className="border-b border-line p-5" data-testid="tests">
              <p className="label">Testes de {character.name}</p>
              <div className="grid grid-cols-5 gap-1.5">
                {ATTRIBUTES.map((a) => (
                  <button
                    key={a}
                    type="button"
                    disabled={busy}
                    onClick={() => send({ test: { attribute: a } })}
                    className="rounded-xl border border-line py-2 text-center transition-colors hover:border-line-strong disabled:opacity-40"
                    title={`Teste de ${ATTRIBUTE_LABELS[a].name}`}
                  >
                    <span className="block text-[0.65rem] font-semibold text-faint">{ATTRIBUTE_LABELS[a].short}</span>
                    <span className="block font-display text-lg font-bold">{character.attributes[a]}</span>
                  </button>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {character.skills
                  .filter((s) => allSkills || s.bonus > 0)
                  .map((s) => (
                    <button key={s.key} type="button" disabled={busy} onClick={() => send({ test: { skill: s.key } })} className="chip transition-colors hover:border-line-strong hover:text-ink disabled:opacity-40">
                      {s.name}
                      <span className="text-faint">{s.bonus ? `+${s.bonus}` : ATTRIBUTE_LABELS[s.attr].short}</span>
                    </button>
                  ))}
              </div>
              <button type="button" className="mt-2 text-xs text-muted underline-offset-2 hover:underline" onClick={() => setAllSkills((v) => !v)}>
                {allSkills ? "Mostrar só as treinadas" : "Mostrar todas as perícias"}
              </button>
              <p className="mt-2 text-[0.7rem] text-faint">Rola tantos d20 quanto o atributo e fica com o maior (atributo 0: 2d20, fica com o menor), mais o bônus da perícia e o modificador abaixo.</p>
            </section>
          )}

          <section className="border-b border-line p-5">
            <p className="label">Dados</p>
            <div className="grid grid-cols-4 gap-2">
              {ROLL_DICE.map((type) => {
                const count = selection[type] ?? 0;
                return (
                  <div key={type} className="relative">
                    <button
                      type="button"
                      onClick={() => change(type, 1)}
                      disabled={!canAdd(type)}
                      className={cx(
                        "flex w-full flex-col items-center gap-1 rounded-xl border py-2.5 text-xs font-semibold transition-colors disabled:opacity-40",
                        count ? "border-white/40 bg-surface-2 text-ink" : "border-line text-muted hover:border-line-strong hover:text-ink",
                      )}
                      aria-label={`Adicionar ${type}`}
                    >
                      <DieIcon type={type} className="size-6" />
                      {type.toUpperCase()}
                    </button>
                    {count > 0 && (
                      <button
                        type="button"
                        onClick={() => change(type, -1)}
                        className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-white text-[0.65rem] font-bold text-black"
                        aria-label={`Remover um ${type}`}
                        title="Remover um"
                      >
                        {count}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[0.7rem] text-faint">Clique para adicionar; clique no número para tirar um. Até {MAX_DICE_PER_ROLL} dados (o d100 usa dois).</p>

            <label className="label mt-4" htmlFor="mod">
              Modificador
            </label>
            <div className="flex items-center gap-1.5">
              <button type="button" className="btn-secondary btn-sm" onClick={() => setModifier((m) => Math.max(-99, m - 1))} aria-label="Diminuir modificador">
                −
              </button>
              <input
                id="mod"
                type="number"
                className="input text-center"
                value={modifier}
                onChange={(e) => setModifier(Math.max(-999, Math.min(999, Math.trunc(Number(e.target.value) || 0))))}
              />
              <button type="button" className="btn-secondary btn-sm" onClick={() => setModifier((m) => Math.min(99, m + 1))} aria-label="Aumentar modificador">
                +
              </button>
            </div>

            <p className="mt-4 font-display text-lg font-semibold" data-testid="dice-notation">
              {dice.length ? formatRoll({ dice, modifier }) : "Nenhum dado"}
            </p>
            {error && <p className="mt-2 text-sm text-danger">{error}</p>}
            <div className="mt-3 flex gap-2">
              <button type="button" className="btn-primary flex-1" onClick={() => send({})} disabled={busy || !dice.length}>
                {pending ? "Lançando…" : isMaster && visibility === "private" ? "Lançar em segredo" : "Lançar"}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  sceneRef.current?.clear();
                  setShowResult(false);
                }}
                disabled={!ready}
              >
                Recolher
              </button>
            </div>
          </section>

          <section className="border-b border-line p-5">
            <p className="label">Aparência dos seus dados</p>
            <div className="grid grid-cols-3 gap-2">
              {DICE_STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => pickStyle(custom ? `${s.id}:${customBody}:${customNumbers}` : s.id)}
                  className={cx(
                    "flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition-colors",
                    s.id === presetId ? "border-white/45 bg-surface-2 text-ink" : "border-line text-muted hover:border-line-strong hover:text-ink",
                  )}
                  aria-pressed={s.id === presetId}
                >
                  <span className="relative size-5 shrink-0 rounded-md border border-white/15" style={{ background: s.swatch[0] }}>
                    <span className="absolute right-0.5 bottom-0.5 size-1.5 rounded-full" style={{ background: s.swatch[1] }} />
                  </span>
                  {s.name}
                </button>
              ))}
            </div>
            <label className="mt-3 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={custom}
                onChange={(e) => {
                  const base = resolveStyle(presetId);
                  pickStyle(e.target.checked ? `${presetId}:${base.swatch[0].toLowerCase()}:${base.numbers.color.toLowerCase()}` : presetId);
                }}
              />
              Cores próprias
            </label>
            {custom && (
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-muted">
                <label className="flex items-center gap-2">
                  <input type="color" value={customBody} onChange={(e) => pickStyle(`${presetId}:${e.target.value.toLowerCase()}:${customNumbers}`)} className="h-8 w-10 cursor-pointer rounded border border-line bg-transparent" />
                  Corpo
                </label>
                <label className="flex items-center gap-2">
                  <input type="color" value={customNumbers} onChange={(e) => pickStyle(`${presetId}:${customBody}:${e.target.value.toLowerCase()}`)} className="h-8 w-10 cursor-pointer rounded border border-line bg-transparent" />
                  Números
                </label>
              </div>
            )}
            <p className="mt-2 text-[0.7rem] text-faint">Todos na sala veem seus dados com esta aparência. Ela não muda o resultado, que é sorteado no servidor.</p>
          </section>

          <section className="p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="label mb-0">Histórico</p>
              {isMaster && (
                <div className="flex gap-1 text-xs">
                  {(["public", "private"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setHistoryTab(t)}
                      className={cx("rounded-lg px-2.5 py-1 transition-colors", historyTab === t ? "bg-surface-2 text-ink" : "text-muted hover:text-ink")}
                    >
                      {t === "public" ? "Mesa" : `Secretas (${history.private.length})`}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div data-testid={`history-${historyTab}`}>
              <HistoryList items={historyTab === "private" && isMaster ? history.private : history.public} />
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
