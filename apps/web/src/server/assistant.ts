import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const Id = z.object({ id: z.string().min(1).max(200) });

const getTalk = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { talkState } = await import("./assistant.server");
		return talkState(data.id);
	});
export type Talk = Awaited<ReturnType<typeof getTalk>>;

/** The answer as it is written. It goes on, and is kept, when the page is left. */
export const askAssistant = createServerFn({ method: "POST" })
	.validator(Id.extend({ text: z.string().max(20_000) }))
	.handler(async function* ({ data }): AsyncGenerator<string> {
		const { assistant } = await import("./assistant.server");
		const { partsOf } = await import("./mock.server");
		for await (const p of partsOf<string, void>((on) =>
			assistant().ask(data.id, data.text, on),
		)) {
			if ("part" in p) yield p.part;
		}
	});

export const talkQuery = (id: string) =>
	queryOptions({
		queryKey: ["drills", "talk", id],
		queryFn: () => getTalk({ data: { id } }),
		staleTime: 0,
		refetchInterval: (q) => (q.state.data?.asking ? 1500 : false),
	});
