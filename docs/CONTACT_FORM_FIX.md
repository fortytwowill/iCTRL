# Contact Form Email Fix

## Issue

Contact form on landing page returned error: "Edge Function returned a non-2xx status code" when users submitted messages.

## Root Cause

The `contact` Edge Function requires Resend API credentials to send emails, but the secrets were not configured in the production Supabase project.

## Solution

Configured the following secrets in Supabase Dashboard → Edge Functions → Secrets:

| Secret Name | Value |
|-------------|-------|
| `RESEND_API_KEY` | `re_RscPydP1_KRdKwKiNrwve9X35wc9gY7WH` |
| `CONTACT_TO_EMAIL` | `contact@capyco.ca` |
| `CONTACT_FROM_EMAIL` | `InventoryCTRL Contact <onboarding@resend.dev>` |

## Files Involved

- `supabase/functions/contact/index.ts` - Edge Function that sends contact emails via Resend API
- `src/components/landing/ContactSection.tsx` - Frontend contact form component

## Verification

1. Navigate to landing page
2. Fill out contact form with valid data
3. Submit form
4. Expected: Success message "Message sent. We will get back to you shortly."
5. Check `contact@capyco.ca` inbox for received email
6. Verify in Resend dashboard at <https://resend.com>

## Notes

- No code changes required - fix was configuration only
- Edge Function secrets are managed in Supabase Dashboard or via CLI:

  ```bash
  supabase secrets set RESEND_API_KEY=... --project-ref katzrxlydbvuabyhuliq
  supabase secrets set CONTACT_TO_EMAIL=... --project-ref katzrxlydbvuabyhuliq
  ```

- Rate limiting: 5 requests per hour per IP
- Bot detection: Submissions with `website` field or < 3 second load time are silently accepted
- Resend dashboard: <https://resend.com>
