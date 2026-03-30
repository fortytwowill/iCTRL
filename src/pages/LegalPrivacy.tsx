import { Link } from "react-router-dom";
import { Package } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PrivacyContent } from "@/components/legal/PrivacyContent";

export default function LegalPrivacy() {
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
              <p className="text-lg font-semibold text-foreground">Privacy Policy</p>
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
                  Legal Policy
                </p>
                <h1 className="text-3xl font-semibold tracking-tight text-foreground">
                  Privacy Policy
                </h1>
                <p className="max-w-xl text-sm leading-6 text-muted-foreground">
                  Review the current Privacy Policy for InventoryCTRL.
                </p>
              </div>
            </div>
          </div>

          <div className="max-h-[68vh] overflow-y-auto px-6 py-6 sm:px-8">
            <PrivacyContent />
          </div>
        </Card>
      </main>

      <div className="flex flex-col gap-3 border-t border-border/60 bg-background/70 px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p className="text-xs text-muted-foreground">
          This page is read-only. For inquiries, contact contact@capyco.ca.
        </p>
        <Button asChild variant="outline">
          <Link to="/login?mode=signin">Back to Sign In</Link>
        </Button>
      </div>
    </div>
  );
}
