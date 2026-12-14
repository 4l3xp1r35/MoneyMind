import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isPhoneRequest, VIEW_COOKIE } from "@/lib/device";

/** The app's front door: phones open the phone app, everything else the dashboard. */
export default async function Home() {
  const phone = isPhoneRequest(await headers()) && (await cookies()).get(VIEW_COOKIE)?.value !== "desktop";
  redirect(phone ? "/mobile" : "/dashboard");
}
