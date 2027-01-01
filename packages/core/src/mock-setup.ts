import { z } from "zod";
import { RoundSchema } from "./sessions";

// Apart from mock.ts because the browser needs it and must not get node:fs.

export const MockSetupSchema = z.object({
	company: z.string().trim().max(200),
	role: z.string().trim().max(200),
	round: RoundSchema,
	interviewer: z.string().trim().max(200),
	style: z.enum(["friendly", "neutral", "tough"]),
	questions: z.number().int().min(1).max(12),
	minutes: z.number().int().min(5).max(90),
	/** Questions the interviewer must ask, in this order, before its own. */
	focus: z.array(z.string().trim().min(1).max(1000)).max(12),
});
export type MockSetup = z.infer<typeof MockSetupSchema>;
