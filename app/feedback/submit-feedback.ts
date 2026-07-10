"use server";

import { Resend } from "resend";

export async function submitFeedback(formData: FormData) {
  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.FEEDBACK_TO_EMAIL;

  if (!apiKey || !to) {
    throw new Error("Feedback email is not configured");
  }

  const email = formData.get("email")?.toString() || "Not provided";
  const useCase = formData.get("useCase")?.toString();
  const message = formData.get("message")?.toString();

  if (!useCase || !message) {
    throw new Error("Missing required fields");
  }

  const resend = new Resend(apiKey);
  await resend.emails.send({
    from: "AndesMap Feedback <feedback@resend.dev>",
    to,
    subject: "New AndesMap feedback",
    text: `
Use case:
${useCase}

From:
${email}

Message:
${message}
    `.trim(),
  });
}
