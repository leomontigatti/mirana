import { createFileRoute } from "@tanstack/react-router";

const missing = () => new Response(null, { status: 404 });

/** Any address under `/api` that nothing serves: a caller gets a 404, never the sign-in page. */
export const Route = createFileRoute("/api/$")({ server: { handlers: { ANY: missing } } });
