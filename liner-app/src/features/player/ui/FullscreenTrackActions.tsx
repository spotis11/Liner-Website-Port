import { useRef } from "react";
import { AddLine } from "@mingcute/react";
import { useIsTrackLiked, useToggleTrackLike } from "@/features/library/hooks";
import { useAddCurrentTrackToPlaylist } from "../hooks/useAddCurrentTrackToPlaylist";
import { useTranslation } from "@/languages";
import { usePlayerStore } from "../store/playerStore";
import { isLocalTrackId } from "@/shared/media/local";
import { cn } from "@/shared/lib";
import { LikeMorphIcon } from "./LikeMorphIcon";
import { launchLikeBurst } from "./LikeBurst";

const actionButtonClass =
  "relative inline-flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-[10px] border-none bg-white/[0.06] cursor-pointer text-white transition-colors duration-200 ease-out hover:bg-white/[0.12] active:scale-[0.92] backdrop-blur-xl backdrop-brightness-[1.15]";

/**
 * Like + add-to-playlist actions for the fullscreen player. They flank the
 * volume picker in the utility row under the transport controls.
 */
export function FullscreenLikeButton() {
  const { t } = useTranslation();
  const track = usePlayerStore((s) => s.currentTrack);
  const isLocal = isLocalTrackId(track?.id);
  const isLiked = useIsTrackLiked(track?.id);
  const toggleLike = useToggleTrackLike();
  const likeButtonRef = useRef<HTMLButtonElement>(null);

  if (!track || isLocal) return null;

  const handleLikeToggle = () => {
    // Mochy-style like burst: the heart leaves THIS button's box, thumps red
    // at the centre of the screen and dives back into it. Unliking is quiet.
    if (!isLiked) launchLikeBurst(likeButtonRef.current);
    toggleLike(track.id);
  };

  return (
    <button
      ref={likeButtonRef}
      type="button"
      aria-label={isLiked ? t("common.unlike") : t("common.like")}
      title={isLiked ? t("common.unlike") : t("common.like")}
      onClick={handleLikeToggle}
      className={actionButtonClass}
    >
      <LikeMorphIcon liked={Boolean(isLiked)} size={18} />
    </button>
  );
}

export function FullscreenAddButton() {
  const { t } = useTranslation();
  const { canAddToPlaylist, openAddToPlaylist } =
    useAddCurrentTrackToPlaylist();

  return (
    <button
      type="button"
      aria-label={t("common.add_to_playlist")}
      title={t("common.add_to_playlist")}
      disabled={!canAddToPlaylist}
      onClick={openAddToPlaylist}
      className={cn(
        actionButtonClass,
        !canAddToPlaylist && "cursor-default opacity-40",
      )}
    >
      <AddLine size={18} />
    </button>
  );
}
