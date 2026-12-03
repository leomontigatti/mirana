import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { Button } from "#/components/ui/button.tsx";
import { useArrowKeySteps } from "#/hooks/use-arrow-key-steps.ts";

// PROTOTYPE (prototype/tanstack-db-calendar, never merged): the floating bar
// that switches a prototype's variants, by its arrows or the arrow keys. Dev only.

export function PrototypeSwitcher<Key extends string>(props: {
  variants: readonly { key: Key; label: string }[];
  current: Key;
  onChange: (key: Key) => void;
}) {
  const { variants } = props;
  const index = Math.max(
    0,
    variants.findIndex((one) => one.key === props.current),
  );
  const step = (by: -1 | 1) => {
    const next = variants[(index + by + variants.length) % variants.length];
    if (next) {
      props.onChange(next.key);
    }
  };
  useArrowKeySteps(step);
  if (!import.meta.env.DEV) {
    return null;
  }
  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full border bg-foreground px-1 py-1 text-sm text-background shadow-lg">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Variante anterior"
        onClick={() => step(-1)}
      >
        <ChevronLeftIcon aria-hidden />
      </Button>
      <span className="px-2 font-medium">
        {String.fromCharCode(65 + index)} ({variants[index]?.label})
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Variante siguiente"
        onClick={() => step(1)}
      >
        <ChevronRightIcon aria-hidden />
      </Button>
    </div>
  );
}
