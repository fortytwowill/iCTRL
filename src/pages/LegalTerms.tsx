import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, FileText, Loader2, Package } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MarkdownDocument } from "@/components/legal/MarkdownDocument";
import {
  TERMS_DOCUMENT_KEY,
  TERMS_DOCUMENT_TITLE,
  getFallbackTermsDocument,
  normalizeLegalDocument,
  type LegalDocument,
  type TermsSource,
} from "@/lib/legalTerms";

export default function LegalTerms() {
  const [document, setDocument] = useState<LegalDocument | null>(null);
  const [source, setSource] = useState<TermsSource>("remote");
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isActive = true;

    const loadTerms = async () => {
      setIsLoading(true);

      const { data, error: requestError } = await supabase
        .from("legal_document_versions")
        .select("id, document_key, version, title, body_markdown, summary_bullets, effective_at")
        .eq("document_key", TERMS_DOCUMENT_KEY)
        .eq("is_active", true)
        .order("effective_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!isActive) {
        return;
      }

      if (requestError) {
        console.error("Error loading legal terms:", requestError);
        setDocument(getFallbackTermsDocument());
        setSource("fallback");
        setIsLoading(false);
        return;
      }

      const nextDocument = normalizeLegalDocument(data);
      if (!nextDocument) {
        setDocument(getFallbackTermsDocument());
        setSource("fallback");
        setIsLoading(false);
        return;
      }

      setDocument(nextDocument);
      setSource("remote");
      setIsLoading(false);
    };

    void loadTerms();

    return () => {
      isActive = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-background industrial-grid">
      <header className="border-b border-border/60 bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link to="/" className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Package className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-muted-foreground">InventoryCTRL</p>
              <p className="text-lg font-semibold text-foreground">Terms and Conditions</p>
            </div>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 lg:py-10">
        <Card className="glass-card overflow-hidden">
          <div className="border-b border-border/60 bg-muted/60 dark:bg-[linear-gradient(135deg,rgba(42,129,255,0.16),rgba(9,12,20,0.96)_52%,rgba(255,116,38,0.14))]">
            <div className="flex flex-col gap-6 px-6 py-6 sm:px-8 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-primary/90">
                  Legal Agreement
                </p>
                <h1 className="text-3xl font-semibold tracking-tight text-foreground">
                  {document?.title ?? TERMS_DOCUMENT_TITLE}
                </h1>
                <p className="max-w-xl text-sm leading-6 text-muted-foreground">
                  Review the current Terms and Conditions for access to InventoryCTRL.
                </p>
              </div>

              {document && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-border dark:border-white/10 bg-muted/50 dark:bg-black/20 px-4 py-3">
                    <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                      <CalendarDays className="h-3.5 w-3.5" />
                      Effective
                    </div>
                    <p className="mt-2 text-sm font-medium text-foreground">
                      {new Date(document.effectiveAt).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                      })}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border dark:border-white/10 bg-muted/50 dark:bg-black/20 px-4 py-3">
                    <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                      <FileText className="h-3.5 w-3.5" />
                      Version
                    </div>
                    <p className="mt-2 text-sm font-medium text-foreground">{document.version}</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <CardContent className="p-0">
            {isLoading ? (
              <div className="flex min-h-[340px] items-center justify-center gap-3 px-6 py-12 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>Loading current terms...</span>
              </div>
            ) : document ? (
              <>
                <div className="border-b border-border/60 bg-background/60 px-6 py-3 text-xs text-muted-foreground sm:px-8">
                  {source === "fallback"
                    ? "Showing the bundled Terms and Conditions copy while the remote legal document sync completes."
                    : "Showing the active Terms and Conditions currently published in InventoryCTRL."}
                </div>
                <div className="relative">
                  <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-10 bg-gradient-to-b from-background via-background/92 to-transparent" />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-10 bg-gradient-to-t from-background via-background/92 to-transparent" />
                  <div className="max-h-[68vh] overflow-y-auto px-6 py-6 sm:px-8">
                    <MarkdownDocument markdown={document.bodyMarkdown} />
                  </div>
                </div>
              </>
            ) : null}
          </CardContent>

          <div className="flex flex-col gap-3 border-t border-border/60 bg-background/70 px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <p className="text-xs text-muted-foreground">
              This page is read-only. Acceptance is handled in the first-use agreement flow.
            </p>
            <Button asChild variant="outline">
              <Link to="/login?mode=signin">Back to Sign In</Link>
            </Button>
          </div>
        </Card>
      </main>
    </div>
  );
}
