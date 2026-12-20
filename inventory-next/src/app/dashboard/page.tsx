import { redirect } from "next/navigation";
import { getSessionUser, isAdminRole } from "@/lib/auth";
import { buildDashboard } from "@/lib/dashboard";
import DashboardAssets from "@/components/dashboard-assets";

// This page reads the session cookie on every request, so it is always
// server-rendered. Declaring it stops the build from trying to prerender it
// statically (which used to print a harmless but alarming error).
export const dynamic = "force-dynamic";

/**
 * DashboardController@index: only a signed-in visitor sees this page, and
 * `isAdmin` decides whether Returns, Users and the add/edit controls render.
 */
export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) redirect("/");

  const html = await buildDashboard({
    isAdmin: isAdminRole(user.role),
    username: user.name,
  });

  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: html }} />
      <DashboardAssets isAdmin={isAdminRole(user.role)} />
    </>
  );
}
