import { redirect } from "next/navigation";
import { HOME } from "@/lib/next-path";

/** The welcome page became the guide on Home; older links still lead there. */
export default function WelcomePage() {
  redirect(HOME);
}
