import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDown,
  CalendarDays,
  CheckCircle2,
  FileText,
  Loader2,
  Package,
} from "lucide-react";
import { invokeEdgeFunctionWithFreshSession } from "@/lib/supabaseEdgeInvoke";
import {
  TERMS_DOCUMENT_KEY,
  TERMS_DOCUMENT_TITLE,
  createDefaultTermsStatus,
  isLocalTermsFallbackEnabled,
  recordLocalTermsAcceptance,
} from "@/lib/legalTerms";
import { getSafePostTermsPath } from "@/lib/authNavigation";
import { useAuth } from "@/contexts/AuthContext";
import { ThemeToggle } from "@/components/theme-toggle";
import { MarkdownDocument } from "@/components/legal/MarkdownDocument";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type AcceptPlatformTermsResponse = {
  success: boolean;
  acceptedAt?: string;
  version?: string;
  code?: string;
  error?: string;
};

function canStoreAcceptanceLocally(reason: string | null | undefined) {
  if (!reason) {
    return false;
  }

  const normalizedReason = reason.toLowerCase();

  return [
    "failed to fetch",
    "failed to send a request",
    "network",
    "schema cache",
    "does not exist",
    "not found",
    "relation",
    "function",
  ].some((token) => normalizedReason.includes(token));
}

export default function LegalAccept() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    signOut,
    termsStatus = createDefaultTermsStatus(),
    refreshTermsStatus,
  } = useAuth();
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [hasReachedEnd, setHasReachedEnd] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nextPath = useMemo(
    () => getSafePostTermsPath(searchParams.get("next")),
    [searchParams],
  );

  const document = termsStatus.document;
  const blockingError = termsStatus.error || (!document ? "The active Terms and Conditions are unavailable." : null);

  const syncScrollState = useCallback(() => {
    const element = scrollContainerRef.current;

    if (!element) {
      setHasReachedEnd(false);
      setScrollProgress(0);
      return;
    }

    const maxScrollTop = element.scrollHeight - element.clientHeight;

    if (maxScrollTop <= 8) {
      setHasReachedEnd(true);
      setScrollProgress(100);
      return;
    }

    const nextProgress = Math.min(100, Math.round((element.scrollTop / maxScrollTop) * 100));
    const reachedBottom = element.scrollTop >= maxScrollTop - 8;

    setScrollProgress(nextProgress);
    setHasReachedEnd(reachedBottom);
  }, []);

  useEffect(() => {
    if (!termsStatus.isLoading && !termsStatus.needsAcceptance) {
      navigate(nextPath, { replace: true });
    }
  }, [navigate, nextPath, termsStatus.isLoading, termsStatus.needsAcceptance]);

  useEffect(() => {
    setError(null);
    setHasReachedEnd(false);
    setScrollProgress(0);

    if (!document || termsStatus.isLoading) {
      return;
    }

    const frame = window.requestAnimationFrame(syncScrollState);
    window.addEventListener("resize", syncScrollState);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", syncScrollState);
    };
  }, [document, syncScrollState, termsStatus.isLoading]);

  const handleAccept = async () => {
    if (!document || !hasReachedEnd || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setError(null);

    if (termsStatus.source === "fallback") {
      if (!isLocalTermsFallbackEnabled()) {
        setError("The agreement could not be recorded because the server-side Terms and Conditions flow is unavailable. Please retry once the backend setup is restored.");
        setIsSubmitting(false);
        return;
      }

      recordLocalTermsAcceptance(document);
      await refreshTermsStatus();
      navigate(nextPath, { replace: true });
      return;
    }

    const { data, error: invokeError } = await invokeEdgeFunctionWithFreshSession<AcceptPlatformTermsResponse>(
      "accept-platform-terms",
      {
        documentKey: TERMS_DOCUMENT_KEY,
        acceptanceSource: "web_terms_gate",
      },
    );

    if (invokeError || !data?.success) {
      const failureReason =
        data?.error ||
        invokeError?.message ||
        "The agreement could not be recorded. Please try again.";

      if (isLocalTermsFallbackEnabled() && canStoreAcceptanceLocally(failureReason)) {
        recordLocalTermsAcceptance(document);
        await refreshTermsStatus();
        navigate(nextPath, { replace: true });
        return;
      }

      setError(failureReason);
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
              <p className="text-lg font-semibold text-foreground">User Agreement</p>
            </div>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 lg:py-10">
        <Card className="glass-card overflow-hidden">
          <div className="border-b border-border/60 bg-muted/60 dark:bg-[radial-gradient(circle_at_top_left,rgba(42,129,255,0.26),transparent_34%),radial-gradient(circle_at_top_right,rgba(255,116,38,0.18),transparent_28%),linear-gradient(180deg,rgba(9,12,20,0.96),rgba(9,12,20,0.88))]">
            <div className="flex flex-col gap-6 px-6 py-6 sm:px-8">
              <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                <div className="max-w-2xl space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.28em] text-primary/90">
                    Required Agreement
                  </p>
                  <h1 className="text-3xl font-semibold tracking-tight text-foreground">
                    {document?.title ?? TERMS_DOCUMENT_TITLE}
                  </h1>
                  <p className="max-w-xl text-sm leading-6 text-muted-foreground">
                    Read the full Terms and Conditions. The acceptance button unlocks only after the document has been scrolled to the end.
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

              <div>
                <div className="rounded-2xl border border-border dark:border-white/10 bg-muted/50 dark:bg-black/20 px-4 py-3">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                    <span>Read Progress</span>
                    <span>{scrollProgress}%</span>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-[linear-gradient(90deg,#2a81ff,#62b3ff,#ff7426)] transition-[width] duration-200"
                      style={{ width: `${scrollProgress}%` }}
                    />
                  </div>
                  <div className="mt-3 flex items-start gap-2 text-sm text-muted-foreground">
                    {hasReachedEnd ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    ) : (
                      <ArrowDown className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    )}
                    <p>{hasReachedEnd ? "Agreement fully reviewed. Acceptance is unlocked." : "Keep scrolling to the end to unlock acceptance."}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <CardContent className="p-0">
            {blockingError ? (
              <div className="space-y-4 px-6 py-6 sm:px-8">
                <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-5 text-sm text-destructive">
                  <div className="flex gap-3">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <p>{blockingError}</p>
                  </div>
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
            ) : document ? (
              <>
                {error && (
                  <div className="border-b border-destructive/20 bg-destructive/10 px-6 py-4 text-sm text-destructive sm:px-8">
                    {error}
                  </div>
                )}

                <div className="border-b border-border/60 bg-background/60 px-6 py-3 text-xs text-muted-foreground sm:px-8">
                  {termsStatus.source === "fallback"
                    ? "Using the bundled Terms and Conditions copy because the remote legal document sync is not available yet. Acceptance will be stored locally for this browser and terms version."
                    : "Acceptance will be recorded against the active server-side Terms and Conditions version."}
                </div>

                <div className="relative">
                  <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-10 bg-gradient-to-b from-background via-background/90 to-transparent" />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-12 bg-gradient-to-t from-background via-background/92 to-transparent" />
                  <div
                    ref={scrollContainerRef}
                    className="max-h-[58vh] overflow-y-auto px-6 py-6 sm:px-8"
                    onScroll={syncScrollState}
                  >
                    <MarkdownDocument markdown={document.bodyMarkdown} />
                  </div>
                </div>

                <div className="flex flex-col gap-3 border-t border-border/60 bg-background/70 px-6 py-4 sm:px-8 lg:flex-row lg:items-center lg:justify-between">
                  <div className="text-sm text-muted-foreground">
                    Acceptance remains disabled until the scrollbar reaches the end of the agreement.
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Button asChild variant="outline">
                      <Link to="/legal/terms" target="_blank" rel="noreferrer">
                        Open Read-Only Copy
                      </Link>
                    </Button>
                    <Button
                      className="min-w-[220px]"
                      onClick={handleAccept}
                      disabled={!hasReachedEnd || isSubmitting}
                    >
                      {isSubmitting ? (
                        <span className="inline-flex items-center gap-2">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Recording acceptance...
                        </span>
                      ) : (
                        "Accept Terms and Continue"
                      )}
                    </Button>
                  </div>
                </div>
              </>
            ) : null}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}

