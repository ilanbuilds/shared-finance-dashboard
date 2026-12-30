import Link from "next/link";

export default function NotFound() {
  return (
    <main className="alone">
      <div className="panel">
      <h1>This page doesn't exist</h1>
      <p><Link href="/">Go to the overview</Link></p>
      </div>
    </main>
  );
}
