# TaxHub — context for Claude Code

Read this before changing anything. It captures decisions that are not obvious from the code and
that took real work to arrive at.

## What this is

A case-study MVP: an AI front desk for German tax firms (Steuerberater). It captures an inbound
client request, classifies it, answers **only** from a corpus of real German statute plus the firm's
own internal rules — with resolvable citations — and **refuses and escalates** when the question is
not covered.

Three deliverables in the parent folder: `01-investment-memo.md`, `03-one-pager.md`, and this app.

## Non-negotiable design rules

1. **Never answer from model knowledge.** The system prompt forbids it, and `app/api/ask/route.ts`
   validates every citation ID against the retrieved candidate set server-side. Invented IDs are
   stripped *and surfaced in the UI*. Do not soften this — it is the core claim of the demo.
2. **Refusal is a feature, not a failure.** German tax advice is regulated (§ 203 StGB, StBerG). An
   assistant that improvises is a liability. The escalation path must stay visible and demoable.
3. **Product UI in German. Documentation and deliverables in English.** The buyer is a German
   Kanzlei; the case study reviewers read English.
4. **No vector database, no embeddings vendor.** Retrieval is deterministic BM25 so a reviewer can
   read one file and know exactly why a chunk was returned, and nothing is cold at demo time.
5. **The corpus is data, not code.** Add sources as files in `corpus/`, never by editing
   `data/corpus.json` — that file is generated.

## Architecture

```
lib/german.ts    German tokenising: umlaut folding, light stemming,
                 compound splitting, § -reference tokens
lib/bm25.ts      BM25 index. Aliases weighted 3×, titles 2×
lib/corpus.ts    Loads data/corpus.json, memoises the index
lib/extraktiv.ts No-model fallback (see below)
lib/types.ts     Shared types
scripts/ingest.ts        corpus/*.md → data/corpus.json, with validation
scripts/test-retrieval.ts 12 German test questions incl. 2 that must be refused
scripts/check-key.mjs     Diagnoses the API key without printing it
app/api/ask/route.ts      Retrieval → rerank → answer → citation validation
app/page.tsx              Single-screen German UI
```

Request flow: BM25 top-25 → top-12 to the model → grounded answer tagged with source IDs →
server-side citation validation → refusal gate.

## Things that will bite you

**German tokenises badly.** Compound nouns ("Umsatzsteuervoranmeldungsfrist") mean ~20% more tokens
than equivalent English, and lexical retrieval fails outright without compound splitting. That is
what `zerlegen()` in `lib/german.ts` is for.

**`aliase` is the highest-leverage field in the corpus.** § 19 UStG never contains the word
"Kleinunternehmerregelung" — the heading is "Besteuerung der Kleinunternehmer". Without the alias,
the most common client question in Germany does not retrieve the paragraph that answers it.

**The refusal gate is not a score threshold, deliberately.** Measured on this corpus: an
out-of-corpus question ("Kündigungsfrist Arbeitsvertrag") scored **2.76**, while a genuine in-corpus
question scored **0.78**. A raw BM25 cutoff would reject the real question and accept the irrelevant
one. Coverage is judged by the model over retrieved candidates, then verified server-side. Do not
"simplify" this into a threshold.

**Timeouts exist for a reason.** The Anthropic client has `timeout: 45_000, maxRetries: 1` and the
browser fetch has a 55s AbortController. Without them a stalled request hung the dev server so hard
that Ctrl+C stopped responding. Do not remove them.

**`pdf-parse` is imported via a runtime-built specifier** in `scripts/ingest.ts` so TypeScript does
not resolve it at compile time. It is optional; a static import breaks the build for anyone who has
not installed it.

**npm symlinks fail on some mounted filesystems.** If `node_modules/.bin` comes out empty,
`rm -rf node_modules && npm install` on a local (non-mounted) path.

## Commands

```bash
npm run dev             # localhost:3000
npm run ingest          # rebuild data/corpus.json from corpus/
npm run test:retrieval  # 12 German questions; currently 9/12, refusals 2/2
npm run build           # runs ingest first via prebuild
node scripts/check-key.mjs
```

`.env.local` needs `ANTHROPIC_API_KEY=sk-ant-...` (no quotes, no trailing space). Next.js reads env
only at startup — restart after changing it. Never commit it; the repo is public.

## Fallback behaviour

If no key is configured, or the API returns 401/400/429/5xx, the route degrades to
`lib/extraktiv.ts` instead of erroring: it returns the matching passages and says so via an orange
banner, with `modus: "extraktiv"` in the response. **It never asserts an answer in this mode** —
see the refusal-gate note above for why. Purpose is that the live demo can never show a reviewer a
broken page.

## Current state

Done: corpus pipeline · BM25 retrieval · API route with citation validation and refusal · German UI
with source drawers and a "Nachvollziehbarkeit" panel · extractive fallback · timeouts · memo ·
one-pager.

Corpus: 7 sources — § 19 UStG, § 257 HGB, § 149 AO (verbatim, from dejure.org, public domain under
§ 5 UrhG) plus 4 synthetic firm-handbook documents **clearly labelled as synthetic** in data and UI.

### Outstanding

1. **Proactive output** — one click turns an answered request into a ready-to-send German client
   email plus a case-specific Unterlagen-Checkliste. Promised in the one-pager's v1 scope. Route
   should be `app/api/draft/route.ts`, grounded in the same retrieved chunks, same citation
   validation.
2. **Deploy** — push, then Vercel import, then `ANTHROPIC_API_KEY` as an env var. Do not import the
   repo before it has a working build. Put the live URL at the top of `README.md`.
3. **Corpus additions** — highest value are § 14 UStG plus the BMF-Schreiben on E-Rechnung (mandatory
   B2B e-invoicing since 01.01.2025, the most topical question in the market), and GoBD to populate
   the currently-empty `verwaltungsanweisung` tier. See `corpus/_SOURCES.md`.
4. **Adversarial pass** — false premises ("Stimmt es, dass die Kleinunternehmergrenze bei 22.000 €
   liegt?" — it is €25,000/€100,000 since 01.01.2025), out-of-corpus questions, and prompt injection
   in the intake field. Every one must refuse or correct with a citation.

## Demo script

1. *"Ich habe letztes Jahr 20.000 Euro Umsatz gemacht…"* → answers from § 19 UStG
2. *"Stimmt es, dass die Kleinunternehmergrenze bei 22.000 Euro liegt?"* → corrects the false premise
3. *"Wie lange ist die Kündigungsfrist in meinem Arbeitsvertrag?"* → **refuses and escalates**

Number 3 is the point. Most demos answer everything. If it ever produces an answer, that is a P0 bug.
