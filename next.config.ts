import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Shown at the bottom of "Của tôi", so anyone can tell which build their phone runs.
  env: {
    NEXT_PUBLIC_BUILD_SHA: (process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev').slice(0, 7),
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
  },
  // Chat apps that build link previews read <head> without running JS: give them the metadata up front.
  htmlLimitedBots: /Zalo|facebookexternalhit|Facebot|Messenger|WhatsApp|TelegramBot|Twitterbot|Slackbot|Discordbot|LinkedInBot|Googlebot|bingbot/i,
  // Fonts for the preview images (read from disk at runtime).
  outputFileTracingIncludes: { "/og/[kind]/[token]": ["./assets/fonts/**"] },
};

export default nextConfig;
