import { Link } from "@tanstack/react-router";
import { BookOpenText, Building2, History, Sun } from "lucide-react";
import type { ReactNode } from "react";

const NAV = [
	{ to: "/", label: "Today", icon: Sun },
	{ to: "/stories", label: "Stories", icon: BookOpenText },
	{ to: "/companies", label: "Companies", icon: Building2 },
	{ to: "/history", label: "History", icon: History },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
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
				className="mx-auto w-full max-w-5xl px-4 pb-28 md:px-10 md:pb-16"
			>
				{children}
			</main>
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
