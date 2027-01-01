import type { QueryClient } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { AppShell } from "#/components/app-shell";
import { Empty, PageHeader } from "#/components/ui";
import { careerOpsStatusQuery } from "#/server/career-ops";
import appCss from "../styles.css?url";

const Devtools = import.meta.env.DEV
	? lazy(() => import("../integrations/devtools"))
	: () => null;

interface RouterContext {
	queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
	beforeLoad: async ({ context }) => {
		const status =
			await context.queryClient.ensureQueryData(careerOpsStatusQuery);
		return { connected: status.state === "ok" };
	},
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1, viewport-fit=cover",
			},
			{ title: "slothprep" },
			{
				name: "description",
				content:
					"Interview practice built on career-ops: stories, company prep, timed drills and mock interviews.",
			},
		],
		links: [{ rel: "stylesheet", href: appCss }],
	}),
	shellComponent: RootDocument,
	component: Root,
});

function Root() {
	const { data: status } = useQuery(careerOpsStatusQuery);
	return (
		<AppShell>
			{!status || status.state === "ok" ? (
				<Outlet />
			) : (
				<Connect status={status} />
			)}
		</AppShell>
	);
}

function Connect({
	status,
}: {
	status: { state: string; root?: string; missing?: string[] };
}) {
	return (
		<>
			<PageHeader
				title="Connect your career-ops folder"
				lead="slothprep reads your stories, prep files and sessions from there."
			/>
			<Empty>
				{status.state === "unset" && (
					<p>
						Set <code>CAREER_OPS_DIR</code> in the <code>.env</code> file to the
						folder that holds career-ops, then restart slothprep.
					</p>
				)}
				{status.state === "missing" && (
					<p>
						There is no folder at <code>{status.root}</code>. Correct{" "}
						<code>CAREER_OPS_DIR</code> in <code>.env</code>, then restart
						slothprep.
					</p>
				)}
				{status.state === "invalid" && (
					<p>
						<code>{status.root}</code> is not a career-ops folder: it has no{" "}
						{status.missing?.join(" and no ")}.
					</p>
				)}
			</Empty>
		</>
	);
}

function RootDocument({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en">
			<head>
				<HeadContent />
			</head>
			<body>
				{children}
				<Suspense>
					<Devtools />
				</Suspense>
				<Scripts />
			</body>
		</html>
	);
}
