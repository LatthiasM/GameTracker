'use client';

import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts';

interface Props {
  data: { platform: string; count: number }[];
  colors: string[];
}

const DarkTooltip = ({ active, payload }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-xs shadow-xl">
      <p style={{ color: payload[0].payload.fill }} className="font-semibold">
        {payload[0].name} : {payload[0].value} jeu{payload[0].value > 1 ? 'x' : ''}
      </p>
    </div>
  );
};

export default function PlatformChart({ data, colors }: Props) {
  const dataWithFill = data.map((d, i) => ({ ...d, fill: colors[i % colors.length] }));

  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie
          data={dataWithFill}
          dataKey="count"
          nameKey="platform"
          cx="40%"
          cy="50%"
          innerRadius={55}
          outerRadius={85}
          paddingAngle={3}
        >
          {dataWithFill.map((entry, i) => (
            <Cell key={i} fill={entry.fill} />
          ))}
        </Pie>
        <Tooltip content={<DarkTooltip />} />
        <Legend
          layout="vertical"
          align="right"
          verticalAlign="middle"
          iconType="circle"
          iconSize={8}
          formatter={(value) => (
            <span style={{ color: '#cbd5e1', fontSize: '12px' }}>{value}</span>
          )}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
