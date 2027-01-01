import { Link } from "@tanstack/react-router";
import { buttonClass, PageHeader } from "./ui";

export function NotFound({ what = "page" }: { what?: string }) {
	return (
		<>
			<PageHeader
				title={`This ${what} does not exist`}
				lead="It may have been renamed or removed in your career-ops folder."
			/>
			<Link to="/" className={buttonClass({ variant: "quiet" })}>
				Go to Today
			</Link>
		</>
	);
}
