"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { handleIsFree, updateProfile, type ProfileInput } from "@/domain/profile";
import { run } from "@/server/action";
import { requireUser } from "@/server/auth";

export async function saveProfileAction(input: ProfileInput) {
  const user = await requireUser();
  return run(async () => {
    const saved = await updateProfile(db, user.id, {
      name: String(input?.name ?? ""),
      handle: String(input?.handle ?? ""),
      emblem: String(input?.emblem ?? ""),
      colour: String(input?.colour ?? ""),
      bio: input?.bio ? String(input.bio) : null,
      genres: Array.isArray(input?.genres) ? input.genres.map(String) : [],
    });
    revalidatePath("/", "layout");
    return saved.handle!;
  });
}

export async function checkHandleAction(handle: string) {
  const user = await requireUser();
  return run(async () => handleIsFree(db, String(handle ?? ""), user.id));
}
