import type { ReactNode } from "react";
import { ErrorIcon, InfoIcon, WarningIcon } from "./icons";

type Tone = "danger" | "warning" | "info";

const tones: Record<Tone, { box: string; icon: ReactNode }> = {
  danger: {
    box: "border-danger bg-danger-soft",
    icon: <ErrorIcon className="size-6 text-danger" />,
  },
  warning: {
    box: "border-warn bg-warn-soft",
    icon: <WarningIcon className="size-6 text-warn" />,
  },
  info: {
    box: "border-pine bg-pine-soft",
    icon: <InfoIcon className="size-6 text-pine" />,
  },
};

type AlertProps = {
  tone: Tone;
  title: string;
  children?: ReactNode;
  /** Buttons or links under the text. */
  actions?: ReactNode;
  /** "alert" interrupts a screen reader, "status" waits for a pause. Default: status. */
  role?: "alert" | "status";
  id?: string;
};

// Meaning is never colour alone: an icon, a bold title and words.
export function Alert({ tone, title, children, actions, role = "status", id }: AlertProps) {
  const { box, icon } = tones[tone];
  return (
    <div id={id} role={role} className={`flex gap-3 rounded-card border-2 p-4 ${box}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        {children ? <div className="mt-1">{children}</div> : null}
        {actions ? <div className="mt-3">{actions}</div> : null}
      </div>
    </div>
  );
}
