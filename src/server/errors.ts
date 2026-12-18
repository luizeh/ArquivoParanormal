export type ErrorKind = "invalid" | "forbidden" | "not_found" | "conflict" | "unauthenticated";

/** Erro esperado, com mensagem segura para mostrar ao usuário. */
export class AppError extends Error {
  constructor(
    message: string,
    public kind: ErrorKind = "invalid",
    public details?: unknown,
  ) {
    super(message);
  }
}

export const forbidden = (msg = "Você não tem permissão para isso.") => new AppError(msg, "forbidden");
export const notFound = (msg = "Não encontrado.") => new AppError(msg, "not_found");
export const invalid = (msg: string, details?: unknown) => new AppError(msg, "invalid", details);

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? { data?: undefined } : { data: T }))
  | { ok: false; error: string; details?: unknown };
