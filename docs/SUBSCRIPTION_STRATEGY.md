# IMStool Subscription Strategy

## Pricing Tiers

| Tier | Monthly Price | Target | Users | Locations | Items |
|------|--------------|--------|-------|-----------|-------|
| **Starter** | $19 | Micro teams | 3 | 1 | 200 |
| **Growth** | $49-79 | Small ops | 15 | 3 | Unlimited |
| **Pro** | $129+ | SMBs | Unlimited | Unlimited | Unlimited |

## Value-Added Features by Tier

### Starter ($19/mo)
- ✅ Basic inventory management
- ✅ Barcode scanning
- ✅ ABC analysis
- ✅ Transaction logging
- ✅ Email support
- ❌ Multi-location
- ❌ User management
- ❌ Advanced reports

### Growth ($49-79/mo)
- ✅ Everything in Starter
- ✅ Up to 3 locations
- ✅ User management (15 users)
- ✅ Basic reports
- ✅ Priority support
- ❌ Unlimited locations
- ❌ Advanced approvals

### Pro ($129+/mo)
- ✅ Everything in Growth
- ✅ Unlimited locations & users
- ✅ Audit logs & compliance
- ✅ Approval workflows
- ✅ API access
- ✅ Dedicated support
- ✅ Custom integrations

## Implementation Roadmap

### Phase 1: Foundation (Current)
- ✅ Multi-tenant auth with Supabase
- ✅ Role-based access (admin/user)
- ✅ Settings page for customization

### Phase 2: Billing (Next)
- Add Stripe integration
- Create subscription tables in Supabase
- Implement usage metering
- Add upgrade/downgrade flows

### Phase 3: Enterprise (Later)
- SSO/SAML authentication
- Advanced audit logs
- Custom branding
- API access tokens
- Webhook integrations

## Technical Implementation

### Stripe Integration

```sql
-- Subscriptions table
CREATE TABLE public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id),
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  plan TEXT NOT NULL,
  status TEXT NOT NULL,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### Usage Tracking

Track usage via Supabase:
- Item count per organization
- User count per organization
- Location count per organization

Enforce limits via:
1. RLS policies
2. Server-side checks before operations
3. Stripe webhooks for billing sync

## Recommended Next Steps

1. **Deploy current auth changes** - Test multi-tenant RLS
2. **Add Stripe Checkout** - Start with simple subscription
3. **Implement usage metering** - Track items/users
4. **Add tier-gated features** - Hide Pro features behind subscription
