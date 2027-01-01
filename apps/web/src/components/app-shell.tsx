import { Link, useRouterState } from "@tanstack/react-router";
import { BookOpenText, Building2, History, Sun, Timer } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { useAnnouncement } from "#/lib/announce";

const NAV = [
	{ to: "/", label: "Today", icon: Sun },
	{ to: "/drills", label: "Drills", icon: Timer },
	{ to: "/stories", label: "Stories", icon: BookOpenText },
	{ to: "/companies", label: "Companies", icon: Building2 },
	{ to: "/history", label: "History", icon: History },
] as const;

/** Moves focus to the new page's heading, as loading a page would. */
function useFocusOnNavigation() {
	const place = useRouterState({
		select: (s) => s.resolvedLocation?.href.split("#")[0],
	});
	const last = useRef(place);
	useEffect(() => {
		if (!place || last.current === place) return;
		const first = last.current === undefined;
		last.current = place;
		const main = document.getElementById("main");
		// A page that puts focus somewhere itself knows better.
		if (first || main?.contains(document.activeElement)) return;
		main?.querySelector("h1")?.focus({ preventScroll: true });
	}, [place]);
}

export function AppShell({ children }: { children: ReactNode }) {
	const announcement = useAnnouncement();
	useFocusOnNavigation();
	return (
		<div className="md:grid md:min-h-dvh md:grid-cols-[13rem_1fr]">
			<a
				href="#main"
				className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-surface focus:p-4"
			>
				Skip to content
			</a>
			<header className="bg-sunken max-md:hidden">
				<div className="sticky top-0 flex h-dvh flex-col p-3">
					<Link
						to="/"
						className="flex min-h-14 items-center px-3 font-extrabold text-xl tracking-tight"
					>
						slothprep
					</Link>
					<nav aria-label="Main" className="mt-4 grid gap-1">
						{NAV.map(({ to, label, icon: Icon }) => (
							<Link
								key={to}
								to={to}
								activeOptions={{ exact: to === "/" }}
								className="flex min-h-11 items-center gap-3 rounded-lg px-3 hover:bg-lichen aria-[current=page]:bg-surface aria-[current=page]:font-bold"
							>
								<Icon aria-hidden className="size-5 text-canopy" />
								{label}
							</Link>
						))}
					</nav>
				</div>
			</header>
			<main
				id="main"
				className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-28 has-data-wide:max-w-none md:px-10 md:pb-16 lg:has-data-wide:pb-0"
			>
				{children}
			</main>
			<p role="status" className="sr-only">
				{announcement}
			</p>
			<nav
				aria-label="Main"
				className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-sunken pb-[env(safe-area-inset-bottom)] md:hidden"
			>
				{NAV.map(({ to, label, icon: Icon }) => (
					<Link
						key={to}
						to={to}
						activeOptions={{ exact: to === "/" }}
						className="flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-sm aria-[current=page]:bg-surface aria-[current=page]:font-bold"
					>
						<Icon aria-hidden className="size-5 text-canopy" />
						{label}
					</Link>
				))}
			</nav>
		</div>
	);
}
