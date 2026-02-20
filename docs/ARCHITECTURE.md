# Architecture Documentation

This document explains the technical architecture of InventoryCtrl and how the components work together.

## System Overview

InventoryCtrl is a full-stack inventory management system with:

- **Frontend**: React SPA with TypeScript
- **Backend**: Supabase (PostgreSQL + Auth + Edge Functions)
- **Billing**: Stripe integration via Edge Functions
- **Deployment**: Vercel/Netlify (static hosting)

```
┌─────────────────────────────────────────────────────────────┐
│                      Frontend (React)                       │
│  ┌─────────┐  ┌──────────┐  ┌─────────┐  ┌─────────────┐ │
│  │ Pages   │  │Components│  │ Hooks   │  │  Contexts   │ │
│  └────┬────┘  └────┬─────┘  └────┬────┘  └──────┬──────┘ │
│       └───────────┴─────────────┴──────────────┘        │
│                          │                                │
│                    ┌─────┴─────┐                         │
│                    │ Supabase   │                         │
│                    │   Client   │                         │
│                    └─────┬─────┘                         │
└──────────────────────────┼────────────────────────────────┘
                           │
           ┌───────────────┼───────────────┐
           │               │               │
           ▼               ▼               ▼
    ┌────────────┐  ┌───────────┐  ┌──────────────┐
    │  Database  │  │   Auth    │  │Edge Functions│
    │ (PostgreSQL)│  │(Supabase) │  │  (Stripe)   │
    └────────────┘  └───────────┘  └──────────────┘
```

---

## Tech Stack Details

### Frontend

| Technology | Purpose |
|------------|---------|
| **React 18** | UI framework with hooks |
| **TypeScript** | Type safety |
| **Vite** | Build tool and dev server |
| **Tailwind CSS** | Utility-first styling |
| **shadcn/ui** | Component library |
| **React Router** | Client-side routing |
| **TanStack Query** | Server state management |
| **React Hook Form** | Form handling with Zod |
| **Recharts** | Data visualization |

### Backend

| Technology | Purpose |
|------------|---------|
| **Supabase** | Backend-as-a-Service |
| **PostgreSQL** | Primary database |
| **Row Level Security** | Data isolation |
| **Edge Functions** | Serverless compute (Deno) |
| **Stripe** | Payment processing |

---

## Data Flow

### Authentication Flow

```
User Login
    │
    ▼
┌─────────────────┐
│  Login Page    │
│  (Login.tsx)   │
────────┘
         │└────────┬ POST credentials
         ▼
┌─────────────────┐
│ Supabase Auth  │
│   Service      │
└────────┬────────┘
         │
    ┌────┴────┐
    │         │
Success    Failed
    │         │
    ▼         ▼
┌────────┐  ┌──────────┐
│Dashboard│  │ Login   │
│        │  │ + Error  │
└────────┘  └──────────┘
```

### Data Fetching Flow

```
Component Mounts
       │
       ▼
┌─────────────────┐
│  useQuery      │
│ (TanStack)     │
└────────┬────────┘
         │ Cache miss?
         ▼
┌─────────────────┐
│ Supabase Client│
│ (client.ts)    │
└────────┬────────┘
         │ HTTP Request
         ▼
┌─────────────────┐
│  Supabase      │
│  Database      │
└────────┬────────┘
         │ RLS Check
         ▼
┌─────────────────┐
│  Return Data   │
│  + Cache       │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  Update UI     │
└─────────────────┘
```

---

## Project Structure

### Source Code (`src/`)

```
src/
├── components/
│   ├── layout/
│   │   └── AppLayout.tsx      # Main app shell
│   ├── scanner/
│   │   ├── BarcodeScanner.tsx # Camera + barcode detection
│   │   ├── ScannedItemsList.tsx
│   │   └── ScannerStep.tsx
│   └── ui/                   # shadcn/ui components
│       ├── button.tsx
│       ├── card.tsx
│       └── ...
├── contexts/
│   └── AuthContext.tsx        # Auth state provider
├── hooks/
│   ├── useInventory.ts       # Inventory data fetching
│   ├── use-mobile.tsx        # Mobile detection
│   └── use-toast.ts          # Toast notifications
├── integrations/
│   └── supabase/
│       ├── client.ts         # Supabase client init
│       └── types.ts          # TypeScript types
├── lib/
│   ├── exportExcel.ts        # Excel export utility
│   ├── qrParser.ts           # QR code parsing
│   └── utils.ts              # General utilities
├── pages/
│   ├── Dashboard.tsx         # Main dashboard
│   ├── Manage.tsx            # Inventory management
│   ├── Scanner.tsx           # Barcode scanning
│   ├── Settings.tsx          # App settings
│   └── ...
└── types/
    └── inventory.ts          # Domain types
```

### Database (`supabase/`)

```
supabase/
├── functions/
│   ├── create-checkout-session/
│   │   └── index.ts          # Stripe checkout
│   └── stripe-webhook/
│       └── index.ts          # Handle Stripe events
└── migrations/
    ├── 20260216000000_*.sql  # Auth & roles
    ├── 20260219000000_*.sql  # Full schema
    └── ...                   # Additional migrations
```

---

## Key Components

### AuthContext

Manages user authentication state across the app:

```typescript
interface AuthContextType {
  user: User | null
  organization: Organization | null
  role: 'master_admin' | 'admin' | 'user' | 'read_only' | null
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}
```

### Supabase Client

Initializes the connection to Supabase:

```typescript
// src/integrations/supabase/client.ts
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const supabase = createClient(supabaseUrl, supabaseKey)
```

### useInventory Hook

Custom hook for inventory data operations:

```typescript
const {
  items,           // List of inventory items
  categories,      // Item categories
  isLoading,       // Loading state
  refetch,        // Refresh data
  addItem,        // Create new item
  updateItem,     // Update item
  deleteItem      // Remove item
} = useInventory()
```

---

## Database Schema

### Core Tables

| Table | Purpose |
|-------|---------|
| `organizations` | Multi-tenant companies |
| `profiles` | User profiles with roles |
| `items` | Inventory items |
| `categories` | Item categories |
| `personnel` | Staff members |
| `projects` | Checkout tracking |
| `transaction_logs` | Audit trail |
| `settings` | App configuration |
| `subscriptions` | Stripe billing |

### Multi-Tenancy

Each organization has isolated data through:

1. **Organization ID** - Every table has `organization_id`
2. **RLS Policies** - Users can only access their org's data
3. **Indexes** - Performance on organization lookups

---

## Security

### Row Level Security (RLS)

All tables have RLS enabled with policies like:

```sql
-- Users can only see their organization's items
CREATE POLICY "Users can view org items"
ON items FOR SELECT
USING (organization_id IN (
  SELECT organization_id FROM profiles WHERE id = auth.uid()
));
```

### Edge Function Security

Stripe functions verify:

1. **Stripe Signature** - Valid webhook requests
2. **Organization ID** - Link to correct org
3. **Role Checks** - Only admins can subscribe

---

## API Reference

### Supabase Client Methods

```typescript
// Fetch items
const { data } = await supabase
  .from('items')
  .select('*, categories(name)')
  .eq('organization_id', orgId)

// Insert item
const { data, error } = await supabase
  .from('items')
  .insert({
    name: 'New Item',
    quantity: 10,
    organization_id: orgId
  })

// Real-time subscription
const channel = supabase
  .channel('items')
  .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, 
    (payload) => console.log(payload)
  )
  .subscribe()
```

---

## Performance Considerations

### Frontend

- **TanStack Query** - Caching and deduping requests
- **Virtual Lists** - For large item lists
- **Lazy Loading** - Route-based code splitting

### Backend

- **Indexes** - On frequently queried columns
- **RLS Optimization** - Efficient policy evaluation
- **Connection Pooling** - Supabase handles this

---

## Related Documentation

- [Getting Started](GETTING_STARTED.md) - Setup guide
- [Deployment](DEPLOYMENT.md) - Production deployment
- [Stripe Setup](STRIPE_SETUP.md) - Payment configuration
