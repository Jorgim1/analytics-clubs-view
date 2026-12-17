import { Card, CardContent } from "@/components/ui/Card";

type StatCardProps = {
  label: string;
  value: string | number;
  hint?: string;
};

export function StatCard({ label, value, hint }: StatCardProps) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-wide text-muted">
          {label}
        </span>
        <span className="text-2xl font-bold text-brand-2">{value}</span>
        {hint ? <span className="text-xs text-muted">{hint}</span> : null}
      </CardContent>
    </Card>
  );
}
