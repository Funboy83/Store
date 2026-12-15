import { Card } from "@/components/ui/card";
import { DollarSign, ReceiptText, Users, Smartphone, TrendingUp, TrendingDown } from "lucide-react";
import type { DashboardStats } from "@/lib/actions/dashboard";
import { cn } from "@/lib/utils";

interface StatsCardsProps {
    stats: DashboardStats;
}

const formatCurrency = (amount: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);

export function StatsCards({ stats }: StatsCardsProps) {
    const items = [
        { label: "Total Revenue", value: formatCurrency(stats.totalRevenue), growth: stats.revenueGrowth, icon: DollarSign, tone: "bg-indigo-50 text-indigo-600 ring-indigo-600/10" },
        { label: "Sales", value: stats.totalSales.toLocaleString(), growth: stats.salesGrowth, icon: ReceiptText, tone: "bg-sky-50 text-sky-600 ring-sky-600/10" },
        { label: "Customers", value: stats.totalCustomers.toLocaleString(), growth: stats.customersGrowth, icon: Users, tone: "bg-violet-50 text-violet-600 ring-violet-600/10" },
        { label: "Phones in Stock", value: stats.totalInventory.toLocaleString(), hint: "Available to sell", icon: Smartphone, tone: "bg-emerald-50 text-emerald-600 ring-emerald-600/10" },
    ];

    return (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {items.map((item) => (
                <Card key={item.label} className="p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-muted-foreground">{item.label}</p>
                        <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset", item.tone)}>
                            <item.icon className="h-[18px] w-[18px]" />
                        </div>
                    </div>
                    <div className="mt-2 text-xl font-bold tracking-tight tabular-nums sm:text-2xl">{item.value}</div>
                    {"hint" in item && item.hint ? (
                        <p className="mt-1 text-xs text-muted-foreground">{item.hint}</p>
                    ) : (
                        <Growth value={item.growth} />
                    )}
                </Card>
            ))}
        </div>
    );
}

function Growth({ value }: { value: number | undefined }) {
    if (value === undefined) return <p className="mt-1 text-xs text-muted-foreground">No data yet</p>;
    const up = value >= 0;
    const Icon = up ? TrendingUp : TrendingDown;
    return (
        <p className="mt-1 flex items-center gap-1 text-xs">
            <span className={cn("inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium", up ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>
                <Icon className="h-3 w-3" />
                {up ? "+" : ""}{value.toFixed(1)}%
            </span>
            <span className="text-muted-foreground">vs last month</span>
        </p>
    );
}
