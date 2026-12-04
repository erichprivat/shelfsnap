"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { removeFriendship, respondToRequest, sendFriendRequest, sendFriendRequestByHandle } from "@/domain/friends";
import { run } from "@/server/action";
import { requireUser } from "@/server/auth";

const touched = () => {
  revalidatePath("/friends");
  revalidatePath("/home");
  revalidatePath("/u/[handle]", "page");
};

export async function sendFriendRequestAction(otherId: string) {
  const user = await requireUser();
  return run(async () => {
    const relation = await sendFriendRequest(db, user.id, String(otherId));
    touched();
    return relation;
  });
}

export async function findAndRequestAction(handle: string) {
  const user = await requireUser();
  return run(async () => {
    const res = await sendFriendRequestByHandle(db, user.id, String(handle ?? ""));
    touched();
    return res.relation;
  });
}

export async function respondToRequestAction(fromId: string, accept: boolean) {
  const user = await requireUser();
  return run(async () => {
    await respondToRequest(db, user.id, String(fromId), Boolean(accept));
    touched();
  });
}

export async function removeFriendshipAction(otherId: string) {
  const user = await requireUser();
  return run(async () => {
    await removeFriendship(db, user.id, String(otherId));
    touched();
  });
}
