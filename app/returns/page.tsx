import { permanentRedirect } from "next/navigation";

// The apps and old order messages still link here.
export default function ReturnsPage() {
  permanentRedirect("/refund-policy");
}
