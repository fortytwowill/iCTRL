import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Package, Loader2, CalendarDays, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MarkdownDocument } from "@/components/legal/MarkdownDocument";
import { TERMS_DOCUMENT_KEY, normalizeLegalDocument, type LegalDocument } from "@/lib/legalTerms";

export default function LegalTerms() {
  const [document, setDocument] = useState<LegalDocument | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isActive = true;

    const loadTerms = async () => {
      setIsLoading(true);
      setError(null);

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
        setError("The current Platform Terms and Risk Disclosure could not be loaded.");
        setDocument(null);
        setIsLoading(false);
        return;
      }

      const nextDocument = normalizeLegalDocument(data);
      if (!nextDocument) {
        setError("The current Platform Terms and Risk Disclosure is not available right now.");
        setDocument(null);
        setIsLoading(false);
        return;
      }

      setDocument(nextDocument);
      setIsLoading(false);
    };

    loadTerms();

    return () => {
      isActive = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-background industrial-grid">
      <header className="border-b border-border/60 bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <Link to="/" className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Package className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-muted-foreground">InventoryCTRL</p>
              <p className="text-lg font-semibold text-foreground">Platform Terms</p>
            </div>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 lg:py-10">
        <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)] lg:items-start">
          <Card className="glass-card lg:sticky lg:top-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <ShieldCheck className="h-5 w-5 text-primary" />
                Review Summary
              </CardTitle>
              <CardDescription>
                This page shows the current active Platform Terms and Risk Disclosure.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-muted-foreground">
              <div className="rounded-lg border border-border/60 bg-muted/40 p-4">
                <p className="font-medium text-foreground">What this covers</p>
                <p className="mt-2">Availability limits, data handling responsibilities, acceptable use, and the liability allocation for using InventoryCTRL.</p>
              </div>
              {document && (
                <div className="rounded-lg border border-border/60 bg-background/80 p-4">
                  <div className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-muted-foreground">
                    <CalendarDays className="h-3.5 w-3.5" />
                    Effective Date
                  </div>
                  <p className="mt-2 text-sm font-medium text-foreground">
                    {new Date(document.effectiveAt).toLocaleDateString(undefined, {
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">Version {document.version}</p>
                </div>
              )}
              <Button asChild variant="outline" className="w-full">
                <Link to="/login?mode=signin">Back to Sign In</Link>
              </Button>
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardHeader>
              <CardTitle className="text-2xl gradient-text">
                {document?.title ?? "Platform Terms and Risk Disclosure"}
              </CardTitle>
              <CardDescription>
                Review the active agreement before using the platform.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading && (
                <div className="flex min-h-[240px] items-center justify-center gap-3 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Loading current terms...</span>
                </div>
              )}

              {!isLoading && error && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
                  {error}
                </div>
              )}

              {!isLoading && document && <MarkdownDocument markdown={document.bodyMarkdown} />}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
