"use client";

import { useEffect, useState } from "react";
import type { AskResponse, DraftResponse, Zitat } from "@/lib/types";

// Mirrors the real pipeline stages (see CLAUDE.md) rather than a generic
// spinner, so a 45s+ wait reads as progress instead of a stall.
const ASK_PHASEN = [
  "Wissensbasis wird durchsucht …",
  "Passende Quellen werden bewertet …",
  "Antwort wird formuliert und mit Belegen abgeglichen …",
];
const DRAFT_PHASEN = [
  "Fallspezifische Anforderungen werden geprüft …",
  "E-Mail-Entwurf wird verfasst …",
  "Checkliste wird zusammengestellt …",
];

function Ladephase({ phasen }: { phasen: string[] }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    setIndex(0);
    const uhr = setInterval(() => setIndex((i) => (i + 1) % phasen.length), 1800);
    return () => clearInterval(uhr);
  }, [phasen]);

  return (
    <div className="anim-auf flex items-center gap-3 rounded-xl border border-paper-line bg-paper-card p-4 shadow-sm">
      <span className="lade-punkte flex gap-1" aria-hidden>
        <span></span>
        <span></span>
        <span></span>
      </span>
      <p key={index} className="anim-auf text-sm text-ink-soft">
        {phasen[index]}
      </p>
    </div>
  );
}

const BEISPIELE = [
  {
    label: "Kleinunternehmer",
    text: "Ich habe letztes Jahr 20.000 Euro Umsatz gemacht und rechne dieses Jahr mit 40.000 Euro. Muss ich jetzt Umsatzsteuer ausweisen?",
  },
  {
    label: "Falsche Annahme",
    text: "Stimmt es, dass die Kleinunternehmergrenze weiterhin bei 22.000 Euro liegt?",
  },
  {
    label: "Aufbewahrung",
    text: "Wie lange muss ich meine Buchungsbelege aufbewahren und darf ich sie digital archivieren?",
  },
  {
    label: "Frist",
    text: "Wann muss meine Steuererklärung beim Finanzamt sein, wenn Sie mich beraten?",
  },
  {
    label: "Ausserhalb der Wissensbasis",
    text: "Wie lange ist die Kündigungsfrist in meinem Arbeitsvertrag?",
  },
];

const TIER_STIL: Record<Zitat["tier"], { label: string; klasse: string }> = {
  gesetz: { label: "Gesetz", klasse: "bg-akzent-soft text-akzent border-akzent/30" },
  verwaltungsanweisung: { label: "Verwaltungsanweisung", klasse: "bg-warn-soft text-warn border-warn/30" },
  kanzlei: { label: "Kanzleiwissen", klasse: "bg-paper-line/60 text-ink-soft border-ink-faint/30" },
};

export default function Seite() {
  const [frage, setFrage] = useState("");
  const [laedt, setLaedt] = useState(false);
  const [ergebnis, setErgebnis] = useState<AskResponse | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [offen, setOffen] = useState<string | null>(null);
  const [entwurf, setEntwurf] = useState<DraftResponse | null>(null);
  const [entwurfLaedt, setEntwurfLaedt] = useState(false);
  const [entwurfFehler, setEntwurfFehler] = useState<string | null>(null);
  const [kopiert, setKopiert] = useState(false);

  async function entwerfen(e: AskResponse) {
    setEntwurfLaedt(true);
    setEntwurfFehler(null);
    setEntwurf(null);
    const abbruch = new AbortController();
    const uhr = setTimeout(() => abbruch.abort(), 55_000);
    try {
      const r = await fetch("/api/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          frage: e.intake.rohtext,
          quellenIds: e.zitate.map((z) => z.id),
        }),
        signal: abbruch.signal,
      });
      const roh = await r.text();
      const daten = roh ? JSON.parse(roh) : null;
      if (!r.ok) throw new Error(daten?.fehler ?? `Fehler (HTTP ${r.status}).`);
      setEntwurf(daten as DraftResponse);
    } catch (err) {
      setEntwurfFehler(
        err instanceof DOMException && err.name === "AbortError"
          ? "Zeitüberschreitung beim Entwurf."
          : err instanceof Error
            ? err.message
            : "Unbekannter Fehler."
      );
    } finally {
      clearTimeout(uhr);
      setEntwurfLaedt(false);
    }
  }

  async function senden(text: string) {
    if (text.trim().length < 5) return;
    setLaedt(true);
    setFehler(null);
    setErgebnis(null);
    setOffen(null);
    setEntwurf(null);
    setEntwurfFehler(null);
    // Client-side ceiling as well, so the spinner can never hang forever even if
    // the server stops responding entirely.
    const abbruch = new AbortController();
    const uhr = setTimeout(() => abbruch.abort(), 55_000);
    try {
      const r = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ frage: text }),
        signal: abbruch.signal,
      });
      // Read as text first: an upstream crash can return an empty body, and
      // res.json() would then mask the real status behind a parse error.
      const roh = await r.text();
      let daten: unknown = null;
      try {
        daten = roh ? JSON.parse(roh) : null;
      } catch {
        throw new Error(`Serverantwort war kein JSON (HTTP ${r.status}). ${roh.slice(0, 200)}`);
      }
      if (!r.ok) {
        const msg = (daten as { fehler?: string } | null)?.fehler;
        throw new Error(msg ?? `Die Anfrage konnte nicht bearbeitet werden (HTTP ${r.status}).`);
      }
      setErgebnis(daten as AskResponse);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        setFehler("Zeitüberschreitung — der Server hat nicht innerhalb von 55 Sekunden geantwortet.");
      } else {
        setFehler(e instanceof Error ? e.message : "Unbekannter Fehler.");
      }
    } finally {
      clearTimeout(uhr);
      setLaedt(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-5 py-10 md:py-16">
      <header className="mb-8">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">TaxHub</h1>
          <span className="text-sm text-ink-faint">Anfrage-Assistent für Steuerkanzleien</span>
        </div>
        <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
          Jede Antwort stammt ausschliesslich aus der hinterlegten Wissensbasis und ist mit der
          Fundstelle belegt. Ist eine Frage nicht gedeckt, wird sie nicht beantwortet, sondern an
          den Berufsträger eskaliert.
        </p>
      </header>

      <section aria-label="Anfrage" className="rounded-xl border border-paper-line bg-paper-card p-4 shadow-sm">
        <label htmlFor="frage" className="block text-sm font-medium">
          Anliegen des Mandanten
        </label>
        <textarea
          id="frage"
          value={frage}
          onChange={(e) => setFrage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) senden(frage);
          }}
          rows={4}
          placeholder="Beschreiben Sie die Anfrage so, wie sie am Telefon geschildert wurde …"
          className="mt-2 w-full resize-y rounded-lg border border-paper-line bg-white p-3 text-[15px] leading-relaxed placeholder:text-ink-faint"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={() => senden(frage)}
            disabled={laedt || frage.trim().length < 5}
            className="flex min-h-[44px] items-center gap-2 rounded-lg bg-akzent px-5 text-sm font-medium text-white transition disabled:cursor-not-allowed disabled:opacity-40"
          >
            {laedt && <span className="lade-ring" aria-hidden />}
            {laedt ? "Wird bearbeitet …" : "Anfrage prüfen"}
          </button>
          <span className="text-xs text-ink-faint">⌘/Strg + Enter</span>
        </div>

        <div className="mt-4 border-t border-paper-line pt-3">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-faint">
            Beispielanfragen
          </p>
          <div className="flex flex-wrap gap-2">
            {BEISPIELE.map((b) => (
              <button
                key={b.label}
                onClick={() => {
                  setFrage(b.text);
                  senden(b.text);
                }}
                disabled={laedt}
                className="min-h-[36px] rounded-full border border-paper-line bg-white px-3 text-xs text-ink-soft transition hover:border-akzent hover:text-akzent disabled:opacity-40"
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div aria-live="polite" className="mt-6">
        {laedt && !ergebnis && <Ladephase phasen={ASK_PHASEN} />}

        {fehler && (
          <div className="anim-auf rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {fehler}
          </div>
        )}

        {ergebnis && (
          <div className="anim-auf space-y-4">
            {ergebnis.modus === "extraktiv" && (
              <div className="rounded-xl border border-warn/30 bg-warn-soft p-4 text-sm text-ink">
                <p className="font-medium text-warn">Eingeschränkter Modus — nur Quellensuche</p>
                <p className="mt-1 text-ink-soft">
                  {ergebnis.hinweis ?? "Es ist kein Modellzugang konfiguriert."} Es wird keine
                  Antwort formuliert; es werden ausschliesslich die einschlägigen Stellen der
                  Wissensbasis angezeigt.
                </p>
              </div>
            )}
            <IntakeKarte ergebnis={ergebnis} />

            {ergebnis.status === "beantwortet" ? (
              <section className="rounded-xl border border-paper-line bg-paper-card p-5 shadow-sm">
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-faint">
                  {ergebnis.modus === "extraktiv" ? "Einschlägige Fundstellen" : "Belegte Antwort"}
                </h2>
                <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{ergebnis.antwort}</p>

                <h3 className="mb-2 mt-5 text-sm font-semibold uppercase tracking-wide text-ink-faint">
                  Fundstellen
                </h3>
                <ul className="space-y-2">
                  {ergebnis.zitate.map((z) => (
                    <li key={z.id}>
                      <button
                        onClick={() => setOffen(offen === z.id ? null : z.id)}
                        aria-expanded={offen === z.id}
                        className="flex w-full items-center gap-2 rounded-lg border border-paper-line px-3 py-2 text-left text-sm transition hover:border-akzent"
                      >
                        <span className={`rounded border px-1.5 py-0.5 text-[11px] ${TIER_STIL[z.tier].klasse}`}>
                          {TIER_STIL[z.tier].label}
                        </span>
                        <span className="font-medium">{z.fundstelle}</span>
                        <span className="truncate text-ink-faint">{z.titel}</span>
                        <span className="ml-auto text-ink-faint">{offen === z.id ? "−" : "+"}</span>
                      </button>
                      {offen === z.id && (
                        <div className="anim-auf mt-1 rounded-lg border border-paper-line bg-paper p-3">
                          <p className="mb-2 text-xs text-ink-faint">{z.werk}</p>
                          <pre className="max-h-72 overflow-auto whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-ink-soft">
                            {z.text}
                          </pre>
                          {z.quelle !== "intern" && (
                            <a
                              href={z.quelle}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-2 inline-block text-xs text-akzent underline"
                            >
                              Quelle öffnen
                            </a>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>

                {ergebnis.modus === "generativ" && (
                  <div className="mt-5 border-t border-paper-line pt-4">
                    <button
                      onClick={() => entwerfen(ergebnis)}
                      disabled={entwurfLaedt}
                      className="flex min-h-[44px] items-center gap-2 rounded-lg border border-akzent px-4 text-sm font-medium text-akzent transition hover:bg-akzent-soft disabled:opacity-40"
                    >
                      {entwurfLaedt && (
                        <span
                          className="lade-ring"
                          style={{ borderColor: "rgba(27,77,62,0.25)", borderTopColor: "#1b4d3e" }}
                          aria-hidden
                        />
                      )}
                      {entwurfLaedt ? "Entwurf wird erstellt …" : "Mandanten-E-Mail und Checkliste entwerfen"}
                    </button>
                    <p className="mt-2 text-xs text-ink-faint">
                      Erstellt einen Entwurf zur Prüfung durch den Berufsträger. Es wird nichts versendet.
                    </p>
                    {entwurfLaedt && (
                      <div className="mt-3">
                        <Ladephase phasen={DRAFT_PHASEN} />
                      </div>
                    )}
                  </div>
                )}
              </section>
            ) : (
              <section className="rounded-xl border border-warn/30 bg-warn-soft p-5">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-warn">
                  Keine Antwort — Eskalation an den Berufsträger
                </h2>
                <p className="mt-2 text-[15px] leading-relaxed text-ink">{ergebnis.eskalationsgrund}</p>
                <p className="mt-3 text-sm text-ink-soft">
                  Die Anfrage wurde strukturiert erfasst und zur Bearbeitung vorgelegt. Es wurde
                  bewusst keine inhaltliche Auskunft erzeugt.
                </p>
              </section>
            )}

            {entwurfFehler && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                {entwurfFehler}
              </div>
            )}

            {entwurf && (
              <section className="anim-auf rounded-xl border border-akzent/30 bg-paper-card p-5 shadow-sm">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-faint">
                    Entwurf — zur Prüfung durch den Berufsträger
                  </h2>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(`Betreff: ${entwurf.betreff}\n\n${entwurf.email}`);
                      setKopiert(true);
                      setTimeout(() => setKopiert(false), 2000);
                    }}
                    className="min-h-[36px] rounded-lg border border-paper-line px-3 text-xs transition hover:border-akzent"
                  >
                    {kopiert ? "Kopiert" : "E-Mail kopieren"}
                  </button>
                </div>

                <p className="text-sm font-medium">Betreff: {entwurf.betreff}</p>
                <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed">{entwurf.email}</p>

                {entwurf.checkliste.length > 0 && (
                  <>
                    <h3 className="mb-2 mt-5 text-sm font-semibold uppercase tracking-wide text-ink-faint">
                      Benötigte Unterlagen
                    </h3>
                    <ul className="space-y-1.5">
                      {entwurf.checkliste.map((p, i) => (
                        <li key={i} className="flex gap-2 text-sm">
                          <span aria-hidden className="mt-0.5 text-akzent">☐</span>
                          <span>
                            <span className="font-medium">{p.posten}</span>
                            <span className="text-ink-soft"> — {p.warum}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                {entwurf.rueckfragen.length > 0 && (
                  <>
                    <h3 className="mb-1 mt-5 text-sm font-semibold uppercase tracking-wide text-ink-faint">
                      Offene Punkte
                    </h3>
                    <ul className="list-disc pl-5 text-sm text-ink-soft">
                      {entwurf.rueckfragen.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </>
                )}

                {entwurf.verworfeneZitate.length > 0 && (
                  <p className="mt-4 rounded-lg bg-red-50 p-2 text-xs text-red-700">
                    Verworfene Zitate (nicht in den Quellen der Anfrage):{" "}
                    {entwurf.verworfeneZitate.join(", ")}
                  </p>
                )}
              </section>
            )}

            <Diagnostik ergebnis={ergebnis} />
          </div>
        )}
      </div>
    </main>
  );
}

function IntakeKarte({ ergebnis }: { ergebnis: AskResponse }) {
  const farbe =
    ergebnis.intake.dringlichkeit === "hoch"
      ? "bg-red-50 text-red-800 border-red-200"
      : ergebnis.intake.dringlichkeit === "mittel"
        ? "bg-warn-soft text-warn border-warn/30"
        : "bg-akzent-soft text-akzent border-akzent/30";

  return (
    <section className="rounded-xl border border-paper-line bg-paper-card p-5 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-faint">
        Erfasste Anfrage
      </h2>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-full border border-paper-line px-2.5 py-1">
          {ergebnis.intake.kategorie}
        </span>
        <span className={`rounded-full border px-2.5 py-1 ${farbe}`}>
          Dringlichkeit: {ergebnis.intake.dringlichkeit}
        </span>
      </div>
      {ergebnis.intake.begruendungDringlichkeit && (
        <p className="mt-2 text-sm text-ink-soft">{ergebnis.intake.begruendungDringlichkeit}</p>
      )}

      {ergebnis.intake.entitaeten.length > 0 && (
        <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {ergebnis.intake.entitaeten.map((e, i) => (
            <div key={i} className="flex gap-2">
              <dt className="text-ink-faint">{e.feld}:</dt>
              <dd className="font-medium">{e.wert}</dd>
            </div>
          ))}
        </dl>
      )}

      {ergebnis.intake.rueckfragen.length > 0 && (
        <div className="mt-3">
          <p className="text-sm font-medium">Offene Rückfragen</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-ink-soft">
            {ergebnis.intake.rueckfragen.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Diagnostik({ ergebnis }: { ergebnis: AskResponse }) {
  return (
    <details className="rounded-xl border border-paper-line bg-paper-card p-4 text-sm">
      <summary className="cursor-pointer font-medium">Nachvollziehbarkeit</summary>
      <div className="mt-3 space-y-1 text-ink-soft">
        <p>Kandidaten aus der lexikalischen Suche: {ergebnis.diagnostik.kandidaten}</p>
        <p>Bester BM25-Score: {ergebnis.diagnostik.besterScore}</p>
        <p>Dem Modell vorgelegt: {ergebnis.diagnostik.ausgewaehlt.join(", ") || "—"}</p>
        <p className={ergebnis.verworfeneZitate.length > 0 ? "font-medium text-red-700" : ""}>
          Verworfene Zitate (vom Modell erfunden, serverseitig entfernt):{" "}
          {ergebnis.verworfeneZitate.length > 0 ? ergebnis.verworfeneZitate.join(", ") : "keine"}
        </p>
      </div>
    </details>
  );
}
