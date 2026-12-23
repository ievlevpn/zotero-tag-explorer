// Self-check for the pure helpers: `node test.js`.
const assert = require("assert");
const { fuzzy, rank, tagCounts, matchTags, matchColls, countByCollection, renameInList, parseMarkup, markRuns, matchText, neighbours, matchBooks, bookList, related, dupeClusters, nearMisses, nearMissesAsync, flatCollections, clusterKey, withoutDismissed, groupByBook, splitMath, fitsAsMath } = require("./bootstrap.js");

assert.ok(fuzzy("", "anything"));
assert.ok(fuzzy("mdv", "medieval"));
assert.ok(!fuzzy("vdm", "medieval"));
assert.ok(fuzzy("хдг", "хайдеггер"));
assert.ok(!fuzzy("hdg", "хайдеггер"));   // literal characters: no transliteration

// Exact beats prefix beats substring beats scattered; no match is -1.
assert.strictEqual(rank("kant", "kant"), 0);
assert.strictEqual(rank("kant", "kantian ethics"), 1);
assert.strictEqual(rank("kant", "on kant"), 2);
assert.strictEqual(rank("kant", "kein anderer typ"), 3);
assert.strictEqual(rank("kant", "hegel"), -1);

const e = (title, sort, ...tags) => ({ title, sort, tags, book: title.length, creator: "" });
const list = [
	e("Being and Time", "00002", "хайдеггер", "take"),
	e("Being and Time", "00001", "хайдеггер"),
	e("Negative Dialectics", "00001", "адорно", "take"),
];

// Most used first; ties alphabetically.
assert.deepStrictEqual(tagCounts(list), [
	{ tag: "take", n: 2 },
	{ tag: "хайдеггер", n: 2 },
	{ tag: "адорно", n: 1 },
]);

// The tag you typed comes first even though the other one is more used.
const counts = [{ tag: "критика Хайдеггера", n: 29 }, { tag: "Хайдеггер", n: 3 }];
assert.deepStrictEqual(matchTags(counts, "хайдеггер").map((c) => c.tag),
	["Хайдеггер", "критика Хайдеггера"]);
// Both are subsequence matches, so the busier tag wins.
assert.deepStrictEqual(matchTags(counts, "хдг").map((c) => c.tag),
	["критика Хайдеггера", "Хайдеггер"]);
assert.strictEqual(matchTags(counts, "kant").length, 0);
assert.strictEqual(matchTags(counts, "  ").length, 2);   // blank query shows everything

// Collections match on their whole path, and the shallower one wins a tie.
const colls = [
	{ id: 1, path: "Philosophy" },
	{ id: 2, path: "Philosophy / Frankfurt School" },
	{ id: 3, path: "Physics" },
];
assert.deepStrictEqual(matchColls(colls, "phil").map((c) => c.id), [1, 2]);
assert.deepStrictEqual(matchColls(colls, "frankfurt").map((c) => c.id), [2]);
assert.deepStrictEqual(matchColls(colls, "phi f sch").map((c) => c.id), [2]);   // scattered
assert.deepStrictEqual(matchColls(colls, "").map((c) => c.id), [1, 2, 3]);
assert.strictEqual(matchColls(colls, "chemistry").length, 0);

// A highlight counts towards every collection its book sits in, ancestors included.
const counted = countByCollection([
	{ colls: new Set([1, 2]) },
	{ colls: new Set([1]) },
	{ colls: new Set() },
]);
assert.deepStrictEqual([...counted], [[1, 2], [2, 1]]);

// A rename onto an existing tag is a merge: a highlight that had both keeps one.
// Only the libraries actually renamed are touched.
const before = [
	{ libraryID: 1, tags: ["take", "ref"] },
	{ libraryID: 1, tags: ["take", "цитата"] },
	{ libraryID: 2, tags: ["take"] },
];
assert.deepStrictEqual(renameInList(before, "take", "ref", new Set([1])), [
	{ libraryID: 1, tags: ["ref"] },
	{ libraryID: 1, tags: ["цитата", "ref"] },
	{ libraryID: 2, tags: ["take"] },
]);

// The four formats Zotero writes become nodes; everything else stays text.
assert.deepStrictEqual(parseMarkup("plain"), ["plain"]);
assert.deepStrictEqual(parseMarkup("a <b>bold</b> c"),
	["a ", { tag: "b", kids: ["bold"] }, " c"]);
assert.deepStrictEqual(parseMarkup("x<sub>1</sub><sup>2</sup>"),
	["x", { tag: "sub", kids: ["1"] }, { tag: "sup", kids: ["2"] }]);
assert.deepStrictEqual(parseMarkup("<b>outer <i>both</i></b>"),
	[{ tag: "b", kids: ["outer ", { tag: "i", kids: ["both"] }] }]);

// Maths, not markup: highlights are full of stray angle brackets.
assert.deepStrictEqual(parseMarkup("< H \u2264 1"), ["< H \u2264 1"]);
assert.deepStrictEqual(parseMarkup("<\u2026> \u043c\u0438\u0440"), ["<\u2026> \u043c\u0438\u0440"]);
assert.deepStrictEqual(parseMarkup("<p)=<p(x"), ["<p)=<p(x"]);
assert.deepStrictEqual(parseMarkup("<1>-'"), ["<1>-'"]);
assert.deepStrictEqual(parseMarkup("</b> alone"), ["</b>", " alone"]);   // closer with nothing open

// Malformed but survivable: an unclosed tag just runs to the end.
assert.deepStrictEqual(parseMarkup("<i>never closed"),
	[{ tag: "i", kids: ["never closed"] }]);

// Marking the filter's matches inside a string.
assert.deepStrictEqual(markRuns("the decline of Rome", ["decline"]),
	["the ", { mark: "decline" }, " of Rome"]);
assert.deepStrictEqual(markRuns("Rome and rome", ["rome"]),
	[{ mark: "Rome" }, " and ", { mark: "rome" }]);          // case-insensitive
assert.deepStrictEqual(markRuns("deeply", ["deep", "epl"]),
	[{ mark: "deepl" }, "y"]);                               // overlaps merge, never nest
assert.deepStrictEqual(markRuns("aaa", ["aa"]), [{ mark: "aaa" }]);   // and so do repeats
assert.deepStrictEqual(markRuns("nothing", []), ["nothing"]);
assert.deepStrictEqual(markRuns("", ["a"]), []);
assert.deepStrictEqual(markRuns("x", [""]), ["x"]);          // an empty word marks nothing

// Filtering inside a tag: every word must appear, order does not matter, and it
// looks in the highlight, the comment and the book title alike.
const hls = [
	{ text: "Late antiquity is not a twilight but a different noon.", comment: "refuse the language of decline", title: "Brown, Late Antiquity" },
	{ text: "The Middle Ages did not know itself as an age in the middle.", comment: "periodisation", title: "Le Goff, The Medieval Imagination" },
	{ text: "", comment: "", title: "Adorno, Negative Dialectics" },
];
assert.strictEqual(matchText(hls, "").length, 3);
assert.strictEqual(matchText(hls, "   ").length, 3);
assert.deepStrictEqual(matchText(hls, "twilight").map((r) => r.title), ["Brown, Late Antiquity"]);
assert.deepStrictEqual(matchText(hls, "decline").map((r) => r.title), ["Brown, Late Antiquity"]);  // comment
assert.deepStrictEqual(matchText(hls, "adorno").map((r) => r.title), ["Adorno, Negative Dialectics"]);  // title
assert.strictEqual(matchText(hls, "brown decline").length, 1);
assert.strictEqual(matchText(hls, "decline brown").length, 1);   // order does not matter
assert.strictEqual(matchText(hls, "MIDDLE ages").length, 1);     // case-insensitive
assert.strictEqual(matchText(hls, "twilight periodisation").length, 0);  // every word must hit

// The tag graph: who shares a highlight with whom, strongest link first.
const graph = [
	{ tags: ["Arendt", "labour", "work"] },
	{ tags: ["Arendt", "labour"] },
	{ tags: ["Arendt", "the public realm"] },
	{ tags: ["Weber", "iron cage"] },
];
assert.deepStrictEqual(neighbours(graph, "Arendt"),
	[{ tag: "labour", n: 2 }, { tag: "the public realm", n: 1 }, { tag: "work", n: 1 }]);
assert.deepStrictEqual(neighbours(graph, "Weber"), [{ tag: "iron cage", n: 1 }]);
assert.deepStrictEqual(neighbours(graph, "iron cage"), [{ tag: "Weber", n: 1 }]);
assert.deepStrictEqual(neighbours(graph, "nobody"), []);          // a tag with no company
assert.strictEqual(neighbours(graph, "Arendt", 1).length, 1);     // honours the limit

// --- LaTeX ----------------------------------------------------------------
const runs = (s) => splitMath(s).map((r) =>
	!r.math ? r.text : r.display ? "[[" + r.text + "]]" : "[" + r.text + "]");

// The four delimiter styles a person actually types.
assert.deepStrictEqual(runs("Let $C^*$-algebras be given."),
	["Let ", "[C^*]", "-algebras be given."]);
assert.deepStrictEqual(runs("so $$\\int_0^1 f = 1$$ follows"),
	["so ", "[[\\int_0^1 f = 1]]", " follows"]);
assert.deepStrictEqual(runs("\\(x^2\\) and \\[y=mx+b\\]"),
	["[x^2]", " and ", "[[y=mx+b]]"]);

// A bare environment is already display maths and needs no delimiters.
assert.deepStrictEqual(runs("see \\begin{align} a &= b \\end{align} above"),
	["see ", "[[\\begin{align} a &= b \\end{align}]]", " above"]);

// A "$" is a currency sign more often than a delimiter, and an unbalanced one
// must not swallow the rest of the highlight.
assert.deepStrictEqual(runs("raised $5 million and $10 million"),
	["raised $5 million and $10 million"]);
assert.deepStrictEqual(runs("unbalanced $x + y and then prose"),
	["unbalanced $x + y and then prose"]);
assert.deepStrictEqual(runs("escaped \\$5 is money"), ["escaped \\$5 is money"]);

// A "$" inside a group belongs to the formula, not to its delimiters.
assert.deepStrictEqual(runs("$$\\tag{$\\ast$} x = 1$$"), ["[[\\tag{$\\ast$} x = 1]]"]);

// Cyrillic prose around a formula, which is most of this library.
assert.deepStrictEqual(runs("\u043f\u043b\u043e\u0442\u043d\u043e\u0441\u0442\u044c $\\rho$ \u0437\u0434\u0435\u0441\u044c"),
	["\u043f\u043b\u043e\u0442\u043d\u043e\u0441\u0442\u044c ", "[\\rho]", " \u0437\u0434\u0435\u0441\u044c"]);

// An unclosed delimiter that ran away is not typeset; an environment may be
// as long as it is.
assert.ok(!fitsAsMath("x".repeat(401)));
assert.ok(fitsAsMath("\\begin{align}" + "x".repeat(900) + "\\end{align}"));

// --- duplicate tags ------------------------------------------------------
const tag = (t, n) => ({ tag: t, n });

const d = dupeClusters([
	tag("White noise", 3), tag("white noise", 1),
	tag("rough path", 2), tag("rough paths", 1),
	tag("limit theorem", 2), tag("Limit Theorems", 1),
	tag("!", 108), tag("?", 4), tag("\\", 1),            // punctuation is never folded away
	tag("condition D' (EVT)", 3), tag("condition D (EVT)", 2),
	tag("Кант", 18), tag("Конт", 2),                  // one letter, different philosophers
	tag("alone", 5),
]);
assert.deepStrictEqual(d.map((c) => [c.why, c.tags.map((t) => t.tag)]), [
	["capitalisation", ["White noise", "white noise"]],
	["singular and plural", ["limit theorem", "Limit Theorems"]],
	["singular and plural", ["rough path", "rough paths"]],
]);

// A plural only folds when the singular is a word on its own. Short tags are
// abbreviations, and "vs"/"v" pre-selected under "safe to merge" is data loss.
const pl = dupeClusters([
	tag("APIs", 4), tag("API", 9),
	tag("vs", 9), tag("v", 4),
	tag("Ms", 2), tag("M", 7),
	tag("gas", 5), tag("ga", 1),
]);
assert.deepStrictEqual(pl.map((c) => c.tags.map((t) => t.tag)), [["API", "APIs"]]);

// Hyphens, dashes and underscores are just someone else's space.
const hy = dupeClusters([
	tag("machine learning", 6), tag("machine-learning", 1),
	tag("Cameron-Martin theorem", 5), tag("Cameron\u2013Martin theorem", 1),
	tag("read", 561), tag("_read", 1),
	tag("2-correlator", 6), tag("4-correlator", 3),        // digits differ: not the same tag
	tag("condition D' (EVT)", 3), tag("condition D (EVT)", 2),   // an apostrophe is not a separator
	tag("T^+ (regularity structures)", 3), tag("T (regularity structures)", 1),
]);
assert.deepStrictEqual(hy.map((c) => c.tags.map((t) => t.tag)), [
	["read", "_read"],
	["machine learning", "machine-learning"],
	["Cameron-Martin theorem", "Cameron\u2013Martin theorem"],
]);
assert.strictEqual(hy[1].why, "hyphenation");

// Spacing and NFC differences fold; the most used spelling leads.
const sp = dupeClusters([tag("rough  path", 1), tag("rough path", 9)]);
assert.deepStrictEqual(sp[0].tags.map((t) => t.tag), ["rough path", "rough  path"]);
assert.strictEqual(sp[0].why, "spacing");

// Near misses: long enough, and one side used once against an established one.
const near = nearMisses([
	tag("Берггольц, Ольга", 9), tag("Берргольц, Ольга", 1),   // a real typo
	tag("ref", 297), tag("rem", 1),                          // too short to judge
	tag("национализм", 9), tag("рационализм", 4),            // both established: not offered
	tag("White noise", 3), tag("white noise", 1),            // dupeClusters' job, not this one
]);
assert.deepStrictEqual(near.map((c) => c.tags.map((t) => t.tag)),
	[["Берггольц, Ольга", "Берргольц, Ольга"]]);

// Dismissing a cluster: identified by exactly which names are in it.
assert.strictEqual(clusterKey(["b", "a"]), clusterKey(["a", "b"]));          // order-free
assert.notStrictEqual(clusterKey(["a", "b"]), clusterKey(["a", "b", "c"]));  // a new member is new

const three = [
	{ why: "capitalisation", tags: [tag("White noise", 3), tag("white noise", 1)] },
	{ why: "one letter", tags: [tag("2-correlator", 6), tag("6-correlator", 1)] },
];
assert.strictEqual(withoutDismissed(three, []).length, 2);
assert.deepStrictEqual(
	withoutDismissed(three, [["6-correlator", "2-correlator"]]).map((c) => c.tags[0].tag),
	["White noise"]);
// A dismissed pair does not silence a bigger cluster that contains it.
assert.strictEqual(withoutDismissed(
	[{ why: "x", tags: [tag("a", 1), tag("b", 1), tag("c", 1)] }], [["a", "b"]]).length, 1);

// One block per book, highlights inside it in reading order.
const books = groupByBook(list);
assert.deepStrictEqual(books.map((b) => b.title), ["Being and Time", "Negative Dialectics"]);
assert.deepStrictEqual(books[0].rows.map((r) => r.sort), ["00001", "00002"]);

// --- flatCollections: cycle safety and library prefixing -----------------
{
	const a = { id: 1, name: "Root", children: [] };
	const b = { id: 2, name: "Child", children: [] };
	const c = { id: 3, name: "Self", children: [] };
	a.children.push(b);
	b.children.push(a); // 2-cycle back to ancestor
	c.children.push(c); // self-cycle
	const flat = flatCollections([{ libraryID: 1, name: "My Library", collections: [a, c] }]);
	assert.deepStrictEqual(flat, [
		{ id: 1, path: "Root" },
		{ id: 2, path: "Root / Child" },
		{ id: 3, path: "Self" },
	]);
}

// --- nearMisses: scale, bucket cap, and async cancellation ---------------
{
	const big = [];
	// 5,000 synthetic tags with realistic length + one real typo pair + one
	// ultra-generic bucket (>80 single-char variants) that must be skipped.
	for (let i = 0; i < 5000; i++) {
		big.push(tag(`concept-topic-${String(i).padStart(5, "0")}`, i % 7 === 0 ? 5 : 1));
	}
	big.push(tag("phenomenology", 12), tag("phenomenolagy", 1));
	for (let i = 0; i < 90; i++) {
		big.push(tag("generic_" + String.fromCharCode(0x0100 + i) + "_bucket", i === 0 ? 10 : 1));
	}
	const t0 = Date.now();
	const found = nearMisses(big);
	const elapsed = Date.now() - t0;
	assert.ok(elapsed < 2000, `nearMisses on 5k+ tags should be fast, took ${elapsed}ms`);
	assert.ok(found.some((c) => c.tags[0].tag === "phenomenology" && c.tags[1].tag === "phenomenolagy"),
		"real typo should still be detected in large library");
	assert.ok(!found.some((c) => c.tags[0].tag.startsWith("generic_")),
		"ultra-generic bucket (>80 entries) should be skipped");

	// Async chunked variant matches sync output and honours cancellation.
	Promise.all([
		nearMissesAsync(big).then((asyncFound) => {
			assert.deepStrictEqual(asyncFound, found);
		}),
		nearMissesAsync(big, () => true).then((aborted) => {
			assert.strictEqual(aborted, null);
		}),
	]).then(() => console.log("ok")).catch((err) => {
		console.error(err);
		process.exit(1);
	});
}
