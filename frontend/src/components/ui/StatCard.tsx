import React, { ReactNode } from 'react';
import {
  Users, CheckCircle2, Clock, AlertTriangle, BookOpen, Award,
  ShieldAlert, Compass, Trophy, FileText, Calendar, Wallet,
  PieChart, FileBadge, FileCheck, SmilePlus, Building,
  Coins, TrendingUp, DollarSign, ShieldCheck, Sparkles, Layers
} from 'lucide-react';

const stringIconMap: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  Users, CheckCircle2, Clock, AlertTriangle, BookOpen, Award,
  ShieldAlert, Compass, Trophy, FileText, Calendar, Wallet,
  PieChart, FileBadge, FileCheck, SmilePlus, Building,
  Coins, TrendingUp, DollarSign, ShieldCheck, Sparkles, Layers
};

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  description?: string;
  icon?: ReactNode;
  trend?: { value: number; label: string };
  gradient?: string;
  color?: 'blue' | 'emerald' | 'amber' | 'rose' | 'slate';
  badgeTone?: string;
}

export function StatCard({
  title,
  value,
  subtitle,
  description,
  icon,
  trend,
  gradient = 'bg-slate-100 text-slate-700',
  color,
}: StatCardProps) {
  const descText = subtitle || description;

  // Normalize icon container colors to clean solid palette (No neon/gradient)
  let iconColor = 'bg-slate-100 text-slate-700 border-slate-200';
  if (color === 'blue' || gradient.includes('blue') || gradient.includes('indigo')) {
    iconColor = 'bg-blue-50 text-blue-700 border-blue-200';
  } else if (color === 'emerald' || gradient.includes('emerald') || gradient.includes('green') || gradient.includes('teal')) {
    iconColor = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  } else if (color === 'amber' || gradient.includes('amber') || gradient.includes('orange') || gradient.includes('yellow')) {
    iconColor = 'bg-amber-50 text-amber-700 border-amber-200';
  } else if (color === 'rose' || gradient.includes('rose') || gradient.includes('red')) {
    iconColor = 'bg-rose-50 text-rose-700 border-rose-200';
  } else if (gradient.includes('purple') || gradient.includes('violet')) {
    iconColor = 'bg-slate-100 text-slate-700 border-slate-200';
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[10px] sm:text-xs font-medium text-slate-500 uppercase tracking-wider leading-snug">{title}</p>
        {icon && (
          <div className={`w-9 h-9 rounded-lg border ${iconColor} flex items-center justify-center shrink-0`}>
            {typeof icon === 'string'
              ? stringIconMap[icon]
                ? React.createElement(stringIconMap[icon], { size: 18 })
                : null
              : icon}
          </div>
        )}
      </div>

      <div className="mt-3">
        <div className="flex items-baseline gap-2">
          <h3 className="text-2xl font-bold text-slate-900 tracking-tight">{value}</h3>
          {trend && (
            <span
              className={`text-xs font-semibold ${
                trend.value >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {trend.value >= 0 ? '↑' : '↓'} {Math.abs(trend.value)}%
            </span>
          )}
        </div>

        {descText && (
          <p className="text-xs text-slate-500 mt-1 font-normal">
            {descText}
          </p>
        )}
        {trend && (
          <p className="text-[11px] text-slate-400 mt-0.5">{trend.label}</p>
        )}
      </div>
    </div>
  );
}

export default StatCard;
