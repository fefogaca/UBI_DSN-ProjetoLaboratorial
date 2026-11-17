// Erros HTTP partilhados (sem dependências externas).
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const notFound = (what = "Recurso") => new HttpError(404, `${what} não encontrado`);
export const badRequest = (msg, details) => new HttpError(400, msg, details);
