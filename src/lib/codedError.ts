import { zhErrors, type ErrorCode, type ErrorParams } from '../i18n/errors.zh.ts'

/**
 * An error the page can show in either language: it carries a code and its
 * parameters. `message` is the Chinese text (what the local services send
 * along with the code).
 */
export class CodedError extends Error {
  readonly code: ErrorCode
  readonly params: ErrorParams

  constructor(code: ErrorCode, params: ErrorParams = {}, cause?: Error) {
    super(zhErrors[code](params, params.detail === undefined ? cause?.message ?? '' : String(params.detail)), cause ? { cause } : undefined)
    this.code = code
    this.params = params
  }
}

export type ErrorBody = { error?: string; code?: string; params?: ErrorParams }

/** What a local service answers for an error: the readable text plus, when known, its code. */
export function errorBody(error: unknown, fallback: ErrorCode): ErrorBody {
  if (error instanceof CodedError) return { error: error.message, code: error.code, params: error.params }
  if (error instanceof Error) return { error: error.message }
  return errorBody(new CodedError(fallback), fallback)
}

/** The error behind a service's answer; answers without a code keep their own text. */
export function errorFromBody(body: ErrorBody | undefined, fallback: ErrorCode): Error {
  if (body?.code && body.code in zhErrors) return new CodedError(body.code as ErrorCode, body.params ?? {})
  return body?.error ? new Error(body.error) : new CodedError(fallback)
}
