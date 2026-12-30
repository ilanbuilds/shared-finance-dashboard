"use client";
import { startTransition, useActionState, useEffect, useRef } from "react";
import type { Result } from "@/app/actions";

/**
 * Connects a form to one of the saves. React normally empties a form after
 * every submit, even a refused one, which loses what was typed and can switch
 * a menu back to its first choice. This keeps it, unless `clear` is set and
 * the save worked.
 */
export function useSave(action: (_: Result | null, form: FormData) => Promise<Result>, clear = false) {
  const [result, run] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (clear && result?.ok) ref.current?.reset();
  }, [clear, result]);
  const onSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => run(data));
  };
  return [result, { ref, action: run, onSubmit }] as const;
}
