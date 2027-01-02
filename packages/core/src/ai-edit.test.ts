import { describe, expect, it } from "vitest";
import { applyEdit, changedLines, isIn, parseAssistant } from "./ai-edit";

const FILES = ["solution.py"];
const edit = (search: string, replace: string, file = "solution.py") =>
	`${file}\n<<<<<<< SEARCH\n${search}${search && "\n"}=======\n${replace}${replace && "\n"}>>>>>>> REPLACE`;

describe("parseAssistant", () => {
	it("takes changes apart from what is said around them", () => {
		const reply = `The loop skips the last entry.\n\n${edit("a = 1", "a = 2")}\n\nRun it again.\n${edit("", "b = 3")}`;
		expect(parseAssistant(reply, FILES)).toEqual([
			{ kind: "text", text: "The loop skips the last entry." },
			{
				kind: "edit",
				file: "solution.py",
				search: "a = 1",
				replace: "a = 2",
			},
			{ kind: "text", text: "Run it again." },
			{ kind: "edit", file: "solution.py", search: "", replace: "b = 3" },
		]);
	});

	it.each([
		["in a code block", `\`\`\`python\n${edit("a", "b")}\n\`\`\``],
		[
			"with the name outside",
			"solution.py\n```python\n<<<<<<< SEARCH\na\n=======\nb\n>>>>>>> REPLACE\n```",
		],
		[
			"with the name marked",
			"**`solution.py`**\n<<<<<<< SEARCH\na\n=======\nb\n>>>>>>> REPLACE",
		],
		[
			"without a name, when there is one file",
			"<<<<<<< SEARCH\na\n=======\nb\n>>>>>>> REPLACE",
		],
		["with Windows line ends", edit("a", "b").replaceAll("\n", "\r\n")],
	])("reads a change %s", (_, reply) => {
		expect(parseAssistant(reply, FILES)).toEqual([
			{ kind: "edit", file: "solution.py", search: "a", replace: "b" },
		]);
	});

	it("takes no change for a file that is not part of the drill", () => {
		for (const file of ["../harness.py", "other.py"]) {
			expect(parseAssistant(edit("a", "b", file), ["x.py", "y.py"])).toEqual([
				{ kind: "edit", file: null, search: "a", replace: "b" },
			]);
		}
		expect(parseAssistant(edit("a", "b", "other.py"), FILES)[0]).toMatchObject({
			file: null,
		});
	});

	it("gives a change without a name to the file of the one before", () => {
		const two = ["times.py", "pricing.py"];
		const bare = (name: string) => edit("a", "b", name);
		const unnamed = edit("c", "d").replace("solution.py\n", "");
		const filesOf = (reply: string) =>
			parseAssistant(reply, two).flatMap((p) =>
				p.kind === "edit" ? [p.file] : [],
			);
		expect(
			filesOf(`${bare("times.py")}\n${unnamed}\n\nThen:\n${unnamed}`),
		).toEqual(["times.py", "times.py", "times.py"]);
		expect(filesOf(`${bare("other.py")}\n${unnamed}`)).toEqual([null, null]);
		expect(filesOf(unnamed)).toEqual([null]);
		expect(filesOf(bare("./times.py"))).toEqual(["times.py"]);
		expect(filesOf(bare("**pricing.py**:"))).toEqual(["pricing.py"]);
		const block = unnamed;
		expect(
			filesOf(`${bare("times.py")}\nNow the call in pricing.py.\n${block}`),
		).toEqual(["times.py", "pricing.py"]);
		expect(filesOf(`\`\`\`python pricing.py\n${block}\n\`\`\``)).toEqual([
			"pricing.py",
		]);
		// A sentence that names it stays.
		expect(parseAssistant(bare("Change to `times.py`:"), two)).toEqual([
			{ kind: "text", text: "Change to `times.py`:" },
			{ kind: "edit", file: "times.py", search: "a", replace: "b" },
		]);
	});

	it("reads a change that is indented as part of a list", () => {
		const block = edit("a = [\n    1]", "b").replaceAll("\n", "\n   ");
		const reply = `1. First:\n\n   ${block}\n\n2. Then run it.`;
		expect(parseAssistant(reply, FILES)).toEqual([
			{ kind: "text", text: "1. First:" },
			{
				kind: "edit",
				file: "solution.py",
				search: "a = [\n    1]",
				replace: "b",
			},
			{ kind: "text", text: "2. Then run it." },
		]);
	});

	it("reads several changes in one code block", () => {
		const reply = `\`\`\`python\n${edit("a", "b")}\n\n${edit("c", "d")}\n\`\`\`\n\nThen run it.\n\n\`\`\`\nx\n\`\`\``;
		expect(parseAssistant(reply, FILES)).toEqual([
			{ kind: "edit", file: "solution.py", search: "a", replace: "b" },
			{ kind: "edit", file: "solution.py", search: "c", replace: "d" },
			{ kind: "text", text: "Then run it.\n\n```\nx\n```" },
		]);
	});

	it("leaves other code blocks in the text, and says when a change is still coming", () => {
		const reply = "Like this:\n\n```python\nx = [1]\n```";
		expect(parseAssistant(reply, FILES)).toEqual([
			{ kind: "text", text: reply },
		]);
		expect(
			parseAssistant("First this.\nsolution.py\n<<<<<<< SEARCH\na\n===", FILES),
		).toEqual([
			{ kind: "text", text: "First this." },
			{ kind: "coming", file: "solution.py" },
		]);
	});
});

describe("applyEdit", () => {
	const code = "def f():\n    return 1\n\n\ndef g():\n    return 1\n";
	const apply = (search: string, replace: string, text = code) =>
		applyEdit(text, { search, replace });

	it("replaces the lines that are meant", () => {
		expect(apply("def g():\n    return 1", "def g():\n    return 2")).toBe(
			"def f():\n    return 1\n\n\ndef g():\n    return 2\n",
		);
		expect(apply("def f():\n    return 1\n\n", "")).toBe(
			"def g():\n    return 1\n",
		);
		// What the model writes as a pattern is not one.
		expect(apply("def g():", "def g(a='$&'):")).toContain("def g(a='$&'):");
	});

	it("does nothing where it is not clear what is meant", () => {
		expect(apply("    return 1", "    return 2")).toBeNull();
		expect(apply("def h():", "x")).toBeNull();
		// Part of a line is not that line.
		expect(apply("return 1\n\n\ndef g():", "x")).toBeNull();
	});

	it("forgives spaces at the end of a line", () => {
		expect(apply("def g():  ", "def k():")).toContain("def k():");
		expect(apply("a = 1", "a = 2", "a = 1  \nb = 1")).toBe("a = 2\nb = 1");
	});

	it("adds to the end when nothing is to be replaced", () => {
		expect(apply("", "x = 1")).toBe(`${code}\n\nx = 1\n`);
		expect(apply("", "x = 1", "\n")).toBe("x = 1\n");
	});
});

it("knows whether the code has a change", () => {
	const code = "import re\n\ndef f():\n    return 1\n";
	const check = (search: string, replace: string) => {
		const change = { search, replace };
		const applied = applyEdit(code, change) ?? "";
		expect(isIn(code, change)).toBe(false);
		expect(isIn(applied, change)).toBe(true);
		expect(isIn(applied.replaceAll("\n", "\r\n"), change)).toBe(true);
	};
	check("    return 1", "    return 2");
	// Something added after a line that stays, or at the end.
	check("import re", "import re\nimport os");
	check("", "def g():\n    return 2");
	// Something taken out.
	check("import re\n", "");
	check("import re\n\ndef f():", "def f():");
});

it("shows only the lines that change, with the others around them", () => {
	expect(changedLines("a\nb\nc\nd", "a\nB\nB2\nc\nd")).toEqual([
		{ sign: " ", text: "a" },
		{ sign: "-", text: "b" },
		{ sign: "+", text: "B" },
		{ sign: "+", text: "B2" },
		{ sign: " ", text: "c" },
		{ sign: " ", text: "d" },
	]);
	expect(changedLines("", "x")).toEqual([{ sign: "+", text: "x" }]);
	expect(changedLines("a\nb\nc", "a\nc")).toEqual([
		{ sign: " ", text: "a" },
		{ sign: "-", text: "b" },
		{ sign: " ", text: "c" },
	]);
});

it("still finds a change of which a part was edited", () => {
	const change = {
		search: "",
		replace: "class Node:\n    size = 1\n    name = 2",
	};
	const code = applyEdit("a = 1\n", change) ?? "";
	expect(isIn(code.replace("size = 1", "size = 9"), change)).toBe(true);
	expect(isIn("a = 1\n    name = 2\n", change)).toBe(false);
});
