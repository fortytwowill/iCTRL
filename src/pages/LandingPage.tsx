import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  FileText,
  Instagram,
  Linkedin,
  Menu,
  Package,
  ScanLine,
  ShieldCheck,
  Users,
} from "lucide-react";
import dashboardImage from "../../Images/Dashboard.png";
import loginImage from "../../Images/Login.png";
import outputLogImage from "../../Images/Output log.png";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ThemeToggle } from "@/components/theme-toggle";
import { buildLoginHref } from "@/lib/authNavigation";
import { PLAN_DEFINITIONS } from "@/lib/planCatalog";
import { ContactSection } from "@/components/landing/ContactSection";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from "@/components/ui/sheet";

const implementedFeatures = [
  {
    title: "Live inventory dashboard",
    description: "Search stock, see ABC classifications, catch low stock early, and export current inventory in one place.",
    icon: BarChart3,
  },
  {
    title: "Mobile scanning workflows",
    description: "Use QR code scanning to check materials out to jobs and return them back into inventory quickly.",
    icon: ScanLine,
  },
  {
    title: "Complete transaction logs",
    description: "Track who moved what, when it happened, and which project or job it was tied to with exportable history.",
    icon: ClipboardList,
  },
  {
    title: "Role-based team access",
    description: "Invite warehouse staff, admins, and read-only users with permissions that match how your operation works.",
    icon: Users,
  },
];

const faqs = [
  {
    question: "Who is InventoryCTRL built for?",
    answer:
      "InventoryCTRL is built for trade and service businesses that consume materials on jobs, including construction, HVAC, electrical, plumbing, maintenance, and field-service teams.",
  },
  {
    question: "What happens in the free trial?",
    answer:
      "New organizations can start a 14-day free trial with full access to the app, including dashboard, scanner, logs, exports, and team management. No credit card is required to start.",
  },
  {
    question: "Can I change plans later?",
    answer:
      "Yes. Master admins can upgrade immediately, schedule downgrades for period end, or cancel at period end from the billing area.",
  },
  {
    question: "Does the app support audit-friendly reporting?",
    answer:
      "Yes. InventoryCTRL keeps separate input and output logs, tracks user activity, and supports spreadsheet exports from the main operational views.",
  },
];

export default function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("");
  const [billingInterval, setBillingInterval] = useState<"month" | "year">("month");

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id);
          }
        });
      },
      { rootMargin: "-80px 0px -70% 0px" }
    );

    const sections = ["hero", "features", "pricing", "faq", "contact"];
    const elements = sections.map((id) => document.getElementById(id));

    elements.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => {
      elements.forEach((el) => {
        if (el) observer.unobserve(el);
      });
    };
  }, []);

  return (
    <div className="min-h-screen bg-background industrial-grid text-foreground">
      <header className="sticky top-0 z-50 border-b border-border/80 bg-background/90 backdrop-blur">
        <div className="container flex h-16 items-center px-4">
          <div className="flex flex-1 items-center justify-start">
            <a href="#hero" className="flex items-center gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary shadow-[0_12px_24px_hsl(var(--primary)/0.25)]">
                <Package className="h-5 w-5 text-primary-foreground" />
              </div>
              <span className="text-lg font-bold gradient-text">InventoryCTRL</span>
            </a>
          </div>

          <nav className="hidden items-center justify-center gap-6 text-sm font-medium md:flex">
            <a 
              href="#features" 
              className={`transition-colors hover:text-primary ${activeSection === "features" ? "text-primary font-semibold" : "text-muted-foreground"}`}
            >
              Features
            </a>
            <a 
              href="#pricing" 
              className={`transition-colors hover:text-primary ${activeSection === "pricing" ? "text-primary font-semibold" : "text-muted-foreground"}`}
            >
              Subscriptions
            </a>
            <a 
              href="#faq" 
              className={`transition-colors hover:text-primary ${activeSection === "faq" ? "text-primary font-semibold" : "text-muted-foreground"}`}
            >
              FAQ
            </a>
            <a 
              href="#contact" 
              className={`transition-colors hover:text-primary ${activeSection === "contact" ? "text-primary font-semibold" : "text-muted-foreground"}`}
            >
              Contact
            </a>
          </nav>

          <div className="flex flex-1 items-center justify-end gap-2">
            <ThemeToggle />
            <div className="hidden items-center gap-2 lg:flex">
              <Button asChild variant="ghost">
                <Link to={buildLoginHref({ mode: "signin" })}>Sign In</Link>
              </Button>
              <Button asChild>
                <Link to={buildLoginHref({ mode: "signup" })}>Start Free Trial</Link>
              </Button>
            </div>

            {/* Mobile Menu */}
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild className="lg:hidden">
                <Button variant="ghost" size="icon">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-64">
                <nav className="flex flex-col gap-2 mt-6">
                  <div className="flex items-center justify-between px-4 pb-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Theme</span>
                    <ThemeToggle />
                  </div>

                  <span className="px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Navigation</span>
                  <a href="#features" onClick={() => setMobileMenuOpen(false)} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeSection === "features" ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-foreground hover:bg-secondary"}`}>Features</a>
                  <a href="#pricing" onClick={() => setMobileMenuOpen(false)} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeSection === "pricing" ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-foreground hover:bg-secondary"}`}>Subscriptions</a>
                  <a href="#faq" onClick={() => setMobileMenuOpen(false)} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeSection === "faq" ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-foreground hover:bg-secondary"}`}>FAQ</a>
                  <a href="#contact" onClick={() => setMobileMenuOpen(false)} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeSection === "contact" ? "text-primary bg-primary/10" : "text-muted-foreground hover:text-foreground hover:bg-secondary"}`}>Contact</a>

                  <div className="border-t my-2" />
                  <span className="px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Account</span>
                  <Link to={buildLoginHref({ mode: "signin" })} onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-secondary transition-all">Sign In</Link>
                  <Link to={buildLoginHref({ mode: "signup" })} onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-primary hover:bg-primary/10 transition-all">Start Free Trial</Link>
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>

      <main>
        <section id="hero" className="border-b border-border/60">
          <div className="container grid gap-10 px-4 py-14 md:grid-cols-[1.05fr_0.95fr] md:items-center md:py-20">
            <div className="space-y-8">
              <div className="space-y-5">
                <h1 className="max-w-3xl text-4xl font-extrabold leading-tight tracking-tight text-foreground sm:text-5xl lg:text-6xl">
                  Track every item leaving the warehouse and tie it back to the work that used it.
                </h1>
                <p className="max-w-2xl text-lg leading-8 text-muted-foreground">
                  InventoryCTRL gives operations teams a clean dashboard, fast scanning workflows, detailed logs, and
                  billing-ready visibility without forcing retail-style inventory software onto a job-based business.
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <Button asChild size="lg">
                  <Link to={buildLoginHref({ mode: "signup" })}>
                    Start Free Trial
                    <ArrowRight />
                  </Link>
                </Button>
              </div>

              <p className="max-w-2xl text-sm text-muted-foreground">
                14-day free trial, up to 5 users and 200 items, no credit card required.
              </p>
            </div>

            <div className="relative">
              <Card className="glass-card overflow-hidden border-border/80 shadow-[0_24px_60px_hsl(220_30%_10%/0.12)]">
                <CardContent className="p-3">
                  <img
                    src={dashboardImage}
                    alt="InventoryCTRL dashboard showing inventory status, stock alerts, and searchable item rows."
                    className="w-full rounded-xl border border-border/70"
                  />
                </CardContent>
              </Card>

              <Card className="glass-card absolute -bottom-8 -left-3 hidden w-44 border-border/80 shadow-[0_18px_42px_hsl(220_30%_10%/0.14)] sm:block">
                <CardContent className="space-y-2 p-3">
                  <img
                    src={loginImage}
                    alt="InventoryCTRL sign-in screen."
                    className="rounded-lg border border-border/70"
                  />
                  <p className="text-xs font-medium text-foreground">Fast account access for field and warehouse teams</p>
                </CardContent>
              </Card>

              <Card className="glass-card absolute -right-3 top-8 hidden w-48 border-border/80 shadow-[0_18px_42px_hsl(220_30%_10%/0.14)] lg:block">
                <CardContent className="space-y-2 p-3">
                  <img
                    src={outputLogImage}
                    alt="InventoryCTRL output log showing item movement history."
                    className="rounded-lg border border-border/70"
                  />
                  <p className="text-xs font-medium text-foreground">Exportable logs for traceable material movement</p>
                </CardContent>
              </Card>
            </div>
          </div>
        </section>

        <section id="features" className="border-b border-border/60">
          <div className="container px-4 py-14 md:py-16">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Match the software to the way your team actually moves materials.</h2>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
              {implementedFeatures.map((feature) => {
                const Icon = feature.icon;
                return (
                  <Card key={feature.title} className="glass-card border-border/80">
                    <CardContent className="space-y-4 p-6">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                        <Icon className="h-6 w-6" />
                      </div>
                      <div className="space-y-2">
                        <h3 className="text-lg font-semibold">{feature.title}</h3>
                        <p className="text-sm leading-7 text-muted-foreground">{feature.description}</p>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        <section id="pricing" className="border-b border-border/60">
          <div className="container px-4 py-14 md:py-16">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Start free, then move to the plan that fits your operation.</h2>
            </div>

            <div className="mt-8 flex justify-center">
              <div className="inline-flex items-center justify-center rounded-full bg-secondary/80 p-1.5 shadow-inner border">
                <button
                  onClick={() => setBillingInterval("month")}
                  className={`relative rounded-full px-6 py-2.5 text-sm font-semibold transition-all duration-200 ${
                    billingInterval === "month"
                      ? "bg-background text-foreground shadow-sm ring-1 ring-border"
                      : "text-muted-foreground hover:text-foreground hover:bg-background/50"
                  }`}
                >
                  Monthly
                </button>
                <button
                  onClick={() => setBillingInterval("year")}
                  className={`relative flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold transition-all duration-200 ${
                    billingInterval === "year"
                      ? "bg-background text-foreground shadow-sm ring-1 ring-border"
                      : "text-muted-foreground hover:text-foreground hover:bg-background/50"
                  }`}
                >
                  Annually 
                  <span className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    billingInterval === "year"
                      ? "bg-green-500/15 text-green-700 dark:text-green-400"
                      : "bg-green-500/10 text-green-600 dark:text-green-500"
                  }`}>
                    Save 18%
                  </span>
                </button>
              </div>
            </div>

            <div className="mt-10 grid gap-6 lg:grid-cols-3">
              {PLAN_DEFINITIONS.map((plan) => {
                const isAnnual = billingInterval === "year";
                const displayPrice = isAnnual ? (plan.annualPrice / 12).toFixed(2) : plan.price.toFixed(2);
                const savings = isAnnual ? (plan.price * 12 - plan.annualPrice).toFixed(2) : "0";

                return (
                <Card
                  key={plan.key}
                  className={plan.highlight ? "glass-card border-primary/40 shadow-[0_24px_60px_hsl(var(--primary)/0.12)] relative" : "glass-card border-border/80 relative"}
                >
                  <CardContent className="flex h-full flex-col p-6">
                    <div className="space-y-3">
                      {plan.badge && (
                        <Badge className="w-fit bg-accent text-accent-foreground hover:bg-accent">{plan.badge}</Badge>
                      )}
                      <div>
                        <h3 className="text-2xl font-bold">{plan.name}</h3>
                        <p className="text-sm text-muted-foreground">{plan.description}</p>
                      </div>
                      <div className="text-4xl font-extrabold flex items-baseline">
                        ${displayPrice}
                        <span className="ml-1 text-base font-medium text-muted-foreground">/mo</span>
                      </div>
                      {isAnnual ? (
                        <div className="text-sm font-medium text-green-600 dark:text-green-400">
                          Billed ${plan.annualPrice.toFixed(2)} yearly. You save ${savings}!
                        </div>
                      ) : (
                        <div className="text-sm font-medium text-transparent">
                          {/* Placeholder to keep card heights exact */}
                          Billed monthly
                        </div>
                      )}
                    </div>

                    <div className="mt-6 space-y-3 text-sm text-muted-foreground">
                      <div className="flex items-center gap-2">
                        <Users className="h-4 w-4 text-primary" />
                        <span>{plan.usersLabel}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Package className="h-4 w-4 text-primary" />
                        <span>{plan.itemsLabel}</span>
                      </div>
                      {plan.features.slice(0, 4).map((feature) => (
                        <div key={feature} className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-primary" />
                          <span>{feature}</span>
                        </div>
                      ))}
                    </div>

                    <div className="mt-auto pt-8">
                      <Button asChild className="w-full" variant={plan.highlight ? "default" : "secondary"}>
                        <Link to={buildLoginHref({ mode: "signup", next: "/subscribe", plan: plan.key })}>
                          Subscribe
                        </Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
                );
              })}
            </div>
          </div>
        </section>

        <section id="faq">
          <div className="container px-4 py-14 md:py-16">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Questions teams ask before switching from spreadsheets and paper logs.</h2>
            </div>

            <div className="mx-auto mt-10 grid max-w-4xl gap-4">
              {faqs.map((item) => (
                <Card key={item.question} className="glass-card border-border/80">
                  <CardContent className="space-y-3 p-6">
                    <div className="flex items-start gap-3">
                      <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                      <div className="space-y-2">
                        <h3 className="text-lg font-semibold">{item.question}</h3>
                        <p className="text-sm leading-7 text-muted-foreground">{item.answer}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        <ContactSection />
      </main>

      <footer id="site-footer" className="border-t border-border/80 bg-background/90">
        <div className="container px-4 py-8">
          <div className="flex flex-col gap-2 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-4">
              <p>&copy; 2026 CapyCo. All rights reserved.</p>
              <Link to="/legal/terms" className="transition-colors hover:text-foreground">Terms and Conditions</Link>
              <span aria-hidden="true">&middot;</span>
              <Link to="/legal/privacy" className="transition-colors hover:text-foreground">Privacy Policy</Link>
            </div>
            <div className="flex items-center gap-1 md:justify-end">
              <Button asChild variant="ghost" size="icon">
                <a href="https://instagram.com" target="_blank" rel="noreferrer" aria-label="Instagram">
                  <Instagram className="h-4 w-4" />
                </a>
              </Button>
              <Button asChild variant="ghost" size="icon">
                <a href="https://linkedin.com" target="_blank" rel="noreferrer" aria-label="LinkedIn">
                  <Linkedin className="h-4 w-4" />
                </a>
              </Button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
