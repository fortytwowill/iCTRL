import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, CalendarDays, Loader2, Package, ShieldCheck, FileText } from "lucide-react";
import { invokeEdgeFunctionWithFreshSession } from "@/lib/supabaseEdgeInvoke";
import { createDefaultTermsStatus, TERMS_DOCUMENT_KEY } from "@/lib/legalTerms";
import {
  getSafeInternalPath,
  getSafePostTermsPath,
} from "@/lib/authNavigation";
import { useAuth } from "@/contexts/AuthContext";
import { ThemeToggle } from "@/components/theme-toggle";
import { MarkdownDocument } from "@/components/legal/MarkdownDocument";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

type AcceptPlatformTermsResponse = {
  success: boolean;
  acceptedAt?: string;
  version?: string;
  code?: string;
  error?: string;
};

export default function LegalAccept() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    signOut,
    termsStatus = createDefaultTermsStatus(),
    refreshTermsStatus,
  } = useAuth();
  const [hasAgreed, setHasAgreed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nextPath = useMemo(
    () => getSafePostTermsPath(searchParams.get("next")),
    [searchParams],
  );

  useEffect(() => {
    if (!termsStatus.isLoading && !termsStatus.needsAcceptance) {
      navigate(nextPath, { replace: true });
    }
  }, [navigate, nextPath, termsStatus.isLoading, termsStatus.needsAcceptance]);

  const handleAccept = async () => {
    if (!hasAgreed || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setError(null);

    const { data, error: invokeError } = await invokeEdgeFunctionWithFreshSession<AcceptPlatformTermsResponse>(
      "accept-platform-terms",
      {
        documentKey: TERMS_DOCUMENT_KEY,
        acceptanceSource: "web_terms_gate",
      },
    );

    if (invokeError || !data?.success) {
      setError(
        data?.error ||
          invokeError?.message ||
          "The agreement could not be recorded. Please try again.",
      );
      setIsSubmitting(false);
      return;
    }

    await refreshTermsStatus();
    navigate(nextPath, { replace: true });
  };

  const handleRetry = async () => {
    setError(null);
    await refreshTermsStatus();
  };

  if (termsStatus.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background industrial-grid">
        <div className="flex items-center gap-3 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Loading current terms...</span>
        </div>
      </div>
    );
  }

  const document = termsStatus.document;
  const blockingError = termsStatus.error || (!document ? "The active Platform Terms and Risk Disclosure is unavailable." : null);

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
              <p className="text-lg font-semibold text-foreground">First-Use Agreement</p>
            </div>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 lg:py-10">
        <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
          <Card className="glass-card lg:sticky lg:top-6">
            <CardHeader>
              <CardTitle className="text-lg">Key Disclosures</CardTitle>
              <CardDescription>
                Acceptance is required before any role can use the platform.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3 rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm text-muted-foreground">
                {(document?.summaryBullets ?? [
                  "InventoryCTRL depends on third-party hosting, database, email, payment, and analytics services.",
                  "InventoryCTRL does not guarantee uninterrupted availability, loss prevention, or immunity from unauthorized access.",
                  "Your organization is responsible for backups, exports, credentials, device security, and lawful use.",
                  "Do not store regulated or highly sensitive data unless you have a separate written agreement.",
                  "The agreement limits warranties and liability for data loss, outages, and consequential damages.",
                ]).map((bullet) => (
                  <div key={bullet} className="flex gap-3">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <p>{bullet}</p>
                  </div>
                ))}
              </div>

              {document && (
                <div className="rounded-xl border border-border/60 bg-background/80 p-4 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-muted-foreground">
                    <CalendarDays className="h-3.5 w-3.5" />
                    Effective Date
                  </div>
                  <p className="mt-2 font-medium text-foreground">
                    {new Date(document.effectiveAt).toLocaleDateString(undefined, {
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })}
                  </p>
                  <p className="mt-1 text-xs">Version {document.version}</p>
                </div>
              )}

              <Button asChild variant="outline" className="w-full">
                <Link to="/legal/terms" target="_blank" rel="noreferrer">
                  Open Read-Only Terms Page
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardHeader>
              <CardTitle className="text-2xl gradient-text">
                {document?.title ?? "Platform Terms and Risk Disclosure"}
              </CardTitle>
              <CardDescription>
                Review and accept the active agreement to continue into InventoryCTRL.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {blockingError ? (
                <div className="space-y-4 rounded-xl border border-destructive/30 bg-destructive/10 p-5 text-sm text-destructive">
                  <div className="flex gap-3">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <p>{blockingError}</p>
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Button variant="outline" onClick={handleRetry}>
                      Retry
                    </Button>
                    <Button variant="ghost" onClick={() => void signOut()}>
                      Sign Out
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-border/60 bg-muted/30 p-4 text-sm text-muted-foreground">
                    <div className="flex gap-3">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      <p>
                        This agreement is a mandatory click-through record for every authenticated user. It applies to all roles and organizations, and a new acceptance is required when the active version changes.
                      </p>
                    </div>
                  </div>

                  {error && (
                    <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
                      {error}
                    </div>
                  )}

                  {document && <MarkdownDocument markdown={document.bodyMarkdown} />}

                  <div className="space-y-4 rounded-xl border border-border/60 bg-background/80 p-4">
                    <div className="flex items-start gap-3">
                      <Checkbox
                        id="accept-terms"
                        checked={hasAgreed}
                        onCheckedChange={(checked) => setHasAgreed(checked === true)}
                        disabled={isSubmitting}
                      />
                      <Label htmlFor="accept-terms" className="cursor-pointer text-sm leading-6 text-foreground">
                        I have read and agree to the InventoryCTRL Platform Terms and Risk Disclosure.
                      </Label>
                    </div>

                    <Button
                      className="w-full sm:w-auto"
                      onClick={handleAccept}
                      disabled={!hasAgreed || isSubmitting}
                    >
                      {isSubmitting ? (
                        <span className="inline-flex items-center gap-2">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Recording acceptance...
                        </span>
                      ) : (
                        "I Agree and Continue"
                      )}
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
