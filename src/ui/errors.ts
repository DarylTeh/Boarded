import { AppErrorSchema } from '../shared/contracts';

/** Only AppError messages are known to be safe to display; anything else gets the fallback. */
export function safeMessage(error: unknown, fallback: string): string {
  const parsed = AppErrorSchema.safeParse(error);
  return parsed.success ? parsed.data.message : fallback;
}
