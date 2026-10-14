import { AlertTriangle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLowStockAlerts, useDismissAlert } from "@/hooks/useInventory";
import { Link } from "react-router-dom";

export function LowStockBanner() {
 const { data: alerts, isLoading } = useLowStockAlerts();
 const dismissMutation = useDismissAlert();

 if (isLoading || !alerts || alerts.length === 0) {
 return null;
 }

 const activeCount = alerts.length;

 return (
 <div className="mb-4 p-4 bg-yellow-50 border border-yellow-200 rounded-lg flex items-center justify-between">
 <div className="flex items-center gap-3">
 <AlertTriangle className="h-5 w-5 text-yellow-600" />
 <div>
 <p className="font-medium text-yellow-800">
 {activeCount} item{activeCount > 1 ? "s" : ""} low on stock
 </p>
 <p className="text-sm text-yellow-700">
 Review and restock to avoid disruptions.{" "}
 <Link
 to="/manage?filter=low_stock"
 className="underline font-semibold hover:text-yellow-900"
 >
 View items
 </Link>
 </p>
 </div>
 </div>
 <Button
 variant="ghost"
 size="sm"
 onClick={() => {
 // Dismiss all visible alerts for simplicity in Phase 1
 alerts.forEach((alert) => dismissMutation.mutate(alert.id));
 }}
 className="text-yellow-700 hover:bg-yellow-100"
 >
 <X className="h-4 w-4" />
 </Button>
 </div>
 );
}