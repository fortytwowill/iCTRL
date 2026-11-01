import { useMemo, useState } from "react";
import { useForm } from "@mantine/form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Mail, Send } from "lucide-react";
import { Button, Card, TextInput, Textarea, Group, Stack, Text, Alert } from "@mantine/core";
import { supabase } from "@/integrations/supabase/client";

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
 initialValues: {
 name: "",
 email: "",
 company: "",
 message: "",
 website: "",
 loadTime,
 },
 validate: zodResolver(contactFormSchema),
 });

 const onSubmit = async (values: ContactFormValues) => {
 setSubmitState("loading");
 setSubmitMessage("");

 const payload = {
 ...values,
 loadTime,
 };

 const { data, error } = await supabase.functions.invoke("contact", { body: payload });

 if (error || !data?.ok) {
 setSubmitState("error");
 setSubmitMessage((error?.message || (data as { error?: string })?.error) || "Could not send your message. Please try again.");
 return;
 }

 setSubmitState("success");
 setSubmitMessage("Message sent. We will get back to you shortly.");
 form.reset();
 };

 return (
 <section id="contact" className="border-b border-border/60">
 <div className="container px-4 py-14 md:py-16">
 <div className="mx-auto max-w-2xl text-center">
 <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Contact the team</h2>
 <p className="mt-4 text-lg leading-8 text-muted-foreground">
 Questions about rollout or onboarding? Send a message and we will reply quickly.
 </p>
 </div>

 <Card className="glass-card mx-auto mt-10 max-w-3xl border-border/80" p="xl">
 <form onSubmit={form.onSubmit(onSubmit)}>
 <Stack gap="md">
 <input type="hidden" {...form.getInputProps("website")} autoComplete="off" tabIndex={-1} />
 <input type="hidden" value={loadTime} {...form.getInputProps("loadTime")} />

 <Group gap="md" grow>
 <TextInput
 label="Name"
 placeholder="Your full name"
 {...form.getInputProps("name")}
 />
 <TextInput
 label="Email"
 type="email"
 placeholder="you@company.com"
 {...form.getInputProps("email")}
 />
 </Group>

 <TextInput
 label="Company"
 placeholder="Company name (optional)"
 {...form.getInputProps("company")}
 />

 <Textarea
 label="Message"
 placeholder="Tell us what you need."
 minRows={6}
 {...form.getInputProps("message")}
 />

 <Group justify="space-between" align="center">
 <Group gap="xs">
 <Mail size={14} />
 <Text size="xs" c="dimmed">No CAPTCHA required.</Text>
 </Group>
 <Button type="submit" loading={submitState === "loading"} leftSection={<Send size={16} />}>
 {submitState === "loading" ? "Sending..." : "Send message"}
 </Button>
 </Group>

 {submitState === "success" && (
 <Alert color="green" variant="light">{submitMessage}</Alert>
 )}

 {submitState === "error" && (
 <Alert color="red" variant="light">{submitMessage}</Alert>
 )}
 </Stack>
 </form>
 </Card>
 </div>
 </section>
 );
}
