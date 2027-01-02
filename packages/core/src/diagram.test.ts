import { describe, expect, it } from "vitest";
import { parseDiagram, plainDiagram } from "./diagram";

const names = (text: string) => parseDiagram(text).nodes.map((n) => n.label);
const links = (text: string) =>
	parseDiagram(text).edges.map(
		(e) => `${e.from}>${e.to}${e.label ? `:${e.label}` : ""}`,
	);

describe("parseDiagram", () => {
	it("lists components, connections and what nothing connects to", () => {
		const d = parseDiagram(`flowchart LR
  client[Client] --> api[API]
  api -->|writes| db[(Orders)]
  cache[Redis cache]
`);
		expect(d.nodes).toEqual([
			{ id: "client", label: "Client" },
			{ id: "api", label: "API" },
			{ id: "db", label: "Orders" },
			{ id: "cache", label: "Redis cache" },
		]);
		expect(d.edges).toEqual([
			{ from: "client", to: "api", label: "" },
			{ from: "api", to: "db", label: "writes" },
		]);
		expect(d.loose).toEqual(["Redis cache"]);
		expect(d.unread).toEqual([]);
	});

	it.each([
		["A --> B", "A>B"],
		["A --- B", "A>B"],
		["A -.-> B", "A>B"],
		["A ==> B", "A>B"],
		["A ----> B", "A>B"],
		["A --o B", "A>B"],
		["A --x B", "A>B"],
		["A <--> B", "A>B"],
		["A-->B", "A>B"],
		["A e1@--> B", "A>B"],
		["A -- reads --> B", "A>B:reads"],
		["A --reads from--> B", "A>B:reads from"],
		["A -. maybe .-> B", "A>B:maybe"],
		["A == all ==> B", "A>B:all"],
		["A -->|reads| B", "A>B:reads"],
		['A -->|"reads | writes"| B', "A>B:reads | writes"],
		["A[One] --> B{Is it?}", "A>B"],
		["A:::hot --> B:::cold", "A>B"],
	])("reads the connection in %s", (line, wanted) => {
		expect(links(`graph TD\n${line}`)).toEqual([wanted]);
		expect(parseDiagram(`graph TD\n${line}`).unread).toEqual([]);
	});

	it("reads chains and groups", () => {
		expect(links("flowchart TD\nA --> B --> C")).toEqual(["A>B", "B>C"]);
		expect(links("flowchart TD\nA & B --> C & D")).toEqual([
			"A>C",
			"A>D",
			"B>C",
			"B>D",
		]);
		expect(links("graph TD; A-->B; B-->C;")).toEqual(["A>B", "B>C"]);
	});

	it.each([
		["a[Text]", "Text"],
		["a(Text)", "Text"],
		["a([Text])", "Text"],
		["a[[Text]]", "Text"],
		["a[(Text)]", "Text"],
		["a((Text))", "Text"],
		["a(((Text)))", "Text"],
		["a>Text]", "Text"],
		["a{Text}", "Text"],
		["a{{Text}}", "Text"],
		["a[/Text/]", "Text"],
		["a[\\Text\\]", "Text"],
		['a["Text (with) [all]"]', "Text (with) [all]"],
		["a[Two<br/>lines]", "Two lines"],
		['a@{ shape: cyl, label: "Text" }', "Text"],
		["a-b.c", "a-b.c"],
		["läger[Lager]", "Lager"],
	])("reads the component %s", (line, wanted) => {
		expect(names(`flowchart TD\n  ${line}`)).toEqual([wanted]);
	});

	it("keeps the label when a component comes up again without one", () => {
		expect(names("graph TD\nA --> B\nA[Client]\nB --> A")).toEqual([
			"Client",
			"B",
		]);
	});

	it("counts a group that is connected as a whole", () => {
		const d = parseDiagram(`flowchart LR
  subgraph workers [Worker pool]
    w1[Worker 1]
    w2[Worker 2]
  end
  queue --> workers
  subgraph alone
    x
  end
`);
		expect(d.edges).toEqual([{ from: "queue", to: "workers", label: "" }]);
		expect(d.nodes.map((n) => n.label)).toContain("Worker pool");
		// What is inside a connected group is connected.
		expect(d.loose).toEqual(["x"]);
	});

	it("passes over styles, comments and settings", () => {
		const d = parseDiagram(`---
title: My design
---
%%{init: {"theme": "dark"}}%%
flowchart LR
  %% a note
  A --> B
  classDef hot fill:#f00
  class A hot
  style B fill:#0f0
  linkStyle 0 stroke:red
  click A "https://example.com"
  direction TB
`);
		expect(d.nodes).toHaveLength(2);
		expect(d.unread).toEqual([]);
	});

	// What Mermaid 13.0.0 made of each of these.
	it.each([
		["CDN/S3 --> api/v1", "CDN/S3>api/v1"],
		["C++ --> B", "C++>B"],
		["A&B --> C", "A&B>C"],
		["a.b#c --> d?", "a.b#c>d?"],
		["A,B --> C", "A,B>C"],
		["a-b-->c", "a-b>c"],
		["click-stream[Clicks] --> B", "click-stream>B"],
		["click[Clicks] --> B", "click>B"],
		["direction-svc --> B", "direction-svc>B"],
		["direction[Dir] --> B", "direction>B"],
		["A -->|x; y| B", "A>B:x; y"],
		["A -- x; y --> B", "A>B:x; y"],
		["A -->\nB", "A>B"],
		["A -->\n\n  B", "A>B"],
		["A\n--> B", "A>B"],
		['A["two\nlines"] --> B', "A>B"],
		["A[two\nlines] --> B", "A>B"],
		['A@{\n  shape: cyl\n  label: "Store"\n} --> B', "A>B"],
		["A e1@--> B\ne1@{ animate: true }", "A>B"],
		["accDescr {\n  some words\n  more\n}\nA --> B", "A>B"],
		["accTitle: My title\nA --> B", "A>B"],
		['A --"x --> y"--> B', "A>B:x --> y"],
		["A:::hot--reads-->B", "A>B:reads"],
		['A["`**Main** API`"] --> B', "A>B"],
		["A --> B\nclass A,B hot;\nclassDef hot fill:#f00;", "A>B"],
	])("reads what Mermaid reads in %j", (text, wanted) => {
		const d = parseDiagram(`flowchart LR\n${text}`);
		expect(links(`flowchart LR\n${text}`)).toEqual([wanted]);
		expect(d.nodes).toHaveLength(2);
		expect(d.unread).toEqual([]);
	});

	it("reads a label over several lines, and settings before the first line", () => {
		expect(names('flowchart LR\nA["two\nlines"]')).toEqual(["two lines"]);
		expect(names("flowchart LR\nA@{\n  label: Store\n  shape: cyl\n}")).toEqual(
			["Store"],
		);
		const d = parseDiagram(
			'%%{init: {\n  "theme": "dark"\n}}%%\nflowchart LR\nA --> B',
		);
		expect(d).toMatchObject({ kind: "flowchart", unread: [] });
		expect(d.edges).toHaveLength(1);
	});

	it("reads a chain that goes on over several lines", () => {
		expect(links("flowchart LR\nA -->\nB -.->\nC\nC --> D")).toEqual([
			"A>B",
			"B>C",
			"C>D",
		]);
		expect(names('flowchart LR\nA["`**Main** API`"]')).toEqual(["Main API"]);
	});

	it("loses one line, not the rest, to a bracket that is not closed yet", () => {
		const d = parseDiagram("flowchart LR\nA --> B\nC[Ca\nB --> D");
		expect(d.unread).toEqual([3]);
		expect(d.edges).toHaveLength(2);
	});

	it("takes the fence off a pasted code block", () => {
		const text = "```mermaid\nflowchart LR\nA --> B\n```\n";
		expect(plainDiagram(text).trim()).toBe("flowchart LR\nA --> B");
		expect(plainDiagram("flowchart LR\nA --> B")).toBe("flowchart LR\nA --> B");
	});

	it("says which lines it could not read", () => {
		const d = parseDiagram("flowchart LR\nA --> B\nA --> \nhello there you");
		expect(d.unread).toEqual([3, 4]);
		expect(d.edges).toHaveLength(1);
	});

	it("says when it is another kind of diagram or none", () => {
		expect(parseDiagram("sequenceDiagram\nA->>B: hi").kind).toBe("other");
		expect(parseDiagram("  \n").kind).toBe("empty");
		expect(parseDiagram("A --> B").kind).toBe("no-header");
		expect(parseDiagram("A --> B").edges).toHaveLength(1);
		expect(parseDiagram("graph\nA-->B").kind).toBe("flowchart");
	});
});
