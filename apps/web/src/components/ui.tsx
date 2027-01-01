import { cva, type VariantProps } from "class-variance-authority";
import { ChevronDown } from "lucide-react";
import { type ComponentProps, type ReactNode, useId } from "react";
import { cn } from "#/lib/utils";

export const buttonClass = cva(
	"inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:cursor-not-allowed aria-disabled:opacity-55 [&_svg]:size-4",
	{
		variants: {
			variant: {
				primary: "bg-canopy text-canopy-foreground hover:bg-canopy/88",
				quiet: "border border-control bg-surface hover:bg-lichen",
				plain: "hover:bg-lichen",
				danger: "border border-clay text-clay hover:bg-clay-soft",
			},
		},
		defaultVariants: { variant: "primary" },
	},
);

export function Button({
	variant,
	className,
	...props
}: ComponentProps<"button"> & VariantProps<typeof buttonClass>) {
	return (
		<button
			type="button"
			className={cn(buttonClass({ variant }), className)}
			{...props}
		/>
	);
}

export function PageHeader({
	title,
	lead,
	actions,
}: {
	title: string;
	lead?: ReactNode;
	actions?: ReactNode;
}) {
	return (
		<header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 pt-8 pb-8 md:pt-12">
			<div className="min-w-0 max-w-2xl">
				<h1
					tabIndex={-1}
					className="font-bold text-3xl leading-tight tracking-tight md:text-4xl"
				>
					{title}
				</h1>
				{lead && (
					<div className="mt-2 text-lg text-muted-foreground">{lead}</div>
				)}
			</div>
			{actions && (
				<div className="flex flex-wrap items-center gap-2">{actions}</div>
			)}
		</header>
	);
}

export function Section({
	title,
	aside,
	children,
	className,
}: {
	title: string;
	aside?: ReactNode;
	children: ReactNode;
	className?: string;
}) {
	const id = useId();
	return (
		<section aria-labelledby={id} className={cn("pb-10", className)}>
			<div className="flex flex-wrap items-baseline justify-between gap-x-4 pb-3">
				<h2 id={id} className="font-bold text-xl">
					{title}
				</h2>
				{aside && <div className="text-muted-foreground">{aside}</div>}
			</div>
			{children}
		</section>
	);
}

const TONES = {
	plain: "bg-sunken text-foreground",
	good: "bg-lichen text-foreground",
	due: "bg-amber-soft text-foreground",
	gap: "bg-clay-soft text-clay",
} as const;
export type Tone = keyof typeof TONES;

/** Only an application that is going somewhere gets the colour for done. */
export const statusTone = (status: string): Tone =>
	/interview|offer|accepted|hired/i.test(status) ? "good" : "plain";

export function Tag({
	tone = "plain",
	wrap = false,
	children,
}: {
	tone?: Tone;
	/** For text from a file, which can be longer than the screen is wide. */
	wrap?: boolean;
	children: ReactNode;
}) {
	return (
		<span
			className={cn(
				"inline-block rounded px-2 py-0.5 text-sm",
				!wrap && "whitespace-nowrap",
				TONES[tone],
			)}
		>
			{children}
		</span>
	);
}

/** What is missing and what to do about it. */
export function Empty({
	children,
	action,
}: {
	children: ReactNode;
	action?: ReactNode;
}) {
	return (
		<div className="flex flex-wrap items-center justify-between gap-4 border-control border-l-4 bg-sunken px-5 py-4">
			<div className="min-w-0 max-w-prose">{children}</div>
			{action}
		</div>
	);
}

export function ErrorNote({ children }: { children: ReactNode }) {
	return (
		<p role="alert" className="border-clay border-l-4 bg-clay-soft px-4 py-3">
			{children}
		</p>
	);
}

export const inputClass =
	"min-h-11 w-full rounded-lg border border-control bg-surface px-3 py-2 placeholder:text-muted-foreground";

export function Field({
	label,
	hint,
	children,
}: {
	label: string;
	hint?: string;
	children: ReactNode;
}) {
	return (
		// biome-ignore lint/a11y/noLabelWithoutControl: the control is passed as a child
		<label className="block">
			<span className="font-semibold">{label}</span>
			{hint && <span className="block text-muted-foreground">{hint}</span>}
			<span className="mt-1.5 block">{children}</span>
		</label>
	);
}

/** The line that opens a `<details className="group">`. */
export function Opens({ children }: { children: ReactNode }) {
	return (
		<summary className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
			{children}
			<ChevronDown
				aria-hidden
				className="size-5 text-canopy transition-transform group-open:rotate-180"
			/>
		</summary>
	);
}

/** One choice out of a few, all visible. */
export function Choices({
	label,
	name,
	options,
	defaultValue,
}: {
	label: string;
	name: string;
	options: readonly (readonly [value: string, label: string])[];
	defaultValue?: string;
}) {
	return (
		<fieldset>
			<legend className="pb-1.5 font-semibold">{label}</legend>
			<div className="flex flex-wrap gap-2">
				{options.map(([value, text]) => (
					<label
						key={value}
						className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-control bg-surface px-4 has-checked:border-canopy has-checked:bg-lichen"
					>
						<input
							type="radio"
							name={name}
							value={value}
							defaultChecked={value === defaultValue}
							required
							className="size-4 accent-canopy"
						/>
						{text}
					</label>
				))}
			</div>
		</fieldset>
	);
}
