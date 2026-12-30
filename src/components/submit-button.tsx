"use client";
import { useFormStatus } from "react-dom";

export function SubmitButton({ children, quiet = false }: { children: React.ReactNode; quiet?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={quiet ? "quiet" : "main"} disabled={pending}>
      {children}
    </button>
  );
}
