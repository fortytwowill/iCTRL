# InventoryCtrl - Inventory Management System

![React](https://img.shields.io/badge/React-18.3-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue)
![Vite](https://img.shields.io/badge/Vite-5.4-blue)
![License](https://img.shields.io/badge/License-MIT-green)
![Status](https://img.shields.io/badge/Status-Active-green)

A modern, commercial-ready inventory management system built with React, TypeScript, Supabase, and shadcn/ui.

## ✨ Features

- 📦 **Inventory Management** - Track items, quantities, and categories
- 📱 **Barcode Scanning** - Quick item lookup and checkout via barcode scanner
- 📊 **ABC Analysis** - Smart inventory classification for optimal stock levels
- 🔄 **Transaction Logging** - Complete audit trail of all inventory movements
- 👥 **Multi-user Support** - Role-based access control (Admin/User)
- 🏢 **Multi-tenancy** - Separate data per organization/company
- ⚙️ **Customizable Labels** - Rename "Projects" to "Departments", "Teams", etc.
- 💳 **Subscription Billing** - Stripe integration for paid plans
- 📈 **Dashboard Analytics** - Visual insights into inventory status

## 🚀 Quick Start

```bash
# Clone the repository
git clone https://github.com/rickadipa/IMStool.git
cd IMStool

# Install dependencies
npm install

# Set up environment variables
cp .env.example .env
# Edit .env with your Supabase credentials

# Start development server
npm run dev
```

Visit `http://localhost:5173` to see the app.

## 📸 Screenshots

### Dashboard
![Dashboard](Images/Dashboard.png)

### Barcode Scanner
![Scanner](Images/CheckoutScanner.png)

### Inventory Management
![Management](Images/Management.png)

### QR Code Generation
![QR Code](Images/Management_QRcodeGen.png)

### Input Logs
![Input Logs](Images/Input_Log.png)

### Output Logs
![Output Logs](Images/Output_Log.png)

### Configurations
![Configurations](Images/Configurations.png)

## 🛠 Tech Stack

| Layer | Technology |
|-------|------------|
| **Frontend** | React 18 + TypeScript + Vite |
| **UI** | shadcn/ui + Tailwind CSS |
| **Backend** | Supabase (PostgreSQL + Auth + RLS) |
| **State** | TanStack React Query |
| **Forms** | React Hook Form + Zod |
| **Charts** | Recharts |
| **Barcode** | html5-qrcode |
| **Billing** | Stripe (Subscriptions) |

## 📁 Project Structure

```
IMStool/
├── src/
│   ├── components/          # React components
│   │   ├── layout/          # App layout components
│   │   ├── scanner/         # Barcode scanner components
│   │   └── ui/              # shadcn/ui components
│   ├── contexts/            # React contexts (Auth)
│   ├── hooks/               # Custom React hooks
│   ├── integrations/        # Third-party integrations
│   │   └── supabase/        # Supabase client & types
│   ├── lib/                 # Utility functions
│   ├── pages/               # Page components
│   └── types/               # TypeScript type definitions
├── supabase/
│   ├── functions/           # Edge Functions (Stripe)
│   └── migrations/          # Database migrations
├── docs/                    # Documentation
│   ├── STRIPE_SETUP.md      # Stripe configuration
│   └── SUBSCRIPTION_STRATEGY.md
├── Images/                  # Screenshot images
└── public/                  # Static assets
```

## 📋 Prerequisites

- **Node.js** 18+
- **npm** or **bun**
- **Supabase** account (free tier works)
- **Stripe** account (for billing - optional)

## ⚙️ Environment Variables

Create a `.env` file in the root directory:

```env
# Supabase (client-side - safe to expose)
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your_anon_key
VITE_SUPABASE_PROJECT_ID=your_project_id

# Stripe (optional - for billing)
# These go in Supabase Edge Function secrets, not frontend
# VITE_STRIPE_PUBLISHABLE_KEY=pk_test_xxx (optional, for frontend)
```

For invitation flow in production, also configure Supabase Edge Function secrets:

```env
ALLOWED_ORIGIN=https://your-frontend-domain.com
SITE_URL=https://your-frontend-domain.com
```

And add your invite callback URL to Supabase Auth redirect allowlist:

- `https://your-frontend-domain.com/accept-invitation`
- `http://localhost:5173/accept-invitation` (development)

## 🗄️ Database Setup

### Option 1: Supabase CLI (Recommended)

```bash
# Link to your Supabase project
supabase link --project-ref your-project-ref

# Push all migrations
supabase db push
```

### Option 2: SQL Editor

Run the migrations in the `supabase/migrations/` folder in order through the Supabase Dashboard SQL Editor.

### Database Schema

| Table | Description |
|-------|-------------|
| `items` | Inventory items with ABC classification |
| `categories` | Item categories |
| `personnel` | Staff members |
| `projects` | Projects/departments for checkout tracking |
| `transaction_logs` | Complete audit trail |
| `settings` | System configuration |
| `profiles` | User profiles with roles |
| `organizations` | Multi-tenant organizations |
| `subscriptions` | Stripe subscription data |

## 🔐 Authentication & Roles

The app uses Supabase Auth with email/password. Users are assigned one of these roles:

| Role | Access Level |
|------|-------------|
| **master_admin** | Full access, billing management |
| **admin** | Full access to all features except billing |
| **user** | Read access, can create transactions |
| **read_only** | View-only access |

### Row Level Security (RLS)

All tables have RLS policies enabled:
- Users can only see data in their organization
- Only admins can insert/update/delete items, categories, personnel, projects, and settings

## 🚢 Deployment

### Vercel (Recommended)

1. Push your code to GitHub
2. Go to [Vercel](https://vercel.com) and import the project
3. Add the environment variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `VITE_SUPABASE_PROJECT_ID`
4. Deploy!

### Netlify

1. Push your code to GitHub
2. Go to [Netlify](https://netlify.com) and import the project
3. Build settings:
   - Build command: `npm run build`
   - Publish directory: `dist`
4. Add the environment variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `VITE_SUPABASE_PROJECT_ID`
5. Deploy!

## 📖 Documentation

- [Getting Started](docs/GETTING_STARTED.md) - Detailed setup guide
- [Deployment Guide](docs/DEPLOYMENT.md) - Production deployment
- [Architecture](docs/ARCHITECTURE.md) - Technical architecture
- [Stripe Setup](docs/STRIPE_SETUP.md) - Payment configuration
- [Subscription Strategy](docs/SUBSCRIPTION_STRATEGY.md) - Pricing plans

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

This project is proprietary software. All rights reserved.

## 🔗 Links

- [GitHub Repository](https://github.com/rickadipa/IMStool)
- [Supabase Documentation](https://supabase.com/docs)
- [shadcn/ui](https://ui.shadcn.com)
- [Stripe Documentation](https://stripe.com/docs)
