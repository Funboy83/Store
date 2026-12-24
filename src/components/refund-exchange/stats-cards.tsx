
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DollarSign, Repeat, PackageOpen } from "lucide-react";

interface RefundStatsProps {
    totalRefunds: number;
    totalExchanges: number;
    refundedValue: number;
}

export function RefundStats({ totalRefunds, totalExchanges, refundedValue }: RefundStatsProps) {

    return (
        <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Total Refunds
                </CardTitle>
                <Repeat className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{totalRefunds}</div>
                <p className="text-xs text-muted-foreground">
                  Processed in the last 30 days
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Exchanges</CardTitle>
                <PackageOpen className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{totalExchanges}</div>
                <p className="text-xs text-muted-foreground">
                  Processed in the last 30 days
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Refunded Value</CardTitle>
                <DollarSign className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-blue-600">
                    {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(refundedValue)}
                </div>
                <p className="text-xs text-muted-foreground">
                  In the last 30 days
                </p>
              </CardContent>
            </Card>
        </div>
    )
}
