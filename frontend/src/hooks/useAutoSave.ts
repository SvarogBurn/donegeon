import { useCallback, useEffect, useRef, useState } from "react";

/**
 * A field that saves by itself: a moment after the typing stops (`delay` ms; null = only when left), when it is left,
 * and when it goes away. One save at a time, the latest text winning. While the field has the focus, the saved value
 * coming back doesn't overwrite what is being typed. `required`: an empty field isn't saved (and goes back to the saved
 * value when left). A refusal is kept in `error` until a save goes through.
 */
export function useAutoSave(value: string, onSave: (text: string) => Promise<unknown>, { delay = 600, required = false }: { delay?: number | null; required?: boolean } = {}) {
  const [draft, setDraft] = useState(value);
  const [was, setWas] = useState(value);
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const latest = useRef({ draft, onSave, required });
  latest.current = { draft, onSave, required };
  /** The text last saved, or being saved. */
  const sent = useRef(value.trim());
  const busy = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The saved value changed (the server's answer, or someone else's change): the field follows unless it is being typed in.
  if (value !== was) {
    setWas(value);
    if (!focused) {
      setDraft(value);
      if (!busy.current) sent.current = value.trim();
    }
  }

  const flush = useCallback(function flushNow() {
    clearTimeout(timer.current);
    const text = latest.current.draft.trim();
    if (text === sent.current || (latest.current.required && !text)) return;
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    const before = sent.current;
    sent.current = text;
    latest.current
      .onSave(text)
      .then(
        () => (setError(null), setSaved(true)),
        (err: Error) => ((sent.current = before), setError(err.message)),
      )
      .finally(() => {
        busy.current = false;
        if (again.current) {
          again.current = false;
          flushNow();
        }
      });
  }, []);

  // Gone (the page left, the row taken away): what was typed is saved all the same.
  useEffect(() => () => flush(), [flush]);

  return {
    draft,
    error,
    /** Saved since it was last typed in. */
    saved: saved && draft.trim() === sent.current,
    onChange: (text: string) => {
      setDraft(text);
      setSaved(false);
      clearTimeout(timer.current);
      if (delay !== null) timer.current = setTimeout(flush, delay);
    },
    onFocus: () => setFocused(true),
    onBlur: () => {
      setFocused(false);
      if (required && !draft.trim()) setDraft(value);
      flush();
    },
  };
}
