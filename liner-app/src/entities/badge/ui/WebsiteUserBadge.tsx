import SealCheckIcon from "~icons/ph/seal-check-bold";
import { cn } from "@/shared/lib";
import "./badges.css";

interface WebsiteUserBadgeProps {
  /** the tooltip and accessible name, already translated */
  label: string;
  className?: string;
}

/**
 * The blue checkmark for a Liner account used through the website port. It sits
 * beside the display name and takes the name's size, like the badge strip.
 */
export function WebsiteUserBadge({ label, className }: WebsiteUserBadgeProps) {
  return (
    <span
      data-tooltip={label}
      aria-label={label}
      role="img"
      className={cn(
        "liner-badges liner-badges--fit !bg-blue-500/12 text-blue-500",
        className,
      )}
    >
      <span className="liner-badge">
        <SealCheckIcon width="100%" height="100%" />
      </span>
    </span>
  );
}
