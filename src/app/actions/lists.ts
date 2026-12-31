"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { addManyToList, addToList, clearListGoal, createList, deleteList, moveInList, moveToEnd, removeFromList, shareList, unshareList, setListGoal, updateList } from "@/domain/lists";
import { copySharedList, leaveSharedList, shareListWith, shareListWithFriend, unshareListWith, unshareListWithFriend } from "@/domain/list-shares";
import { redirect } from "next/navigation";
import { run } from "@/server/action";
import { requireUser } from "@/server/auth";

const touched = (id?: string) => {
  revalidatePath("/lists");
  revalidatePath("/home");
  if (id) revalidatePath(`/lists/${id}`);
};

export async function createListAction(name: string, description?: string | null) {
  const user = await requireUser();
  return run(async () => {
    const l = await createList(db, user.id, { name: String(name ?? ""), description: description ? String(description) : null });
    touched();
    return l.id;
  });
}

export async function updateListAction(id: string, patch: { name?: string; description?: string | null }) {
  const user = await requireUser();
  return run(async () => {
    await updateList(db, user.id, String(id), {
      ...(patch?.name === undefined ? {} : { name: String(patch.name) }),
      ...(patch?.description === undefined ? {} : { description: patch.description ? String(patch.description) : null }),
    });
    touched(id);
  });
}

export async function deleteListAction(id: string) {
  const user = await requireUser();
  return run(async () => {
    await deleteList(db, user.id, id);
    touched();
  });
}

export async function addToListAction(listId: string, workId: string, at: "top" | "end" = "end") {
  const user = await requireUser();
  return run(async () => {
    await addToList(db, user.id, String(listId), String(workId), null, at === "top" ? "top" : "end");
    touched(listId);
    revalidatePath(`/book/${workId}`);
  });
}

export async function addManyToListAction(listId: string, workIds: string[]) {
  const user = await requireUser();
  return run(async () => {
    const added = await addManyToList(db, user.id, String(listId), Array.isArray(workIds) ? workIds.map(String) : []);
    touched(listId);
    revalidatePath("/(app)/book/[workId]", "page");
    return added;
  });
}

export async function removeFromListAction(listId: string, workId: string) {
  const user = await requireUser();
  return run(async () => {
    await removeFromList(db, user.id, listId, workId);
    touched(listId);
    revalidatePath(`/book/${workId}`);
  });
}

export async function moveInListAction(listId: string, workId: string, afterWorkId: string | null) {
  const user = await requireUser();
  return run(async () => {
    await moveInList(db, user.id, listId, workId, afterWorkId);
    touched(listId);
  });
}

export async function moveToEndAction(listId: string, workId: string) {
  const user = await requireUser();
  return run(async () => {
    await moveToEnd(db, user.id, String(listId), String(workId));
    touched(listId);
  });
}

export async function shareListAction(id: string) {
  const user = await requireUser();
  return run(async () => {
    const slug = await shareList(db, user.id, id);
    touched(id);
    return slug;
  });
}

export async function unshareListAction(id: string) {
  const user = await requireUser();
  return run(async () => {
    await unshareList(db, user.id, id);
    touched(id);
  });
}

export async function setListGoalAction(id: string, goal: { target: number | null; dueOn: string | null }) {
  const user = await requireUser();
  return run(async () => {
    const target = goal.target === null || goal.target === undefined ? null : Number(goal.target);
    await setListGoal(db, user.id, id, { target, dueOn: goal.dueOn || null });
    touched(id);
  });
}

export async function clearListGoalAction(id: string) {
  const user = await requireUser();
  return run(async () => {
    await clearListGoal(db, user.id, id);
    touched(id);
  });
}

export async function shareWithFriendAction(id: string, email: string) {
  const user = await requireUser();
  return run(async () => {
    const added = await shareListWith(db, user.id, id, String(email ?? ""));
    touched(id);
    return added;
  });
}

export async function unshareWithFriendAction(id: string, email: string) {
  const user = await requireUser();
  return run(async () => {
    await unshareListWith(db, user.id, id, String(email ?? ""));
    touched(id);
  });
}

export async function leaveSharedListAction(id: string) {
  const user = await requireUser();
  const res = await run(async () => {
    await leaveSharedList(db, user.id, id);
    touched();
  });
  if (!res.ok) return res;
  redirect("/lists");
}

export async function copySharedListAction(id: string) {
  const user = await requireUser();
  const res = await run(async () => (await copySharedList(db, user.id, id)).id);
  if (!res.ok) return res;
  touched();
  redirect(`/lists/${res.data}`);
}

export async function shareWithFriendByIdAction(id: string, friendId: string) {
  const user = await requireUser();
  return run(async () => {
    await shareListWithFriend(db, user.id, id, String(friendId));
    touched(id);
  });
}

export async function unshareFriendAction(id: string, friendId: string) {
  const user = await requireUser();
  return run(async () => {
    await unshareListWithFriend(db, user.id, id, String(friendId));
    touched(id);
  });
}
