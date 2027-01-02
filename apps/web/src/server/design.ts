import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const Id = z.object({ id: z.string().min(1).max(100) });
const Reply = z.string().max(20_000);
const Step = Id.extend({ step: z.number().int().min(0).max(20) });

const getSetup = createServerFn({ method: "GET" }).handler(async () => {
	const { designSetup } = await import("./design.server");
	return designSetup();
});

export const startDesign = createServerFn({ method: "POST" })
	.validator(
		z
			.object({
				/** Null for the user's own. */
				problem: z.string().max(300).nullable(),
				own: z.object({
					title: z.string().trim().max(120),
					text: z.string().trim().max(5000),
				}),
				slug: z.string().max(300).nullable(),
				/** To have an answer to this time. */
				ask: z.string().max(1000),
			})
			.refine((d) => d.problem !== null || (d.own.title && d.own.text), {
				message: "Give your problem a name and a text.",
			}),
	)
	.handler(async ({ data }) => {
		const { startDesign } = await import("./design.server");
		return startDesign(data);
	});

const getDesign = createServerFn({ method: "GET" })
	.validator(Id)
	.handler(async ({ data }) => {
		const { oneDesign } = await import("./design.server");
		return oneDesign(data.id);
	});
export type PageDesign = NonNullable<Awaited<ReturnType<typeof getDesign>>>;

/** The room is open. Returns what happened there from another tab, too. */
export const beatDesign = createServerFn({ method: "POST" })
	.validator(Id.extend({ touched: z.boolean() }))
	.handler(async ({ data }) => {
		const { beatDesign } = await import("./design.server");
		return beatDesign(data.id, data.touched);
	});

export const submitStep = createServerFn({ method: "POST" })
	.validator(
		Step.extend({
			text: z.string().max(50_000),
			diagram: z.string().max(20_000),
		}),
	)
	.handler(async ({ data }) => {
		const { submitStep } = await import("./design.server");
		return submitStep(data.id, data.step, data.text, data.diagram);
	});

export const changeStep = createServerFn({ method: "POST" })
	.validator(Step.extend({ reply: Reply }))
	.handler(async ({ data }) => {
		const { changeStep } = await import("./design.server");
		return changeStep(data.id, data.step, data.reply);
	});

/** Opens the next step. After the last one it is saved and scored. */
export const goOn = createServerFn({ method: "POST" })
	.validator(Step.extend({ reply: Reply }))
	.handler(async ({ data }) => {
		const { goOn } = await import("./design.server");
		return goOn(data.id, data.step, data.reply);
	});

/** Returns the session it was saved as, or null when nothing was reviewed. */
export const endDesign = createServerFn({ method: "POST" })
	.validator(Id.extend({ reply: Reply }))
	.handler(async ({ data }) => {
		const { endDesign } = await import("./design.server");
		return endDesign(data.id, data.reply);
	});

export const designSetupQuery = queryOptions({
	queryKey: ["files", "designs"],
	queryFn: () => getSetup(),
	staleTime: 0,
});
// Not under "files": a change to another file must not load it again while
// someone writes.
export const designQuery = (id: string) =>
	queryOptions({
		queryKey: ["design", id],
		queryFn: () => getDesign({ data: { id } }),
		staleTime: 0,
		refetchOnWindowFocus: false,
	});
