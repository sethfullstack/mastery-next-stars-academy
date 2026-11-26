"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Point = { label: string; percentage: number };

export function ProgressChart({ data }: { data: Point[] }) {
  if (!data.length) {
    return <div className="chart-empty"><span className="chart-empty-icon">↗</span><strong>Your progress will appear here</strong><span>Marks from completed and graded assessments will build this trend.</span></div>;
  }

  return (
    <div className="chart-wrap">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 12, right: 12, left: -18, bottom: 2 }}>
          <CartesianGrid strokeDasharray="3 5" stroke="#e9edf1" vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#7d8792", fontSize: 11 }} />
          <YAxis domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fill: "#7d8792", fontSize: 11 }} tickFormatter={(value) => `${value}%`} />
          <Tooltip formatter={(value) => [`${value}%`, "Score"]} contentStyle={{ borderRadius: 12, border: "1px solid #e6e9ed", boxShadow: "0 10px 30px #061b3214" }} />
          <Line type="monotone" dataKey="percentage" stroke="#0e79b2" strokeWidth={2.6} dot={{ r: 3.5, fill: "#0e79b2", strokeWidth: 2, stroke: "#fff" }} activeDot={{ r: 6 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
