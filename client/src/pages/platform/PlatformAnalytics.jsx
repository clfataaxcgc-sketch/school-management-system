import { useEffect, useState } from "react";
import { FiDollarSign, FiTrendingUp, FiAlertCircle, FiUsers, FiUserCheck } from "react-icons/fi";
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from "recharts";
import platformService from "../../services/platformService.js";
import StatCard from "../../components/dashboard/StatCard.jsx";
import ChartCard from "../../components/ui/ChartCard.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import { SkeletonCard } from "../../components/ui/LoadingSkeleton.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import StatusBadge from "../../components/subscription/StatusBadge.jsx";
import { formatDate, formatMoney } from "../../utils/format.js";

const COLORS = ["#6366f1", "#8b5cf6", "#0ea5e9", "#10b981", "#f59e0b"];

// Revenue / subscription analytics. Every number is computed by the server
// from real subscriptions and payments (GET /api/platform/analytics).
export default function PlatformAnalytics() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const load = () => {
    setError("");
    platformService.getAnalytics().then((res) => setData(res.analytics)).catch((e) => setError(e.message));
  };
  useEffect(load, []);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) {
    return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <SkeletonCard key={i} />)}</div>;
  }

  const hasPlans = data.planDistribution.length > 0;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard label="MRR" value={formatMoney(data.mrr)} icon={<FiTrendingUp />} />
        <StatCard label="Subscription revenue" value={formatMoney(data.totalRevenue)} icon={<FiDollarSign />} />
        <StatCard label="Expired subscriptions" value={data.expiredSubscriptions} icon={<FiAlertCircle />} />
        <StatCard label="Total students" value={data.totalStudents} icon={<FiUsers />} />
        <StatCard label="Total teachers" value={data.totalTeachers} icon={<FiUserCheck />} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active schools" value={data.schoolsByStatus.active || 0} icon={<FiUsers />} />
        <StatCard label="Suspended schools" value={data.schoolsByStatus.inactive || 0} icon={<FiAlertCircle />} />
        <StatCard label="Schools on trial" value={data.subscriptionStatus.trialing || 0} icon={<FiTrendingUp />} />
        <StatCard label="Failed payments (30 days)" value={data.failedPayments30d} icon={<FiAlertCircle />} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card bg-base-100 shadow"><div className="card-body p-4">
          <h2 className="font-semibold">Recent transactions</h2>
          {data.recentTransactions.length === 0 ? <EmptyState title="No transactions yet" /> : (
            <div className="table-scroll"><table className="table table-sm"><tbody>
              {data.recentTransactions.map((t) => (
                <tr key={t.id}><td>{t.school}</td><td>{t.plan}</td><td>{formatMoney(t.amount, t.currency)}</td><td><StatusBadge status={t.status} /></td><td className="text-xs opacity-60">{formatDate(t.createdAt)}</td></tr>
              ))}
            </tbody></table></div>
          )}
        </div></div>
        <div className="card bg-base-100 shadow"><div className="card-body p-4">
          <h2 className="font-semibold">Expiring within 14 days</h2>
          {data.expiringSoon.length === 0 ? <EmptyState title="Nothing expires soon" /> : (
            <div className="table-scroll"><table className="table table-sm"><tbody>
              {data.expiringSoon.map((e) => (
                <tr key={e.id}><td>{e.school}</td><td>{e.plan}</td><td><StatusBadge status={e.status} /></td><td className="text-xs">{formatDate(e.endDate)}</td></tr>
              ))}
            </tbody></table></div>
          )}
        </div></div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard title="Monthly revenue" subtitle="Verified payments, last 12 months">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.revenueByMonth}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" fontSize={11} />
              <YAxis fontSize={11} />
              <Tooltip formatter={(v) => formatMoney(v)} />
              <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#6366f1" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="School registrations" subtitle="New schools per month">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.registrationsByMonth}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" fontSize={11} />
              <YAxis allowDecimals={false} fontSize={11} />
              <Tooltip />
              <Bar dataKey="schools" name="Schools" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Subscription distribution" subtitle="Schools with a live subscription, by plan">
          {hasPlans ? (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.planDistribution} dataKey="count" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={2}>
                  {data.planDistribution.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          ) : <EmptyState title="No subscriptions yet" />}
        </ChartCard>

        <ChartCard title="Plan popularity" subtitle="Number of schools per plan">
          {hasPlans ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.planDistribution} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis type="number" allowDecimals={false} fontSize={11} />
                <YAxis type="category" dataKey="name" fontSize={11} width={90} />
                <Tooltip />
                <Bar dataKey="count" name="Schools" fill="#0ea5e9" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <EmptyState title="No subscriptions yet" />}
        </ChartCard>
      </div>
    </div>
  );
}
