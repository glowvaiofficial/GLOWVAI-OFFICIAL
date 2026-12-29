import { permanentRedirect } from "next/navigation";

// The separate partner pages became one page.
export default function PartnerKindPage() {
  permanentRedirect("/partners");
}
