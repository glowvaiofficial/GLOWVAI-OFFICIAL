import { VendorShell } from "@/components/vendor-web/Shell";
import { ReadyPickupScreen } from "@/components/vendor-web/ops/ReadyPickupScreen";

export default function Page() {
  return (
    <VendorShell active="orders">
      <ReadyPickupScreen />
    </VendorShell>
  );
}
