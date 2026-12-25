import { lazy, Suspense } from "react";
import { AuthProvider, useAuth } from "./hooks/use-auth";
import MarketingHome from "./pages/marketing-home";

const Workspace = lazy(() => import("./App"));

function Home() {
  const { user } = useAuth();
  // Only a verified session needs the operational application. Keep the
  // real, interactive public page visible while verification is pending.
  return user
    ? <Suspense fallback={<MarketingHome />}><Workspace sessionProvided /></Suspense>
    : <MarketingHome />;
}

export default function PublicHome() {
  return <AuthProvider><Home /></AuthProvider>;
}
