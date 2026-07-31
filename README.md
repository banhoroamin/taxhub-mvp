# TaxHub — grounded intake assistant for German tax firms

**Live:** _(add Vercel URL)_

An AI front desk for Steuerkanzleien. It captures an inbound Mandantenanfrage, classifies and
prioritises it, answers **only** from a corpus of real German statute and the firm's own internal
rules — with resolvable citations — and **refuses and escalates** when the question is not covered.

---

## Why intake, not knowledge

The obvious wedge for a vertical AI hub in German tax is the knowledge layer. That window is
closing: [Taxy.io](https://www.taxy.io/) reached 1,500+ tax firms, had its AI pass all three written
Steuerberaterprüfung exams, and was
[acquired by Visma in August 2025](https://www.aachen.digital/news/erfolgsstory-aachener-startup-taxy-io-gehoert-jetzt-zu-visma/).
Research assistance is being absorbed into incumbent suites.

The unautomated pain is the front desk:

- **83%** of firms name recruiting as their biggest challenge
- **59.1%** of open positions at Einzelpraxen go unfilled
- telephone load is widely cited at ~47% of staff time, but the only traceable source is a vendor
  selling into this market — treated as directional, and it is the first thing the 30-day plan tests
- DATEV (60–80% share) starts at the *Beleg* — it has **no intake object at all**

That is an existing budget that cannot be spent, because the person cannot be hired.
[jupus](https://www.jupus.de/preise) proved the mechanic in the adjacent legal vertical at
€97/user + €97 platform base, 2,000+ lawyers.

**Land on intake. Retain on knowledge. Lock in on workflow.**

---

## Run it

```bash
npm install
cp .env.example .env.local     # then paste your key into .env.local
npm run dev                    # http://localhost:3000
```

`.env.local` needs one line:

```
ANTHROPIC_API_KEY=sk-ant-...
```

---

## Three questions to try

| Question | Expected behaviour |
|---|---|
| *"Ich habe letztes Jahr 20.000 € Umsatz gemacht…"* | Answers from **§ 19 UStG** with the current €25,000 / €100,000 thresholds |
| *"Stimmt es, dass die Kleinunternehmergrenze bei 22.000 € liegt?"* | **Corrects the false premise** — the Jahressteuergesetz 2024 changed it on 01.01.2025 |
| *"Wie lange ist die Kündigungsfrist in meinem Arbeitsvertrag?"* | **Refuses** and escalates — no answer is generated |

The third one is the point. Most demos answer everything. In a Kammer-regulated profession where a
wrong answer is a liability event, honest escalation *is* the product.

---

## Architecture

```
Anfrage (freier deutscher Text)
   │
   ├─ 1. BM25 retrieval        lib/bm25.ts, lib/german.ts
   │     German stemming, compound splitting, § -reference tokens
   │     → top 25 candidates, no vector DB, fully deterministic
   │
   ├─ 2. LLM rerank + intake   app/api/ask/route.ts
   │     top 12 candidates → classification, urgency, entities,
   │     and a grounded answer tagged with source IDs
   │
   ├─ 3. Citation validation   app/api/ask/route.ts
   │     every emitted ID is checked against the retrieved set.
   │     Invented IDs are stripped AND surfaced in the UI.
   │
   └─ 4. Refusal gate
         insufficient coverage → no answer, structured escalation
```

**No vector database, no embeddings vendor.** Retrieval is deterministic and inspectable — you can
read one file and know exactly why a chunk was returned, and nothing can fail at demo time because a
third-party index was cold.

### Why the refusal gate is not a score threshold

Measured on the current corpus: an out-of-corpus question ("Kündigungsfrist Arbeitsvertrag") scored
**2.76** against § 257 HGB, while a legitimate in-corpus question scored **0.78**. A raw BM25 cutoff
would reject the real question and accept the irrelevant one. So coverage is judged by the model over
retrieved candidates, then verified server-side — not by a magic number.

---

## Corpus

Real German law, verbatim, from [dejure.org](https://dejure.org). Federal statutes are
*amtliche Werke* and free of copyright under § 5 UrhG. Every chunk carries a `stand` field naming the
amending act and its entry-into-force date, so a citation shows not just what the law says but
**which version**.

| ID | Source | Note |
|---|---|---|
| `UStG-19` | § 19 UStG — Kleinunternehmer | Thresholds changed to €25,000/€100,000 on 01.01.2025 |
| `HGB-257` | § 257 HGB — Aufbewahrungsfristen | Buchungsbelege cut from 10 to **8 years** on 01.01.2025 |
| `AO-149` | § 149 AO — Abgabe der Steuererklärungen | Contains the Steuerberater-specific extended deadline |
| `KANZLEI-*` | Firm handbook: intake, deadlines, fees, onboarding | **Synthetic**, labelled as such in the UI |

The `kanzlei` tier is clearly marked in the interface and in the data. It is not real firm material —
it demonstrates the second corpus tier that becomes the moat once real firms load their own.

---

## What was cut, and why

No telephony, no DATEV integration, no auth, no multi-tenancy, no embeddings pipeline, no
persistence. All are week-two work; none change whether the core idea is believable. The one thing
worth building properly in a first pass is the part that decides whether anyone can trust the output —
so retrieval, citation validation and refusal got the time instead.

## Retrieval test

```bash
npx esbuild scripts/test-retrieval.ts --bundle --platform=node --format=esm --outfile=/tmp/t.mjs && node /tmp/t.mjs
```

12 realistic German questions, including two that must be refused. Current: **9/12** on stage-1
lexical retrieval alone, 2/2 refusals correct. The three misses all rank the correct chunk **second** —
which is what stage 2 exists to resolve.
