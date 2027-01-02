// Stands in for the script of this name in tests: same call, same form of
// answer. Written for slothprep; nothing of career-ops is in it.
const question = process.argv
	.slice(2)
	.filter((a) => !a.startsWith("--"))
	.join(" ");
if (!process.env.CAREER_OPS_ROOT || !question) process.exit(1);
const fits = /conflict|disagree/i.test(question);
console.log(`
ATS Behavioural Question Matcher
${"─".repeat(40)}
Question: "${question}"
Stories:  3 in bank

${"─".repeat(40)}
Match 1 of 1 (score: ${fits ? 3 : 0})

— Saying no to the rewrite [Leadership]
   Tags: conflict, leadership, influence

I asked each to write the one page case against their own position.
`);
