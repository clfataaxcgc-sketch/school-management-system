import { useState } from "react";
import { Outlet } from "react-router-dom";
import Navbar from "./Navbar.jsx";
import Sidebar from "./Sidebar.jsx";
import SubscriptionBanner from "../subscription/SubscriptionBanner.jsx";
import SubscriptionBlockedModal from "../subscription/SubscriptionBlockedModal.jsx";
import { useAuth } from "../../context/AuthContext.jsx";

// Shared shell (navbar + sidebar) for every role's dashboard pages.
// Individual role dashboards render inside <Outlet /> via nested routes.
export default function DashboardLayout() {
  const { role } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-base-200">
      <Navbar onMenuClick={() => setSidebarOpen((o) => !o)} />
      <div className="flex">
        <Sidebar role={role} open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <main className="min-w-0 flex-1 p-3 sm:p-4 lg:p-6 max-w-full overflow-x-hidden">
          {role !== "platform_owner" && <SubscriptionBanner />}
          <Outlet />
          <SubscriptionBlockedModal />
        </main>
      </div>
    </div>
  );
}
