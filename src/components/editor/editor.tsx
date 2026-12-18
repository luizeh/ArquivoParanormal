"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { STEPS, type StepKey } from "@/lib/rules/catalog";
import { blockingForSave, validateSheet, type Issue } from "@/lib/rules/engine";
import type { Ruleset } from "@/lib/rules/ruleset";
import type { Sheet } from "@/lib/rules/sheet";
import { saveCharacterAction, submitCharacterAction } from "@/app/(app)/fichas/actions";
import { Callout, StatusBadge, cx } from "../ui";
import { Ctx, type EditorCtx } from "./context";
import { AttributesStep, ClassStep, IdentityStep, OriginStep } from "./steps-core";
import { AbilitiesStep, DetailsStep, InventoryStep, ReviewStep, SkillsStep } from "./steps-more";

export type EditorProps = {
  characterId: string;
  campaignId: string;
  campaignName: string;
  initialSheet: Sheet;
  rules: Ruleset;
  rulesVersion: number;
  rulesUpdated: boolean;
  status: string;
  changedAfterApproval: boolean;
  imageUploadId: string | null;
  role: "master" | "player";
  isOwner: boolean;
  ownerName: string;
  lastReview: { kind: string; message: string; actor_name: string } | null;
};

const IN_CREATION = ["draft", "changes_requested", "rejected"];

export function CharacterEditor(props: EditorProps) {
  const router = useRouter();
  const [sheet, setSheet] = useState<Sheet>(props.initialSheet);
  const [stepIdx, setStepIdx] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [hasImage, setHasImage] = useState(!!props.imageUploadId);
  const [saveState, setSaveState] = useState<{ kind: "idle" | "saving" | "saved" | "error"; text?: string }>({ kind: "idle" });
  const [toast, setToast] = useState<string | null>(null);
  const [serverIssues, setServerIssues] = useState<Issue[] | null>(null);
  const [submitting, startSubmit] = useTransition();
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);
  const latest = useRef(sheet);
  useEffect(() => {
    latest.current = sheet;
  }, [sheet]);

  const enforce = props.role !== "master";
  const issues = useMemo(() => validateSheet(props.rules, sheet, { hasImage }), [props.rules, sheet, hasImage]);
  const step = STEPS[stepIdx];

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3800);
  }, []);

  const update = useCallback((fn: (s: Sheet) => Sheet) => {
    setSheet((s) => fn(s));
    setDirty(true);
    setServerIssues(null);
  }, []);

  const save = useCallback(async (): Promise<boolean> => {
    if (saving.current) return false;
    saving.current = true;
    const snapshot = latest.current;
    setSaveState({ kind: "saving" });
    try {
      const r = await saveCharacterAction(props.characterId, snapshot);
      if (!r.ok) {
        const det = r.details as { issues?: Issue[] } | undefined;
        if (det?.issues) setServerIssues(det.issues);
        setSaveState({ kind: "error", text: r.error });
        notify(r.error);
        return false;
      }
      if (latest.current === snapshot) setDirty(false);
      setSaveState({ kind: "saved", text: new Date(r.data.savedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) });
      if (r.data.reopened) notify("A ficha voltou para aprovação do mestre por causa das alterações.");
      return true;
    } catch {
      setSaveState({ kind: "error", text: "Sem conexão com o servidor." });
      return false;
    } finally {
      saving.current = false;
    }
  }, [props.characterId, notify]);

  // Salvamento automático alguns segundos depois da última alteração.
  const blocking = blockingForSave(issues);
  useEffect(() => {
    if (!dirty) return;
    if (enforce && blocking.length) return;
    const t = setTimeout(() => void save(), 2500);
    return () => clearTimeout(t);
  }, [sheet, dirty, enforce, blocking.length, save]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const goTo = (idx: number) => {
    if (dirty && !(enforce && blocking.length)) void save();
    setStepIdx(Math.max(0, Math.min(STEPS.length - 1, idx)));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const canSubmit = (props.isOwner || props.role === "master") && IN_CREATION.includes(props.status);
  const submit = () =>
    startSubmit(async () => {
      const r = await submitCharacterAction(props.characterId, latest.current);
      if (!r.ok) {
        const det = r.details as { issues?: Issue[] } | undefined;
        if (det?.issues) setServerIssues(det.issues);
        notify(r.error);
        return;
      }
      setDirty(false);
      router.push(`/fichas/${props.characterId}`);
    });

  const ctx: EditorCtx = {
    sheet,
    update,
    rules: props.rules,
    issues,
    enforce,
    notify,
    characterId: props.characterId,
    imageUploadId: props.imageUploadId,
    setHasImage,
  };

  const countByStep = (k: StepKey) => issues.filter((i) => i.step === k);

  const banner = (() => {
    if (props.role === "master" && !props.isOwner)
      return <Callout tone="info" title="Editando como mestre">As regras aparecem como aviso e não bloqueiam você. Suas alterações ficam registradas no histórico da ficha.</Callout>;
    if (props.status === "approved")
      return <Callout tone="success" title="Ficha aprovada">Se você alterar algo além das anotações, a ficha volta para aprovação do mestre e as mudanças ficam registradas.</Callout>;
    if (props.status === "pending")
      return <Callout tone="warning" title="Aguardando aprovação">{props.changedAfterApproval ? "Esta ficha foi alterada depois de aprovada; o mestre verá exatamente o que mudou." : "O mestre ainda vai analisar a ficha. Alterações ficam registradas no histórico."}</Callout>;
    if ((props.status === "changes_requested" || props.status === "rejected") && props.lastReview)
      return (
        <Callout tone={props.status === "rejected" ? "danger" : "info"} title={props.status === "rejected" ? `Ficha reprovada por ${props.lastReview.actor_name}` : `${props.lastReview.actor_name} pediu alterações`}>
          {props.lastReview.message}
        </Callout>
      );
    return null;
  })();

  return (
    <Ctx.Provider value={ctx}>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <Link href={`/campanhas/${props.campaignId}/fichas`} className="text-xs text-faint hover:text-muted">
            ← {props.campaignName}
          </Link>
          <h1 className="mt-1 truncate font-display text-2xl font-bold tracking-tight sm:text-3xl">{sheet.identity.name || "Novo personagem"}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-faint">
            <StatusBadge status={props.status} changed={props.changedAfterApproval} />
            <span>Regras v{props.rulesVersion}</span>
            {!props.isOwner && <span>· Jogador: {props.ownerName}</span>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className={cx("text-xs", saveState.kind === "error" ? "text-danger" : "text-faint")} aria-live="polite">
            {saveState.kind === "saving" ? "Salvando..." : saveState.kind === "error" ? "Não salvo" : dirty ? "Alterações não salvas" : saveState.kind === "saved" ? `Salvo às ${saveState.text}` : "Tudo salvo"}
          </span>
          <button type="button" className="btn-secondary btn-sm" disabled={!dirty || saveState.kind === "saving"} onClick={() => void save()}>
            Salvar rascunho
          </button>
          <Link href={`/fichas/${props.characterId}`} className="btn-ghost btn-sm">
            Ver ficha
          </Link>
        </div>
      </div>

      <div className="space-y-3">
        {banner}
        {props.rulesUpdated && IN_CREATION.includes(props.status) && (
          <Callout tone="info">O mestre atualizou as regras de criação (agora na versão {props.rulesVersion}). Esta ficha está sendo verificada com as regras novas.</Callout>
        )}
        {serverIssues && serverIssues.length > 0 && (
          <Callout tone="danger" title="O servidor recusou a operação">
            {serverIssues.slice(0, 6).map((i) => `• ${i.message}`).join("\n")}
          </Callout>
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[15rem_1fr]">
        <nav aria-label="Etapas" className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <ol className="flex gap-1 overflow-x-auto pb-2 [scrollbar-width:none] lg:flex-col lg:overflow-visible lg:pb-0">
            {STEPS.map((s, i) => {
              const list = countByStep(s.key);
              const hard = list.some((x) => x.blocking === "always");
              const active = i === stepIdx;
              return (
                <li key={s.key} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => goTo(i)}
                    aria-current={active ? "step" : undefined}
                    className={cx(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors",
                      active ? "bg-surface-2 text-ink" : "text-muted hover:bg-white/[0.04] hover:text-ink",
                    )}
                  >
                    <span
                      className={cx(
                        "grid size-6 shrink-0 place-items-center rounded-full border text-[0.7rem] font-bold tabular-nums",
                        active ? "border-white bg-white text-black" : "border-line-strong",
                      )}
                    >
                      {i + 1}
                    </span>
                    <span className="whitespace-nowrap">{s.label}</span>
                    {s.key !== "revisao" && list.length > 0 && (
                      <span className={cx("ml-auto size-2 shrink-0 rounded-full", hard ? "bg-danger" : "bg-warning")} title={`${list.length} pendência(s)`} />
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <section key={step.key} className="card min-w-0 p-5 sm:p-7 animate-fade-up">
          {step.key === "identidade" && <IdentityStep />}
          {step.key === "atributos" && <AttributesStep />}
          {step.key === "origem" && <OriginStep />}
          {step.key === "classe" && <ClassStep />}
          {step.key === "pericias" && <SkillsStep />}
          {step.key === "habilidades" && <AbilitiesStep />}
          {step.key === "inventario" && <InventoryStep />}
          {step.key === "detalhes" && <DetailsStep />}
          {step.key === "revisao" && (
            <ReviewStep
              goTo={(k) => goTo(STEPS.findIndex((s) => s.key === k))}
              canSubmit={canSubmit}
              submitLabel={props.status === "draft" ? "Enviar para aprovação" : "Reenviar para aprovação"}
              onSubmit={submit}
              submitting={submitting}
              statusNote={!canSubmit && props.status === "pending" ? <Callout tone="info">A ficha já está com o mestre. Suas alterações são salvas e registradas automaticamente.</Callout> : undefined}
            />
          )}

          <div className="mt-8 flex items-center justify-between border-t border-line pt-5">
            <button type="button" className="btn-ghost" disabled={stepIdx === 0} onClick={() => goTo(stepIdx - 1)}>
              ← Voltar
            </button>
            {stepIdx < STEPS.length - 1 && (
              <button type="button" className="btn-primary" onClick={() => goTo(stepIdx + 1)}>
                Próximo: {STEPS[stepIdx + 1].label} →
              </button>
            )}
          </div>
        </section>
      </div>

      {toast && (
        <div role="alert" data-testid="editor-toast" className="fixed inset-x-0 bottom-5 z-50 mx-auto w-fit max-w-[92vw] rounded-xl border border-danger/40 bg-surface-2 px-4 py-3 text-sm shadow-[var(--shadow-card)] animate-fade-up">
          <span className="mr-2 text-danger">●</span>
          {toast}
        </div>
      )}
    </Ctx.Provider>
  );
}
