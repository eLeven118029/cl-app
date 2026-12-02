import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Chat apps that build link previews read <head> without running JS: give them the metadata up front.
  htmlLimitedBots: /Zalo|facebookexternalhit|Facebot|Messenger|WhatsApp|TelegramBot|Twitterbot|Slackbot|Discordbot|LinkedInBot|Googlebot|bingbot/i,
  // Fonts for the preview images (read from disk at runtime).
  outputFileTracingIncludes: { "/og/[kind]/[token]": ["./assets/fonts/**"] },
};

export default nextConfig;
