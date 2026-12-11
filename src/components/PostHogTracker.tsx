"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { getStoredAttribution } from "@/lib/attribution";

function registerAttribution(): boolean {
  const posthog = window.posthog;
  if (!posthog || typeof posthog.register !== "function") return false;

  const attribution = getStoredAttribution();
  const touch = attribution.lastTouch ?? attribution.firstTouch;
  const props: Record<string, string> = {};
  if (touch?.source) props.utm_source = touch.source;
  if (touch?.medium) props.utm_medium = touch.medium;
  if (touch?.campaign) props.utm_campaign = touch.campaign;
  if (attribution.sessionEntryChannel) {
    props.entry_channel = attribution.sessionEntryChannel;
  }
  if (attribution.sessionEntryPlatform) {
    props.entry_platform = attribution.sessionEntryPlatform;
  }
  if (Object.keys(props).length > 0) posthog.register(props);
  return true;
}

/**
 * Attaches the same attribution tags Clarity records, once PostHog's stub
 * exists. Pageviews, autocapture, and exceptions come from posthog.init.
 */
export default function PostHogTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();

  useEffect(() => {
    if (registerAttribution()) return;

    const id = window.setInterval(() => {
      if (registerAttribution()) window.clearInterval(id);
    }, 500);
    const stop = window.setTimeout(() => window.clearInterval(id), 12000);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(stop);
    };
  }, [pathname, search]);

  return null;
}
