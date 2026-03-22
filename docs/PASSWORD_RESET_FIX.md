# Password Reset Redirect Fix

## Issue

When users click the password reset link from their email, they are redirected to the dashboard instead of the password reset page.

## Root Cause

The Supabase authentication configuration had incorrect redirect URLs that didn't match the actual application URL.

## Fixes Applied

### 1. Local Development (config.toml)

**File:** `supabase/config.toml`

Updated the auth configuration:

```toml
[auth]
site_url = "http://localhost:5173"
additional_redirect_urls = ["http://localhost:5173"]
```

### 2. Production (Manual Dashboard Update Required)

**Project:** `https://katrzxlydbvuabyhuliq.supabase.co`

**Steps to fix:**

1. Go to **Supabase Dashboard** → <https://supabase.com/dashboard/project/katrixzxlydbvuabyhuliq>
2. Navigate to **Authentication** → **Providers**
3. Find the **Email** provider settings
4. Update:
   - **Site URL**: `https://your-production-domain.com` (replace with your actual domain)
   - **Redirect URLs**: Add your production URL
5. Click **Save**

## Code Verification

The application code correctly handles password recovery:

**AuthContext.tsx (lines 501-510):**

```typescript
const resetPassword = async (email: string) => {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/login`,
  });
  return { error };
};
```

**Login.tsx (lines 155-166):**

```typescript
useEffect(() => {
  const hash = window.location.hash;
  const hashParams = new URLSearchParams(hash.replace(/^#/, ""));
  const hashType = hashParams.get("type");

  if (hashType === "recovery") {
    setView("setNewPassword");
    clearAuthHash();
    return;
  }
  // ...
}, []);
```

When a user clicks the recovery link:

1. Supabase redirects to `/login` with `#access_token=xxx&type=recovery`
2. Login.tsx detects `type=recovery` and switches to "setNewPassword" view
3. User can enter new password
4. After success, shows "passwordChanged" confirmation

## Testing

### Local Testing (requires Docker)

```bash
supabase start
npm run dev
# Visit http://localhost:5173/login
# Test forgot password flow
# Check Inbucket at http://localhost:54324
```

### Production Testing

After updating dashboard settings:

1. Deploy the app to production
2. Test forgot password from the live site
3. Verify recovery link goes to password reset form, not dashboard
