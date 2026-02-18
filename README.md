# InventoryCtrl - Inventory Management System

A modern, commercial-ready inventory management system built with React, TypeScript, Supabase, and shadcn/ui.

## Features

- 📦 **Inventory Management** - Track items, quantities, and categories
- 📱 **Barcode Scanning** - Quick item lookup and checkout via barcode scanner
- 📊 **ABC Analysis** - Smart inventory classification for optimal stock levels
- 🔄 **Transaction Logging** - Complete audit trail of all inventory movements
- 👥 **Multi-user Support** - Role-based access control (Admin/User)
- 🏢 **Multi-tenancy** - Separate data per organization/company
- ⚙️ **Customizable Labels** - Rename "Projects" to "Departments", "Teams", etc.

## Tech Stack

- **Frontend**: React 18 + TypeScript + Vite
- **UI**: shadcn/ui + Tailwind CSS
- **Backend**: Supabase (PostgreSQL + Auth + RLS)
- **State**: TanStack React Query
- **Forms**: React Hook Form + Zod
- **Charts**: Recharts
- **Barcode**: html5-qrcode

## Getting Started

### Prerequisites

- Node.js 18+
- npm or bun
- Supabase account

### Installation

```bash
# Install dependencies
npm install

# Start development server
npm run dev
```

### Environment Variables

Create a `.env` file with your Supabase credentials:

```env
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_PUBLISHABLE_KEY=your_anon_key
```

## Database Setup

Run the Supabase migrations in order:

1. `supabase/migrations/20260216000000_auth_roles.sql` - Auth, roles, organizations
2. `supabase/migrations/20260216010000_project_label_setting.sql` - Project label setting

### Database Schema

- **items** - Inventory items with ABC classification
- **categories** - Item categories
- **personnel** - Staff members
- **projects** - Projects/departments for checkout tracking
- **transaction_logs** - Complete audit trail
- **settings** - System configuration
- **profiles** - User profiles with roles
- **organizations** - Multi-tenant organizations

## Authentication & Roles

The app uses Supabase Auth with email/password. Users are assigned one of two roles:

- **admin** - Full access to all features including Settings
- **user** - Read access to inventory, can create transactions but cannot access Settings

### Row Level Security (RLS)

All tables have RLS policies enabled:
- Users can only see data in their organization
- Only admins can insert/update/delete items, categories, personnel, projects, and settings

## API Resources

- [Supabase JS v2 Documentation](https://supabase.com/docs/reference/javascript)
- [Supabase Auth](https://supabase.com/docs/guides/auth)
- [Row Level Security](https://supabase.com/docs/guides/auth/row-level-security)
- [Supabase Database](https://supabase.com/docs/guides/database)

## License

MIT
