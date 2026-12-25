import { ZodError } from 'zod';
import { AppErrorSchema, type AppError } from '../shared/contracts';

type Code = AppError['code'];

/**
 * An Error that also satisfies AppErrorSchema, so consumers can parse whatever InboxService throws.
 * Messages are fixed text: provider error strings may echo credentials or email content.
 */
export class ConnectorError extends Error implements AppError {
  readonly code: Code;
  readonly retryable: boolean;
  readonly module: AppError['module'];

  constructor(
    code: Code,
    message: string,
    retryable = false,
    module: AppError['module'] = 'connectors',
  ) {
    super(message);
    Object.defineProperty(this, 'message', { value: message, enumerable: true });
    this.code = code;
    this.retryable = retryable;
    this.module = module;
  }

  toAppError(): AppError {
    const { code, message, retryable, module } = this;
    return { code, message, retryable, module };
  }
}

interface ErrorShape {
  name?: unknown;
  message?: unknown;
  code?: unknown;
  status?: unknown;
  config?: unknown;
  authenticationFailed?: unknown;
  errors?: { reason?: unknown }[];
  response?: { status?: unknown; data?: { error?: unknown } };
}

const isTlsCode = (code: string) => /CERT|^ERR_TLS|^ERR_SSL|SELF_SIGNED/.test(code);

/**
 * A failure below the mail protocol. Deliberately broad: any named error code that is not an HTTP
 * status, a timeout or abort by name, or an HTTP request that never got a response.
 */
const isTransport = (e: ErrorShape) =>
  (typeof e.code === 'string' && /\D/.test(e.code)) ||
  /Abort|Timeout|Fetch/i.test(String(e.name)) ||
  (e.config !== undefined && e.response === undefined);

const unreachable = () =>
  new ConnectorError('NETWORK', 'The mail server could not be reached.', true);

function httpStatus(e: ErrorShape): number | null {
  for (const value of [e.response?.status, e.status, e.code]) {
    const status = Number(value);
    if (Number.isInteger(status) && status >= 400 && status < 600) return status;
  }
  return null;
}

/**
 * Consumers may permanently skip a message when the error is not retryable and not AUTH_. So from
 * here on, only a failure that belongs to that one message (gone, too large, unparseable) is
 * non-retryable. Anything unrecognized is retryable.
 */
function fromStatus(status: number, e: ErrorShape): ConnectorError {
  const rateLimited = (e.errors ?? []).some((x) => /rateLimit|quota/i.test(String(x.reason)));
  if (status === 429 || (status === 403 && rateLimited))
    return new ConnectorError('RATE_LIMITED', 'The mail provider is rate limiting requests.', true);
  if (status === 401)
    return new ConnectorError('AUTH_EXPIRED', 'Authorization expired. Reconnect the account.');
  if (status === 403) return new ConnectorError('AUTH_FAILED', 'The mail provider refused access.');
  if (status === 404) return new ConnectorError('NOT_FOUND', 'The message or mailbox is gone.');
  if (status === 408) return unreachable();
  return new ConnectorError('PROVIDER', 'The mail provider returned an error.', true);
}

export function toConnectorError(error: unknown): ConnectorError {
  if (error instanceof ConnectorError) return error;
  if (error instanceof ZodError)
    return new ConnectorError('VALIDATION', 'Mail data did not have the expected shape.', true);
  const known = AppErrorSchema.safeParse(error);
  if (known.success) {
    const { code, message, retryable, module } = known.data;
    return new ConnectorError(code, message, retryable, module);
  }
  const e: ErrorShape = typeof error === 'object' && error !== null ? error : {};
  if (e.authenticationFailed)
    return new ConnectorError('AUTH_FAILED', 'Sign in failed. Check the address and app password.');
  if (e.response?.data?.error === 'invalid_grant' || String(e.message).includes('invalid_grant'))
    return new ConnectorError('AUTH_EXPIRED', 'Authorization expired. Reconnect the account.');
  const code = String(e.code);
  if (code === 'ETHROTTLE')
    return new ConnectorError('RATE_LIMITED', 'The mail provider is rate limiting requests.', true);
  if (isTlsCode(code))
    return new ConnectorError('NETWORK', 'A secure connection could not be established.', true);
  const status = httpStatus(e);
  if (status !== null) return fromStatus(status, e);
  if (code === 'ENOENT')
    return new ConnectorError('NOT_FOUND', 'The mail source was not found.', true);
  if (isTransport(e)) return unreachable();
  return new ConnectorError('UNKNOWN', 'The mail operation failed.', true);
}
