import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Mail, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

const contactFormSchema = z.object({
  name: z.string().trim().min(2, "Name must have at least 2 characters.").max(80, "Name is too long."),
  email: z.string().trim().email("Enter a valid email address."),
  company: z.string().trim().max(120, "Company name is too long.").optional().or(z.literal("")),
  message: z.string().trim().min(10, "Message must have at least 10 characters.").max(4000, "Message is too long."),
  website: z.string().max(0).optional().or(z.literal("")),
  loadTime: z.number().int().positive(),
});

type ContactFormValues = z.infer<typeof contactFormSchema>;

type SubmitState = "idle" | "loading" | "success" | "error";

export function ContactSection() {
  const [submitState, setSubmitState] = useState<SubmitState>("idle");
  const [submitMessage, setSubmitMessage] = useState<string>("");
  const loadTime = useMemo(() => Date.now(), []);

  const form = useForm<ContactFormValues>({
    resolver: zodResolver(contactFormSchema),
    defaultValues: {
      name: "",
      email: "",
      company: "",
      message: "",
      website: "",
      loadTime,
    },
  });

  const onSubmit = async (values: ContactFormValues) => {
    setSubmitState("loading");
    setSubmitMessage("");

    try {
      const payload = {
        ...values,
        loadTime,
      };

      const response = await fetch("/api/contact", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({ ok: false, error: "Unexpected response." }));
      if (!response.ok || !data.ok) {
        setSubmitState("error");
        setSubmitMessage(data.error || "Could not send your message. Please try again.");
        return;
      }

      setSubmitState("success");
      setSubmitMessage("Message sent. We will get back to you shortly.");
      form.reset({
        name: "",
        email: "",
        company: "",
        message: "",
        website: "",
        loadTime: Date.now(),
      });
    } catch {
      setSubmitState("error");
      setSubmitMessage("Network error. Please try again.");
    }
  };

  return (
    <section id="contact" className="border-b border-border/60">
      <div className="container px-4 py-14 md:py-16">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Contact the team</h2>
          <p className="mt-4 text-lg leading-8 text-muted-foreground">
            Questions about rollout, subscriptions, or onboarding? Send a message and we will reply quickly.
          </p>
        </div>

        <Card className="glass-card mx-auto mt-10 max-w-3xl border-border/80">
          <CardContent className="p-6 sm:p-8">
            <form className="space-y-5" onSubmit={form.handleSubmit(onSubmit)}>
              <input type="hidden" {...form.register("website")} autoComplete="off" tabIndex={-1} />
              <input type="hidden" value={loadTime} {...form.register("loadTime", { valueAsNumber: true })} />

              <div className="grid gap-5 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="contact-name">Name</Label>
                  <Input id="contact-name" placeholder="Your full name" {...form.register("name")} />
                  {form.formState.errors.name && (
                    <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="contact-email">Email</Label>
                  <Input id="contact-email" type="email" placeholder="you@company.com" {...form.register("email")} />
                  {form.formState.errors.email && (
                    <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="contact-company">Company</Label>
                <Input id="contact-company" placeholder="Company name (optional)" {...form.register("company")} />
                {form.formState.errors.company && (
                  <p className="text-xs text-destructive">{form.formState.errors.company.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="contact-message">Message</Label>
                <Textarea
                  id="contact-message"
                  placeholder="Tell us what you need."
                  rows={6}
                  {...form.register("message")}
                />
                {form.formState.errors.message && (
                  <p className="text-xs text-destructive">{form.formState.errors.message.message}</p>
                )}
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Mail className="h-3.5 w-3.5" />
                  No CAPTCHA required.
                </div>
                <Button type="submit" disabled={submitState === "loading"} className="gap-2">
                  {submitState === "loading" ? "Sending..." : "Send message"}
                  <Send className="h-4 w-4" />
                </Button>
              </div>

              {submitState === "success" && (
                <p className="rounded-md border border-green-500/30 bg-green-500/10 p-3 text-sm text-green-700 dark:text-green-400">
                  {submitMessage}
                </p>
              )}

              {submitState === "error" && (
                <p className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                  {submitMessage}
                </p>
              )}
            </form>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
