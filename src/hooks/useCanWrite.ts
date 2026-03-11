import { useAuth } from "@/contexts/AuthContext";
import { usePlanStatus } from "@/hooks/usePlanStatus";

export function useCanWrite() {
  const { isReadOnly } = useAuth();
  const { plan } = usePlanStatus();
  const canWrite = !isReadOnly && plan !== "expired";
  return { canWrite };
}
