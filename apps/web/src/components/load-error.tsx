import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { Button, ErrorNote, PageHeader } from "./ui";

export function LoadError({ error, reset }: ErrorComponentProps) {
	const router = useRouter();
	const queries = useQueryErrorResetBoundary();
	return (
		<>
			<PageHeader title="This page could not be loaded" />
			<ErrorNote>
				{error instanceof Error ? error.message : "Something went wrong."}
			</ErrorNote>
			<Button
				variant="quiet"
				className="mt-4"
				onClick={async () => {
					queries.reset();
					await router.invalidate();
					reset();
				}}
			>
				Try again
			</Button>
		</>
	);
}
