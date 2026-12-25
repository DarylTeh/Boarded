import { useCallback, useState } from 'react';
import type { AirportDirectory, FlightLeg } from '../../shared/contracts';
import type { HistoryState } from '../state/useHistory';
import { draftFromForm, EMPTY_FORM, formFromLeg, type FormErrors, type LegForm } from './draft';

export interface Editing {
  /** null while adding a new flight. */
  leg: FlightLeg | null;
  form: LegForm;
  errors: FormErrors;
}

const refocus = (selector: string) =>
  setTimeout(() => document.querySelector<HTMLElement>(selector)?.focus(), 0);
const triggerOf = (leg: FlightLeg | null) =>
  leg ? `[data-edit-leg="${leg.id}"]` : '[data-add-flight]';

/** Held above the list so typed text survives scrolling and step changes. */
export function useLegEditor(history: HistoryState, airports: AirportDirectory) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const { add, update } = history;

  const open = useCallback((leg: FlightLeg | null) => {
    setEditing({ leg, form: leg ? formFromLeg(leg) : EMPTY_FORM, errors: {} });
  }, []);

  const change = useCallback((key: keyof LegForm, value: string) => {
    setEditing((e) => e && { ...e, form: { ...e.form, [key]: value } });
  }, []);

  const cancel = () => {
    if (editing) refocus(triggerOf(editing.leg));
    setEditing(null);
  };

  const save = () => {
    if (!editing) return;
    const { leg, form } = editing;
    const { draft, errors } = draftFromForm(form, airports, leg);
    if (Object.keys(errors).length) {
      setEditing({ ...editing, errors });
      return;
    }
    // On failure, bring the typed values back unless another edit has started.
    const reopen = () => setEditing((current) => current ?? { leg, form, errors: {} });
    if (!leg) add(draft, reopen);
    else if (JSON.stringify(form) !== JSON.stringify(formFromLeg(leg))) update(leg, draft, reopen);
    refocus(triggerOf(leg));
    setEditing(null);
  };

  return { editing, open, change, cancel, save };
}
export type LegEditorState = ReturnType<typeof useLegEditor>;
