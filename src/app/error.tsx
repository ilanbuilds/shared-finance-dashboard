"use client";
import { PROBLEMS } from "@/lib/problem-list";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const problem = PROBLEMS[error.digest ?? ""];
  return (
    <main className="alone">
      <div className="panel">
      <h1>{problem ? problem.cause : "Something went wrong"}</h1>
      <p>{problem ? problem.fix : "Try again. If it continues, ask Claude to look at the error log."}</p>
      {problem && <p className="muted">Service: {problem.service}</p>}
      <p><button className="main" onClick={() => { reset(); location.reload(); }}>Try again</button></p>
      </div>
    </main>
  );
}
