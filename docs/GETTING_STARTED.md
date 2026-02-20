# Getting Started with InventoryCtrl

This guide will walk you through setting up InventoryCtrl from scratch.

## Prerequisites

Before you begin, make sure you have:

| Requirement | Version | Notes |
|-------------|---------|-------|
| Node.js | 18+ | [Download](https://nodejs.org) |
| npm | 9+ | Comes with Node.js |
| Git | Any recent | [Download](https://git-scm.com) |
| Supabase Account | - | [Sign up free](https://supabase.com) |

---

## Step 1: Clone the Repository

```bash
git clone https://github.com/rickadipa/IMStool.git
cd IMStool
```

## Step 2: Install Dependencies

```bash
npm install
```

This will install all required packages:
- React 18 + TypeScript
- shadcn/ui components
- Supabase client
- TanStack React Query
- Recharts
- And more...

## Step 3: Set Up Supabase

### 3.1 Create a Supabase Project

1. Go to [supabase.com](https://supabase.com) and sign in
2. Click **New Project**
3. Fill in the details:
   - **Name**: InventoryCtrl
   - **Database Password**: Choose a strong password (save this!)
   - **Region**: Choose closest to your users
4. Click **Create new project**
5. Wait 1-2 minutes for setup to complete

### 3.2 Get Your API Keys

1. In Supabase Dashboard, go to **Project Settings** (⚙️ icon)
2. Click **API**
3. Copy these values:
   - **Project URL** (under "Project URL")
   - **anon public** key (under "Project API keys")

### 3.3 Configure Environment Variables

Create a `.env` file in the root directory:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
VITE_SUPABASE_PROJECT_ID=your_project_id
```

> ⚠️ Replace the values with your actual Supabase credentials.

## Step 4: Set Up the Database

### Option A: Using Supabase CLI (Recommended)

```bash
# Install Supabase CLI (if not installed)
npm install -g supabase

# Login to Supabase
supabase login

# Link to your project
supabase link --project-ref your-project-ref

# Push migrations
supabase db push
```

### Option B: Using SQL Editor

1. Go to Supabase Dashboard → **SQL Editor**
2. Open each migration file in `supabase/migrations/` (in order)
3. Run the SQL in the editor

## Step 5: Start the Development Server

```bash
npm run dev
```

You should see:

```
  VITE v5.4.x  ready in 300 ms

  ➜  Local:   http://localhost:5173/
  ➜  Network: http://192.168.1.x:5173/
```

Open `http://localhost:5173` in your browser.

---

## First-Time Setup

### 1. Create Your Account

1. On the login page, click **Sign Up**
2. Enter your email and password
3. Click **Create Account**

### 2. Organization Setup

If you have Stripe configured, you'll be redirected to the subscription page. Otherwise, you'll see the setup wizard.

1. Enter your **Organization Name**
2. Choose your **Plan** (if prompted)
3. Complete the setup wizard

### 3. Configure Settings

Go to **Settings** to customize:

- **Project Labels**: Rename "Projects" to "Departments", "Teams", etc.
- **Organization Name**: Update your company name
- **Default Categories**: Set up initial categories

---

## Common Issues

### "Failed to fetch" errors

**Problem**: Can't connect to Supabase

**Solution**:
1. Check your `.env` file has correct values
2. Verify Supabase project is running
3. Check Supabase Dashboard → **Settings** → **API** → **Project URL**

### "Row Level Security" errors

**Problem**: Permission denied errors

**Solution**:
1. Go to Supabase Dashboard → **Authentication** → **Providers**
2. Make sure Email auth is enabled
3. Check that RLS policies are applied (run migrations)

### Build errors

**Problem**: TypeScript or linting errors

**Solution**:
```bash
# Clear node_modules and reinstall
rm -rf node_modules package-lock.json
npm install
```

---

## Next Steps

- [Deployment Guide](DEPLOYMENT.md) - Deploy to production
- [Stripe Setup](../docs/STRIPE_SETUP.md) - Enable payments
- [Architecture](ARCHITECTURE.md) - Understand the tech stack

---

## Need Help?

- Check the [FAQ](#) in the main README
- Open an issue on [GitHub](https://github.com/rickadipa/IMStool/issues)
- Review Supabase [Documentation](https://supabase.com/docs)
