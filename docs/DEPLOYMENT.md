# Deployment Guide

This guide covers deploying InventoryCtrl to production using Vercel or Netlify.

## Pre-Deployment Checklist

Before deploying, ensure:

- [ ] Database migrations have been applied to Supabase
- [ ] Environment variables are configured
- [ ] Stripe is set up (if using payments)
- [ ] Your Supabase project is on a paid plan (for production)
  - Free tier has row limits
  - Pro plan recommended for production

---

## Option 1: Deploy to Vercel (Recommended)

Vercel offers the easiest deployment experience for this project.

### Step 1: Push Code to GitHub

```bash
# Initialize git (if not already)
git init
git add .
git commit -m "Initial commit"

# Create GitHub repository and push
git remote add origin https://github.com/yourusername/IMStool.git
git branch -M main
git push -u origin main
```

### Step 2: Import to Vercel

1. Go to [vercel.com](https://vercel.com) and sign in
2. Click **Add New...** → **Project**
3. Import your GitHub repository
4. Configure the project:

| Setting | Value |
|---------|-------|
| Framework Preset | Vite |
| Build Command | `npm run build` |
| Output Directory | `dist` |

### Step 3: Add Environment Variables

In the Vercel project settings, add these environment variables:

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your_anon_key
VITE_SUPABASE_PROJECT_ID=your_project_id
```

> ⚠️ For Stripe: Add `VITE_STRIPE_PUBLISHABLE_KEY` only if needed in frontend.

### Step 4: Deploy

Click **Deploy**. Vercel will:
1. Install dependencies
2. Build the project
3. Deploy to a live URL

Your app will be available at `https://your-project.vercel.app`

### Step 5: Configure Supabase (Production)

1. Go to Supabase Dashboard → **Settings** → **API**
2. Under **Site URL**, add your Vercel URL
3. Under **Redirect URLs**, add:
   - `https://your-project.vercel.app`
   - `https://your-project.vercel.app/auth/callback`

---

## Option 2: Deploy to Netlify

### Step 1: Push Code to GitHub

Same as Vercel - push your code to GitHub first.

### Step 2: Import to Netlify

1. Go to [netlify.com](https://netlify.com) and sign in
2. Click **Add new site** → **Import an existing project**
3. Select GitHub and choose your repository

### Step 3: Configure Build Settings

| Setting | Value |
|---------|-------|
| Base directory | `/` |
| Build command | `npm run build` |
| Publish directory | `dist` |

### Step 4: Add Environment Variables

Click **Show advanced** → **New variable** and add:

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your_anon_key
VITE_SUPABASE_PROJECT_ID=your_project_id
```

### Step 5: Deploy

Click **Deploy site**. Netlify will build and deploy your app.

### Step 6: Configure Supabase

Add your Netlify URL to Supabase's allowed redirect URLs:

1. Supabase Dashboard → **Authentication** → **URL Configuration**
2. Add your Netlify site URL to **Redirect URLs**

---

## Post-Deployment

### Update Environment Variables

If using Stripe, update your Supabase Edge Function secrets:

```bash
# Connect to your Supabase project
supabase link --project-ref your-project-ref

# Set production Stripe keys
supabase secrets set STRIPE_SECRET_KEY=sk_live_xxx
supabase secrets set STRIPE_PRICE_STARTER=price_xxx
supabase secrets set STRIPE_PRICE_BUSINESS=price_xxx
supabase secrets set STRIPE_PRICE_ENTERPRISE=price_xxx
```

### Test the Deployment

1. Visit your deployed site
2. Try logging in
3. Test creating an item
4. Test barcode scanning
5. If Stripe is enabled, test checkout

### Custom Domain (Optional)

**Vercel:**
1. Go to Project Settings → **Domains**
2. Add your custom domain
3. Update DNS records as instructed

**Netlify:**
1. Go to Domain Management → **Add domain**
2. Update DNS records

---

## Performance Optimization

### Enable Caching

Vercel and Netlify automatically cache static assets. For better performance:

1. Use the `dist` folder for all static content
2. Images are served from the `Images/` folder

### Supabase Connection Pooling

For production, consider enabling connection pooling:

1. Supabase Dashboard → **Database** → **Connection Pooler**
2. Update your connection string in Edge Functions

---

## Troubleshooting

### "404 Page Not Found" on refresh

This is a common SPA issue. Add a `_redirects` file to `public/`:

```bash
# Create public/_redirects
echo "/* /index.html 200" > public/_redirects
```

### SSL Certificate Issues

Both Vercel and Netlify provide free SSL. If you see certificate errors:

1. Wait 5-10 minutes for provisioning
2. Check your domain settings in the dashboard

### Environment Variables Not Working

Make sure:
1. Variables are set in the correct project settings
2. Variables start with `VITE_` (required for Vite)
3. You redeployed after adding variables

---

## Related Documentation

- [Getting Started](GETTING_STARTED.md) - Local development setup
- [Stripe Setup](STRIPE_SETUP.md) - Payment configuration
- [Architecture](ARCHITECTURE.md) - Technical details
