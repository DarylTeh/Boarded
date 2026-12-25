import type { InboxService } from '../shared/contracts';
import { buildInboxService, type InboxServiceOptions } from './service';

export function createInboxService(options: InboxServiceOptions): InboxService {
  return buildInboxService(options);
}
export type { InboxServiceOptions };
