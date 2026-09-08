import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface FeatureRowProps {
  icon: LucideIcon;
  title: string;
  description: string;
  align: "left" | "right";
  children?: React.ReactNode;
}

export function FeatureRow({ icon: Icon, title, description, align, children }: FeatureRowProps) {
  return (
    <div
      className={cn(
        "grid gap-8 items-center py-10 md:grid-cols-2",
        align === "right" && "md:[&>*:first-child]:order-2"
      )}
    >
      <div className="space-y-4">
        <div className="inline-flex items-center justify-center h-10 w-10 rounded-md bg-primary/10 text-primary">
          <Icon className="h-5 w-5" />
        </div>
        <h3 className="text-xl font-semibold tracking-tight text-foreground">{title}</h3>
        <p className="text-muted-foreground leading-relaxed">{description}</p>
      </div>
      <div className="rounded-lg border border-border bg-card overflow-hidden">
        {children}
      </div>
    </div>
  );
}
