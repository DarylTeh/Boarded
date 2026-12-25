import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  FlightHistoryService,
  FlightLeg,
  HistorySnapshot,
  LegDraft,
  UserStatus,
} from '../../shared/contracts';
import { safeMessage } from '../errors';
import { showToast, type ToastBus } from '../toast/toast-bus';
import {
  addPatch,
  deletePatch,
  draftOf,
  restorePatch,
  updatePatch,
  type Patch,
} from './history-ops';

export const PENDING_PREFIX = 'pending-';
interface Pending {
  id: number;
  patch: Patch;
}
interface UndoEntry {
  id: number;
  label: string;
  run: () => void;
}

/**
 * Optimistic history. The view is the last confirmed snapshot plus pending patches, and service
 * calls run one at a time, so a failed call rolls back only its own patch.
 */
export function useHistory(history: FlightHistoryService, bus: ToastBus) {
  const [confirmed, setConfirmed] = useState<HistorySnapshot | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const confirmedRef = useRef<HistorySnapshot>({ legs: [], trips: [] });
  const undoRef = useRef<UndoEntry[]>([]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const counter = useRef(0);

  const accept = useCallback((snapshot: HistorySnapshot) => {
    confirmedRef.current = snapshot;
    setConfirmed(snapshot);
  }, []);
  const setUndo = useCallback((next: UndoEntry[]) => {
    undoRef.current = next;
    setUndoStack(next);
  }, []);

  const reload = useCallback(() => {
    queue.current = queue.current.then(() =>
      history.snapshot().then(
        (s) => {
          setLoadError(null);
          accept(s);
        },
        (e: unknown) => setLoadError(safeMessage(e, 'Could not load your flight history.')),
      ),
    );
  }, [history, accept]);

  useEffect(reload, [reload]);

  const run = useCallback(
    (
      patch: Patch,
      call: () => Promise<HistorySnapshot>,
      hooks: { ok?: (before: HistorySnapshot, after: HistorySnapshot) => void; fail?: () => void },
    ) => {
      const id = ++counter.current;
      setPending((p) => [...p, { id, patch }]);
      const settle = () => setPending((p) => p.filter((o) => o.id !== id));
      queue.current = queue.current.then(async () => {
        try {
          const before = confirmedRef.current;
          const after = await call();
          accept(after);
          settle();
          hooks.ok?.(before, after);
        } catch (e) {
          settle();
          hooks.fail?.();
          showToast(
            bus,
            `history-${id}`,
            'error',
            'Change reverted',
            safeMessage(e, 'The change could not be saved.'),
          );
        }
      });
    },
    [accept, bus],
  );

  const pushUndo = useCallback(
    (label: string, action: () => void) => {
      const id = ++counter.current;
      setUndo([...undoRef.current, { id, label, run: action }]);
      return () => setUndo(undoRef.current.filter((u) => u.id !== id));
    },
    [setUndo],
  );

  const add = useCallback(
    (draft: LegDraft, onFail?: () => void) => {
      const tempId = `${PENDING_PREFIX}${++counter.current}`;
      run(addPatch(tempId, draft), () => history.addLeg(draft), {
        ...(onFail && { fail: onFail }),
        ok: (before, after) => {
          const known = new Set(before.legs.map((l) => l.id));
          const added = after.legs.find((l) => !known.has(l.id));
          if (!added) return;
          pushUndo('add flight', () =>
            run(deletePatch(added.id), () => history.deleteLeg(added.id), {}),
          );
        },
      });
    },
    [history, run, pushUndo],
  );

  const update = useCallback(
    (leg: FlightLeg, draft: LegDraft, onFail?: () => void) => {
      const previous = draftOf(leg);
      const drop = pushUndo('edit flight', () =>
        run(updatePatch(leg.id, previous), () => history.updateLeg(leg.id, previous), {}),
      );
      run(updatePatch(leg.id, draft), () => history.updateLeg(leg.id, draft), {
        fail: () => {
          drop();
          onFail?.();
        },
      });
    },
    [history, run, pushUndo],
  );

  const remove = useCallback(
    (leg: FlightLeg) => {
      const drop = pushUndo('delete flight', () =>
        run(restorePatch(leg), () => history.restoreLeg(leg.id), {}),
      );
      run(deletePatch(leg.id), () => history.deleteLeg(leg.id), { fail: drop });
    },
    [history, run, pushUndo],
  );

  const review = useCallback(
    (leg: FlightLeg) =>
      run(
        (s) => ({
          ...s,
          legs: s.legs.map((l) => (l.id === leg.id ? { ...l, needsReview: false } : l)),
        }),
        () => history.markReviewed(leg.id),
        {},
      ),
    [history, run],
  );

  const setStatus = useCallback(
    (leg: FlightLeg, status: UserStatus | null) =>
      run(
        (s) => ({
          ...s,
          legs: s.legs.map((l) =>
            l.id === leg.id
              ? {
                  ...l,
                  status: status ?? l.status,
                  userStatus: status,
                  needsReview: status ? l.missingFields.length > 0 : l.needsReview,
                }
              : l,
          ),
        }),
        () => history.setStatus(leg.id, status),
        {},
      ),
    [history, run],
  );

  const undo = useCallback(() => {
    const entry = undoRef.current.at(-1);
    if (!entry) return;
    setUndo(undoRef.current.slice(0, -1));
    entry.run();
  }, [setUndo]);

  const view = useMemo(() => {
    const merged = pending.reduce((s, op) => op.patch(s), confirmed ?? { legs: [], trips: [] });
    return { legs: merged.legs.filter((l) => l.deletedAt === null), trips: merged.trips };
  }, [confirmed, pending]);

  return {
    legs: view.legs,
    trips: view.trips,
    loading: confirmed === null && loadError === null,
    saving: pending.length > 0,
    loadError,
    undoLabel: undoStack.at(-1)?.label ?? null,
    reload,
    add,
    update,
    remove,
    review,
    setStatus,
    undo,
  };
}
export type HistoryState = ReturnType<typeof useHistory>;
