import { getPrismItems } from "@/config/prism";
import { PrismClient } from "./PrismClient";

/** "Your routine, looking its best": server wrapper that reads the catalogue, then hands plain data to the client part. */
export function Prism() {
  const items = getPrismItems();
  if (items.length < 2) return null;
  return <PrismClient items={items} />;
}
