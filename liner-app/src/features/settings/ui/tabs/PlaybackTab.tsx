import { useState, useEffect, useMemo } from "react";
import { useTranslation } from "@/languages";
import {
  listAudioOutputDevices,
  supportsAudioOutputSelection,
  SYSTEM_DEFAULT_DEVICE_ID,
  useHiddenStore,
  usePlayerStore,
  type AudioOutputSnapshot,
} from "@/features/player";
import { useVisualizerStore, type VisualizerMode } from "@/features/visualizer";
import { useRomanizeStore } from "@/features/lyrics";
import Button from "@/shared/ui/Button";
import HiddenRecommendationsDialog from "./HiddenRecommendationsDialog";
import { MenuSelect, ToggleSwitch } from "@/shared/ui";
import { SettingRow, SettingSection, SegmentedControl } from "../controls";

export function PlaybackTab({ searchQuery }: { searchQuery?: string }) {
  const { t } = useTranslation();
  const [mounted, setMounted] = useState(false);
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const [outputSnapshot, setOutputSnapshot] =
    useState<AudioOutputSnapshot | null>(null);
  const hiddenCount = useHiddenStore((state) => state.items.length);
  const signedIn = useHiddenStore((state) => state.userId !== null);
  const autoplaySimilar = usePlayerStore((state) => state.autoplaySimilar);
  const setAutoplaySimilar = usePlayerStore(
    (state) => state.setAutoplaySimilar,
  );
  const trackDoubleClickBehavior = usePlayerStore(
    (state) => state.trackDoubleClickBehavior,
  );
  const setTrackDoubleClickBehavior = usePlayerStore(
    (state) => state.setTrackDoubleClickBehavior,
  );
  const defaultPlaybackContext = usePlayerStore(
    (state) => state.defaultPlaybackContext,
  );
  const setDefaultPlaybackContext = usePlayerStore(
    (state) => state.setDefaultPlaybackContext,
  );
  const audioOutputDeviceId = usePlayerStore(
    (state) => state.audioOutputDeviceId,
  );
  const setAudioOutputDeviceId = usePlayerStore(
    (state) => state.setAudioOutputDeviceId,
  );
  const pauseOnDeviceChange = usePlayerStore(
    (state) => state.pauseOnDeviceChange,
  );
  const setPauseOnDeviceChange = usePlayerStore(
    (state) => state.setPauseOnDeviceChange,
  );
  const visualizerMode = useVisualizerStore((state) => state.mode);
  const setVisualizerMode = useVisualizerStore((state) => state.setMode);
  // Romanize lyrics — on by default (owner request): Latin transcription
  // under lyrics written in other alphabets
  const romanizeEnabled = useRomanizeStore((state) => state.enabled);
  const setRomanizeEnabled = useRomanizeStore((state) => state.setEnabled);
  // cross-tab miniplayer (Document PiP) master switch
  const miniPlayerEnabled = usePlayerStore((state) => state.miniPlayerEnabled);
  const setMiniPlayerEnabled = usePlayerStore(
    (state) => state.setMiniPlayerEnabled,
  );
  const canSelectOutput = mounted && supportsAudioOutputSelection();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!supportsAudioOutputSelection()) return;
    let alive = true;
    const refresh = () => {
      void listAudioOutputDevices().then((snapshot) => {
        if (alive) setOutputSnapshot(snapshot);
      });
    };
    refresh();
    navigator.mediaDevices?.addEventListener("devicechange", refresh);
    return () => {
      alive = false;
      navigator.mediaDevices?.removeEventListener("devicechange", refresh);
    };
  }, []);

  const outputOptions = useMemo(() => {
    const defaultLabel = outputSnapshot?.defaultDeviceLabel
      ? `${t("settings.audio.output_device.system_default")} (${outputSnapshot.defaultDeviceLabel})`
      : t("settings.audio.output_device.system_default");
    return [
      { value: SYSTEM_DEFAULT_DEVICE_ID, label: defaultLabel },
      ...(outputSnapshot?.devices ?? []).map((device) => ({
        value: device.deviceId,
        label: device.label,
      })),
    ];
  }, [outputSnapshot, t]);

  const effectiveOutputDeviceId = useMemo(() => {
    if (audioOutputDeviceId === SYSTEM_DEFAULT_DEVICE_ID) {
      return SYSTEM_DEFAULT_DEVICE_ID;
    }
    const exists = outputOptions.some(
      (opt) => opt.value === audioOutputDeviceId,
    );
    return exists ? audioOutputDeviceId : SYSTEM_DEFAULT_DEVICE_ID;
  }, [audioOutputDeviceId, outputOptions]);

  return (
    <SettingSection>
      {signedIn ? (
        <SettingRow
          title={t("settings.hidden.title")}
          description={
            hiddenCount > 0
              ? t("settings.hidden.count", { count: hiddenCount })
              : t("settings.hidden.description")
          }
          titleKey="settings.hidden.title"
          descKey="settings.hidden.description"
          searchQuery={searchQuery}
          control={
            <Button
              variant="secondary"
              size="sm"
              type="button"
              onClick={() => setHiddenOpen(true)}
            >
              {t("settings.hidden.manage")}
            </Button>
          }
        />
      ) : null}
      <HiddenRecommendationsDialog
        open={hiddenOpen}
        onClose={() => setHiddenOpen(false)}
      />
      <SettingRow
        title={t("settings.audio_visualizer.title")}
        description={t("settings.audio_visualizer.description")}
        titleKey="settings.audio_visualizer.title"
        descKey="settings.audio_visualizer.description"
        searchQuery={searchQuery}
        control={
          <SegmentedControl<VisualizerMode>
            ariaLabel={t("settings.audio_visualizer.title")}
            value={visualizerMode}
            onChange={setVisualizerMode}
            options={[
              { value: "off", label: t("settings.audio_visualizer.off") },
              { value: "bars", label: t("settings.audio_visualizer.bars") },
              { value: "wave", label: t("settings.audio_visualizer.wave") },
            ]}
          />
        }
      />
      <SettingRow
        title={t("settings.romanize.title")}
        description={t("settings.romanize.description")}
        titleKey="settings.romanize.title"
        descKey="settings.romanize.description"
        searchQuery={searchQuery}
        control={
          <ToggleSwitch
            checked={romanizeEnabled}
            onChange={setRomanizeEnabled}
          />
        }
      />
      <SettingRow
        title={t("settings.cross_tab_miniplayer.title")}
        description={t("settings.cross_tab_miniplayer.description")}
        titleKey="settings.cross_tab_miniplayer.title"
        descKey="settings.cross_tab_miniplayer.description"
        searchQuery={searchQuery}
        control={
          <ToggleSwitch
            checked={miniPlayerEnabled}
            onChange={setMiniPlayerEnabled}
          />
        }
      />
      <SettingRow
        title={t("settings.autoplay_similar.title")}
        description={t("settings.autoplay_similar.description")}
        titleKey="settings.autoplay_similar.title"
        descKey="settings.autoplay_similar.description"
        searchQuery={searchQuery}
        control={
          <ToggleSwitch
            checked={autoplaySimilar}
            onChange={setAutoplaySimilar}
          />
        }
      />

      <SettingRow
        title={t("settings.track_double_click.title")}
        description={t("settings.track_double_click.description")}
        titleKey="settings.track_double_click.title"
        descKey="settings.track_double_click.description"
        searchQuery={searchQuery}
        control={
          mounted ? (
            <SegmentedControl
              ariaLabel={t("settings.track_double_click.title")}
              value={trackDoubleClickBehavior}
              onChange={setTrackDoubleClickBehavior}
              options={[
                {
                  value: "play",
                  label: t("settings.track_double_click.play"),
                },
                {
                  value: "queue",
                  label: t("settings.track_double_click.queue"),
                },
              ]}
            />
          ) : (
            <span />
          )
        }
      />

      <SettingRow
        title={t("settings.default_playback_context.title")}
        description={t("settings.default_playback_context.description")}
        explained
        titleKey="settings.default_playback_context.title"
        descKey="settings.default_playback_context.description"
        searchQuery={searchQuery}
        control={
          mounted ? (
            <SegmentedControl
              ariaLabel={t("settings.default_playback_context.title")}
              value={defaultPlaybackContext}
              onChange={setDefaultPlaybackContext}
              options={[
                {
                  value: "resume",
                  label: t("settings.default_playback_context.resume"),
                },
                {
                  value: "empty",
                  label: t("settings.default_playback_context.empty"),
                },
              ]}
            />
          ) : (
            <span />
          )
        }
      />

      {canSelectOutput ? (
        <SettingRow
          title={t("settings.audio.output_device.title")}
          description={t("settings.audio.output_device.description")}
          titleKey="settings.audio.output_device.title"
          descKey="settings.audio.output_device.description"
          searchQuery={searchQuery}
          control={
            <MenuSelect
              options={outputOptions}
              value={effectiveOutputDeviceId}
              onChange={setAudioOutputDeviceId}
              className="min-w-[180px] max-w-[260px]"
              aria-label={t("settings.audio.output_device.title")}
            />
          }
        />
      ) : null}

      <SettingRow
        title={t("settings.audio.pause_on_device_change.title")}
        description={t("settings.audio.pause_on_device_change.description")}
        titleKey="settings.audio.pause_on_device_change.title"
        descKey="settings.audio.pause_on_device_change.description"
        searchQuery={searchQuery}
        control={
          <ToggleSwitch
            checked={pauseOnDeviceChange}
            onChange={setPauseOnDeviceChange}
          />
        }
      />
    </SettingSection>
  );
}
