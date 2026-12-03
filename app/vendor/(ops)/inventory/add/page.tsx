import { VendorShell } from "@/components/vendor-web/Shell";
import { AddSkuScreen } from "@/components/vendor-web/ops/AddSkuScreen";

export default function Page() {
  return (
    <VendorShell active="inventory">
      <AddSkuScreen />
    </VendorShell>
  );
}
