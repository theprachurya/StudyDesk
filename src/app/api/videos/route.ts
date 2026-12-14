import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

interface YouTubeSearchItem {
  id: { videoId: string };
  snippet: {
    title: string;
    channelTitle: string;
    thumbnails: { high: { url: string } };
  };
}

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const topic = searchParams.get("topic");

  if (!topic) {
    return NextResponse.json({ error: "Topic is required" }, { status: 400 });
  }

  try {
    const apiKey = process.env.YOUTUBE_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({
        configured: false,
        videos: [],
        message: "YOUTUBE_API_KEY is not configured on this server. Use the curated search links below to jump directly to lectures.",
        curatedSearches: [
          {
            label: `${topic} — University Lectures & Tutorials`,
            url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${topic} university lecture tutorial`)}`,
          },
          {
            label: `${topic} — MIT OpenCourseWare / Khan Academy`,
            url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${topic} MIT OpenCourseWare Khan Academy`)}`,
          },
          {
            label: `${topic} — Visual Intuition & Worked Examples`,
            url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${topic} visual explanation examples`)}`,
          },
        ],
      });
    }

    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(topic + " tutorial")}&type=video&maxResults=3&key=${apiKey}`,
    );
    const data = (await res.json()) as { error?: unknown; items?: YouTubeSearchItem[] };

    if (data.error || !Array.isArray(data.items)) {
      console.error("YouTube API error:", data.error);
      return NextResponse.json({
        configured: true,
        videos: [],
        message: "YouTube API quota or request failed — try the direct search links below.",
        curatedSearches: [
          {
            label: `${topic} — YouTube Search`,
            url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${topic} lecture tutorial`)}`,
          },
        ],
      });
    }

    const videos = data.items.map((item) => ({
      videoId: item.id.videoId,
      title: item.snippet.title,
      channel: item.snippet.channelTitle,
      thumbnail: item.snippet.thumbnails.high.url,
    }));

    return NextResponse.json({ configured: true, videos });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load videos";
    console.error("Videos GET Error:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
