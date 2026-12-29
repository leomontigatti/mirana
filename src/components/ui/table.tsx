import { cn } from "cn";
import type { ComponentProps } from "react";

// Look: shadcn/ui's table (MIT, LICENSE-shadcn-ui.txt), with 40px rows. A cell keeps to one line, and
// a table wider than its place scrolls sideways.

export const Table = ({ className, ...props }: ComponentProps<"table">) => (
  <div className="w-full overflow-x-auto">
    <table className={cn("w-full text-sm", className)} {...props} />
  </div>
);

export const TableHeader = ({ className, ...props }: ComponentProps<"thead">) => (
  <thead className={cn("[&_tr]:border-b [&_tr]:hover:bg-transparent", className)} {...props} />
);

export const TableBody = ({ className, ...props }: ComponentProps<"tbody">) => (
  <tbody className={cn("[&_tr:last-child]:border-0", className)} {...props} />
);

export const TableRow = ({ className, ...props }: ComponentProps<"tr">) => (
  <tr
    className={cn(
      "h-10 border-b transition-colors hover:bg-muted/50 motion-reduce:transition-none",
      className,
    )}
    {...props}
  />
);

export const TableHead = ({ className, ...props }: ComponentProps<"th">) => (
  <th
    scope="col"
    className={cn(
      "h-10 px-2 text-start align-middle font-medium whitespace-nowrap sm:px-2.5",
      className,
    )}
    {...props}
  />
);

export const TableCell = ({ className, ...props }: ComponentProps<"td">) => (
  <td className={cn("px-2 py-2 align-middle whitespace-nowrap sm:px-2.5", className)} {...props} />
);
