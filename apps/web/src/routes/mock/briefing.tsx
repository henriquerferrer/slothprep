import { ROUNDS, RoundSchema } from "@slothprep/core/sessions";
import {
	keepPreviousData,
	useMutation,
	useQuery,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef } from "react";
import { z } from "zod";
import {
	Button,
	buttonClass,
	ErrorNote,
	Field,
	inputClass,
	PageHeader,
} from "#/components/ui";
import { announce } from "#/lib/announce";
import { pageTitle, problemText } from "#/lib/page";
import { briefingQuery, setupQuery } from "#/server/mock";
import { ROUND_LABEL } from "./index";

export const Route = createFileRoute("/mock/briefing")({
	validateSearch: z.object({
		/** Company slug. */
		company: z.string().max(300).optional().catch(undefined),
		round: RoundSchema.optional().catch(undefined),
	}),
	loader: ({ context }) =>
		context.connected
			? context.queryClient.ensureQueryData(setupQuery)
			: undefined,
	head: () => pageTitle("Use a voice app"),
	component: BriefingPage,
});

function BriefingPage() {
	const { company, round = "behavioral" } = Route.useSearch();
	const navigate = Route.useNavigate();
	const { data } = useSuspenseQuery(setupQuery);
	const briefing = useQuery({
		...briefingQuery(company ?? null, round),
		placeholderData: keepPreviousData,
	});
	const box = useRef<HTMLTextAreaElement>(null);
	const copy = useMutation({
		mutationFn: async (text: string) => {
			try {
				await navigator.clipboard.writeText(text);
			} catch {
				// Not allowed without a secure connection, as from a phone.
				box.current?.select();
				throw new Error(
					"The browser did not allow copying. The text is selected; copy it yourself.",
				);
			}
		},
		onSuccess: () => announce("Copied"),
	});
	const choose = (to: { company?: string; round?: string }) => {
		copy.reset();
		return navigate({
			search: (s) => ({ ...s, ...to }) as typeof s,
			replace: true,
			resetScroll: false,
		});
	};
	return (
		<>
			<PageHeader
				title="Use a voice app"
				lead="Practise out loud with the voice mode of an app you already use. Paste this briefing first. Ask for the transcript at the end and import it here to get a score."
			/>
			<div className="grid max-w-2xl gap-6 pb-10">
				<Field label="Company">
					<select
						value={company ?? ""}
						onChange={(e) => choose({ company: e.target.value || undefined })}
						className={inputClass}
					>
						<option value="">None, general practice</option>
						{data.companies.map((c) => (
							<option key={c.slug} value={c.slug}>
								{c.role ? `${c.company}, ${c.role}` : c.company}
							</option>
						))}
					</select>
				</Field>
				<Field label="Round">
					<select
						value={round}
						onChange={(e) => choose({ round: e.target.value })}
						className={inputClass}
					>
						{ROUNDS.map((r) => (
							<option key={r} value={r}>
								{ROUND_LABEL[r]}
							</option>
						))}
					</select>
				</Field>
				<p className="border-clay border-l-4 bg-sunken px-5 py-4">
					<strong>Read it before you paste it.</strong> It has parts of your CV
					and of the prep file, and whoever runs the app will get them. Contact
					details and links are taken out, and so is every line with one of the{" "}
					<Link to="/mock/names" className="underline underline-offset-4">
						names you must not say
					</Link>
					, as far as slothprep recognises them.
				</p>
				{briefing.error && <ErrorNote>{problemText(briefing.error)}</ErrorNote>}
				<Field label="Briefing">
					<textarea
						ref={box}
						readOnly
						rows={14}
						value={briefing.data ?? ""}
						className={inputClass}
					/>
				</Field>
				{copy.error && <ErrorNote>{problemText(copy.error)}</ErrorNote>}
				<div className="flex flex-wrap gap-3">
					<Button
						disabled={!briefing.data || briefing.isPlaceholderData}
						onClick={() => copy.mutate(briefing.data ?? "")}
					>
						{copy.isSuccess ? "Copied" : "Copy the briefing"}
					</Button>
					<Link to="/import" className={buttonClass({ variant: "plain" })}>
						Import the transcript
					</Link>
				</div>
			</div>
		</>
	);
}
