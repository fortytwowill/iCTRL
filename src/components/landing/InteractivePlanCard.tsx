import { Check, CheckCircle2, Package, Star, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import type { PlanCatalogEntry } from "@/lib/planCatalog";

interface InteractivePlanCardProps {
  plan: PlanCatalogEntry;
  isSelected: boolean;
  billingInterval: "month" | "year";
  onSelect: () => void;
  icon: React.ReactNode;
}

export function InteractivePlanCard({
  plan,
  isSelected,
  billingInterval,
  onSelect,
  icon,
}: InteractivePlanCardProps) {
  const displayPrice = billingInterval === "year" ? plan.annualPrice : plan.price;
  const effectiveMonthly = billingInterval === "year" ? (plan.annualPrice / 12).toFixed(2) : null;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "relative min-w-0 rounded-xl border p-4 text-left transition-all focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 sm:p-6",
        "hover:border-primary/50 hover:bg-accent/30",
        isSelected
          ? "border-primary bg-primary/5 ring-2 ring-primary shadow-lg shadow-primary/10"
          : "border-border bg-card",
        plan.highlight && !isSelected && "border-primary/40 bg-primary/[0.02]"
      )}
    >
      {/* Badge */}
      {plan.badge && (
        <div className="mb-3 inline-flex sm:absolute sm:-top-3 sm:left-1/2 sm:mb-0 sm:-translate-x-1/2">
          <Badge className="max-w-full bg-primary px-3 py-0.5 text-xs text-primary-foreground shadow">
            <Star className="h-3 w-3 mr-1" />
            {plan.badge}
          </Badge>
        </div>
      )}

      {/* Selected indicator */}
      {isSelected && (
        <div className="absolute top-3 right-3">
          <CheckCircle2 className="h-5 w-5 text-primary" />
        </div>
      )}

      {/* Icon + Name */}
      <div className="flex items-center gap-3 mb-3">
        <div
          className={cn(
            "flex h-10 w-10 items-center justify-center rounded-lg",
            isSelected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
          )}
        >
          {icon}
        </div>
        <div>
          <h3 className="font-bold text-base break-words">{plan.name}</h3>
          <p className="text-xs text-muted-foreground break-words">{plan.description}</p>
        </div>
      </div>

      {/* Price */}
      <div className="mb-4">
        {billingInterval === "year" ? (
          <div>
            <div className="flex items-baseline gap-1">
              <span className="text-3xl font-extrabold">${effectiveMonthly}</span>
              <span className="text-muted-foreground text-sm">/mo</span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Billed ${displayPrice.toFixed(2)} annually
            </p>
          </div>
        ) : (
          <div>
            <div className="flex items-baseline gap-1">
              <span className="text-3xl font-extrabold">${displayPrice}</span>
              <span className="text-muted-foreground text-sm">/mo</span>
            </div>
          </div>
        )}
      </div>

      {/* Capacity */}
      <div className="space-y-1.5 mb-4">
        {[
          { icon: <Users className="h-3.5 w-3.5" />, label: plan.usersLabel },
          { icon: <Package className="h-3.5 w-3.5" />, label: plan.itemsLabel },
        ].map((item) => (
          <div key={item.label} className="flex items-center gap-2 text-xs font-medium">
            <span className="text-primary">{item.icon}</span>
            <span>{item.label}</span>
          </div>
        ))}
      </div>

      <Separator className="my-3" />

      {/* Features */}
      <ul className="space-y-1.5">
        {plan.features.map((f) => (
          <li key={f} className="flex items-center gap-2 text-xs">
            <Check className="h-3.5 w-3.5 text-green-500 shrink-0" />
            <span>{f}</span>
          </li>
        ))}
      </ul>
    </button>
  );
}
