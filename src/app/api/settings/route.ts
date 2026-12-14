import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import clientPromise from "@/lib/db";
import {
  DAILY_SERVER_AI_LIMIT,
  getTodayServerAiUsage,
  resolveGeminiConfig,
  testGeminiConnection,
} from "@/lib/gemini";

interface UserSettingsDoc {
  _id?: string;
  email?: string;
  name?: string;
  bio?: string;
  avatarUrl?: string;
  geminiApiKey?: string;
  preferences?: {
    theme?: string;
    fontScale?: number;
    reducedMotion?: boolean;
    soundOn?: boolean;
    dailyGoalMinutes?: number;
  };
}

function maskKey(key?: string): string {
  const clean = (key || "").trim();
  if (!clean) return "";
  if (clean.length <= 8) return "••••••••";
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";
  try {
    const client = await clientPromise;
    const user = await client.db().collection<UserSettingsDoc>("users").findOne({ _id: userId });
    const resolved = await resolveGeminiConfig(userId);
    const dailyAiUsage = await getTodayServerAiUsage(userId);

    return NextResponse.json({
      name: user?.name || session.user.name || "",
      email: user?.email || session.user.email || "",
      bio: user?.bio || "",
      avatarUrl: user?.avatarUrl || "/avatars/default-avatar.svg",
      dailyGoalMinutes: user?.preferences?.dailyGoalMinutes ?? 90,
      ai: {
        hasPersonalKey: Boolean(user?.geminiApiKey?.trim()),
        geminiKeyMasked: maskKey(user?.geminiApiKey),
        serverGeminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
        activeSource: resolved.source,
        dailyAiUsage,
        dailyAiLimit: DAILY_SERVER_AI_LIMIT,
      },
    });
  } catch (err) {
    console.error("Settings GET error:", err);
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id || session.user.email || "";

  try {
    const contentType = req.headers.get("content-type") || "";
    const client = await clientPromise;
    const users = client.db().collection<UserSettingsDoc>("users");

    if (contentType.includes("application/json")) {
      const body = (await req.json()) as {
        action?: "save_ai_key" | "clear_ai_key" | "test_gemini" | "save_goal";
        geminiApiKey?: string;
        dailyGoalMinutes?: number;
      };

      if (body.action === "test_gemini") {
        const candidateKey =
          body.geminiApiKey?.trim() || (await resolveGeminiConfig(userId)).apiKey || "";
        const testRes = await testGeminiConnection(candidateKey);
        return NextResponse.json(testRes, { status: testRes.ok ? 200 : 400 });
      }

      if (body.action === "save_ai_key") {
        const key = String(body.geminiApiKey || "").trim();
        if (!key || key.length < 16) {
          return NextResponse.json({ error: "Enter a valid Gemini API key." }, { status: 400 });
        }
        await users.updateOne(
          { _id: userId },
          { $set: { geminiApiKey: key } },
          { upsert: true },
        );
        return NextResponse.json({
          ok: true,
          hasPersonalKey: true,
          geminiKeyMasked: maskKey(key),
          activeSource: "personal",
        });
      }

      if (body.action === "clear_ai_key") {
        await users.updateOne(
          { _id: userId },
          { $set: { geminiApiKey: "" } },
          { upsert: true },
        );
        const resolved = await resolveGeminiConfig(userId);
        return NextResponse.json({
          ok: true,
          hasPersonalKey: false,
          geminiKeyMasked: "",
          activeSource: resolved.source,
        });
      }

      if (body.action === "save_goal") {
        const mins = Math.max(15, Math.min(600, Math.round(Number(body.dailyGoalMinutes) || 90)));
        const existing = await users.findOne({ _id: userId });
        await users.updateOne(
          { _id: userId },
          {
            $set: {
              preferences: {
                ...(existing?.preferences || {}),
                dailyGoalMinutes: mins,
              },
            },
          },
          { upsert: true },
        );
        return NextResponse.json({ ok: true, dailyGoalMinutes: mins });
      }

      return NextResponse.json({ error: "Unknown settings action" }, { status: 400 });
    }

    // Multipart form update (name, bio, optional avatar stored safely as size-capped data URI or preset path)
    const formData = await req.formData();
    const name = formData.get("name");
    const bio = formData.get("bio");
    const presetAvatar = formData.get("presetAvatar");
    const avatar = formData.get("avatar");
    const dailyGoalRaw = formData.get("dailyGoalMinutes");

    const existing = await users.findOne({ _id: userId });
    const updateFields: Partial<UserSettingsDoc> = {};

    if (typeof name === "string") updateFields.name = name.trim().slice(0, 80);
    if (typeof bio === "string") updateFields.bio = bio.trim().slice(0, 500);
    if (typeof presetAvatar === "string" && presetAvatar.startsWith("/avatars/")) {
      updateFields.avatarUrl = presetAvatar;
    }

    if (typeof dailyGoalRaw === "string" && dailyGoalRaw.trim()) {
      const mins = Math.max(15, Math.min(600, Math.round(Number(dailyGoalRaw) || 90)));
      updateFields.preferences = {
        ...(existing?.preferences || {}),
        dailyGoalMinutes: mins,
      };
    }

    if (avatar instanceof File && avatar.size > 0) {
      if (avatar.size > 200 * 1024) {
        return NextResponse.json(
          { error: "Avatar image must be 200 KB or smaller." },
          { status: 400 },
        );
      }
      const allowedImageMimes = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"]);
      if (!allowedImageMimes.has(avatar.type.toLowerCase())) {
        return NextResponse.json(
          { error: "Avatar must be a PNG, JPEG, WebP, or GIF image." },
          { status: 400 },
        );
      }
      const buffer = Buffer.from(await avatar.arrayBuffer());
      updateFields.avatarUrl = `data:${avatar.type};base64,${buffer.toString("base64")}`;
    }

    if (Object.keys(updateFields).length > 0) {
      await users.updateOne({ _id: userId }, { $set: updateFields }, { upsert: true });
    }
    const updated = await users.findOne({ _id: userId });

    return NextResponse.json({
      ok: true,
      name: updated?.name || "",
      bio: updated?.bio || "",
      avatarUrl: updated?.avatarUrl || "/avatars/default-avatar.svg",
      dailyGoalMinutes: updated?.preferences?.dailyGoalMinutes ?? 90,
    });
  } catch (e) {
    console.error("Settings save error:", e);
    return NextResponse.json({ error: "Failed to save settings" }, { status: 500 });
  }
}
