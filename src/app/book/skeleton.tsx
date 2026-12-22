import { SpinnerIcon } from "@/components/ui/icons";
import { Progress } from "@/components/ui/progress";
import { STEP_LABELS } from "./types";

// Shown while the services load: step 1 in outline, in the same frame and sizes
// as frame.tsx and step-service.tsx, so little moves when they arrive. No h1
// here: the page's heading is the real one.
export function BookingSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 py-6 md:my-10 md:max-w-160 md:flex-none md:rounded-3xl md:border md:border-line md:bg-surface md:p-10">
      <p className="sr-only">Loading services…</p>
      <div aria-hidden="true" className="flex flex-1 flex-col">
        <Progress step={1} labels={STEP_LABELS} />
        <div className="mt-4 flex flex-1 flex-col gap-4">
          <div className="h-[34px] w-56 rounded-control bg-sand" />
          <div className="-mt-2 h-6 w-40 rounded-control bg-sand" />
          <div className="relative flex flex-col gap-3">
            {[1, 2, 3, 4].map((card) => (
              <div key={card} className="h-[84px] rounded-card border-2 border-line bg-surface" />
            ))}
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-line bg-surface p-3 text-pine">
              <SpinnerIcon className="size-10" />
            </span>
          </div>
          <div className="mt-auto pt-2">
            <div className="h-[52px] rounded-control bg-sand" />
          </div>
        </div>
      </div>
    </div>
  );
}
