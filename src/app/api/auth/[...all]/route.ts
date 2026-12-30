import { auth } from "@/lib/auth";
import { isDemo } from "@/lib/session";

// The demo has no accounts, so sign-in doesn't exist there
const handle = (request: Request) =>
  isDemo() ? new Response("Not found", { status: 404 }) : auth().handler(request);

export { handle as GET, handle as POST };
