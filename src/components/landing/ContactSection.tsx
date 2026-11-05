import { useState } from "react";
import { z } from "zod";
import { Mail, Send } from "lucide-react";
import { notifications } from "@mantine/notifications";
import { Box, Button, Card, TextInput, Textarea, Group, Stack, Title } from "@mantine/core";

const contactFormSchema = z.object({
 name: z.string().min(2, "Name must be at least 2 characters"),
 email: z.string().email("Invalid email address"),
 message: z.string().min(10, "Message must be at least 10 characters"),
});

export function ContactSection() {
 const [formData, setFormData] = useState({ name: "", email: "", message: "" });
 const [isSubmitting, setIsSubmitting] = useState(false);
 const [errors, setErrors] = useState<Record<string, string>>({});

 const handleSubmit = async (e: React.FormEvent) => {
 e.preventDefault();
 setErrors({});

 const result = contactFormSchema.safeParse(formData);
 if (!result.success) {
 const fieldErrors: Record<string, string> = {};
 result.error.issues.forEach((issue) => {
 if (issue.path[0]) fieldErrors[issue.path[0] as string] = issue.message;
 });
 setErrors(fieldErrors);
 return;
 }

 setIsSubmitting(true);
 try {
 const res = await fetch("/api/contact", {
 method: "POST",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify(formData),
 });

 if (!res.ok) throw new Error("Failed to send message");

 notifications.show({
 title: "Message Sent",
 message: "We'll get back to you soon.",
 color: "green",
 });

 setFormData({ name: "", email: "", message: "" });
 } catch (error) {
 notifications.show({
 title: "Submission Failed",
 message: "Please try again later.",
 color: "red",
 });
 } finally {
 setIsSubmitting(false);
 }
 };

 return (
 <Box component="section" id="contact" py={64} style={{ backgroundColor: "var(--mantine-color-default)" }}>
 <Box maw={896} mx="auto" px="md">
 <Card withBorder p="xl" radius="md">
 <Group mb="md">
 <Mail size={24} />
 <Title order={2} fz={24} fw={700}>Contact Us</Title>
 </Group>
 <form onSubmit={handleSubmit}>
 <Stack>
 <TextInput
 label="Name"
 value={formData.name}
 onChange={(e) => setFormData({ ...formData, name: e.target.value })}
 error={errors.name}
 required
 />
 <TextInput
 label="Email"
 type="email"
 value={formData.email}
 onChange={(e) => setFormData({ ...formData, email: e.target.value })}
 error={errors.email}
 required
 />
 <Textarea
 label="Message"
 value={formData.message}
 onChange={(e) => setFormData({ ...formData, message: e.target.value })}
 error={errors.message}
 minRows={4}
 required
 />
 <Button type="submit" loading={isSubmitting} leftSection={!isSubmitting && <Send size={16} />}>
 Send Message
 </Button>
 </Stack>
 </form>
 </Card>
 </Box>
 </Box>
 );
}