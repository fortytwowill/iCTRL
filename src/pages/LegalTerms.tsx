import { Link } from "react-router-dom";
import { Package } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TERMS_DOCUMENT_TITLE } from "@/lib/legalTerms";

export default function LegalTerms() {
  return (
    <div className="min-h-screen bg-background industrial-grid">
      <header className="border-b border-border/60 bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link to="/" className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Package className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-muted-foreground">iCTRL</p>
              <p className="text-lg font-semibold text-foreground">{TERMS_DOCUMENT_TITLE}</p>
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
                  Legal Document
                </p>
                <h1 className="text-3xl font-semibold tracking-tight text-foreground">
                  {TERMS_DOCUMENT_TITLE}
                </h1>
                <p className="max-w-xl text-sm leading-6 text-muted-foreground">
                  Review the terms governing your use of iCTRL.
                </p>
              </div>
            </div>
          </div>

          <div className="max-h-[68vh] overflow-y-auto px-6 py-6 sm:px-8 prose prose-sm dark:prose-invert max-w-none">
            <h2>1. Acceptance of Terms</h2>
            <p>
              By accessing or using iCTRL ("the Software"), you agree to be bound by these Terms and Conditions.
              If you do not agree to these terms, do not use the Software.
            </p>

            <h2>2. License</h2>
            <p>
              iCTRL is released under the MIT License. You are free to use, copy, modify, merge, publish,
              distribute, sublicense, and/or sell copies of the Software, subject to the conditions of the MIT License.
            </p>

            <h2>3. Self-Hosting Responsibility</h2>
            <p>
              iCTRL is designed to be self-hosted. You are responsible for the security, maintenance, backups,
              and compliance of your own deployment. The iCTRL contributors provide no warranty regarding
              the operation of your instance.
            </p>

            <h2>4. Data Privacy</h2>
            <p>
              All data stored in your iCTRL instance remains under your control. The Software does not transmit
              operational data to external servers unless you explicitly configure third-party integrations.
            </p>

            <h2>5. Disclaimer of Warranty</h2>
            <p>
              THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
              BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
              NONINFRINGEMENT.
            </p>

            <h2>6. Limitation of Liability</h2>
            <p>
              IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
              LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
              CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
            </p>

            <h2>7. Contact</h2>
            <p>
              For questions about these terms, please open an issue on the iCTRL GitHub repository.
            </p>
          </div>
        </Card>
      </main>

      <div className="flex flex-col gap-3 border-t border-border/60 bg-background/70 px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p className="text-xs text-muted-foreground">
          This page is read-only. For inquiries, open an issue on GitHub.
        </p>
        <Button asChild variant="outline">
          <Link to="/login?mode=signin">Back to Sign In</Link>
        </Button>
      </div>
    </div>
  );
}