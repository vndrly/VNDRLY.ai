import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import type { VendorOperatingAnalytics } from "@workspace/api-zod";
export default function VendorAnalyticsTrend({ trend, spanish }: { trend: VendorOperatingAnalytics["trend"]; spanish: boolean }) {
 const c = (en: string, es: string) => spanish ? es : en;
 return (                <div className="insight-chart">
                  <ResponsiveContainer width="100%" height={230}>
                    <BarChart data={trend}>
                      <XAxis
                        dataKey="month"
                        tick={{ fill: "#c6cbd1", fontSize: 12, fontFamily: "Inter, sans-serif" }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fill: "#c6cbd1", fontSize: 12, fontFamily: "Inter, sans-serif" }}
                      />
                      <Tooltip
                        contentStyle={{
                          background: "#242424",
                          border: "1px solid var(--brand-primary)",
                          borderRadius: 8,
                          font: "400 12px/16px Inter, sans-serif",
                          color: "#ececec",
                        }}
                      />
                      <Legend wrapperStyle={{ font: "400 12px/16px Inter, sans-serif" }} />
                      <Bar
                        name={c("Created", "Creados")}
                        dataKey="tickets"
                        fill="var(--brand-primary)"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        name={c("Closed", "Cerrados")}
                        dataKey="closed"
                        fill="#b8bec6"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>);
}
