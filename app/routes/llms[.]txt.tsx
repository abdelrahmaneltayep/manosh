import { llmsTxt } from "../lib/site-facts";

/** /llms.txt: plain facts about Mannon for AI assistants (see lib/site-facts). */
export const loader = () =>
  new Response(llmsTxt(), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
